-- Mensagens do financeiro (cobranças por WhatsApp) com APROVAÇÃO OBRIGATÓRIA (11/12/2026, ordem dos sócios).
--
-- Como funciona:
--   1) fin_msg_modelos: os modelos (lembrete antes, vence hoje, em atraso, pagamento confirmado, link de pagamento).
--      Nascem DESLIGADOS e sem texto: nada é gerado até um sócio escrever o texto e ativar.
--   2) private.gerar_mensagens_financeiro() (todo dia às 6h20 e no botão "Gerar agora"): para cada modelo ativo e cada
--      cobrança cuja regra bate hoje, cria UMA mensagem por membro e por cobrança, já com o texto final, como
--      "pendente de aprovação". Chave única modelo + cobrança + vencimento de referência: não duplica e, se for
--      rejeitada, não volta a ser gerada para o mesmo vencimento.
--   3) Só quem tem Financeiro/editar aprova (uma ou várias), edita o texto antes de aprovar ou rejeita.
--   4) A função "financeiro-mensagens" envia só as aprovadas, uma por vez, com intervalo (fila do WhatsApp do portal).
--      TRAVA NO BANCO: a função que entrega a próxima mensagem para envio só entrega aprovadas, e um gatilho na tabela
--      recusa marcar como "enviando"/"enviada" qualquer mensagem sem aprovação registrada, venha de onde vier.
--   5) Na hora do envio a cobrança é conferida de novo: se passou do dia combinado ou a situação mudou (pagou,
--      encerrada, em "conferir"), a mensagem é cancelada e não sai.
--   6) Cada envio (e cada falha, como alerta) vai para o quadro de acontecimentos; as pendentes aparecem lá como
--      "precisa de ação" (área Financeiro).
-- Cobranças "conferir" e "encerrada" nunca geram mensagem nem pendente.
-- Só acréscimos: tabelas, funções e rotinas novas. Nenhum dado existente é apagado ou alterado por esta migração.

-- ---------- 1. Modelos ----------
create table if not exists public.fin_msg_modelos (
  chave text primary key,
  nome text not null,
  -- Regra de quando vale (a chave define o tipo de regra; "dias" é configurável na tela):
  --   antes_vencimento: de N dias antes até a véspera do vencimento
  --   no_vencimento: no dia do vencimento
  --   depois_vencimento: a partir de N dias de atraso
  --   pagamento_confirmado: até N dias depois do pagamento chegar
  --   link_pagamento: contrato assinado e link da assinatura ainda não enviado
  gatilho text not null check (gatilho in ('antes_vencimento', 'no_vencimento', 'depois_vencimento', 'pagamento_confirmado', 'link_pagamento')),
  dias int not null default 0 check (dias between 0 and 60),
  texto text not null default '',
  ativo boolean not null default false,
  ordem int not null default 0,
  atualizado_em timestamptz not null default now(),
  atualizado_por text,
  constraint fin_msg_modelo_ativo_com_texto check (not ativo or length(trim(texto)) > 0)
);
alter table public.fin_msg_modelos enable row level security;
drop policy if exists fmm_ver on public.fin_msg_modelos;
create policy fmm_ver on public.fin_msg_modelos for select using ((select private.pode('financeiro')));
drop policy if exists fmm_editar on public.fin_msg_modelos;
create policy fmm_editar on public.fin_msg_modelos for update using ((select private.pode('financeiro', 'editar'))) with check ((select private.pode('financeiro', 'editar')));
revoke all on public.fin_msg_modelos from anon, authenticated;
grant select on public.fin_msg_modelos to authenticated;
grant update (nome, dias, texto, ativo, atualizado_em, atualizado_por) on public.fin_msg_modelos to authenticated;
grant all on public.fin_msg_modelos to service_role;

-- Os 5 modelos: INATIVOS e sem texto definitivo (o sócio escreve e ativa).
insert into public.fin_msg_modelos (chave, nome, gatilho, dias, ordem) values
  ('lembrete_antes', 'Lembrete antes do vencimento', 'antes_vencimento', 3, 1),
  ('vence_hoje', 'Vence hoje', 'no_vencimento', 0, 2),
  ('em_atraso', 'Em atraso', 'depois_vencimento', 1, 3),
  ('pagamento_confirmado', 'Pagamento confirmado', 'pagamento_confirmado', 2, 4),
  ('link_pagamento', 'Envio do link de pagamento', 'link_pagamento', 0, 5)
on conflict (chave) do nothing;

-- ---------- 2. Mensagens (uma por membro, por cobrança, por modelo e por vencimento) ----------
create table if not exists public.fin_msgs (
  id bigint generated always as identity primary key,
  modelo_chave text not null references public.fin_msg_modelos(chave),
  cobranca_id uuid not null references public.cobrancas(id) on delete cascade,
  membro_id uuid not null references public.membros(id) on delete cascade,
  referencia date not null,               -- vencimento (ou dia do pagamento / do contrato) a que a mensagem se refere
  valida_ate date not null,               -- dia combinado: depois disso não sai mais
  telefone text,
  texto text not null check (length(trim(texto)) > 0),
  status text not null default 'pendente'
    check (status in ('pendente', 'aprovada', 'enviando', 'enviada', 'falhou', 'rejeitada', 'cancelada')),
  motivo text,                            -- motivo da falha, da rejeição ou do cancelamento
  criada_em timestamptz not null default now(),
  criada_por text not null default 'rotina',
  editada_em timestamptz,
  editada_por text,
  aprovada_em timestamptz,
  aprovada_por text,
  aprovada_por_id uuid references public.membros(id) on delete set null,
  rejeitada_em timestamptz,
  rejeitada_por text,
  enviando_em timestamptz,
  enviada_em timestamptz,
  zapi_id text,
  falha_vista_em timestamptz,
  constraint fin_msgs_unica unique (modelo_chave, cobranca_id, referencia)
);
create index if not exists fin_msgs_status_idx on public.fin_msgs (status);
create index if not exists fin_msgs_cobranca_idx on public.fin_msgs (cobranca_id);
alter table public.fin_msgs enable row level security;
drop policy if exists fm_ver on public.fin_msgs;
create policy fm_ver on public.fin_msgs for select using ((select private.pode('financeiro')));
-- Sem política de escrita: toda mudança passa pelas funções abaixo (que conferem a permissão).
revoke all on public.fin_msgs from anon, authenticated;
grant select on public.fin_msgs to authenticated;
grant all on public.fin_msgs to service_role;

-- TRAVA NO BANCO: nenhuma mensagem nasce aprovada, nenhuma vai para envio sem aprovação registrada,
-- o texto só muda enquanto pendente e quem já terminou (enviada, falhou, rejeitada, cancelada) não volta.
create or replace function private.fin_msgs_trava()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pendente' or new.aprovada_em is not null or new.aprovada_por is not null then
      raise exception 'mensagem do financeiro precisa nascer pendente de aprovação';
    end if;
    return new;
  end if;
  if new.status in ('aprovada', 'enviando', 'enviada') and (new.aprovada_em is null or coalesce(trim(new.aprovada_por), '') = '') then
    raise exception 'mensagem do financeiro sem aprovação registrada não pode ser enviada (id %)', old.id;
  end if;
  if new.status = 'aprovada' and old.status <> 'aprovada' and old.status <> 'pendente' then
    raise exception 'só mensagem pendente pode ser aprovada (id %)', old.id;
  end if;
  if new.status = 'enviando' and old.status <> 'enviando' and old.status <> 'aprovada' then
    raise exception 'só mensagem aprovada entra no envio (id %)', old.id;
  end if;
  if new.status in ('enviada', 'falhou') and old.status <> new.status and old.status <> 'enviando' then
    raise exception 'resultado de envio só para mensagem em envio (id %)', old.id;
  end if;
  if old.status in ('enviada', 'falhou', 'rejeitada', 'cancelada') and new.status <> old.status then
    raise exception 'mensagem do financeiro já encerrada (id %)', old.id;
  end if;
  if new.texto is distinct from old.texto and old.status <> 'pendente' then
    raise exception 'o texto só pode ser editado antes da aprovação (id %)', old.id;
  end if;
  if (new.aprovada_em is distinct from old.aprovada_em or new.aprovada_por is distinct from old.aprovada_por) and old.status <> 'pendente' then
    raise exception 'aprovação não pode ser alterada depois de registrada (id %)', old.id;
  end if;
  return new;
end; $$;
drop trigger if exists fin_msgs_trava on public.fin_msgs;
create trigger fin_msgs_trava before insert or update on public.fin_msgs
  for each row execute function private.fin_msgs_trava();

-- ---------- 3. Utilidades ----------
create or replace function private.fin_hoje()
returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Bahia')::date $$;

-- Mesmo formato da Z-API usado nas outras funções (55 + DDD + número).
create or replace function private.fin_telefone(p text)
returns text language sql immutable set search_path = '' as $$
  select case
    when d like '55%' and length(d) >= 12 then d
    when length(d) in (10, 11) then '55' || d
    else d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') d) x
$$;

create or replace function private.fin_brl(v numeric)
returns text language sql immutable set search_path = '' as $$
  select case when v is null then '' else 'R$ ' || translate(to_char(v, 'FM999,999,990.00'), ',.', '.,') end
$$;

-- Troca as variáveis do texto: {nome} (primeiro nome), {valor}, {vencimento}, {dias_atraso}, {link}.
create or replace function private.fin_msg_preencher(p_texto text, p_nome text, p_valor numeric, p_venc date, p_dias int, p_link text)
returns text language sql immutable set search_path = '' as $$
  select replace(replace(replace(replace(replace(coalesce(p_texto, ''),
    '{nome}', initcap(split_part(trim(coalesce(p_nome, '')), ' ', 1))),
    '{valor}', private.fin_brl(p_valor)),
    '{vencimento}', coalesce(to_char(p_venc, 'DD/MM/YYYY'), '')),
    '{dias_atraso}', coalesce(p_dias, 0)::text),
    '{link}', coalesce(p_link, ''))
$$;

-- Quem receberia um modelo hoje: todas as cobranças fora de "encerrada", com a regra, o motivo de ficar de fora e o
-- texto final. Cobranças "conferir" vêm na lista marcadas como fora (não recebem mensagem).
create or replace function private.fin_msg_alvos(p_chave text)
returns table (cobranca_id uuid, membro_id uuid, nome text, empresa text, telefone text, situacao text, valor numeric,
               vencimento date, dias_atraso int, link text, referencia date, valida_ate date, regra_bate boolean,
               fora_motivo text, texto text, mensagem_status text)
language plpgsql stable security definer set search_path = '' as $$
declare m public.fin_msg_modelos; v_hoje date := private.fin_hoje();
begin
  select * into m from public.fin_msg_modelos where chave = p_chave;
  if not found then return; end if;
  return query
  with base as (
    select c.id, c.membro_id, mb.nome, mb.empresa, private.fin_telefone(mb.telefone_whatsapp) tel, c.status, c.tipo,
           c.proximo_vencimento, c.primeiro_vencimento, c.dias_atraso, c.link_enviado_em, c.criado_em,
           (c.ultimo_pagamento_em at time zone 'America/Bahia')::date pago_dia,
           mb.ativo mb_ativo, mb.whatsapp_sem_disparo,
           case when m.gatilho = 'pagamento_confirmado' then c.ultimo_valor
                when jsonb_typeof(c.plano->'valor_mensalidade') = 'number' then (c.plano->>'valor_mensalidade')::numeric
                else c.ultimo_valor end valor,
           coalesce(o.link_greenn, (select o2.link_greenn from public.cobranca_ofertas o2 where o2.ativo and o2.tipo = c.tipo order by o2.criado_em limit 1)) link
      from public.cobrancas c
      join public.membros mb on mb.id = c.membro_id
      left join public.cobranca_ofertas o on o.id = c.oferta_id
     where c.status <> 'encerrada'
  ), r as (
    select b.*,
      case m.gatilho
        when 'pagamento_confirmado' then b.pago_dia
        when 'link_pagamento' then coalesce(b.primeiro_vencimento, (b.criado_em at time zone 'America/Bahia')::date)
        else b.proximo_vencimento end ref,
      case m.gatilho
        when 'antes_vencimento' then b.proximo_vencimento is not null and b.dias_atraso = 0
             and v_hoje >= b.proximo_vencimento - greatest(m.dias, 1) and v_hoje < b.proximo_vencimento
             and b.status in ('em_dia', 'a_vencer', 'aguardando_pagamento')
        when 'no_vencimento' then b.proximo_vencimento = v_hoje and b.status in ('em_dia', 'a_vencer', 'aguardando_pagamento')
        when 'depois_vencimento' then b.proximo_vencimento is not null and b.dias_atraso >= greatest(m.dias, 1)
             and b.status in ('vencido', 'inadimplente', 'aguardando_pagamento')
        when 'pagamento_confirmado' then b.pago_dia is not null and v_hoje - b.pago_dia between 0 and m.dias
        when 'link_pagamento' then b.status = 'aguardando_envio' and b.link_enviado_em is null
        else false end bate,
      case m.gatilho
        when 'antes_vencimento' then b.proximo_vencimento - 1
        when 'no_vencimento' then b.proximo_vencimento
        when 'depois_vencimento' then v_hoje + 3
        when 'pagamento_confirmado' then b.pago_dia + m.dias + 2
        else v_hoje + 7 end ate
    from base b
  )
  select r.id, r.membro_id, r.nome, r.empresa, nullif(r.tel, ''), r.status, r.valor, r.proximo_vencimento, r.dias_atraso, r.link,
         r.ref, r.ate, coalesce(r.bate, false),
         case
           when r.status = 'conferir' then 'Em conferir: não recebe mensagem'
           when not r.mb_ativo then 'Membro inativo'
           when r.whatsapp_sem_disparo then 'Pediu para não receber (SAIR)'
           when length(coalesce(r.tel, '')) < 12 then 'Sem WhatsApp no cadastro'
           when m.texto like '%{link}%' and r.link is null then 'Sem link da oferta da Greenn'
           when m.texto like '%{valor}%' and r.valor is null then 'Sem valor do plano'
           when r.ref is null then 'Sem vencimento'
         end,
         private.fin_msg_preencher(m.texto, r.nome, r.valor, r.proximo_vencimento, r.dias_atraso, r.link),
         (select f.status from public.fin_msgs f where f.modelo_chave = m.chave and f.cobranca_id = r.id and f.referencia = r.ref)
    from r;
end; $$;

-- ---------- 4. Quadro de acontecimentos ----------
-- Pendentes = "precisa de ação" (área Financeiro). Linha própria (estado = false), mantida por esta função;
-- a rotina do vigia não mexe nela.
create or replace function private.fin_msg_acontecimentos()
returns void language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  select count(*) into n from public.fin_msgs where status = 'pendente' and valida_ate >= private.fin_hoje();
  if n > 0 then
    insert into one.acontecimentos as a (chave, quando, funil, area, tipo, nivel, titulo, detalhe, link, precisa_acao, estado)
    values ('fin-msg-aprovar', now(), 'Master Business', 'Financeiro', 'aprovacao', 'atencao',
            n || case when n = 1 then ' mensagem do financeiro aguardando aprovação' else ' mensagens do financeiro aguardando aprovação' end,
            'Aprove ou rejeite em Financeiro › Mensagens. Nada sai sem aprovação.', 'admin/financeiro', true, false)
    on conflict (chave) do update set titulo = excluded.titulo, detalhe = excluded.detalhe, nivel = excluded.nivel,
      precisa_acao = true, link = excluded.link, quando = case when a.resolvido_em is not null then now() else a.quando end,
      resolvido_em = null, visto_em = now();
  else
    update one.acontecimentos set precisa_acao = false, resolvido_em = coalesce(resolvido_em, now()), nivel = 'ok',
           titulo = 'Nenhuma mensagem do financeiro aguardando aprovação', visto_em = now()
     where chave = 'fin-msg-aprovar' and (precisa_acao or resolvido_em is null);
  end if;
  -- Falha que a equipe marcou como vista deixa de pedir ação.
  update one.acontecimentos a set precisa_acao = false, resolvido_em = now()
    from public.fin_msgs f
   where a.chave = 'fin-msg:' || f.id and a.precisa_acao and f.falha_vista_em is not null;
end; $$;

-- Registro de um envio, falha ou cancelamento no quadro (falha = alerta "corrigir", precisa de ação).
create or replace function private.fin_msg_registrar(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare f record;
begin
  select x.*, m.nome modelo, mb.nome membro into f
    from public.fin_msgs x join public.fin_msg_modelos m on m.chave = x.modelo_chave join public.membros mb on mb.id = x.membro_id
   where x.id = p_id;
  if not found or f.status not in ('enviada', 'falhou', 'cancelada') then return; end if;
  insert into one.acontecimentos as a (chave, quando, funil, area, tipo, nivel, titulo, detalhe, link, precisa_acao, estado)
  values ('fin-msg:' || f.id, now(), 'Master Business', 'Financeiro', 'mensagem_financeiro',
          case f.status when 'enviada' then 'ok' when 'falhou' then 'corrigir' else 'info' end,
          case f.status when 'enviada' then 'Mensagem do financeiro enviada · '
                        when 'falhou' then 'Erro ao enviar mensagem do financeiro · '
                        else 'Mensagem do financeiro cancelada antes do envio · ' end || f.modelo || ' · ' || coalesce(f.membro, 'membro'),
          f.motivo, 'admin/financeiro', f.status = 'falhou', false)
  on conflict (chave) do update set titulo = excluded.titulo, detalhe = excluded.detalhe, nivel = excluded.nivel,
    precisa_acao = excluded.precisa_acao, visto_em = now();
end; $$;

-- ---------- 5. Geração das pendentes ----------
create or replace function private.gerar_mensagens_financeiro(p_quem text default 'rotina')
returns int language plpgsql security definer set search_path = '' as $$
declare m record; n int := 0; k int; v_hoje date := private.fin_hoje();
begin
  -- Pendentes que perderam o sentido: passaram do dia combinado ou a cobrança foi para "conferir"/"encerrada".
  update public.fin_msgs f set status = 'cancelada', motivo = 'Passou do dia combinado sem aprovação'
   where f.status = 'pendente' and f.valida_ate < v_hoje;
  update public.fin_msgs f set status = 'cancelada', motivo = 'Cobrança em ' || c.status || ': não recebe mensagem'
    from public.cobrancas c where c.id = f.cobranca_id and f.status = 'pendente' and c.status in ('conferir', 'encerrada');

  for m in select * from public.fin_msg_modelos where ativo and length(trim(texto)) > 0 order by ordem loop
    insert into public.fin_msgs (modelo_chave, cobranca_id, membro_id, referencia, valida_ate, telefone, texto, criada_por)
    select m.chave, a.cobranca_id, a.membro_id, a.referencia, a.valida_ate, a.telefone, a.texto, coalesce(p_quem, 'rotina')
      from private.fin_msg_alvos(m.chave) a
     where a.regra_bate and a.fora_motivo is null and a.referencia is not null and a.valida_ate >= v_hoje
       and a.situacao not in ('conferir', 'encerrada') and length(trim(a.texto)) > 0
    on conflict (modelo_chave, cobranca_id, referencia) do nothing;
    get diagnostics k = row_count;
    n := n + k;
  end loop;
  perform private.fin_msg_acontecimentos();
  return n;
end; $$;

-- ---------- 6. Ações da equipe (tela do Financeiro) ----------
-- Resumo para a tela: se a pessoa pode aprovar e quantas aguardam aprovação.
create or replace function public.fin_msg_resumo()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.pode('financeiro') then return null; end if;
  return jsonb_build_object('pode_editar', private.pode('financeiro', 'editar'),
    'pendentes', (select count(*) from public.fin_msgs where status = 'pendente' and valida_ate >= private.fin_hoje()),
    'na_fila', (select count(*) from public.fin_msgs where status in ('aprovada', 'enviando')));
end; $$;

create or replace function public.fin_msg_alvos(p_chave text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.pode('financeiro') then raise exception 'sem acesso ao financeiro'; end if;
  return coalesce((select jsonb_agg(to_jsonb(a) order by a.regra_bate desc, a.fora_motivo nulls first, a.nome) from private.fin_msg_alvos(p_chave) a), '[]'::jsonb);
end; $$;

create or replace function public.fin_msg_gerar_agora()
returns int language plpgsql security definer set search_path = '' as $$
declare q record;
begin
  if not private.pode('financeiro', 'editar') then raise exception 'sem permissão para gerar mensagens do financeiro'; end if;
  select id, nome into q from public.membros where auth_user_id = (select auth.uid()) and ativo limit 1;
  return private.gerar_mensagens_financeiro(coalesce(q.nome, 'equipe'));
end; $$;

create or replace function public.fin_msg_aprovar(p_ids bigint[])
returns int language plpgsql security definer set search_path = '' as $$
declare q record; n int;
begin
  if not private.pode('financeiro', 'editar') then raise exception 'sem permissão para aprovar mensagens do financeiro'; end if;
  select id, nome into q from public.membros where auth_user_id = (select auth.uid()) and ativo limit 1;
  if q.id is null then raise exception 'aprovador não identificado'; end if;
  update public.fin_msgs set status = 'aprovada', aprovada_em = now(), aprovada_por = coalesce(nullif(trim(q.nome), ''), 'equipe'), aprovada_por_id = q.id
   where id = any(p_ids) and status = 'pendente' and valida_ate >= private.fin_hoje();
  get diagnostics n = row_count;
  perform private.fin_msg_acontecimentos();
  return n;
end; $$;

-- Edição antes de aprovar: o texto pode usar as mesmas variáveis do modelo; elas são trocadas aqui.
create or replace function public.fin_msg_editar(p_id bigint, p_texto text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare q record; f record; a record;
begin
  if not private.pode('financeiro', 'editar') then raise exception 'sem permissão para editar mensagens do financeiro'; end if;
  if length(trim(coalesce(p_texto, ''))) = 0 then raise exception 'o texto não pode ficar vazio'; end if;
  select id, nome into q from public.membros where auth_user_id = (select auth.uid()) and ativo limit 1;
  select * into f from public.fin_msgs where id = p_id and status = 'pendente';
  if not found then return false; end if;
  select x.nome, x.valor, x.vencimento, x.dias_atraso, x.link into a from private.fin_msg_alvos(f.modelo_chave) x where x.cobranca_id = f.cobranca_id;
  update public.fin_msgs set texto = trim(private.fin_msg_preencher(p_texto, a.nome, a.valor, a.vencimento, a.dias_atraso, a.link)),
         editada_em = now(), editada_por = coalesce(q.nome, 'equipe')
   where id = p_id and status = 'pendente';
  return found;
end; $$;

create or replace function public.fin_msg_rejeitar(p_ids bigint[], p_motivo text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare q record; n int;
begin
  if not private.pode('financeiro', 'editar') then raise exception 'sem permissão para rejeitar mensagens do financeiro'; end if;
  select id, nome into q from public.membros where auth_user_id = (select auth.uid()) and ativo limit 1;
  update public.fin_msgs set status = 'rejeitada', rejeitada_em = now(), rejeitada_por = coalesce(q.nome, 'equipe'),
         motivo = coalesce(nullif(trim(p_motivo), ''), 'Rejeitada pela equipe')
   where id = any(p_ids) and status = 'pendente';
  get diagnostics n = row_count;
  perform private.fin_msg_acontecimentos();
  return n;
end; $$;

create or replace function public.fin_msg_falha_vista(p_id bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.pode('financeiro', 'editar') then raise exception 'sem permissão'; end if;
  update public.fin_msgs set falha_vista_em = now() where id = p_id and status = 'falhou' and falha_vista_em is null;
  perform private.fin_msg_acontecimentos();
  return found;
end; $$;

-- ---------- 7. Envio (só a função "financeiro-mensagens", com a chave de serviço) ----------
-- Entrega a PRÓXIMA mensagem aprovada para envio, uma por vez, respeitando o intervalo e o limite do dia da fila do
-- WhatsApp (portal_config.whatsapp_disparo). Antes de entregar, reconfere a cobrança e cancela o que não vale mais.
-- Só entrega mensagem com aprovação registrada (status aprovada + aprovada_em + aprovada_por); o gatilho da tabela
-- recusa qualquer outra.
create or replace function public.fin_msg_reservar()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; v_min int; v_lim int; v_hora int := extract(hour from now() at time zone 'America/Bahia');
        v_hoje date := private.fin_hoje(); f record; v_motivo text; v_ult timestamptz; v_n int;
begin
  perform pg_advisory_xact_lock(hashtext('fin_msg_fila'));
  if v_hora < 8 or v_hora >= 20 then return jsonb_build_object('fora_do_horario', true); end if;
  cfg := coalesce((select valor::jsonb from public.portal_config where chave = 'whatsapp_disparo'), '{}'::jsonb);
  v_min := coalesce((cfg->>'intervalo_min_seg')::int, 20);
  v_lim := coalesce((cfg->>'limite_dia')::int, 300);

  -- Envio que ficou travado (função caiu no meio): não reenvia às cegas; marca falha para a equipe conferir.
  for f in update public.fin_msgs set status = 'falhou', motivo = 'Envio interrompido: confira no WhatsApp se chegou antes de mandar de novo'
            where status = 'enviando' and enviando_em < now() - interval '3 minutes' returning id loop
    perform private.fin_msg_registrar(f.id);
  end loop;
  if exists (select 1 from public.fin_msgs where status = 'enviando') then return jsonb_build_object('ocupado', true); end if;

  select max(enviando_em) into v_ult from public.fin_msgs;
  if v_ult is not null and v_ult > now() - make_interval(secs => v_min) then
    return jsonb_build_object('aguarde_seg', ceil(extract(epoch from v_ult + make_interval(secs => v_min) - now())));
  end if;
  select (select count(*) from public.wa_envios where status in ('enviado', 'entregue', 'lido') and enviado_em >= (v_hoje::timestamp at time zone 'America/Bahia'))
       + (select count(*) from public.fin_msgs where status = 'enviada' and enviada_em >= (v_hoje::timestamp at time zone 'America/Bahia'))
    into v_n;
  if v_n >= v_lim then return jsonb_build_object('limite_do_dia', true); end if;

  loop
    select x.id, x.texto, x.telefone, x.membro_id, x.referencia, x.valida_ate, x.aprovada_em, x.aprovada_por, x.aprovada_por_id, x.modelo_chave,
           m.gatilho, m.ativo modelo_ativo, c.id cob, c.status cob_status, c.proximo_vencimento, c.dias_atraso, c.link_enviado_em,
           mb.ativo mb_ativo, mb.whatsapp_sem_disparo, private.fin_telefone(mb.telefone_whatsapp) tel_atual
      into f
      from public.fin_msgs x
      join public.fin_msg_modelos m on m.chave = x.modelo_chave
      left join public.cobrancas c on c.id = x.cobranca_id
      left join public.membros mb on mb.id = x.membro_id
     where x.status = 'aprovada' and x.aprovada_em is not null and coalesce(trim(x.aprovada_por), '') <> ''
     order by x.aprovada_em, x.id
     limit 1 for update of x skip locked;
    if not found then return jsonb_build_object('nada', true); end if;

    v_motivo := case
      when f.valida_ate < v_hoje then 'Não saiu no dia combinado'
      when f.cob is null then 'Cobrança não existe mais'
      when f.cob_status in ('conferir', 'encerrada') then 'Situação mudou: cobrança em ' || f.cob_status
      when not f.modelo_ativo then 'Modelo desligado depois da aprovação'
      when f.mb_ativo is not true then 'Membro inativo'
      when f.whatsapp_sem_disparo then 'Pediu para não receber (SAIR)'
      when f.gatilho in ('antes_vencimento', 'no_vencimento') and (f.proximo_vencimento is distinct from f.referencia or f.dias_atraso > 0)
        then 'Situação mudou: pagamento chegou ou o vencimento mudou'
      when f.gatilho = 'depois_vencimento' and (f.dias_atraso = 0 or f.proximo_vencimento is distinct from f.referencia)
        then 'Situação mudou: o pagamento chegou'
      when f.gatilho = 'link_pagamento' and (f.cob_status <> 'aguardando_envio' or f.link_enviado_em is not null)
        then 'Situação mudou: o link já foi enviado'
      when length(coalesce(f.tel_atual, '')) < 12 then 'Sem WhatsApp no cadastro'
    end;
    if v_motivo is not null then
      update public.fin_msgs set status = 'cancelada', motivo = v_motivo where id = f.id;
      perform private.fin_msg_registrar(f.id);
      continue;
    end if;

    update public.fin_msgs set status = 'enviando', enviando_em = now(), telefone = f.tel_atual where id = f.id;
    return jsonb_build_object('id', f.id, 'telefone', f.tel_atual, 'texto', f.texto, 'membro_id', f.membro_id,
      'aprovada_em', f.aprovada_em, 'aprovada_por', f.aprovada_por, 'aprovada_por_id', f.aprovada_por_id);
  end loop;
end; $$;

-- Resultado do envio (só para a mensagem que está "enviando").
create or replace function public.fin_msg_resultado(p_id bigint, p_ok boolean, p_motivo text default null, p_zapi_id text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare f record;
begin
  select x.*, m.gatilho into f from public.fin_msgs x join public.fin_msg_modelos m on m.chave = x.modelo_chave
   where x.id = p_id and x.status = 'enviando' for update of x;
  if not found then return false; end if;
  update public.fin_msgs set status = case when p_ok then 'enviada' else 'falhou' end,
         enviada_em = case when p_ok then now() end, zapi_id = p_zapi_id,
         motivo = case when p_ok then null else coalesce(nullif(trim(p_motivo), ''), 'falha no envio') end
   where id = p_id;
  -- Link de pagamento enviado: a cobrança passa a "1º pagamento pendente" (mesma coluna que já existia para isso).
  if p_ok and f.gatilho = 'link_pagamento' then
    update public.cobrancas set link_enviado_em = coalesce(link_enviado_em, now()) where id = f.cobranca_id;
    perform private.atualizar_cobranca(f.cobranca_id);
  end if;
  perform private.fin_msg_registrar(p_id);
  return true;
end; $$;

-- Chama a função de envio só quando há aprovada esperando (no horário comercial).
create or replace function private.fin_msg_fila()
returns void language plpgsql security definer set search_path = '' as $$
declare v_hora int := extract(hour from now() at time zone 'America/Bahia');
begin
  if v_hora >= 8 and v_hora < 20 and exists (select 1 from public.fin_msgs where status = 'aprovada') then
    perform private.chamar_funcao('financeiro-mensagens', '{"fila": true}'::jsonb);
  end if;
end; $$;

-- ---------- 8. Permissões das funções ----------
revoke all on function private.fin_msgs_trava(), private.fin_msg_alvos(text), private.fin_msg_acontecimentos(),
  private.fin_msg_registrar(bigint), private.gerar_mensagens_financeiro(text), private.fin_msg_fila()
  from public, anon, authenticated;
revoke all on function public.fin_msg_resumo(), public.fin_msg_alvos(text), public.fin_msg_gerar_agora(),
  public.fin_msg_aprovar(bigint[]), public.fin_msg_editar(bigint, text), public.fin_msg_rejeitar(bigint[], text),
  public.fin_msg_falha_vista(bigint) from public, anon;
grant execute on function public.fin_msg_resumo(), public.fin_msg_alvos(text), public.fin_msg_gerar_agora(),
  public.fin_msg_aprovar(bigint[]), public.fin_msg_editar(bigint, text), public.fin_msg_rejeitar(bigint[], text),
  public.fin_msg_falha_vista(bigint) to authenticated;
-- Envio: só a chave de serviço (função do Supabase). Ninguém logado consegue pedir mensagem para enviar.
revoke all on function public.fin_msg_reservar(), public.fin_msg_resultado(bigint, boolean, text, text) from public, anon, authenticated;
grant execute on function public.fin_msg_reservar(), public.fin_msg_resultado(bigint, boolean, text, text) to service_role;

-- ---------- 9. Rotinas ----------
-- Gera as pendentes todo dia às 6h20 (Bahia), depois do recálculo das cobranças (6h10). Com os modelos desligados, não gera nada.
select cron.schedule('financeiro-mensagens-gerar', '20 9 * * *', $$select private.gerar_mensagens_financeiro()$$);
-- Fila: a cada minuto, só se houver mensagem APROVADA esperando (8h às 20h).
select cron.schedule('financeiro-mensagens-fila', '* * * * *', $$select private.fin_msg_fila()$$);

-- Fase 2 · Etapa 9 (29/11/2026): Programa de Indicação e Cashback, conforme o regulamento oficial.
--   Adesão: 10% da taxa de adesão paga pelo indicado -> crédito que abate a próxima parcela do indicador (acumula).
--   Renovação: 5% de cada mensalidade paga pelo indicado -> crédito só para o próximo ciclo (12x), vence se não renovar.
--   Indicação vale 12 meses a partir do registro. Primeiro registro vale. Portal = canal oficial (aprovado 29/11).
-- Os pagamentos vêm da Greenn (cópia enviada pelo worker assessor-kommo-monitor). Nada vira dinheiro.
-- Endereço do cliente NÃO é guardado. Valores: só o próprio membro (o dele), Financeiro e Diretoria.

-- Regras editáveis (valores de hoje, do regulamento).
insert into public.portal_config (chave, valor) values ('cashback', jsonb_build_object(
  'liberado', false, 'pct_adesao', 10, 'pct_mensalidade', 5, 'validade_meses', 12,
  'adesao_individual', 8000, 'adesao_socios', 8000, 'mensalidade_individual', 1835, 'mensalidade_socios', 3000, 'parcelas', 12
)::text) on conflict (chave) do nothing;

alter table public.indicacoes add column if not exists indicado_membro_id uuid references public.membros(id) on delete set null;
alter table public.indicacoes add column if not exists expira_em timestamptz;
alter table public.indicacoes add column if not exists em_analise text;     -- motivo (ex.: já havia negociação no CRM)
update public.indicacoes set expira_em = criado_em + interval '12 months' where expira_em is null;
create or replace function private.indicacao_validade() returns trigger language plpgsql set search_path = '' as $$
begin if new.expira_em is null then new.expira_em := new.criado_em + interval '12 months'; end if; return new; end; $$;
drop trigger if exists indicacao_validade on public.indicacoes;
create trigger indicacao_validade before insert on public.indicacoes for each row execute function private.indicacao_validade();

-- Pagamentos da Greenn (cópia). tipo: adesao / mensalidade / outro / conferir.
create table if not exists public.pagamentos_greenn (
  id text primary key,                 -- id da venda na Greenn (sale:123)
  status text, valor numeric, liquido numeric, metodo text, parcelas int,
  produto text, oferta text, cliente text, email text, telefone text, cpf text,
  pago_em timestamptz, assinatura_id text,
  membro_id uuid references public.membros(id) on delete set null,
  ligacao text,                        -- como foi ligado ao membro: cpf / email / telefone / manual
  tipo text not null default 'conferir' check (tipo in ('adesao', 'mensalidade', 'outro', 'conferir')),
  tipo_origem text not null default 'auto' check (tipo_origem in ('auto', 'manual')),
  exemplo boolean not null default false,
  recebido_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists pagamentos_greenn_membro_idx on public.pagamentos_greenn (membro_id, pago_em);

-- Créditos gerados (um por pagamento elegível) e usos (abatimentos lançados).
create table if not exists public.cashback_creditos (
  id uuid primary key default gen_random_uuid(),
  indicador_id uuid not null references public.membros(id) on delete cascade,
  indicacao_id uuid references public.indicacoes(id) on delete set null,
  pagamento_id text references public.pagamentos_greenn(id) on delete cascade,
  tipo text not null check (tipo in ('adesao', 'renovacao')),
  base numeric not null, percentual numeric not null, valor numeric not null,
  liberado boolean not null default true,  -- adesão: só libera quando a adesão do indicado estiver paga por inteiro (item 6.2)
  exemplo boolean not null default false,
  criado_em timestamptz not null default now(),
  unique (pagamento_id, tipo)
);
create table if not exists public.cashback_usos (
  id uuid primary key default gen_random_uuid(),
  indicador_id uuid not null references public.membros(id) on delete cascade,
  tipo text not null check (tipo in ('adesao', 'renovacao')),
  valor numeric not null check (valor > 0),
  referencia text not null,            -- ex.: "Parcela de dezembro/2026" ou "Renovação 2027"
  aplicado_por uuid references public.membros(id) on delete set null,
  aplicado_em timestamptz not null default now(),
  exemplo boolean not null default false
);

alter table public.pagamentos_greenn enable row level security;
alter table public.cashback_creditos enable row level security;
alter table public.cashback_usos enable row level security;
grant select, update on public.pagamentos_greenn to authenticated;
grant select, insert, update, delete on public.pagamentos_greenn, public.cashback_creditos, public.cashback_usos to service_role;
grant select on public.cashback_creditos, public.cashback_usos to authenticated;
create policy "pg_ver" on public.pagamentos_greenn for select to authenticated using ((select private.pode('cashback_valores')));
create policy "pg_editar" on public.pagamentos_greenn for update to authenticated using ((select private.pode('cashback_valores', 'editar'))) with check ((select private.pode('cashback_valores', 'editar')));
create policy "cc_ver" on public.cashback_creditos for select to authenticated using ((select private.pode('cashback_valores')) or (not exemplo and indicador_id = (select private.meu_membro_id())));
create policy "cu_ver" on public.cashback_usos for select to authenticated using ((select private.pode('cashback_valores')) or (not exemplo and indicador_id = (select private.meu_membro_id())));

drop trigger if exists registrar_atividade on public.pagamentos_greenn;
create trigger registrar_atividade after update on public.pagamentos_greenn for each row execute function private.registrar_atividade();
drop trigger if exists registrar_atividade on public.cashback_usos;
create trigger registrar_atividade after insert or update or delete on public.cashback_usos for each row execute function private.registrar_atividade();

-- Classificação automática pelo nome da oferta e pelo valor (o que ficar em dúvida vai para a Cíntia).
create or replace function private.classificar_pagamento(p_oferta text, p_produto text, p_valor numeric) returns text
language sql immutable set search_path = '' as $$
  select case
    when coalesce(p_produto, '') !~* 'master' and coalesce(p_oferta, '') !~* 'master' then 'outro'
    when coalesce(p_oferta, '') ~* 'imers' then 'outro'
    when coalesce(p_oferta, '') ~* '(sinal|80 ?%|20 ?%|ades|entrada|comprometimento)' then 'adesao'
    when coalesce(p_oferta, '') ~* '(\m\d{1,2} ?/ ?12\M|parcela|mensal|ciclo)' then 'mensalidade'
    when p_valor in (1835, 3000) then 'mensalidade'
    when p_valor >= 8000 then 'adesao'
    else 'conferir' end;
$$;

-- Liga o pagamento ao membro (CPF, e-mail ou telefone) e gera os créditos quando couber.
create or replace function private.processar_pagamento(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare p record; v_m uuid; v_lig text; i record; cfg jsonb; v_pct numeric; v_tipo text;
begin
  select * into p from public.pagamentos_greenn where id = p_id;
  if not found or p.exemplo then return; end if;
  cfg := (select valor::jsonb from public.portal_config where chave = 'cashback');
  -- 1) Quem pagou?
  if p.membro_id is null then
    if length(coalesce(p.cpf, '')) >= 11 then
      select ct.membro_id into v_m from public.contratos ct, jsonb_array_elements(coalesce(ct.dados->'participantes', '[]'::jsonb)) pa
       where regexp_replace(coalesce(pa->>'documento', ''), '\D', '', 'g') = p.cpf and ct.membro_id is not null limit 1;
      if v_m is not null then v_lig := 'cpf'; end if;
    end if;
    if v_m is null and p.email is not null then
      select id into v_m from public.membros where lower(email) = p.email limit 1;
      if v_m is not null then v_lig := 'email'; end if;
    end if;
    if v_m is null and length(coalesce(p.telefone, '')) >= 10 then
      select id into v_m from public.membros where right(regexp_replace(coalesce(telefone_whatsapp, ''), '\D', '', 'g'), 8) = right(p.telefone, 8) limit 1;
      if v_m is not null then v_lig := 'telefone'; end if;
    end if;
    if v_m is not null then update public.pagamentos_greenn set membro_id = v_m, ligacao = v_lig where id = p_id; p.membro_id := v_m; end if;
  end if;
  if p.membro_id is null or p.status <> 'paid' or p.tipo not in ('adesao', 'mensalidade') then return; end if;
  -- 2) Esse membro veio de uma indicação válida (registrada antes do pagamento e dentro dos 12 meses)?
  select * into i from public.indicacoes x
   where not x.exemplo and x.status <> 'nao_avancou'
     and (x.indicado_membro_id = p.membro_id
          or right(regexp_replace(x.whatsapp, '\D', '', 'g'), 8) = right(regexp_replace(coalesce((select telefone_whatsapp from public.membros where id = p.membro_id), ''), '\D', '', 'g'), 8)
          or (length(coalesce(p.telefone, '')) >= 10 and right(regexp_replace(x.whatsapp, '\D', '', 'g'), 8) = right(p.telefone, 8)))
     and x.criado_em <= coalesce(p.pago_em, now()) and coalesce(p.pago_em, now()) <= x.expira_em
   order by x.criado_em limit 1;
  if not found then return; end if;
  if i.indicado_membro_id is null then update public.indicacoes set indicado_membro_id = p.membro_id, status = 'virou_membro' where id = i.id; end if;
  -- 3) Crédito
  v_tipo := case p.tipo when 'adesao' then 'adesao' else 'renovacao' end;
  v_pct := case v_tipo when 'adesao' then coalesce((cfg->>'pct_adesao')::numeric, 10) else coalesce((cfg->>'pct_mensalidade')::numeric, 5) end;
  insert into public.cashback_creditos (indicador_id, indicacao_id, pagamento_id, tipo, base, percentual, valor)
  values (i.membro_id, i.id, p.id, v_tipo, p.valor, v_pct, round(p.valor * v_pct / 100, 2))
  on conflict (pagamento_id, tipo) do nothing;
  -- Adesão paga por inteiro? (soma das parcelas de adesão do indicado >= taxa de adesão do regulamento)
  if v_tipo = 'adesao' then
    update public.cashback_creditos c set liberado = (
      (select coalesce(sum(base), 0) from public.cashback_creditos where indicacao_id = i.id and tipo = 'adesao')
        >= coalesce((cfg->>'adesao_individual')::numeric, 8000))
     where c.indicacao_id = i.id and c.tipo = 'adesao';
  end if;
end; $$;

create or replace function private.pagamento_mudou() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.tipo_origem = 'auto' then
    new.tipo := private.classificar_pagamento(new.oferta, new.produto, new.valor);
  end if;
  new.atualizado_em := now();
  return new;
end; $$;
drop trigger if exists pagamento_classificar on public.pagamentos_greenn;
create trigger pagamento_classificar before insert or update on public.pagamentos_greenn for each row execute function private.pagamento_mudou();
create or replace function private.pagamento_depois() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Se a Cíntia mudar o tipo de um pagamento, os créditos daquele pagamento são refeitos.
  if tg_op = 'UPDATE' and (old.tipo is distinct from new.tipo or old.membro_id is distinct from new.membro_id) then
    delete from public.cashback_creditos where pagamento_id = new.id and not exemplo;
  end if;
  perform private.processar_pagamento(new.id);
  return null;
end; $$;
drop trigger if exists pagamento_depois on public.pagamentos_greenn;
create trigger pagamento_depois after insert or update of status, tipo, membro_id on public.pagamentos_greenn for each row execute function private.pagamento_depois();

-- Entrada dos pagamentos (chamada pela função greenn-pagamentos com a chave de serviço).
create or replace function public.receber_pagamento_greenn(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.pagamentos_greenn (id, status, valor, liquido, metodo, parcelas, produto, oferta, cliente, email, telefone, cpf, pago_em, assinatura_id)
  values (p->>'id', p->>'status', nullif(p->>'valor', '')::numeric, nullif(p->>'liquido', '')::numeric, p->>'metodo', nullif(p->>'parcelas', '')::int,
          p->>'produto', p->>'oferta', p->>'cliente', lower(nullif(trim(p->>'email'), '')),
          nullif(regexp_replace(coalesce(p->>'telefone', ''), '\D', '', 'g'), ''), nullif(regexp_replace(coalesce(p->>'cpf', ''), '\D', '', 'g'), ''),
          nullif(p->>'pago_em', '')::timestamptz, p->>'assinatura_id')
  on conflict (id) do update set status = excluded.status, valor = coalesce(excluded.valor, pagamentos_greenn.valor),
    liquido = coalesce(excluded.liquido, pagamentos_greenn.liquido), pago_em = coalesce(excluded.pago_em, pagamentos_greenn.pago_em);
  -- Pagamentos antigos que ainda não tinham membro (o cadastro pode ter chegado depois): tenta de novo.
  perform private.processar_pagamento(x.id) from public.pagamentos_greenn x
   where x.membro_id is null and x.status = 'paid' and not x.exemplo and x.id <> p->>'id' and x.recebido_em > now() - interval '13 months';
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.receber_pagamento_greenn(jsonb) from anon, authenticated, public;
grant execute on function public.receber_pagamento_greenn(jsonb) to service_role;

-- Saldo do membro (o dele) — adesão disponível e renovação acumulada.
create or replace function public.meu_cashback() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select private.meu_membro_id() id)
  select jsonb_build_object(
    'liberado', coalesce((select (valor::jsonb->>'liberado')::boolean from public.portal_config where chave = 'cashback'), false),
    'adesao_gerado', coalesce((select sum(valor) from public.cashback_creditos, me where indicador_id = me.id and tipo = 'adesao' and liberado and not exemplo), 0),
    'adesao_aguardando', coalesce((select sum(valor) from public.cashback_creditos, me where indicador_id = me.id and tipo = 'adesao' and not liberado and not exemplo), 0),
    'adesao_usado', coalesce((select sum(valor) from public.cashback_usos, me where indicador_id = me.id and tipo = 'adesao' and not exemplo), 0),
    'renovacao_gerado', coalesce((select sum(valor) from public.cashback_creditos, me where indicador_id = me.id and tipo = 'renovacao' and not exemplo), 0),
    'renovacao_usado', coalesce((select sum(valor) from public.cashback_usos, me where indicador_id = me.id and tipo = 'renovacao' and not exemplo), 0),
    'historico', coalesce((select jsonb_agg(jsonb_build_object('quando', c.criado_em, 'tipo', c.tipo, 'valor', c.valor, 'indicado', split_part(i.nome, ' ', 1)) order by c.criado_em desc)
                   from public.cashback_creditos c left join public.indicacoes i on i.id = c.indicacao_id, me where c.indicador_id = me.id and not c.exemplo), '[]'::jsonb)
  ) where private.membro_ativo();
$$;
revoke execute on function public.meu_cashback() from anon, public;
grant execute on function public.meu_cashback() to authenticated;

-- Visão do Financeiro: saldo por indicador.
create or replace function public.cashback_saldos() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.adesao_disponivel desc, x.nome), '[]'::jsonb) from (
    select m.id, m.nome, m.foto_url,
      coalesce((select sum(valor) from public.cashback_creditos where indicador_id = m.id and tipo = 'adesao' and liberado), 0)
        - coalesce((select sum(valor) from public.cashback_usos where indicador_id = m.id and tipo = 'adesao'), 0) as adesao_disponivel,
      coalesce((select sum(valor) from public.cashback_creditos where indicador_id = m.id and tipo = 'renovacao'), 0)
        - coalesce((select sum(valor) from public.cashback_usos where indicador_id = m.id and tipo = 'renovacao'), 0) as renovacao_acumulado,
      bool_or(c.exemplo) as exemplo
    from public.membros m join public.cashback_creditos c on c.indicador_id = m.id
    group by m.id, m.nome, m.foto_url
  ) x where private.pode('cashback_valores');
$$;
revoke execute on function public.cashback_saldos() from anon, public;
grant execute on function public.cashback_saldos() to authenticated;

-- Lançar abatimento (Financeiro/Diretoria). Não deixa usar mais do que o saldo.
create or replace function public.lancar_abatimento(p_membro uuid, p_tipo text, p_valor numeric, p_referencia text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_saldo numeric;
begin
  if not private.pode('cashback_valores', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  if p_tipo not in ('adesao', 'renovacao') or coalesce(p_valor, 0) <= 0 or length(trim(coalesce(p_referencia, ''))) < 3 then
    return jsonb_build_object('erro', 'Confira o tipo, o valor e a referência (ex.: Parcela de dezembro/2026).');
  end if;
  v_saldo := coalesce((select sum(valor) from public.cashback_creditos where indicador_id = p_membro and tipo = p_tipo and liberado and not exemplo), 0)
           - coalesce((select sum(valor) from public.cashback_usos where indicador_id = p_membro and tipo = p_tipo and not exemplo), 0);
  if p_valor > v_saldo + 0.001 then return jsonb_build_object('erro', 'Valor maior que o saldo disponível (R$ ' || to_char(v_saldo, 'FM999G990D00') || ').'); end if;
  insert into public.cashback_usos (indicador_id, tipo, valor, referencia, aplicado_por) values (p_membro, p_tipo, round(p_valor, 2), trim(p_referencia), private.meu_membro_id());
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.lancar_abatimento(uuid, text, numeric, text) from anon, public;
grant execute on function public.lancar_abatimento(uuid, text, numeric, text) to authenticated;

-- Ligar à mão um pagamento a um membro (quando o portal não achou sozinho).
create or replace function public.ligar_pagamento(p_id text, p_membro uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.pode('cashback_valores', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  update public.pagamentos_greenn set membro_id = p_membro, ligacao = 'manual' where id = p_id;
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.ligar_pagamento(text, uuid) from anon, public;
grant execute on function public.ligar_pagamento(text, uuid) to authenticated;

-- Dados-modelo (só a equipe vê; nunca entram em saldo real nem em abatimento).
do $$
declare v_m uuid;
begin
  if exists (select 1 from public.cashback_creditos) then return; end if;
  select id into v_m from public.membros where ativo and not coalesce(equipe, false) order by nome limit 1;
  if v_m is null then return; end if;
  insert into public.pagamentos_greenn (id, status, valor, produto, oferta, cliente, pago_em, tipo, tipo_origem, exemplo) values
    ('exemplo:1', 'paid', 8000, 'ECOSSISTEMA MASTER BUSINESS', 'Exemplo · Adesão', 'Exemplo · Rui Lima', now() - interval '20 days', 'adesao', 'manual', true),
    ('exemplo:2', 'paid', 1835, 'ECOSSISTEMA MASTER BUSINESS', 'Exemplo · 1/12', 'Exemplo · Rui Lima', now() - interval '15 days', 'mensalidade', 'manual', true);
  insert into public.cashback_creditos (indicador_id, pagamento_id, tipo, base, percentual, valor, exemplo) values
    (v_m, 'exemplo:1', 'adesao', 8000, 10, 800, true),
    (v_m, 'exemplo:2', 'renovacao', 1835, 5, 91.75, true);
end $$;

-- Auditoria 29/11: quem não fez login não precisa consultar permissões.
revoke execute on function public.minhas_permissoes() from anon;

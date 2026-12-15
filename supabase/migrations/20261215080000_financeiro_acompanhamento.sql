-- Financeiro: acompanhamento das parcelas (alinhado com Rodrigo em 15/12/2026). O portal NÃO cria cobrança: a Greenn e o
-- banco cobram. Aqui fica o combinado de cada membro (parcelas com data e valor), o que foi pago (Greenn automático +
-- marcação manual de PIX/boleto/permuta) e a visão do mês: a receber, recebido, falta, em atraso.
-- Os pagamentos baixam as parcelas na ordem do vencimento (o mais antigo primeiro), inclusive pagamento parcial.

alter table public.cobrancas add column if not exists plano_conferido_em timestamptz;
alter table public.cobrancas add column if not exists plano_conferido_por uuid references public.membros(id) on delete set null;
alter table public.cobrancas add column if not exists encerrada_em timestamptz;
alter table public.cobrancas add column if not exists obs text;

create table if not exists public.cobranca_parcelas (
  id uuid primary key default gen_random_uuid(),
  cobranca_id uuid not null references public.cobrancas(id) on delete cascade,
  numero int not null,
  tipo text not null check (tipo in ('adesao', 'mensalidade')),
  vencimento date not null,
  valor numeric(10,2) not null check (valor >= 0),
  obs text
);
create index if not exists cobranca_parcelas_idx on public.cobranca_parcelas (cobranca_id, vencimento);

create table if not exists public.cobranca_recebimentos (
  id uuid primary key default gen_random_uuid(),
  cobranca_id uuid not null references public.cobrancas(id) on delete cascade,
  data date not null,
  valor numeric(10,2) not null check (valor > 0),
  forma text not null check (forma in ('pix', 'boleto', 'transferencia', 'cartao', 'permuta', 'outro')),
  obs text,
  registrado_por uuid references public.membros(id) on delete set null,
  registrado_em timestamptz not null default now()
);
create index if not exists cobranca_recebimentos_idx on public.cobranca_recebimentos (cobranca_id, data);

alter table public.cobranca_parcelas enable row level security;
alter table public.cobranca_recebimentos enable row level security;
create policy cp_ver on public.cobranca_parcelas for select to authenticated using ((select private.pode('financeiro')));
create policy cr_ver on public.cobranca_recebimentos for select to authenticated using ((select private.pode('financeiro')));
grant select on public.cobranca_parcelas, public.cobranca_recebimentos to authenticated;
drop trigger if exists registrar_atividade on public.cobranca_recebimentos;
create trigger registrar_atividade after insert or update or delete on public.cobranca_recebimentos for each row execute function private.registrar_atividade();

-- Pagamentos de uma cobrança: Greenn (mesmos filtros da situação atual) + marcados à mão.
create or replace function private.cobranca_pagamentos(p_cobranca uuid) returns table (data date, valor numeric, forma text, ref text, manual boolean)
language sql stable security definer set search_path = '' as $$
  with c as (select * from public.cobrancas where id = p_cobranca),
  ini as (select coalesce((select min(vencimento) from public.cobranca_parcelas where cobranca_id = p_cobranca),
                          (select vigencia_inicio from public.contratos k, c where k.id = c.contrato_id), (select primeiro_vencimento from c)) d)
  select (v.pago_em at time zone 'America/Bahia')::date, v.total::numeric, 'greenn · ' || lower(coalesce(v.metodo, '')), 'venda:' || v.id, false
    from public.greenn_vendas v left join public.greenn_ofertas o on o.id = v.offer_id, c, ini
   where v.membro_id = c.membro_id and v.status in ('paid', 'paid_externally') and v.reembolsado_em is null
     and v.produto ilike '%master business%' and coalesce(o.nome, '') !~* '(hospedagem|patroc|business day|imers|ingresso)'
     and v.pago_em >= coalesce(ini.d, '2000-01-01')::timestamptz - interval '45 days'
  union all
  select (p.pago_em at time zone 'America/Bahia')::date, p.valor::numeric, 'greenn', 'pag:' || p.id, false
    from public.pagamentos_greenn p, c, ini
   where p.membro_id = c.membro_id and p.status = 'paid' and not p.exemplo and p.tipo in ('adesao', 'mensalidade', 'conferir')
     and p.pago_em >= coalesce(ini.d, '2000-01-01')::timestamptz - interval '45 days'
     and not exists (select 1 from public.greenn_vendas g where 'sale:' || g.id = p.id)
  union all
  select r.data, r.valor, r.forma, 'rec:' || r.id, true from public.cobranca_recebimentos r where r.cobranca_id = p_cobranca;
$$;

-- Visão completa: cada cobrança com parcelas (paga / parcial / vencida / a vencer), pagamentos e situação; e o resumo do mês.
create or replace function public.financeiro_acompanhamento(p_mes date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_mes date := date_trunc('month', coalesce(p_mes, (now() at time zone 'America/Bahia')::date))::date;
  v_hoje date := (now() at time zone 'America/Bahia')::date; cfg jsonb; v_lim int; v_lemb int; r jsonb;
begin
  if not private.pode('financeiro') then raise exception 'sem permissão'; end if;
  cfg := coalesce((select valor::jsonb from public.portal_config where chave = 'cobranca'), '{}'::jsonb);
  v_lim := coalesce((cfg->>'dias_inadimplente')::int, 15); v_lemb := coalesce((cfg->>'lembrete_dias_antes')::int, 3);
  with pg as (
    select c.id cid, x.* from public.cobrancas c, lateral private.cobranca_pagamentos(c.id) x
  ), pgcum as (
    select cid, data, sum(valor) over (partition by cid order by data, ref rows unbounded preceding) acum from pg
  ), tot as (select cid, sum(valor) total from pg group by cid),
  par as (
    select p.*, sum(p.valor) over (partition by p.cobranca_id order by p.vencimento, p.numero rows unbounded preceding) need,
           coalesce(t.total, 0) pago_total
      from public.cobranca_parcelas p left join tot t on t.cid = p.cobranca_id
  ), par2 as (
    select par.*, greatest(0, least(valor, pago_total - (need - valor))) alocado,
           (select min(k.data) from pgcum k where k.cid = par.cobranca_id and k.acum >= par.need - 0.01) pago_em
      from par
  ), par3 as (
    select par2.*, case when alocado >= valor - 0.01 then 'paga' when vencimento < v_hoje then (case when alocado > 0 then 'parcial' else 'vencida' end)
                        else (case when alocado > 0 then 'parcial' else 'a_vencer' end) end st
      from par2
  ), cob as (
    select c.id, c.membro_id, m.nome, m.empresa, c.tipo, c.origem, c.contrato_id, c.plano, c.plano_conferido_em, c.encerrada_em, c.obs,
      (select count(*) from par3 where cobranca_id = c.id) n_par,
      (select min(vencimento) from par3 where cobranca_id = c.id and st <> 'paga') prox,
      (select min(vencimento) from par3 where cobranca_id = c.id and st <> 'paga' and vencimento < v_hoje) venc_aberta,
      coalesce((select sum(valor) from par3 where cobranca_id = c.id), 0) total_plano,
      coalesce((select total from tot where cid = c.id), 0) pago,
      coalesce((select sum(valor - alocado) from par3 where cobranca_id = c.id and vencimento < v_hoje), 0) em_atraso
    from public.cobrancas c join public.membros m on m.id = c.membro_id
  ), cob2 as (
    select cob.*, case when venc_aberta is null then 0 else v_hoje - venc_aberta end dias,
      case when encerrada_em is not null then 'encerrada'
           when n_par = 0 then 'sem_plano'
           when prox is null then 'quitado'
           when venc_aberta is not null and plano_conferido_em is null then 'conferir'
           when venc_aberta is not null and v_hoje - venc_aberta >= v_lim then 'inadimplente'
           when venc_aberta is not null then 'vencido'
           when prox - v_hoje <= v_lemb then 'a_vencer'
           else 'em_dia' end situacao
    from cob
  )
  select jsonb_build_object(
    'mes', v_mes, 'hoje', v_hoje, 'dias_inadimplente', v_lim,
    'resumo', jsonb_build_object(
      'a_receber', coalesce((select sum(p.valor) from par3 p join cob2 c on c.id = p.cobranca_id where c.encerrada_em is null and p.vencimento >= v_mes and p.vencimento < (v_mes + interval '1 month')::date), 0),
      'recebido', coalesce((select sum(p.alocado) from par3 p join cob2 c on c.id = p.cobranca_id where c.encerrada_em is null and p.vencimento >= v_mes and p.vencimento < (v_mes + interval '1 month')::date), 0),
      'em_atraso', coalesce((select sum(c.em_atraso) from cob2 c where c.encerrada_em is null and c.plano_conferido_em is not null), 0),
      'em_atraso_conferir', coalesce((select sum(c.em_atraso) from cob2 c where c.encerrada_em is null and c.plano_conferido_em is null), 0),
      'previsao', (select coalesce(jsonb_agg(jsonb_build_object('mes', mm, 'valor', vv) order by mm), '[]'::jsonb) from (
          select date_trunc('month', p.vencimento)::date mm, sum(p.valor - p.alocado) vv from par3 p join cob2 c on c.id = p.cobranca_id
           where c.encerrada_em is null and p.vencimento >= (v_mes + interval '1 month')::date and p.vencimento < (v_mes + interval '4 months')::date
           group by 1) z)),
    'cobrancas', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'membro_id', c.membro_id, 'nome', c.nome, 'empresa', c.empresa, 'tipo', c.tipo, 'origem', c.origem, 'contrato_id', c.contrato_id,
        'plano', c.plano, 'plano_conferido_em', c.plano_conferido_em, 'encerrada_em', c.encerrada_em, 'obs', c.obs,
        'situacao', c.situacao, 'dias_atraso', c.dias, 'proximo', c.prox, 'total_plano', c.total_plano, 'pago', c.pago, 'em_atraso', c.em_atraso,
        'mes_valor', coalesce((select sum(p.valor) from par3 p where p.cobranca_id = c.id and p.vencimento >= v_mes and p.vencimento < (v_mes + interval '1 month')::date), 0),
        'mes_pago', coalesce((select sum(p.alocado) from par3 p where p.cobranca_id = c.id and p.vencimento >= v_mes and p.vencimento < (v_mes + interval '1 month')::date), 0),
        'parcelas', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'tipo', p.tipo, 'vencimento', p.vencimento, 'valor', p.valor,
                        'alocado', round(p.alocado, 2), 'status', p.st, 'pago_em', case when p.st = 'paga' then p.pago_em end, 'obs', p.obs) order by p.vencimento, p.numero), '[]'::jsonb)
                     from par3 p where p.cobranca_id = c.id),
        'pagamentos', (select coalesce(jsonb_agg(jsonb_build_object('data', g.data, 'valor', g.valor, 'forma', g.forma, 'ref', g.ref, 'manual', g.manual) order by g.data desc), '[]'::jsonb)
                       from pg g where g.cid = c.id)
      ) order by c.nome), '[]'::jsonb) from cob2 c)
  ) into r;
  return r;
end; $$;
revoke execute on function public.financeiro_acompanhamento(date) from anon, public;
grant execute on function public.financeiro_acompanhamento(date) to authenticated;

-- Salvar o combinado: troca TODAS as parcelas da cobrança pelas enviadas (lista de {tipo, vencimento, valor, obs}).
-- Os pagamentos não são tocados: eles se redistribuem sozinhos pelas parcelas novas.
create or replace function public.financeiro_salvar_plano(p_cobranca uuid, p_parcelas jsonb, p_conferido boolean default true, p_obs text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q jsonb; n int := 0;
begin
  if not private.pode('financeiro', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  if not exists (select 1 from public.cobrancas where id = p_cobranca) then return jsonb_build_object('erro', 'Cobrança não encontrada.'); end if;
  if jsonb_typeof(p_parcelas) <> 'array' or jsonb_array_length(p_parcelas) = 0 or jsonb_array_length(p_parcelas) > 60 then
    return jsonb_build_object('erro', 'Informe de 1 a 60 parcelas.'); end if;
  for q in select * from jsonb_array_elements(p_parcelas) loop
    if (q->>'tipo') not in ('adesao', 'mensalidade') or (q->>'vencimento') is null or coalesce((q->>'valor')::numeric, -1) < 0 then
      return jsonb_build_object('erro', 'Parcela inválida: confira tipo, data e valor.'); end if;
  end loop;
  delete from public.cobranca_parcelas where cobranca_id = p_cobranca;
  for q in select * from jsonb_array_elements(p_parcelas) order by (value->>'vencimento')::date loop
    n := n + 1;
    insert into public.cobranca_parcelas (cobranca_id, numero, tipo, vencimento, valor, obs)
    values (p_cobranca, n, q->>'tipo', (q->>'vencimento')::date, round((q->>'valor')::numeric, 2), nullif(left(trim(coalesce(q->>'obs', '')), 200), ''));
  end loop;
  update public.cobrancas set plano_conferido_em = case when p_conferido then now() else null end,
         plano_conferido_por = case when p_conferido then private.meu_membro_id() else null end,
         obs = coalesce(nullif(trim(p_obs), ''), obs), atualizado_em = now()
   where id = p_cobranca;
  return jsonb_build_object('ok', true, 'parcelas', n);
end; $$;

-- Marcar recebido (PIX, boleto direto no banco, permuta...) e desfazer.
create or replace function public.financeiro_receber(p_cobranca uuid, p_data date, p_valor numeric, p_forma text, p_obs text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.pode('financeiro', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  if p_valor is null or p_valor <= 0 or p_valor > 500000 then return jsonb_build_object('erro', 'Valor inválido.'); end if;
  if p_data is null or p_data > (now() at time zone 'America/Bahia')::date + 1 then return jsonb_build_object('erro', 'Data inválida.'); end if;
  insert into public.cobranca_recebimentos (cobranca_id, data, valor, forma, obs, registrado_por)
  values (p_cobranca, p_data, round(p_valor, 2), p_forma, nullif(left(trim(coalesce(p_obs, '')), 200), ''), private.meu_membro_id());
  return jsonb_build_object('ok', true);
end; $$;
create or replace function public.financeiro_desfazer_recebimento(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.pode('financeiro', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  delete from public.cobranca_recebimentos where id = p_id;
  return jsonb_build_object('ok', true);
end; $$;

-- Acompanhamento de quem não tem contrato no portal (contratos antigos, boleto/PIX) e encerrar/reabrir.
create or replace function public.financeiro_adicionar(p_membro uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not private.pode('financeiro', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  select id into v from public.cobrancas where membro_id = p_membro and encerrada_em is null limit 1;
  if v is not null then return jsonb_build_object('ok', true, 'id', v, 'existia', true); end if;
  insert into public.cobrancas (membro_id, tipo, origem, status) values (p_membro, 'mensalidade', 'existente', 'conferir') returning id into v;
  return jsonb_build_object('ok', true, 'id', v);
end; $$;
create or replace function public.financeiro_encerrar(p_cobranca uuid, p_encerrar boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.pode('financeiro', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  update public.cobrancas set encerrada_em = case when p_encerrar then now() else null end, atualizado_em = now() where id = p_cobranca;
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.financeiro_salvar_plano(uuid, jsonb, boolean, text), public.financeiro_receber(uuid, date, numeric, text, text),
  public.financeiro_desfazer_recebimento(uuid), public.financeiro_adicionar(uuid), public.financeiro_encerrar(uuid, boolean) from anon, public;
grant execute on function public.financeiro_salvar_plano(uuid, jsonb, boolean, text), public.financeiro_receber(uuid, date, numeric, text, text),
  public.financeiro_desfazer_recebimento(uuid), public.financeiro_adicionar(uuid), public.financeiro_encerrar(uuid, boolean) to authenticated;

-- Primeiro rascunho do calendário das cobranças que já existem, a partir do plano lido do contrato (fica "a conferir").
do $$
declare c record; v_ini date; v_ades numeric; v_ap int; v_mens numeric; v_n int; v_dia int; d date; i int; k int := 0;
begin
  for c in select cb.*, ct.vigencia_inicio from public.cobrancas cb left join public.contratos ct on ct.id = cb.contrato_id
            where not exists (select 1 from public.cobranca_parcelas p where p.cobranca_id = cb.id) and cb.plano is not null loop
    v_ini := coalesce(c.vigencia_inicio, c.primeiro_vencimento); if v_ini is null then continue; end if;
    v_ades := coalesce((c.plano->>'valor_adesao')::numeric, 0); v_ap := greatest(1, coalesce(nullif((c.plano->>'adesao_parcelas')::numeric, 0), 1)::int);
    v_mens := coalesce((c.plano->>'valor_mensalidade')::numeric, 0); v_n := coalesce(nullif((c.plano->>'numero_mensalidades')::numeric, 0), 12)::int;
    v_dia := coalesce(nullif((c.plano->>'dia_vencimento')::numeric, 0), extract(day from v_ini))::int;
    k := 0;
    if v_mens = 0 and coalesce((c.plano->>'valor_total')::numeric, 0) > 0 then
      insert into public.cobranca_parcelas (cobranca_id, numero, tipo, vencimento, valor, obs) values (c.id, 1, 'adesao', v_ini, (c.plano->>'valor_total')::numeric, 'Pagamento único (lido do contrato)');
      continue;
    end if;
    for i in 1..(case when v_ades > 0 then v_ap else 0 end) loop
      k := k + 1;
      insert into public.cobranca_parcelas (cobranca_id, numero, tipo, vencimento, valor) values (c.id, k, 'adesao', (v_ini + make_interval(months => i - 1))::date, round(v_ades / v_ap, 2));
    end loop;
    for i in 1..(case when v_mens > 0 then v_n else 0 end) loop
      k := k + 1;
      d := (date_trunc('month', v_ini) + make_interval(months => i - 1 + case when v_ades > 0 then 1 else 0 end))::date;
      d := least(d + (v_dia - 1), (date_trunc('month', d) + interval '1 month - 1 day')::date);
      insert into public.cobranca_parcelas (cobranca_id, numero, tipo, vencimento, valor) values (c.id, k, 'mensalidade', d, v_mens);
    end loop;
  end loop;
end $$;
update public.cobrancas set encerrada_em = coalesce(encerrada_em, now()) where status = 'encerrada';

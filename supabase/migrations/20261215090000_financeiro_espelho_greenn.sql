-- Financeiro só de visualização (Rodrigo, 15/12/2026): o que a Greenn traz aparece direto, sem etapa de aprovação.
-- 1) Venda é do Master Business pelo produto OU pelo nome da oferta ("ECOSSISTEMA MASTER BUSINESS - Fulano").
-- 2) Todo membro com pagamento do Master Business na Greenn ganha acompanhamento sozinho (origem 'greenn'), com as
--    parcelas montadas a partir das ofertas dele: assinatura (oferta com N cobranças) vira N mensalidades a partir do
--    1º pagamento; oferta avulsa vira uma parcela no dia em que foi paga. Remontado a cada sincronização, a não ser que
--    a equipe tenha ajustado o combinado à mão.
-- 3) Sem "a conferir": atraso e situação saem direto dos dados.

alter table public.cobrancas drop constraint if exists cobrancas_origem_check;
alter table public.cobrancas add constraint cobrancas_origem_check check (origem in ('novo', 'existente', 'greenn'));

create or replace function private.venda_master_business(p_produto text, p_oferta text) returns boolean
language sql immutable set search_path = '' as $$
  select (coalesce(p_produto, '') ilike '%master business%' or coalesce(p_oferta, '') ilike '%master business%')
     and coalesce(p_oferta, '') !~* '(hospedagem|patroc|business day|imers|ingresso|simula)';
$$;

create or replace function private.cobranca_pagamentos(p_cobranca uuid) returns table (data date, valor numeric, forma text, ref text, manual boolean)
language sql stable security definer set search_path = '' as $$
  with c as (select * from public.cobrancas where id = p_cobranca),
  ini as (select coalesce((select min(vencimento) from public.cobranca_parcelas where cobranca_id = p_cobranca),
                          (select vigencia_inicio from public.contratos k, c where k.id = c.contrato_id), (select primeiro_vencimento from c)) d)
  select (v.pago_em at time zone 'America/Bahia')::date, v.total::numeric, 'greenn · ' || lower(coalesce(v.metodo, '')), 'venda:' || v.id, false
    from public.greenn_vendas v left join public.greenn_ofertas o on o.id = v.offer_id, c, ini
   where v.membro_id = c.membro_id and v.status in ('paid', 'paid_externally') and v.reembolsado_em is null and v.total > 0
     and private.venda_master_business(v.produto, o.nome)
     and (c.origem = 'greenn' or v.pago_em >= coalesce(ini.d, '2000-01-01')::timestamptz - interval '45 days')
  union all
  select (p.pago_em at time zone 'America/Bahia')::date, p.valor::numeric, 'greenn', 'pag:' || p.id, false
    from public.pagamentos_greenn p, c, ini
   where p.membro_id = c.membro_id and p.status = 'paid' and not p.exemplo and p.tipo in ('adesao', 'mensalidade', 'conferir')
     and p.pago_em >= coalesce(ini.d, '2000-01-01')::timestamptz - interval '45 days'
     and not exists (select 1 from public.greenn_vendas g where 'sale:' || g.id = p.id)
  union all
  select r.data, r.valor, r.forma, 'rec:' || r.id, true from public.cobranca_recebimentos r where r.cobranca_id = p_cobranca;
$$;

-- Espelho: cria/atualiza o acompanhamento de quem paga o Master Business pela Greenn.
create or replace function private.financeiro_espelhar() returns integer
language plpgsql security definer set search_path = '' as $$
declare rm record; rc record; ro record; rv record; k int; n int := 0; i int;
begin
  for rm in select distinct v.membro_id from public.greenn_vendas v left join public.greenn_ofertas o on o.id = v.offer_id
            where v.membro_id is not null and v.status in ('paid', 'paid_externally') and v.reembolsado_em is null and v.total > 0
              and v.pago_em > now() - interval '400 days' and private.venda_master_business(v.produto, o.nome)
              and not exists (select 1 from public.cobrancas x where x.membro_id = v.membro_id and x.encerrada_em is null) loop
    insert into public.cobrancas (membro_id, tipo, origem, status) values (rm.membro_id, 'mensalidade', 'greenn', 'em_dia');
    n := n + 1;
  end loop;
  for rc in select * from public.cobrancas where origem = 'greenn' and plano_conferido_em is null and encerrada_em is null loop
    delete from public.cobranca_parcelas where cobranca_id = rc.id;
    k := 0;
    for ro in select o.id, o.nome, o.valor, coalesce(o.cobrancas, 1) cobrancas,
                    min((v.pago_em at time zone 'America/Bahia')::date) primeiro
               from public.greenn_vendas v join public.greenn_ofertas o on o.id = v.offer_id
              where v.membro_id = rc.membro_id and v.status in ('paid', 'paid_externally') and v.reembolsado_em is null and v.total > 0
                and v.pago_em > now() - interval '400 days' and private.venda_master_business(v.produto, o.nome)
              group by o.id, o.nome, o.valor, o.cobrancas order by min(v.pago_em) loop
      if ro.cobrancas > 1 then
        for i in 0..(ro.cobrancas - 1) loop
          k := k + 1;
          insert into public.cobranca_parcelas (cobranca_id, numero, tipo, vencimento, valor, obs)
          values (rc.id, k, 'mensalidade', (ro.primeiro + make_interval(months => i))::date, ro.valor, 'Greenn: ' || left(ro.nome, 80) || ' (' || (i + 1) || '/' || ro.cobrancas || ')');
        end loop;
      else
        for rv in select (x.pago_em at time zone 'America/Bahia')::date dia, x.total from public.greenn_vendas x
                  where x.membro_id = rc.membro_id and x.offer_id = ro.id and x.status in ('paid', 'paid_externally') and x.reembolsado_em is null and x.total > 0
                  order by x.pago_em loop
          k := k + 1;
          insert into public.cobranca_parcelas (cobranca_id, numero, tipo, vencimento, valor, obs)
          values (rc.id, k, case when ro.nome ~* 'ades|sinal' or rv.total >= 3500 then 'adesao' else 'mensalidade' end, rv.dia, rv.total, 'Greenn: ' || left(ro.nome, 80));
        end loop;
      end if;
    end loop;
    -- Vendas pagas sem oferta conhecida: viram parcela paga no dia.
    for rv in select (x.pago_em at time zone 'America/Bahia')::date dia, x.total from public.greenn_vendas x left join public.greenn_ofertas oo on oo.id = x.offer_id
              where x.membro_id = rc.membro_id and oo.id is null and x.produto ilike '%master business%' and x.status in ('paid', 'paid_externally')
                and x.reembolsado_em is null and x.total > 0 and x.pago_em > now() - interval '400 days' loop
      k := k + 1;
      insert into public.cobranca_parcelas (cobranca_id, numero, tipo, vencimento, valor, obs) values (rc.id, k, 'mensalidade', rv.dia, rv.total, 'Greenn');
    end loop;
  end loop;
  return n;
end; $$;

-- Visão sem etapa de aprovação; recebido = o que entrou no mês.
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
      'recebido', coalesce((select sum(g.valor) from pg g join cob2 c on c.id = g.cid where c.encerrada_em is null and g.data >= v_mes and g.data < (v_mes + interval '1 month')::date), 0),
      'em_atraso', coalesce((select sum(c.em_atraso) from cob2 c where c.encerrada_em is null), 0),
      'em_atraso_conferir', 0,
      'membros', (select count(*) from cob2 c where c.encerrada_em is null),
      'ultima_sincronizacao', (select max(momento) from public.greenn_sincronizacao where acao = 'sincronizar'),
      'previsao', (select coalesce(jsonb_agg(jsonb_build_object('mes', mm, 'valor', vv) order by mm), '[]'::jsonb) from (
          select date_trunc('month', p.vencimento)::date mm, sum(p.valor - p.alocado) vv from par3 p join cob2 c on c.id = p.cobranca_id
           where c.encerrada_em is null and p.vencimento >= (v_mes + interval '1 month')::date and p.vencimento < (v_mes + interval '4 months')::date
           group by 1) z)),
    'cobrancas', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'membro_id', c.membro_id, 'nome', c.nome, 'empresa', c.empresa, 'tipo', c.tipo, 'origem', c.origem, 'contrato_id', c.contrato_id,
        'plano', c.plano, 'plano_conferido_em', c.plano_conferido_em, 'encerrada_em', c.encerrada_em, 'obs', c.obs,
        'situacao', c.situacao, 'dias_atraso', c.dias, 'proximo', c.prox, 'total_plano', c.total_plano, 'pago', c.pago, 'em_atraso', c.em_atraso,
        'mes_valor', coalesce((select sum(p.valor) from par3 p where p.cobranca_id = c.id and p.vencimento >= v_mes and p.vencimento < (v_mes + interval '1 month')::date), 0),
        'mes_pago', coalesce((select sum(g.valor) from pg g where g.cid = c.id and g.data >= v_mes and g.data < (v_mes + interval '1 month')::date), 0),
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

select private.financeiro_espelhar();

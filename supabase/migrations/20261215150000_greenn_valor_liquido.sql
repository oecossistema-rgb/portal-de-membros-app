-- Valor líquido da Greenn (15/12/2026): taxa (fee) e o que fica para a empresa (seller_balance), lidos no detalhe de cada venda.
alter table public.greenn_vendas add column if not exists taxa numeric, add column if not exists liquido numeric;

drop function if exists private.cobranca_pagamentos(uuid);
create function private.cobranca_pagamentos(p_cobranca uuid)
returns table(data date, valor numeric, forma text, ref text, manual boolean, liquido numeric)
language sql stable security definer set search_path = '' as $$
  with c as (select * from public.cobrancas where id = p_cobranca),
  ini as (select coalesce((select min(vencimento) from public.cobranca_parcelas where cobranca_id = p_cobranca),
                          (select vigencia_inicio from public.contratos k, c where k.id = c.contrato_id), (select primeiro_vencimento from c)) d)
  select (v.pago_em at time zone 'America/Bahia')::date, v.total::numeric, 'greenn · ' || lower(coalesce(v.metodo, '')), 'venda:' || v.id, false, v.liquido
    from public.greenn_vendas v left join public.greenn_ofertas o on o.id = v.offer_id, c, ini
   where v.membro_id = c.membro_id and v.status in ('paid', 'paid_externally') and v.reembolsado_em is null and v.total > 0
     and private.venda_master_business(v.produto, o.nome)
     and (v.pago_em at time zone 'America/Bahia')::date >= coalesce(ini.d, '2000-01-01') - case when c.origem = 'greenn' then 0 else 45 end
  union all
  select (p.pago_em at time zone 'America/Bahia')::date, p.valor::numeric, 'greenn', 'pag:' || p.id, false, null::numeric
    from public.pagamentos_greenn p, c, ini
   where p.membro_id = c.membro_id and p.status = 'paid' and not p.exemplo and p.tipo in ('adesao', 'mensalidade', 'conferir')
     and p.pago_em >= coalesce(ini.d, '2000-01-01')::timestamptz - interval '45 days'
     and not exists (select 1 from public.greenn_vendas g where 'sale:' || g.id = p.id)
  union all
  select r.data, r.valor, r.forma, 'rec:' || r.id, true, r.valor from public.cobranca_recebimentos r where r.cobranca_id = p_cobranca;
$$;

-- financeiro_acompanhamento: cada pagamento passa a trazer 'liquido' e o resumo traz 'recebido_liquido' e 'recebido_sem_liquido'.
do $$
declare d text := pg_get_functiondef('public.financeiro_acompanhamento(date)'::regprocedure);
begin
  if position('''liquido''' in d) = 0 then
    d := replace(d, '''ref'', g.ref, ''manual'', g.manual)', '''ref'', g.ref, ''manual'', g.manual, ''liquido'', g.liquido)');
    d := replace(d, '''em_atraso_conferir'', 0,', '''em_atraso_conferir'', 0,
      ''recebido_liquido'', coalesce((select sum(g.liquido) from pg g join cob2 c on c.id = g.cid where c.encerrada_em is null and g.data >= v_mes and g.data < (v_mes + interval ''1 month'')::date), 0),
      ''recebido_sem_liquido'', (select count(*) from pg g join cob2 c on c.id = g.cid where c.encerrada_em is null and g.liquido is null and g.data >= v_mes and g.data < (v_mes + interval ''1 month'')::date),');
    execute d;
  end if;
end $$;

-- Busca de novo o detalhe das vendas pagas do Master Business para trazer a taxa e o líquido.
update public.greenn_vendas v set detalhado_em = null
  where v.status in ('paid', 'paid_externally') and v.liquido is null and v.total > 0;

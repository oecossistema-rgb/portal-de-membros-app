-- Contrato x Greenn (15/12/2026): o plano de pagamento lido de cada contrato (contratos.plano_pagamento)
-- comparado com o que existe na Greenn (ofertas pagas e pagamentos). Só leitura.
alter table public.contratos add column if not exists plano_pagamento jsonb;

create or replace function public.financeiro_divergencias() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not private.pode('financeiro', 'ver') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  with mb as (
    select v.*, o.nome oferta, o.valor oferta_valor, coalesce(o.cobrancas, 1) oferta_n, (v.pago_em at time zone 'America/Bahia')::date dia
      from public.greenn_vendas v left join public.greenn_ofertas o on o.id = v.offer_id
     where v.membro_id is not null and v.status in ('paid', 'paid_externally') and v.total > 0 and v.reembolsado_em is null
       and v.pago_em > now() - interval '500 days' and private.venda_master_business(v.produto, o.nome)),
  rec as (  -- assinatura mais recente de cada membro
    select distinct on (membro_id) membro_id, oferta, oferta_valor, oferta_n, min(dia) over (partition by membro_id, offer_id) ini
      from mb where oferta_n > 1 order by membro_id, dia desc),
  g as (
    select membro_id, sum(total) pago, min(dia) primeiro, max(dia) ultimo, count(*) n_pag,
           sum(total) filter (where oferta_n = 1 and (oferta ~* 'ades|sinal|entrada' or total >= 3500)) adesao_paga
      from mb group by membro_id),
  man as (select c.membro_id, sum(r.valor) v from public.cobranca_recebimentos r join public.cobrancas c on c.id = r.cobranca_id group by 1),
  k as (
    select distinct on (membro_id) * from public.contratos where status <> 'cancelado' and membro_id is not null
     order by membro_id, (status = 'assinado') desc, vigencia_inicio desc nulls last),
  base as (
    select m.id, m.nome, k.id contrato_id, k.status contrato_status, k.vigencia_inicio, k.plano_pagamento pp,
           rec.oferta, rec.oferta_valor, rec.oferta_n, rec.ini rec_ini, g.pago, g.primeiro, g.ultimo, g.adesao_paga, coalesce(man.v, 0) manual,
           (select c.origem from public.cobrancas c where c.membro_id = m.id limit 1) acomp
      from public.membros m left join k on k.membro_id = m.id left join rec on rec.membro_id = m.id
      left join g on g.membro_id = m.id left join man on man.membro_id = m.id
     where m.ativo and not m.equipe),
  div as (
    select b.*, array_remove(array[
      case when b.contrato_id is null and b.pago is not null then 'Paga na Greenn, mas não tem contrato no portal' end,
      case when b.contrato_id is null and b.pago is null then 'Sem contrato e sem pagamento na Greenn' end,
      case when b.contrato_id is not null and b.pp is null then 'Contrato ainda não lido' end,
      case when b.pp ? 'sem_leitura' then 'Não foi possível ler o plano do contrato (' || coalesce(b.pp->>'motivo', 'sem texto') || ')' end,
      case when b.contrato_id is not null and b.pago is null and b.manual = 0 then 'Tem contrato (' || b.contrato_status || '), mas nenhum pagamento na Greenn nem marcado pela equipe' end,
      case when (b.pp->>'valor_mensalidade')::numeric > 0 and b.oferta_valor is not null and abs((b.pp->>'valor_mensalidade')::numeric - b.oferta_valor) > 1
           then 'Mensalidade: contrato ' || to_char((b.pp->>'valor_mensalidade')::numeric, 'FM999G990D00') || ', Greenn ' || to_char(b.oferta_valor, 'FM999G990D00') end,
      case when (b.pp->>'numero_mensalidades')::numeric > 0 and b.oferta_n > 1 and (b.pp->>'numero_mensalidades')::numeric <> b.oferta_n
           then 'Parcelas: contrato ' || (b.pp->>'numero_mensalidades') || 'x, Greenn ' || b.oferta_n || 'x' end,
      case when (b.pp->>'valor_adesao')::numeric > 0 and b.pago is not null and abs((b.pp->>'valor_adesao')::numeric - coalesce(b.adesao_paga, 0)) > 1
           then 'Adesão: contrato ' || to_char((b.pp->>'valor_adesao')::numeric, 'FM999G990D00') || ', paga na Greenn ' || to_char(coalesce(b.adesao_paga, 0), 'FM999G990D00') end,
      case when (b.pp->>'valor_adesao')::numeric = 0 and coalesce(b.adesao_paga, 0) > 0 and (b.pp->>'valor_mensalidade')::numeric > 0
           then 'Contrato sem adesão, mas a Greenn tem pagamento de adesão/entrada de ' || to_char(b.adesao_paga, 'FM999G990D00') end,
      case when b.vigencia_inicio is not null and b.primeiro is not null and abs(b.primeiro - b.vigencia_inicio) > 45
           then 'Início: contrato ' || to_char(b.vigencia_inicio, 'DD/MM/YY') || ', 1º pagamento na Greenn ' || to_char(b.primeiro, 'DD/MM/YY') end
    ], null) itens from base b)
  select jsonb_build_object(
    'lidos', (select count(*) from public.contratos where plano_pagamento is not null and not (plano_pagamento ? 'sem_leitura') and status <> 'cancelado'),
    'a_ler', (select count(*) from public.contratos where plano_pagamento is null and status <> 'cancelado'),
    'membros', coalesce(jsonb_agg(jsonb_build_object('membro_id', d.id, 'nome', d.nome, 'contrato_status', d.contrato_status, 'vigencia_inicio', d.vigencia_inicio,
       'contrato', case when d.pp ? 'sem_leitura' then null else d.pp - 'lido_em' end, 'greenn_oferta', d.oferta, 'greenn_mensalidade', d.oferta_valor, 'greenn_parcelas', d.oferta_n,
       'greenn_pago', d.pago, 'greenn_primeiro', d.primeiro, 'greenn_ultimo', d.ultimo, 'manual', d.manual, 'acompanhamento', d.acomp, 'divergencias', to_jsonb(d.itens))
       order by cardinality(d.itens) desc, d.nome), '[]'::jsonb))
  into r from div d;
  return r;
end; $$;
revoke all on function public.financeiro_divergencias() from public, anon;
grant execute on function public.financeiro_divergencias() to authenticated;
-- O plano já lido para os acompanhamentos foi copiado para o contrato (sem ler de novo):
-- update public.contratos k set plano_pagamento = c.plano from public.cobrancas c
--  where c.contrato_id = k.id and c.plano is not null and not (c.plano ? 'sem_leitura') and k.plano_pagamento is null;

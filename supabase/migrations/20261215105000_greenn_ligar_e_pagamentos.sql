-- Registro no repositório de duas funções aplicadas pelo painel em 15/12/2026 (conteúdo igual ao que está no banco).
-- 1) ligar_vendas_greenn: liga vendas ao membro pelo pagamento já conhecido, depois pelo mesmo comprador (client_id)
--    e, por último, pelo nome na oferta ("ECOSSISTEMA MASTER BUSINESS - Fulano") quando bate com um único membro.
-- 2) cobranca_pagamentos: em acompanhamento montado pela Greenn, só conta pagamento a partir da 1ª parcela.
create or replace function private.ligar_vendas_greenn() returns integer
language plpgsql security definer set search_path = '' as $$
declare n int; n2 int; n3 int;
begin
  with mapa as (
    select distinct on (v.client_id) v.client_id, p.membro_id
      from public.greenn_vendas v join public.pagamentos_greenn p on p.id = 'sale:' || v.id
     where p.membro_id is not null and not p.exemplo
     order by v.client_id, p.recebido_em desc)
  update public.greenn_vendas v set membro_id = m.membro_id
    from mapa m where v.client_id = m.client_id and v.membro_id is distinct from m.membro_id;
  get diagnostics n = row_count;

  with mapa as (
    select client_id, min(membro_id::text)::uuid membro_id from public.greenn_vendas
     where membro_id is not null and client_id is not null group by client_id having count(distinct membro_id) = 1)
  update public.greenn_vendas v set membro_id = m.membro_id, ligacao = coalesce(v.ligacao, 'comprador')
    from mapa m where v.client_id = m.client_id and v.membro_id is null;
  get diagnostics n2 = row_count;

  with alvo as (
    select v.id, lower(trim(regexp_replace(regexp_replace(o.nome, '(?i)ecossistema master business', '', 'g'), '[^[:alpha:][:space:]]', ' ', 'g'))) nome_of
      from public.greenn_vendas v join public.greenn_ofertas o on o.id = v.offer_id
     where v.membro_id is null and private.venda_master_business(v.produto, o.nome)),
  cand as (
    select a.id, m.id membro_id from alvo a join public.membros m on m.ativo and not m.equipe
       and lower(split_part(m.nome, ' ', 1)) = split_part(regexp_replace(a.nome_of, '\s+', ' ', 'g'), ' ', 1)
       and exists (select 1 from regexp_split_to_table(regexp_replace(a.nome_of, '\s+', ' ', 'g'), ' ') w
                    where length(w) >= 4 and w <> lower(split_part(m.nome, ' ', 1))
                      and translate(lower(m.nome), 'áàâãéêíóôõúç', 'aaaaeeiooouc') like '%' || left(translate(w, 'áàâãéêíóôõúç', 'aaaaeeiooouc'), 4) || '%')),
  unico as (select id, min(membro_id::text)::uuid membro_id from cand group by id having count(*) = 1)
  update public.greenn_vendas v set membro_id = u.membro_id, ligacao = 'nome_da_oferta' from unico u where v.id = u.id;
  get diagnostics n3 = row_count;
  return n + n2 + n3;
end; $$;

create or replace function private.cobranca_pagamentos(p_cobranca uuid)
returns table(data date, valor numeric, forma text, ref text, manual boolean)
language sql stable security definer set search_path = '' as $$
  with c as (select * from public.cobrancas where id = p_cobranca),
  ini as (select coalesce((select min(vencimento) from public.cobranca_parcelas where cobranca_id = p_cobranca),
                          (select vigencia_inicio from public.contratos k, c where k.id = c.contrato_id), (select primeiro_vencimento from c)) d)
  select (v.pago_em at time zone 'America/Bahia')::date, v.total::numeric, 'greenn · ' || lower(coalesce(v.metodo, '')), 'venda:' || v.id, false
    from public.greenn_vendas v left join public.greenn_ofertas o on o.id = v.offer_id, c, ini
   where v.membro_id = c.membro_id and v.status in ('paid', 'paid_externally') and v.reembolsado_em is null and v.total > 0
     and private.venda_master_business(v.produto, o.nome)
     and (v.pago_em at time zone 'America/Bahia')::date >= coalesce(ini.d, '2000-01-01') - case when c.origem = 'greenn' then 0 else 45 end
  union all
  select (p.pago_em at time zone 'America/Bahia')::date, p.valor::numeric, 'greenn', 'pag:' || p.id, false
    from public.pagamentos_greenn p, c, ini
   where p.membro_id = c.membro_id and p.status = 'paid' and not p.exemplo and p.tipo in ('adesao', 'mensalidade', 'conferir')
     and p.pago_em >= coalesce(ini.d, '2000-01-01')::timestamptz - interval '45 days'
     and not exists (select 1 from public.greenn_vendas g where 'sale:' || g.id = p.id)
  union all
  select r.data, r.valor, r.forma, 'rec:' || r.id, true from public.cobranca_recebimentos r where r.cobranca_id = p_cobranca;
$$;

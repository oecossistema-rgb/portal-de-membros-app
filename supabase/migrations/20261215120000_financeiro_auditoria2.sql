-- Auditoria 2 (15/12/2026), casos reais:
-- a) troca de assinatura (boleto -> cartão, novo ciclo): a anterior para 20 dias antes do início da nova (não sobra parcela fantasma);
-- b) pagamento avulso feito enquanto há assinatura ativa (cobrança manual de mês recusado) não cria parcela nova:
--    só paga as parcelas da assinatura;
-- d) o pagamento mais recente, coberto pela assinatura e com valor até 20% diferente, muda o valor das parcelas dali em diante.
-- c) "em aberto na Greenn" ignora vendas de valor zero ao achar o último pagamento.
create or replace function private.financeiro_espelhar() returns integer
language plpgsql security definer set search_path = '' as $$
declare rm record; rc record; ro record; rv record; k int; n int := 0; i int; v_fim date; v_jan jsonb; j int; v_coberto boolean; v_ult date;
begin
  for rm in select distinct v.membro_id from public.greenn_vendas v left join public.greenn_ofertas o on o.id = v.offer_id
            where v.membro_id is not null and v.status in ('paid', 'paid_externally') and v.reembolsado_em is null and v.total > 0
              and v.pago_em > now() - interval '400 days' and private.venda_master_business(v.produto, o.nome)
              and not exists (select 1 from public.cobrancas x where x.membro_id = v.membro_id) loop
    insert into public.cobrancas (membro_id, tipo, origem, status) values (rm.membro_id, 'mensalidade', 'greenn', 'em_dia');
    n := n + 1;
  end loop;
  update public.cobrancas c set origem = 'greenn'
   where c.origem = 'existente' and c.plano_conferido_em is null and c.encerrada_em is null
     and exists (select 1 from public.greenn_vendas v join public.greenn_ofertas o on o.id = v.offer_id
                  where v.membro_id = c.membro_id and v.status in ('paid', 'paid_externally') and v.reembolsado_em is null and v.total > 0
                    and coalesce(o.cobrancas, 1) > 1 and v.pago_em > now() - interval '400 days' and private.venda_master_business(v.produto, o.nome));
  for rc in select * from public.cobrancas where origem = 'greenn' and plano_conferido_em is null and encerrada_em is null loop
    delete from public.cobranca_parcelas where cobranca_id = rc.id;
    k := 0;
    select max((x.pago_em at time zone 'America/Bahia')::date) into v_ult from public.greenn_vendas x
     where x.membro_id = rc.membro_id and x.status in ('paid', 'paid_externally') and x.reembolsado_em is null and x.total > 0;
    -- janelas das assinaturas: início = 1º pagamento; fim = N meses depois, ou 20 dias antes da próxima assinatura
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'ini', x.ini, 'fim',
             least((x.ini + make_interval(months => x.n))::date, coalesce((x.prox - 20), '9999-12-31'::date))) order by x.ini), '[]'::jsonb)
      into v_jan from (
      select y.id, y.ini, y.n, lead(y.ini) over (order by y.ini) prox from (
        select o.id, coalesce(o.cobrancas, 1) n, min((v.pago_em at time zone 'America/Bahia')::date) ini
          from public.greenn_vendas v join public.greenn_ofertas o on o.id = v.offer_id
         where v.membro_id = rc.membro_id and v.status in ('paid', 'paid_externally') and v.reembolsado_em is null and v.total > 0
           and coalesce(o.cobrancas, 1) > 1 and v.pago_em > now() - interval '400 days' and private.venda_master_business(v.produto, o.nome)
         group by o.id, o.cobrancas) y) x;
    for ro in select o.id, o.nome, o.valor, coalesce(o.cobrancas, 1) cobrancas,
                    min((v.pago_em at time zone 'America/Bahia')::date) primeiro
               from public.greenn_vendas v join public.greenn_ofertas o on o.id = v.offer_id
              where v.membro_id = rc.membro_id and v.status in ('paid', 'paid_externally') and v.reembolsado_em is null and v.total > 0
                and v.pago_em > now() - interval '400 days' and private.venda_master_business(v.produto, o.nome)
              group by o.id, o.nome, o.valor, o.cobrancas order by min(v.pago_em) loop
      if ro.cobrancas > 1 then
        v_fim := null;
        for j in 0..jsonb_array_length(v_jan) - 1 loop
          if (v_jan->j->>'id')::bigint = ro.id then v_fim := (v_jan->j->>'fim')::date; end if;
        end loop;
        for i in 0..(ro.cobrancas - 1) loop
          exit when v_fim is not null and (ro.primeiro + make_interval(months => i))::date >= v_fim;
          k := k + 1;
          insert into public.cobranca_parcelas (cobranca_id, numero, tipo, vencimento, valor, obs)
          values (rc.id, k, 'mensalidade', (ro.primeiro + make_interval(months => i))::date, ro.valor, 'Greenn: ' || left(ro.nome, 80) || ' (' || (i + 1) || '/' || ro.cobrancas || ')');
        end loop;
      else
        for rv in select (x.pago_em at time zone 'America/Bahia')::date dia, x.total from public.greenn_vendas x
                  where x.membro_id = rc.membro_id and x.offer_id = ro.id and x.status in ('paid', 'paid_externally') and x.reembolsado_em is null and x.total > 0
                    and x.pago_em > now() - interval '400 days'
                  order by x.pago_em loop
          select exists (select 1 from jsonb_array_elements(v_jan) w where rv.dia >= (w->>'ini')::date - 5 and rv.dia < (w->>'fim')::date) into v_coberto;
          if v_coberto then
            -- valor mudou dentro da assinatura (ex.: desconto de 1835 para 1735): ajusta dali em diante
            update public.cobranca_parcelas set valor = rv.total
             where cobranca_id = rc.id and tipo = 'mensalidade' and vencimento >= rv.dia - 15
               and valor <> rv.total and abs(valor - rv.total) <= valor * 0.2 and rv.dia = v_ult;
            continue;
          end if;
          k := k + 1;
          insert into public.cobranca_parcelas (cobranca_id, numero, tipo, vencimento, valor, obs)
          values (rc.id, k, case when ro.nome ~* 'ades|sinal' or rv.total >= 3500 then 'adesao' else 'mensalidade' end, rv.dia, rv.total, 'Greenn: ' || left(ro.nome, 80));
        end loop;
      end if;
    end loop;
    for rv in select (x.pago_em at time zone 'America/Bahia')::date dia, x.total from public.greenn_vendas x left join public.greenn_ofertas oo on oo.id = x.offer_id
              where x.membro_id = rc.membro_id and oo.id is null and x.produto ilike '%master business%' and x.status in ('paid', 'paid_externally')
                and x.reembolsado_em is null and x.total > 0 and x.pago_em > now() - interval '400 days' loop
      select exists (select 1 from jsonb_array_elements(v_jan) w where rv.dia >= (w->>'ini')::date - 5 and rv.dia < (w->>'fim')::date) into v_coberto;
      if v_coberto then
        -- valor mudou dentro da assinatura (ex.: desconto de 1835 para 1735): ajusta dali em diante
        update public.cobranca_parcelas set valor = rv.total
         where cobranca_id = rc.id and tipo = 'mensalidade' and vencimento >= rv.dia - 15
           and valor <> rv.total and abs(valor - rv.total) <= valor * 0.2 and rv.dia = v_ult;
        continue;
      end if;
      k := k + 1;
      insert into public.cobranca_parcelas (cobranca_id, numero, tipo, vencimento, valor, obs) values (rc.id, k, 'mensalidade', rv.dia, rv.total, 'Greenn');
    end loop;
  end loop;
  return n;
end; $$;

create or replace function private.greenn_em_aberto(p_membro uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with ult as (select max(pago_em) u from public.greenn_vendas where membro_id = p_membro and status in ('paid', 'paid_externally') and total > 0)
  select coalesce(jsonb_agg(jsonb_build_object('tipo', case when v.status = 'refused' then 'recusado' else 'aguardando' end,
           'metodo', lower(v.metodo), 'oferta', o.nome, 'desde', min_d, 'ultima', max_d, 'tentativas', n) order by max_d desc), '[]'::jsonb)
  from (select v.status, v.metodo, v.offer_id, min(v.criado_em)::date min_d, max(v.criado_em)::date max_d, count(*) n
          from public.greenn_vendas v left join public.greenn_ofertas o2 on o2.id = v.offer_id, ult
         where v.membro_id = p_membro and v.status in ('waiting_payment', 'refused') and v.criado_em > now() - interval '60 days'
           and v.criado_em > coalesce(ult.u, '2000-01-01') and (o2.id is null or private.venda_master_business(v.produto, o2.nome))
         group by v.status, v.metodo, v.offer_id) v
  left join public.greenn_ofertas o on o.id = v.offer_id;
$$;
select private.financeiro_espelhar();

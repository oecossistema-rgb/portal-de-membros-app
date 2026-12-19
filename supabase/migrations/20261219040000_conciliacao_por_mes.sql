-- Recebimentos lançados à mão (19/12/2026): pagamento não vem só da Greenn. Pix, transferência, dinheiro e outras formas
-- são lançados pela equipe, com forma, data, valor e, se quiser, a parcela que o pagamento quita.
alter table public.cobranca_recebimentos add column if not exists vencimento date;
alter table public.cobranca_recebimentos drop constraint if exists cobranca_recebimentos_forma_check;
alter table public.cobranca_recebimentos add constraint cobranca_recebimentos_forma_check
  check (forma in ('pix', 'boleto', 'transferencia', 'cartao', 'permuta', 'dinheiro', 'outro'));
drop function if exists public.financeiro_receber(uuid, date, numeric, text, text, numeric);
create function public.financeiro_receber(p_cobranca uuid, p_data date, p_valor numeric, p_forma text, p_obs text default null, p_taxa numeric default 0, p_vencimento date default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
begin
  if not private.pode('financeiro', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  if p_valor is null or p_valor <= 0 or p_valor > 500000 then return jsonb_build_object('erro', 'Valor inválido.'); end if;
  if coalesce(p_taxa, 0) < 0 or coalesce(p_taxa, 0) >= p_valor then return jsonb_build_object('erro', 'Taxa inválida.'); end if;
  if p_data is null or p_data > (now() at time zone 'America/Bahia')::date + 1 then return jsonb_build_object('erro', 'Data inválida.'); end if;
  if p_vencimento is not null and not exists (select 1 from public.cobranca_parcelas where cobranca_id = p_cobranca and vencimento = p_vencimento) then
    return jsonb_build_object('erro', 'Parcela não encontrada.'); end if;
  insert into public.cobranca_recebimentos (cobranca_id, data, valor, forma, obs, registrado_por, taxa, vencimento)
  values (p_cobranca, p_data, round(p_valor, 2), p_forma, nullif(left(trim(coalesce(p_obs, '')), 200), ''), private.meu_membro_id(), round(coalesce(p_taxa, 0), 2), p_vencimento);
  return jsonb_build_object('ok', true);
end; $function$;
revoke execute on function public.financeiro_receber(uuid, date, numeric, text, text, numeric, date) from public, anon;
grant execute on function public.financeiro_receber(uuid, date, numeric, text, text, numeric, date) to authenticated;

-- Financeiro · conciliação pela parcela do mês (19/12/2026, regra do usuário).
-- 1) Pagamento da Greenn só baixa a parcela do mesmo mês, e só com valor compatível (bruto até 5% de diferença, mínimo R$ 1).
--    Pago com atraso ou adiantado: vale a parcela em aberto mais próxima entre 35 dias antes e 10 dias depois do pagamento.
-- 2) Parcela marcada pela equipe (paga, isenta ou cancelada) nunca recebe pagamento da Greenn.
-- 3) Nada é empurrado para frente: pagamento da Greenn que não casa fica "sem parcela", para a equipe decidir.
-- 4) Recebimento lançado à mão (Pix, transferência, dinheiro...) quita a parcela escolhida; sem parcela escolhida, a mais antiga em aberto.
-- 5) Vale para pagamentos a partir de p_desde (de 19/12/2026 para frente; o André Cardoso desde sempre). Os anteriores seguem a regra antiga
--    (da parcela mais antiga para a mais nova), para o passado dos outros membros não mudar.
create or replace function private.conciliacao(p_cobranca uuid, p_desde date)
returns table(tipo text, parcela_id uuid, ref text, valor numeric, data date)
language plpgsql stable security definer set search_path = '' as $$
declare ids uuid[]; vs date[]; vals numeric[]; aloc numeric[]; pagem date[]; refs text[]; n int; g record; i int; best int; u numeric; resto numeric; tv date;
begin
  select array_agg(p.id order by p.vencimento, p.numero), array_agg(p.vencimento order by p.vencimento, p.numero), array_agg(p.valor order by p.vencimento, p.numero)
    into ids, vs, vals
    from public.cobranca_parcelas p left join public.cobranca_parcela_ajustes a on a.cobranca_id = p.cobranca_id and a.vencimento = p.vencimento
   where p.cobranca_id = p_cobranca and a.status is null;
  n := coalesce(array_length(ids, 1), 0);
  aloc := array_fill(0::numeric, array[greatest(n, 1)]); pagem := array_fill(null::date, array[greatest(n, 1)]); refs := array_fill(null::text, array[greatest(n, 1)]);
  -- Antes do corte: regra antiga, todos os pagamentos em ordem de data, da parcela mais antiga para a mais nova.
  for g in select x.* from private.cobranca_pagamentos(p_cobranca) x where x.data < p_desde order by x.data, x.ref loop
    resto := g.valor;
    for i in 1..n loop
      exit when resto <= 0.009;
      if aloc[i] < vals[i] - 0.009 then
        u := least(vals[i] - aloc[i], resto); aloc[i] := aloc[i] + u; resto := resto - u; refs[i] := g.ref;
        if aloc[i] >= vals[i] - 0.01 then pagem[i] := g.data; end if;
      end if;
    end loop;
    if resto > 0.009 then tipo := 'sem_parcela'; parcela_id := null; ref := g.ref; valor := resto; data := g.data; return next; end if;
  end loop;
  -- Do corte em diante: Greenn pela parcela do mês, com valor compatível.
  for g in select x.* from private.cobranca_pagamentos(p_cobranca) x where not x.manual and x.data >= p_desde order by x.data, x.ref loop
    best := null;
    for i in 1..n loop
      if aloc[i] = 0 and date_trunc('month', vs[i]) = date_trunc('month', g.data) and abs(g.valor - vals[i]) <= greatest(1, vals[i] * 0.05)
         and (best is null or abs(vs[i] - g.data) < abs(vs[best] - g.data)) then best := i; end if;
    end loop;
    if best is null then
      for i in 1..n loop
        if aloc[i] = 0 and vs[i] between g.data - 35 and g.data + 10 and abs(g.valor - vals[i]) <= greatest(1, vals[i] * 0.05)
           and (best is null or abs(vs[i] - g.data) < abs(vs[best] - g.data)) then best := i; end if;
      end loop;
    end if;
    if best is null then
      tipo := 'sem_parcela'; parcela_id := null; ref := g.ref; valor := g.valor; data := g.data; return next;
    else
      aloc[best] := vals[best]; pagem[best] := g.data; refs[best] := g.ref;
    end if;
  end loop;
  for g in select x.* from private.cobranca_pagamentos(p_cobranca) x where x.manual and x.data >= p_desde order by x.data, x.ref loop
    resto := g.valor;
    tv := (select r.vencimento from public.cobranca_recebimentos r where 'rec:' || r.id::text = g.ref);
    if tv is not null then
      for i in 1..n loop
        if vs[i] = tv and aloc[i] < vals[i] - 0.009 and resto > 0.009 then
          u := least(vals[i] - aloc[i], resto); aloc[i] := aloc[i] + u; resto := resto - u; refs[i] := g.ref;
          if aloc[i] >= vals[i] - 0.01 then pagem[i] := g.data; end if;
        end if;
      end loop;
    end if;
    for i in 1..n loop
      exit when resto <= 0.009;
      if aloc[i] < vals[i] - 0.009 then
        u := least(vals[i] - aloc[i], resto); aloc[i] := aloc[i] + u; resto := resto - u; refs[i] := g.ref;
        if aloc[i] >= vals[i] - 0.01 then pagem[i] := g.data; end if;
      end if;
    end loop;
    if resto > 0.009 then tipo := 'sem_parcela'; parcela_id := null; ref := g.ref; valor := resto; data := g.data; return next; end if;
  end loop;
  for i in 1..n loop
    if aloc[i] > 0 then tipo := 'alocacao'; parcela_id := ids[i]; ref := refs[i]; valor := aloc[i]; data := pagem[i]; return next; end if;
  end loop;
end; $$;

alter table public.cobrancas add column if not exists conciliacao_desde date;
create or replace function public.financeiro_acompanhamento(p_mes date default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_mes date := date_trunc('month', coalesce(p_mes, (now() at time zone 'America/Bahia')::date))::date;
  v_hoje date := (now() at time zone 'America/Bahia')::date; cfg jsonb; v_lim int; v_lemb int; r jsonb;
begin
  if not private.pode('financeiro') then raise exception 'sem permissão'; end if;
  cfg := coalesce((select valor::jsonb from public.portal_config where chave = 'cobranca'), '{}'::jsonb);
  v_lim := coalesce((cfg->>'dias_inadimplente')::int, 15); v_lemb := coalesce((cfg->>'lembrete_dias_antes')::int, 3);
  with pg as (
    select c.id cid, x.* from public.cobrancas c, lateral private.cobranca_pagamentos(c.id) x
    union all
    select e.cobranca_id, (v.pago_em at time zone 'America/Bahia')::date, coalesce(v.valor_combinado, v.total)::numeric,
           'greenn · ' || lower(coalesce(v.metodo, '')) || ' · ' || e.tipo, 'extra:' || v.id, false, v.liquido
      from public.cobranca_extras e join public.greenn_vendas v on v.id = e.venda_id
  ), con as (
    select c.id cid, x.* from public.cobrancas c,
      lateral private.conciliacao(c.id, coalesce(c.conciliacao_desde, (cfg->>'conciliacao_desde')::date, date '2026-12-19')) x
  ), par as (
    select p0.id, p0.cobranca_id, p0.numero, p0.tipo, p0.vencimento, p0.valor, p0.obs, a.status aj, a.obs aj_obs, false extra
      from public.cobranca_parcelas p0 left join public.cobranca_parcela_ajustes a on a.cobranca_id = p0.cobranca_id and a.vencimento = p0.vencimento
    union all
    select e.id, e.cobranca_id, 0, e.tipo, e.vencimento, e.valor, e.obs, case when e.venda_id is not null then 'paga' else e.status end, null, true from public.cobranca_extras e
  ), par2 as (
    select par.*, case when extra and aj in ('paga', 'paga_equipe') then valor when aj is not null or extra then 0
                       else coalesce((select k.valor from con k where k.tipo = 'alocacao' and k.parcela_id = par.id), 0) end alocado,
           (select k.data from con k where k.tipo = 'alocacao' and k.parcela_id = par.id) pago_em,
           (select k.ref from con k where k.tipo = 'alocacao' and k.parcela_id = par.id) pago_ref
      from par
  ), par3 as (
    select par2.*, case when aj is not null then aj when extra then (case when vencimento < v_hoje then 'vencida' else 'a_vencer' end) when alocado >= valor - 0.01 then 'paga' when vencimento < v_hoje then (case when alocado > 0 then 'parcial' else 'vencida' end)
                        else (case when alocado > 0 then 'parcial' else 'a_vencer' end) end st
      from par2
  ), cob as (
    select c.id, c.membro_id, m.nome, m.empresa, c.tipo, c.origem, c.contrato_id, c.plano, c.plano_conferido_em, c.encerrada_em, c.obs,
      (select count(*) from par3 where cobranca_id = c.id) n_par,
      (select min(vencimento) from par3 where cobranca_id = c.id and st not in ('paga', 'paga_equipe', 'isenta', 'cancelada')) prox,
      (select min(vencimento) from par3 where cobranca_id = c.id and st not in ('paga', 'paga_equipe', 'isenta', 'cancelada') and vencimento < v_hoje) venc_aberta,
      coalesce((select sum(valor) from par3 where cobranca_id = c.id and coalesce(aj, '') not in ('isenta', 'cancelada')), 0) total_plano,
      coalesce((select sum(valor) from pg where cid = c.id), 0) pago,
      coalesce((select sum(valor - alocado) from par3 where cobranca_id = c.id and vencimento < v_hoje and aj is null), 0) em_atraso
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
      'a_receber', coalesce((select sum(p.valor) from par3 p join cob2 c on c.id = p.cobranca_id where c.encerrada_em is null and coalesce(p.aj, '') not in ('isenta', 'cancelada') and p.vencimento >= v_mes and p.vencimento < (v_mes + interval '1 month')::date), 0),
      'recebido', coalesce((select sum(g.valor) from pg g join cob2 c on c.id = g.cid where c.encerrada_em is null and g.data >= v_mes and g.data < (v_mes + interval '1 month')::date), 0),
      'em_atraso', coalesce((select sum(c.em_atraso) from cob2 c where c.encerrada_em is null), 0),
      'em_atraso_conferir', 0,
      'recebido_liquido', coalesce((select sum(g.liquido) from pg g join cob2 c on c.id = g.cid where c.encerrada_em is null and g.data >= v_mes and g.data < (v_mes + interval '1 month')::date), 0),
      'recebido_sem_liquido', (select count(*) from pg g join cob2 c on c.id = g.cid where c.encerrada_em is null and g.liquido is null and g.data >= v_mes and g.data < (v_mes + interval '1 month')::date),
      'membros', (select count(*) from cob2 c where c.encerrada_em is null),
      'ultima_sincronizacao', (select max(momento) from public.greenn_sincronizacao where acao = 'sincronizar'),
      'previsao', (select coalesce(jsonb_agg(jsonb_build_object('mes', mm, 'valor', vv) order by mm), '[]'::jsonb) from (
          select date_trunc('month', p.vencimento)::date mm, sum(p.valor - p.alocado) vv from par3 p join cob2 c on c.id = p.cobranca_id
           where c.encerrada_em is null and p.aj is null and p.vencimento >= (v_mes + interval '1 month')::date and p.vencimento < (v_mes + interval '4 months')::date
           group by 1) z)),
    'cobrancas', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'membro_id', c.membro_id, 'nome', c.nome, 'empresa', c.empresa, 'tipo', c.tipo, 'origem', c.origem, 'contrato_id', c.contrato_id,
        'plano', c.plano, 'plano_conferido_em', c.plano_conferido_em, 'encerrada_em', c.encerrada_em, 'obs', c.obs,
        'situacao', c.situacao, 'dias_atraso', c.dias, 'proximo', c.prox, 'total_plano', c.total_plano, 'pago', c.pago, 'em_atraso', c.em_atraso,
        'mes_valor', coalesce((select sum(p.valor) from par3 p where p.cobranca_id = c.id and coalesce(p.aj, '') not in ('isenta', 'cancelada') and p.vencimento >= v_mes and p.vencimento < (v_mes + interval '1 month')::date), 0),
        'mes_pago', coalesce((select sum(g.valor) from pg g where g.cid = c.id and g.data >= v_mes and g.data < (v_mes + interval '1 month')::date), 0),
        'parcelas', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'tipo', p.tipo, 'vencimento', p.vencimento, 'valor', p.valor,
                        'alocado', round(p.alocado, 2), 'status', p.st, 'pago_em', case when p.st = 'paga' then p.pago_em end, 'pago_ref', p.pago_ref, 'obs', p.obs, 'ajuste', p.aj, 'extra', p.extra, 'ajuste_obs', p.aj_obs) order by p.vencimento, p.numero), '[]'::jsonb)
                     from par3 p where p.cobranca_id = c.id),
        'sem_parcela', (select coalesce(jsonb_agg(jsonb_build_object('ref', k.ref, 'valor', k.valor, 'data', k.data) order by k.data), '[]'::jsonb) from con k where k.cid = c.id and k.tipo = 'sem_parcela'),
        'contrato', (select jsonb_build_object('status', k.status, 'vigencia_inicio', k.vigencia_inicio, 'vigencia_fim', k.vigencia_fim, 'assinado_em', k.assinado_em,
          'plano', case when k.plano_pagamento ? 'sem_leitura' then null else k.plano_pagamento - 'lido_em' - 'observacao' end)
         from public.contratos k where k.membro_id = c.membro_id and k.status <> 'cancelado'
         order by (k.status = 'assinado') desc, k.vigencia_inicio desc nulls last limit 1),
        'greenn_aberto', private.greenn_em_aberto(c.membro_id), 'pagamentos', (select coalesce(jsonb_agg(jsonb_build_object('data', g.data, 'valor', g.valor, 'forma', g.forma, 'ref', g.ref, 'manual', g.manual, 'liquido', g.liquido, 'vencimento', (select r.vencimento from public.cobranca_recebimentos r where 'rec:' || r.id::text = g.ref)) order by g.data desc), '[]'::jsonb)
                       from pg g where g.cid = c.id)
      ) order by c.nome), '[]'::jsonb) from cob2 c)
  ) into r;
  return r;
end; $function$;
revoke all on function private.conciliacao(uuid, date) from public, anon;

-- André Luiz Andrade Cardoso: corrigido desde sempre (pedido do usuário em 19/12/2026).
update public.cobrancas set conciliacao_desde = date '2000-01-01' where id = 'de50423d-985d-4f5b-9980-6f031fcdce91';

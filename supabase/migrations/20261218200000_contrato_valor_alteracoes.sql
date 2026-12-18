-- Alterar o valor do contrato no financeiro (18/12/2026).
-- Depois da assinatura o valor combinado pode mudar (erro ou aditivo). A equipe altera no financeiro, a partir de um
-- aditivo (valor lido do texto, conferido e confirmado por quem altera) ou à mão. Só as parcelas em aberto mudam;
-- as pagas ficam como estão. Cada alteração fica no histórico (valor antigo, novo, motivo, origem, data, quem).
-- O contrato original (contratos.plano_pagamento) não é reescrito: o financeiro mostra o valor da última alteração.

create table if not exists public.contrato_valor_alteracoes (
  id uuid primary key default gen_random_uuid(),
  cobranca_id uuid not null references public.cobrancas(id) on delete cascade,
  membro_id uuid not null references public.membros(id) on delete cascade,
  contrato_id uuid references public.contratos(id) on delete set null,
  aditivo_id uuid references public.contrato_aditivos(id) on delete set null,
  origem text not null check (origem in ('aditivo', 'manual')),
  valor_anterior numeric(12,2),
  valor_novo numeric(12,2) not null check (valor_novo >= 0),
  motivo text not null,
  vale_a_partir date,
  parcelas_antes jsonb not null default '[]'::jsonb,
  parcelas_depois jsonb not null default '[]'::jsonb,
  criado_por uuid references public.membros(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists contrato_valor_alteracoes_cob_idx on public.contrato_valor_alteracoes (cobranca_id, criado_em desc);

alter table public.contrato_valor_alteracoes enable row level security;
revoke all on public.contrato_valor_alteracoes from anon, authenticated;
grant select on public.contrato_valor_alteracoes to authenticated;
grant all on public.contrato_valor_alteracoes to service_role;
drop policy if exists contrato_valor_alteracoes_fin_le on public.contrato_valor_alteracoes;
create policy contrato_valor_alteracoes_fin_le on public.contrato_valor_alteracoes for select to authenticated
  using ((select private.pode('financeiro')));

-- Valor combinado atual de uma cobrança: a última alteração; sem alteração, o total lido do contrato.
create or replace function private.cobranca_valor_combinado(p_cobranca uuid)
returns numeric language sql stable security definer set search_path to '' as $$
  select coalesce(
    (select a.valor_novo from public.contrato_valor_alteracoes a where a.cobranca_id = p_cobranca order by a.criado_em desc limit 1),
    (select case
        when coalesce((k.plano_pagamento->'condicao_especial'->>'existe')::boolean, false) then
          coalesce((k.plano_pagamento->'condicao_especial'->>'valor_adesao')::numeric, 0)
          + coalesce((k.plano_pagamento->'condicao_especial'->>'valor_mensalidade')::numeric, 0) * coalesce((k.plano_pagamento->'condicao_especial'->>'numero_mensalidades')::numeric, 0)
        else coalesce(nullif((k.plano_pagamento->>'valor_total')::numeric, 0),
          coalesce((k.plano_pagamento->>'valor_adesao')::numeric, 0)
          + coalesce((k.plano_pagamento->>'valor_mensalidade')::numeric, 0) * coalesce((k.plano_pagamento->>'numero_mensalidades')::numeric, 0)) end
       from public.cobrancas c join public.contratos k on k.membro_id = c.membro_id and k.status <> 'cancelado'
      where c.id = p_cobranca and not (k.plano_pagamento ? 'sem_leitura')
      order by (k.id = c.contrato_id) desc, (k.status = 'assinado') desc, k.vigencia_inicio desc nulls last limit 1));
$$;
revoke all on function private.cobranca_valor_combinado(uuid) from public, anon, authenticated;

-- Leitura para a tela: histórico de alterações e aditivos do membro (sem os dados pessoais do aditivo).
create or replace function public.financeiro_valor_contrato(p_cobranca uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_membro uuid;
begin
  if not private.pode('financeiro') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  select membro_id into v_membro from public.cobrancas where id = p_cobranca;
  if v_membro is null then return jsonb_build_object('erro', 'Cobrança não encontrada.'); end if;
  return jsonb_build_object(
    'valor_atual', private.cobranca_valor_combinado(p_cobranca),
    'historico', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'origem', a.origem, 'aditivo_numero', d.numero, 'valor_anterior', a.valor_anterior,
        'valor_novo', a.valor_novo, 'motivo', a.motivo, 'vale_a_partir', a.vale_a_partir, 'criado_em', a.criado_em, 'criado_por', m.nome) order by a.criado_em desc), '[]'::jsonb)
      from public.contrato_valor_alteracoes a left join public.contrato_aditivos d on d.id = a.aditivo_id left join public.membros m on m.id = a.criado_por
      where a.cobranca_id = p_cobranca),
    'aditivos', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'numero', d.numero, 'status', d.status, 'alteracoes', d.alteracoes,
        'assinado_em', d.assinado_em, 'criado_em', d.criado_em,
        'usado', exists (select 1 from public.contrato_valor_alteracoes x where x.aditivo_id = d.id)) order by d.criado_em desc), '[]'::jsonb)
      from public.contrato_aditivos d where d.membro_id = v_membro and d.status <> 'cancelado'));
end; $$;
revoke all on function public.financeiro_valor_contrato(uuid) from public, anon;
grant execute on function public.financeiro_valor_contrato(uuid) to authenticated;

-- Grava a alteração: troca as parcelas (a tela manda a lista inteira, com as pagas iguais) e guarda o histórico.
create or replace function public.financeiro_alterar_valor(p_cobranca uuid, p_valor_novo numeric, p_motivo text, p_vale_a_partir date,
  p_aditivo uuid, p_parcelas jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c record; v_antes jsonb; v_anterior numeric; v_pago numeric; v_soma numeric; r jsonb;
begin
  if not private.pode('financeiro', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  select * into c from public.cobrancas where id = p_cobranca;
  if c.id is null then return jsonb_build_object('erro', 'Cobrança não encontrada.'); end if;
  if c.encerrada_em is not null then return jsonb_build_object('erro', 'Acompanhamento encerrado: reabra antes de alterar.'); end if;
  if p_valor_novo is null or p_valor_novo < 0 then return jsonb_build_object('erro', 'Informe o novo valor.'); end if;
  if coalesce(trim(p_motivo), '') = '' then return jsonb_build_object('erro', 'Informe o motivo da alteração.'); end if;
  if p_aditivo is not null and not exists (select 1 from public.contrato_aditivos where id = p_aditivo and membro_id = c.membro_id and status <> 'cancelado') then
    return jsonb_build_object('erro', 'Aditivo não encontrado para este membro.'); end if;
  select coalesce(sum(valor), 0) into v_pago from private.cobranca_pagamentos(p_cobranca);
  select coalesce(sum((q->>'valor')::numeric), 0) into v_soma from jsonb_array_elements(coalesce(p_parcelas, '[]'::jsonb)) q;
  if v_soma + 0.01 < v_pago then return jsonb_build_object('erro', 'As parcelas somam menos do que já foi pago.'); end if;
  v_anterior := private.cobranca_valor_combinado(p_cobranca);
  select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'vencimento', vencimento, 'valor', valor, 'obs', obs) order by vencimento, numero), '[]'::jsonb)
    into v_antes from public.cobranca_parcelas where cobranca_id = p_cobranca;
  r := public.financeiro_salvar_plano(p_cobranca, p_parcelas, true, null);
  if not coalesce((r->>'ok')::boolean, false) then return r; end if;
  insert into public.contrato_valor_alteracoes (cobranca_id, membro_id, contrato_id, aditivo_id, origem, valor_anterior, valor_novo, motivo,
    vale_a_partir, parcelas_antes, parcelas_depois, criado_por)
  values (p_cobranca, c.membro_id, c.contrato_id, p_aditivo, case when p_aditivo is null then 'manual' else 'aditivo' end, v_anterior,
    round(p_valor_novo, 2), left(trim(p_motivo), 500), p_vale_a_partir, v_antes, p_parcelas, private.meu_membro_id());
  return jsonb_build_object('ok', true, 'valor_anterior', v_anterior, 'valor_novo', round(p_valor_novo, 2));
end; $$;
revoke all on function public.financeiro_alterar_valor(uuid, numeric, text, date, uuid, jsonb) from public, anon;
grant execute on function public.financeiro_alterar_valor(uuid, numeric, text, date, uuid, jsonb) to authenticated;

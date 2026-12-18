-- Financeiro · anular acompanhamento ou contrato (18/12/2026).
-- Para duplicados, contratos que não fazem sentido ou membro que desistiu. Nada é apagado: a anulação fica registrada
-- (quem, quando, motivo) e pode ser desfeita. Acompanhamento anulado sai de todos os totais; contrato anulado sai da
-- Visão do ano e, se a equipe marcar, as parcelas dele no financeiro ficam canceladas.
create table if not exists public.financeiro_anulacoes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('acompanhamento', 'contrato')),
  cobranca_id uuid references public.cobrancas(id) on delete cascade,
  contrato_id uuid references public.contratos(id) on delete cascade,
  membro_id uuid references public.membros(id) on delete set null,
  motivo text not null check (motivo in ('duplicado', 'nao_faz_sentido', 'desistiu', 'outro')),
  detalhe text,
  estado_antes jsonb not null default '{}'::jsonb,  -- encerrada_em anterior e ajustes das parcelas, para desfazer
  criado_por uuid references public.membros(id) on delete set null,
  criado_em timestamptz not null default now(),
  desfeita_em timestamptz,
  desfeita_por uuid references public.membros(id) on delete set null,
  check ((tipo = 'acompanhamento' and cobranca_id is not null) or (tipo = 'contrato' and contrato_id is not null))
);
create unique index if not exists financeiro_anulacoes_ativa_cob on public.financeiro_anulacoes (cobranca_id) where tipo = 'acompanhamento' and desfeita_em is null;
create unique index if not exists financeiro_anulacoes_ativa_k on public.financeiro_anulacoes (contrato_id) where tipo = 'contrato' and desfeita_em is null;
alter table public.financeiro_anulacoes enable row level security;
drop policy if exists fa_ver on public.financeiro_anulacoes;
create policy fa_ver on public.financeiro_anulacoes for select to authenticated using ((select private.pode('financeiro')));

create or replace function public.financeiro_anular(p_tipo text, p_id uuid, p_motivo text, p_detalhe text default null, p_parcelas uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cob record; v_k record; v_ajustes jsonb := '[]'::jsonb; v_id uuid; p record; v_eu uuid := private.meu_membro_id();
begin
  if not private.pode('financeiro', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  if p_motivo not in ('duplicado', 'nao_faz_sentido', 'desistiu', 'outro') then return jsonb_build_object('erro', 'Escolha o motivo.'); end if;
  if p_motivo = 'outro' and length(trim(coalesce(p_detalhe, ''))) < 3 then return jsonb_build_object('erro', 'Escreva o motivo.'); end if;
  if p_tipo = 'acompanhamento' then
    select * into v_cob from public.cobrancas where id = p_id;
    if v_cob is null then return jsonb_build_object('erro', 'Acompanhamento não encontrado.'); end if;
    if exists (select 1 from public.financeiro_anulacoes where cobranca_id = p_id and tipo = 'acompanhamento' and desfeita_em is null) then
      return jsonb_build_object('erro', 'Este acompanhamento já está anulado.'); end if;
    insert into public.financeiro_anulacoes (tipo, cobranca_id, contrato_id, membro_id, motivo, detalhe, estado_antes, criado_por)
    values ('acompanhamento', p_id, v_cob.contrato_id, v_cob.membro_id, p_motivo, nullif(left(trim(coalesce(p_detalhe, '')), 500), ''),
            jsonb_build_object('encerrada_em', v_cob.encerrada_em), v_eu) returning id into v_id;
    -- Fora dos totais do mês e da previsão (mesma marca do "encerrar"); a Visão do ano também deixa de contar o que foi pago.
    update public.cobrancas set encerrada_em = coalesce(encerrada_em, now()), atualizado_em = now() where id = p_id;
  elsif p_tipo = 'contrato' then
    select * into v_k from public.contratos where id = p_id;
    if v_k is null then return jsonb_build_object('erro', 'Contrato não encontrado.'); end if;
    if exists (select 1 from public.financeiro_anulacoes where contrato_id = p_id and tipo = 'contrato' and desfeita_em is null) then
      return jsonb_build_object('erro', 'Este contrato já está anulado.'); end if;
    -- Parcelas escolhidas pela equipe (do acompanhamento do mesmo membro) ficam canceladas; guarda o ajuste anterior para desfazer.
    for p in select cp.* from public.cobranca_parcelas cp join public.cobrancas c on c.id = cp.cobranca_id
              where cp.id = any(coalesce(p_parcelas, '{}')) and c.membro_id = v_k.membro_id loop
      v_ajustes := v_ajustes || jsonb_build_object('cobranca_id', p.cobranca_id, 'vencimento', p.vencimento,
        'antes', (select to_jsonb(a) - 'cobranca_id' - 'vencimento' from public.cobranca_parcela_ajustes a where a.cobranca_id = p.cobranca_id and a.vencimento = p.vencimento));
      insert into public.cobranca_parcela_ajustes (cobranca_id, vencimento, status, obs, registrado_por)
      values (p.cobranca_id, p.vencimento, 'cancelada', 'Contrato anulado', v_eu)
      on conflict (cobranca_id, vencimento) do update set status = 'cancelada', obs = 'Contrato anulado', registrado_por = v_eu, registrado_em = now();
    end loop;
    insert into public.financeiro_anulacoes (tipo, contrato_id, membro_id, motivo, detalhe, estado_antes, criado_por)
    values ('contrato', p_id, v_k.membro_id, p_motivo, nullif(left(trim(coalesce(p_detalhe, '')), 500), ''), jsonb_build_object('ajustes', v_ajustes), v_eu)
    returning id into v_id;
  else
    return jsonb_build_object('erro', 'Tipo inválido.');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'parcelas', jsonb_array_length(v_ajustes));
end; $$;

create or replace function public.financeiro_desfazer_anulacao(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a record; j jsonb;
begin
  if not private.pode('financeiro', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  select * into a from public.financeiro_anulacoes where id = p_id and desfeita_em is null;
  if a is null then return jsonb_build_object('erro', 'Anulação não encontrada.'); end if;
  if a.tipo = 'acompanhamento' then
    update public.cobrancas set encerrada_em = (a.estado_antes->>'encerrada_em')::timestamptz, atualizado_em = now() where id = a.cobranca_id;
  else
    for j in select * from jsonb_array_elements(coalesce(a.estado_antes->'ajustes', '[]'::jsonb)) loop
      if j->'antes' is null or jsonb_typeof(j->'antes') = 'null' then
        delete from public.cobranca_parcela_ajustes where cobranca_id = (j->>'cobranca_id')::uuid and vencimento = (j->>'vencimento')::date;
      else
        update public.cobranca_parcela_ajustes set status = j->'antes'->>'status', obs = j->'antes'->>'obs',
               registrado_por = (j->'antes'->>'registrado_por')::uuid, registrado_em = (j->'antes'->>'registrado_em')::timestamptz
         where cobranca_id = (j->>'cobranca_id')::uuid and vencimento = (j->>'vencimento')::date;
      end if;
    end loop;
  end if;
  update public.financeiro_anulacoes set desfeita_em = now(), desfeita_por = private.meu_membro_id() where id = p_id;
  return jsonb_build_object('ok', true);
end; $$;

revoke all on function public.financeiro_anular(text, uuid, text, text, uuid[]) from public, anon;
revoke all on function public.financeiro_desfazer_anulacao(uuid) from public, anon;
grant execute on function public.financeiro_anular(text, uuid, text, text, uuid[]) to authenticated;
grant execute on function public.financeiro_desfazer_anulacao(uuid) to authenticated;

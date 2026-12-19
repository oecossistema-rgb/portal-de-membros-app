-- Financeiro · editar a vigência do contrato à mão (19/12/2026, caso Matheus Santos: renovação começou em maio, pelas parcelas).
-- A vigência conta na Visão do ano (ano do contrato) e no corte das parcelas do contrato no painel.
-- Cada edição fica no histórico (contrato_vigencia_alteracoes) e marca o contrato como "vigência manual":
-- o gatilho contrato_vigencia deixa de recalcular as datas pela cláusula ou pela assinatura.
alter table public.contratos add column if not exists vigencia_manual boolean not null default false;

create table if not exists public.contrato_vigencia_alteracoes (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references public.contratos(id) on delete cascade,
  membro_id uuid references public.membros(id) on delete set null,
  inicio_anterior date, fim_anterior date,
  inicio_novo date not null, fim_novo date not null,
  motivo text not null,
  criado_por uuid references public.membros(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists contrato_vigencia_alteracoes_k on public.contrato_vigencia_alteracoes (contrato_id, criado_em desc);
alter table public.contrato_vigencia_alteracoes enable row level security;
drop policy if exists cva_ver on public.contrato_vigencia_alteracoes;
create policy cva_ver on public.contrato_vigencia_alteracoes for select to authenticated using ((select private.pode('financeiro')));

-- Mesmo gatilho de antes, com uma linha a mais no começo: vigência editada à mão não é recalculada.
create or replace function private.contrato_vigencia()
 returns trigger language plpgsql security definer set search_path to '' as $function$
declare v_part int; v_ok int; v_data timestamptz; v_doc date; v_cl daterange;
begin
  if tg_op = 'UPDATE' and new.vigencia_manual then return new; end if;
  v_cl := private.vigencia_da_clausula(new.texto);
  if v_cl is not null and (tg_op = 'INSERT' or old.status is distinct from 'assinado') then
    new.vigencia_inicio := lower(v_cl);
    new.vigencia_fim := upper(v_cl) - 1;
    return new;
  end if;
  v_doc := private.data_do_texto(new.texto);
  if new.vigencia_inicio is null and jsonb_typeof(new.assinaturas) = 'array' then
    select count(*), count(a->>'assinado_em'), max((a->>'assinado_em')::timestamptz)
      into v_part, v_ok, v_data
      from jsonb_array_elements(new.assinaturas) a where a->>'papel' = 'Participante';
    if v_part > 0 and v_ok = v_part then
      new.vigencia_inicio := coalesce(v_doc, (v_data at time zone 'America/Bahia')::date);
    end if;
  end if;
  if new.status = 'assinado' and new.vigencia_inicio is null then
    new.vigencia_inicio := coalesce(v_doc, (coalesce(new.assinado_em, now()) at time zone 'America/Bahia')::date);
  end if;
  if new.vigencia_inicio is not null and new.vigencia_fim is null then
    new.vigencia_fim := (new.vigencia_inicio + interval '12 months')::date;
  end if;
  return new;
end; $function$;

create or replace function public.financeiro_alterar_vigencia(p_contrato uuid, p_inicio date, p_fim date, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k record;
begin
  if not private.pode('financeiro', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  select id, membro_id, vigencia_inicio, vigencia_fim into k from public.contratos where id = p_contrato;
  if k.id is null then return jsonb_build_object('erro', 'Contrato não encontrado.'); end if;
  if p_inicio is null or p_fim is null or p_fim <= p_inicio then return jsonb_build_object('erro', 'Confira as datas: o fim precisa ser depois do início.'); end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then return jsonb_build_object('erro', 'Informe o motivo.'); end if;
  if k.vigencia_inicio is not distinct from p_inicio and k.vigencia_fim is not distinct from p_fim then return jsonb_build_object('erro', 'As datas são as mesmas de hoje.'); end if;
  update public.contratos set vigencia_inicio = p_inicio, vigencia_fim = p_fim, vigencia_manual = true where id = p_contrato;
  insert into public.contrato_vigencia_alteracoes (contrato_id, membro_id, inicio_anterior, fim_anterior, inicio_novo, fim_novo, motivo, criado_por)
  values (p_contrato, k.membro_id, k.vigencia_inicio, k.vigencia_fim, p_inicio, p_fim, left(trim(p_motivo), 500), private.meu_membro_id());
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.financeiro_vigencia_historico(p_contrato uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.pode('financeiro') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'inicio_anterior', a.inicio_anterior, 'fim_anterior', a.fim_anterior, 'inicio_novo', a.inicio_novo,
      'fim_novo', a.fim_novo, 'motivo', a.motivo, 'criado_em', a.criado_em, 'criado_por', m.nome) order by a.criado_em desc), '[]'::jsonb)
    from public.contrato_vigencia_alteracoes a left join public.membros m on m.id = a.criado_por where a.contrato_id = p_contrato);
end; $$;

revoke all on function public.financeiro_alterar_vigencia(uuid, date, date, text) from public, anon;
revoke all on function public.financeiro_vigencia_historico(uuid) from public, anon;
grant execute on function public.financeiro_alterar_vigencia(uuid, date, date, text) to authenticated;
grant execute on function public.financeiro_vigencia_historico(uuid) to authenticated;

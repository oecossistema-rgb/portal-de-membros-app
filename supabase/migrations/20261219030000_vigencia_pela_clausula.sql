-- Contratos · sincronizar a vigência pela cláusula do contrato (19/12/2026).
-- A tela de Gestão de membros mostra a vigência do portal ao lado da que está escrita na cláusula; só muda quando a equipe confirma.
-- Sincronizar volta o contrato para "segue a cláusula" (vigencia_manual = false) e registra no mesmo histórico da edição manual.
create or replace function public.contrato_sincronizar_vigencia(p_contrato uuid, p_inicio date, p_fim date, p_fonte text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k record;
begin
  if not (private.pode('contratos', 'editar') or private.pode('financeiro', 'editar')) then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  select id, membro_id, vigencia_inicio, vigencia_fim into k from public.contratos where id = p_contrato;
  if k.id is null then return jsonb_build_object('erro', 'Contrato não encontrado.'); end if;
  if p_inicio is null or p_fim is null or p_fim <= p_inicio then return jsonb_build_object('erro', 'A cláusula não tem datas válidas: o fim precisa ser depois do início.'); end if;
  update public.contratos set vigencia_inicio = p_inicio, vigencia_fim = p_fim, vigencia_manual = false where id = p_contrato;
  insert into public.contrato_vigencia_alteracoes (contrato_id, membro_id, inicio_anterior, fim_anterior, inicio_novo, fim_novo, motivo, criado_por)
  values (p_contrato, k.membro_id, k.vigencia_inicio, k.vigencia_fim, p_inicio, p_fim,
          'Sincronizada pela cláusula do contrato' || coalesce(' (' || nullif(left(trim(p_fonte), 120), '') || ')', ''), private.meu_membro_id());
  return jsonb_build_object('ok', true);
end; $$;

-- O histórico de vigência também aparece para quem cuida de contratos.
create or replace function public.financeiro_vigencia_historico(p_contrato uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.pode('financeiro') or private.pode('contratos')) then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'inicio_anterior', a.inicio_anterior, 'fim_anterior', a.fim_anterior, 'inicio_novo', a.inicio_novo,
      'fim_novo', a.fim_novo, 'motivo', a.motivo, 'criado_em', a.criado_em, 'criado_por', m.nome) order by a.criado_em desc), '[]'::jsonb)
    from public.contrato_vigencia_alteracoes a left join public.membros m on m.id = a.criado_por where a.contrato_id = p_contrato);
end; $$;

revoke all on function public.contrato_sincronizar_vigencia(uuid, date, date, text) from public, anon;
grant execute on function public.contrato_sincronizar_vigencia(uuid, date, date, text) to authenticated;

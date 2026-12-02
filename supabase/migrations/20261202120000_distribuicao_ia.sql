-- Distribuição dos membros entre os mentores feita pela IA (com tudo o que se sabe do membro).
-- Ordem de prioridade: ajuste manual > reuniões realizadas (auto) > sugestão da IA.
alter table public.carteira drop constraint if exists carteira_origem_check;
alter table public.carteira add constraint carteira_origem_check check (origem in ('auto', 'manual', 'ia'));
alter table public.carteira add column if not exists motivo text;
alter table public.mentores add column if not exists perfil text;

create or replace function public.aplicar_distribuicao(p_itens jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare it jsonb; v_atual record; v_n int := 0; v_eu uuid := private.meu_membro_id();
begin
  if not (private.is_admin() or exists (select 1 from public.membros m where m.auth_user_id = auth.uid() and m.setor = 'diretoria' and private.pode('carteiras', 'editar'))) then
    return jsonb_build_object('erro', 'Só a Diretoria distribui a carteira.');
  end if;
  for it in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    if not exists (select 1 from public.mentores where membro_id = (it->>'mentor_id')::uuid and ativo) then continue; end if;
    select * into v_atual from public.carteira where membro_id = (it->>'membro_id')::uuid;
    if found and v_atual.origem in ('manual', 'auto') then continue; end if;   -- manual e reuniões prevalecem
    insert into public.carteira (membro_id, mentor_id, origem, motivo) values ((it->>'membro_id')::uuid, (it->>'mentor_id')::uuid, 'ia', left(it->>'motivo', 300))
    on conflict (membro_id) do update set mentor_id = excluded.mentor_id, origem = 'ia', motivo = excluded.motivo, desde = now(), atualizado_em = now();
    if v_atual.mentor_id is distinct from (it->>'mentor_id')::uuid then
      insert into public.carteira_historico (membro_id, de_mentor, para_mentor, origem, quem) values ((it->>'membro_id')::uuid, v_atual.mentor_id, (it->>'mentor_id')::uuid, 'ia', v_eu);
    end if;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'aplicados', v_n);
end; $$;
revoke all on function public.aplicar_distribuicao(jsonb) from public, anon;
grant execute on function public.aplicar_distribuicao(jsonb) to authenticated;

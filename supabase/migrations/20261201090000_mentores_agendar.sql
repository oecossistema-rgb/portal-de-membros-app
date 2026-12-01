-- Agendamento (01/12/2026): o membro vê os mentores para escolher com quem marcar (nome e foto, sem dados internos).
create or replace function public.mentores_para_agendar() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.membro_id, 'nome', m.nome, 'foto_url', m.foto_url) order by t.ordem), '[]'::jsonb)
    from public.mentores t join public.membros m on m.id = t.membro_id
   where t.ativo and (private.membro_ativo() or private.pode('reunioes'));
$$;
revoke execute on function public.mentores_para_agendar() from anon, public;
grant execute on function public.mentores_para_agendar() to authenticated;

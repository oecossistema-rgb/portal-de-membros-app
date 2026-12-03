-- 03/12/2026: reuniões no portal só como agenda (sem resumo). Cada reunião traz o link da sala de quem vai atender.
create or replace function public.minhas_reunioes() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mentor', (select jsonb_build_object('id', t.membro_id, 'nome', mm.nome, 'foto_url', mm.foto_url, 'link_reuniao', t.link_reuniao, 'whatsapp', mm.telefone_whatsapp)
                 from public.carteira c join public.mentores t on t.membro_id = c.mentor_id join public.membros mm on mm.id = t.membro_id
                where c.membro_id = private.meu_membro_id()),
    'reunioes', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'quando', r.quando, 'status', r.status,
                   'mentor', split_part(mm.nome, ' ', 1), 'link', t.link_reuniao) order by r.quando desc)
                 from public.reunioes r left join public.membros mm on mm.id = r.mentor_id left join public.mentores t on t.membro_id = r.mentor_id
                where r.membro_id = private.meu_membro_id() and not r.exemplo and r.status <> 'cancelada'), '[]'::jsonb)
  ) where private.membro_ativo();
$$;

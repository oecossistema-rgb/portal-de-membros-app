-- Pesquisas alcançam quem entra no portal depois da publicação, e o "Ver como" mostra as pesquisas do membro visto.
create or replace function private.cabe_no_publico(p_publico jsonb, m public.membros) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_publico->>'tipo'
    when 'segmento' then m.segmento ilike '%' || coalesce(p_publico->>'valor', '') || '%'
    when 'evento' then exists (select 1 from public.presencas pr where pr.user_id = m.auth_user_id and pr.evento_id::text = p_publico->>'valor')
    when 'lista' then m.id::text in (select jsonb_array_elements_text(coalesce(p_publico->'ids', '[]'::jsonb)))
    else true end;
$$;

create or replace function public.minhas_pesquisas() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.membros; r jsonb;
begin
  select * into m from public.membros where auth_user_id = (select auth.uid());
  -- Quem ganhou acesso depois da publicação entra agora nas pesquisas abertas do seu público.
  if m.id is not null and m.ativo and not m.equipe and not coalesce(m.contrato_pendente, false) then
    insert into public.pesquisa_destinatarios (pesquisa_id, membro_id)
    select p.id, m.id from public.pesquisas p
     where p.status = 'publicada' and (p.prazo is null or p.prazo::date >= current_date) and private.cabe_no_publico(p.publico, m)
    on conflict do nothing;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.titulo, 'descricao', p.descricao, 'anonima', p.anonima, 'prazo', p.prazo,
           'status', p.status, 'respondeu_em', d.respondeu_em, 'blocos', p.blocos,
           'perguntas', (select count(*) from public.pesquisa_perguntas q where q.pesquisa_id = p.id))
           order by (d.respondeu_em is not null), p.publicada_em desc), '[]'::jsonb) into r
    from public.pesquisa_destinatarios d join public.pesquisas p on p.id = d.pesquisa_id
   where d.membro_id = m.id
     and (p.status = 'teste' or (p.status in ('publicada', 'encerrada') and private.membro_ativo()));
  return r;
end; $$;

-- Só leitura, para o "Ver como membro" da equipe.
create or replace function public.pesquisas_do_membro(p_membro uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.titulo, 'descricao', p.descricao, 'anonima', p.anonima, 'prazo', p.prazo,
           'status', p.status, 'respondeu_em', d.respondeu_em,
           'perguntas', (select count(*) from public.pesquisa_perguntas q where q.pesquisa_id = p.id))
           order by p.publicada_em desc), '[]'::jsonb)
    from public.pesquisa_destinatarios d join public.pesquisas p on p.id = d.pesquisa_id
   where private.pode('pesquisas') and d.membro_id = p_membro and p.status = 'publicada';
$$;
revoke execute on function public.minhas_pesquisas(), public.pesquisas_do_membro(uuid) from anon, public;
grant execute on function public.minhas_pesquisas(), public.pesquisas_do_membro(uuid) to authenticated;
revoke execute on function private.cabe_no_publico(jsonb, public.membros) from anon, public;

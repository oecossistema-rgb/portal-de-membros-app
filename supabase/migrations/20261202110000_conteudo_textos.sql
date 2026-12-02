-- Conteúdo (02/12/2026): a frase de abertura da página Conteúdo (título e subtítulo) passa a ser editável pela equipe.
-- O membro lê por esta função (a tabela de configurações é só da equipe).
insert into public.portal_config (chave, valor) values ('conteudo_textos',
  '{"titulo":"Aprenda, reveja e se inspire.","subtitulo":"Episódios do Ecossistema Podcast, conteúdos exclusivos para membros e os melhores momentos da comunidade."}')
  on conflict (chave) do nothing;
create or replace function public.textos_conteudo() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select valor::jsonb from public.portal_config where chave = 'conteudo_textos'), '{}'::jsonb)
   where private.membro_ativo() or private.is_admin();
$$;
revoke execute on function public.textos_conteudo() from anon, public;
grant execute on function public.textos_conteudo() to authenticated;

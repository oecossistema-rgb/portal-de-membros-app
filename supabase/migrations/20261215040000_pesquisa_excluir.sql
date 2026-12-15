-- Excluir pesquisa em qualquer situação (Rodrigo, 14/12/2026): apaga respostas, destinatários e os avisos do sino.
-- Os arquivos enviados pelos membros são removidos antes pelo portal (política abaixo).
create or replace function public.excluir_pesquisa(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.pode('pesquisas', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  if not exists (select 1 from public.pesquisas where id = p_id) then return jsonb_build_object('erro', 'Pesquisa não encontrada.'); end if;
  delete from public.notificacoes where tipo = 'pesquisa' and link = 'pesquisas/' || p_id;
  delete from public.pesquisas where id = p_id;
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.excluir_pesquisa(uuid) from anon, public;
grant execute on function public.excluir_pesquisa(uuid) to authenticated;

drop policy if exists "pesquisa_arquivos_apagar" on storage.objects;
create policy "pesquisa_arquivos_apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'pesquisa-arquivos' and (select private.pode('pesquisas', 'editar')));

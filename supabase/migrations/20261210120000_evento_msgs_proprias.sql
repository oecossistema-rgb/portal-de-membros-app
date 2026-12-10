-- Mensagens próprias de um evento e exclusão de mensagens do padrão por evento (10/12/2026).
alter table public.evento_msg_modelos add column if not exists evento_id text references public.eventos(id) on delete cascade;
create index if not exists evento_msg_modelos_evento_idx on public.evento_msg_modelos (evento_id) where evento_id is not null;
drop policy if exists emm_criar_do_evento on public.evento_msg_modelos;
create policy emm_criar_do_evento on public.evento_msg_modelos for insert to authenticated
  with check (evento_id is not null and (select private.pode('disparos', 'editar')));
drop policy if exists emm_apagar_do_evento on public.evento_msg_modelos;
create policy emm_apagar_do_evento on public.evento_msg_modelos for delete to authenticated
  using (evento_id is not null and (select private.pode('disparos', 'editar')));
grant insert, delete on public.evento_msg_modelos to authenticated;
grant usage on sequence public.evento_msg_modelos_id_seq to authenticated;
alter table public.evento_msgs drop constraint if exists evento_msgs_status_check;
alter table public.evento_msgs add constraint evento_msgs_status_check check (status = any (array['programada','enviada','falhou','desligada','pulada','pausada','excluida']));
-- O gatilho evento_msgs_fluxo_revisar passou a ignorar também o status 'excluida' (excluir não tira o fluxo do ar).
-- No ONE, one.vigia_rodar() considera a mensagem própria só no evento dela (mo.evento_id is null or mo.evento_id = ev.id).
notify pgrst, 'reload schema';

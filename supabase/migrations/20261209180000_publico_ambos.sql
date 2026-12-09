-- 09/12/2026: mensagem programada pode sair no grupo e no privado ao mesmo tempo.
alter table public.evento_msgs drop constraint if exists evento_msgs_publico_check;
alter table public.evento_msgs add constraint evento_msgs_publico_check check (publico in ('grupo', 'inscritos', 'ambos'));

-- 09/12/2026: no individual, inscritos do evento ou todos os membros.
alter table public.evento_msgs add column if not exists individual text check (individual in ('inscritos', 'todos'));

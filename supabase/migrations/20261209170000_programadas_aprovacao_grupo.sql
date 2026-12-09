-- 09/12/2026: aprovação das mensagens programadas; disparo para grupo; destino por mensagem.
alter table public.evento_msgs add column if not exists aprovada_em timestamptz, add column if not exists aprovada_por text;
alter table public.wa_envios alter column membro_id drop not null;
alter table public.evento_msgs add column if not exists publico text check (publico in ('grupo', 'inscritos')), add column if not exists grupo_id text, add column if not exists grupo_nome text;

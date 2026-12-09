-- 09/12/2026: arquivos do evento (qualquer tipo) e mídia nas mensagens programadas.
alter table public.eventos add column if not exists midias jsonb not null default '[]'::jsonb;
alter table public.evento_msg_modelos add column if not exists usa_arte boolean not null default false;
alter table public.evento_msgs add column if not exists midia_url text, add column if not exists midia_nome text, add column if not exists midia_tipo text, add column if not exists sem_midia boolean not null default false;
update public.evento_msg_modelos set usa_arte = true where chave = 'anuncio' and trilha in ('growth', 'conselho', 'imersao');
update storage.buckets set allowed_mime_types = null where id = 'portal-midia';

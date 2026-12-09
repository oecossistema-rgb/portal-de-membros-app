-- 09/12/2026: registro das mensagens programadas enviadas (evita envio duplicado).
create table if not exists public.evento_msg_envios (evento_id text not null references public.eventos(id) on delete cascade, chave text not null, destino text not null, ok boolean not null, erro text, momento timestamptz not null default now(), primary key (evento_id, chave, destino));

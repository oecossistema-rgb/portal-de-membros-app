-- 09/12/2026: tipo de evento "outros" liberado para cadastrar eventos fora das 4 trilhas.
alter table public.eventos drop constraint if exists eventos_trilha_check;
alter table public.eventos add constraint eventos_trilha_check check (trilha = any (array['imersao','business-day','growth','conselho','outros']));

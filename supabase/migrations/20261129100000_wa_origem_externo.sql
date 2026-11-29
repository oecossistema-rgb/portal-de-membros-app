-- Conversas (29/11/2026): mensagens enviadas pelo próprio número fora do portal (Kommo ou celular) também entram na conversa.
alter table public.wa_mensagens drop constraint if exists wa_mensagens_origem_check;
alter table public.wa_mensagens add constraint wa_mensagens_origem_check check (origem in ('chat', 'disparo', 'externo'));

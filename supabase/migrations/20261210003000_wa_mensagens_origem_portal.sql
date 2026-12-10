-- Correção (10/12/2026): o "Falar com a equipe" do chat de ajuda grava a mensagem com origem 'portal',
-- que a regra da tabela ainda não aceitava.
alter table public.wa_mensagens drop constraint wa_mensagens_origem_check;
alter table public.wa_mensagens add constraint wa_mensagens_origem_check check (origem = any (array['chat', 'disparo', 'externo', 'portal']));

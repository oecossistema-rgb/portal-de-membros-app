-- Aplicada pelo painel em 16/12/2026: comentário do chamado pode ser do tipo "mensagem" (enviada ao membro no WhatsApp pelo chamado).
alter table public.chamado_comentarios drop constraint chamado_comentarios_tipo_check;
alter table public.chamado_comentarios add constraint chamado_comentarios_tipo_check check (tipo in ('comentario', 'sistema', 'mensagem'));

-- Aviso do Claude no WhatsApp do Rodrigo (28/11/2026): quando o Claude precisa de uma ação no chat (aprovar, clicar,
-- responder), manda um aviso curto. Quem recebe fica na configuração; o envio só sai pelo banco (código interno).
insert into public.portal_config (chave, valor) values ('aviso_claude_membro', '684753c8-8456-47fd-9b91-d76debfd29ff')
on conflict (chave) do update set valor = excluded.valor;
create or replace function private.avisar_claude(p_texto text) returns void
language sql security definer set search_path = '' as $$
  select private.chamar_funcao('whatsapp', jsonb_build_object('aviso_claude', p_texto));
$$;

-- Zoom → portal (29/11/2026). As credenciais do app "Portal Ecossistema - Resumos" ficam no cofre do banco
-- (zoom_account_id, zoom_client_id, zoom_client_secret, zoom_webhook_token); os valores NÃO ficam no repositório.
create or replace function public.segredos_zoom() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb) from vault.decrypted_secrets
   where name in ('zoom_account_id', 'zoom_client_id', 'zoom_client_secret', 'zoom_webhook_token');
$$;
revoke execute on function public.segredos_zoom() from anon, authenticated, public;
grant execute on function public.segredos_zoom() to service_role;

create or replace function public.posso_editar_reunioes() returns boolean
language sql stable security definer set search_path = '' as $$ select private.pode('reunioes', 'editar'); $$;
revoke execute on function public.posso_editar_reunioes() from anon, public;
grant execute on function public.posso_editar_reunioes() to authenticated;

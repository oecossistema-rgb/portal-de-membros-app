-- Greenn → portal (29/11/2026). O código compartilhado com o worker assessor-kommo-monitor ("greenn_portal")
-- foi criado direto no cofre do banco e no worker; o valor NÃO fica no repositório.
create or replace function public.segredo_greenn() returns text language sql stable security definer set search_path = '' as $$ select decrypted_secret from vault.decrypted_secrets where name = 'greenn_portal'; $$;
revoke execute on function public.segredo_greenn() from anon, authenticated, public;
grant execute on function public.segredo_greenn() to service_role;

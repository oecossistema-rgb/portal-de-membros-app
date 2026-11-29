-- Indicações → Kommo (29/11/2026). O segredo compartilhado com o worker acompanhamento-business ("acomp_portal")
-- foi criado direto no cofre do banco e no worker; o valor NÃO fica no repositório.
create or replace function public.segredo_acomp() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'acomp_portal';
$$;
revoke execute on function public.segredo_acomp() from anon, authenticated, public;
grant execute on function public.segredo_acomp() to service_role;

create or replace function private.indicacao_para_kommo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.exemplo then perform private.chamar_funcao('indicacoes-kommo', jsonb_build_object('indicacao', new.id)); end if;
  return new;
end; $$;
drop trigger if exists indicacao_para_kommo on public.indicacoes;
create trigger indicacao_para_kommo after insert on public.indicacoes for each row execute function private.indicacao_para_kommo();

create or replace function public.indicacao_textos() returns jsonb
language sql stable security definer set search_path = '' as $$
  select (c.valor::jsonb) || jsonb_build_object('codigo', left(replace(m.id::text, '-', ''), 8), 'membro_nome', m.nome, 'membro_whatsapp', m.telefone_whatsapp,
    'whatsapp_ecossistema', (select valor from public.portal_config where chave = 'whatsapp_ecossistema'))
    from public.portal_config c, public.membros m
   where c.chave = 'indicacao_textos' and m.id = private.meu_membro_id() and m.ativo;
$$;

-- Quem registrou a reunião ou o contato é preenchido pelo banco (a tela não precisa mandar).
create or replace function private.carimbar_autor() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'reunioes' and new.criado_por is null then new.criado_por := private.meu_membro_id(); end if;
  if tg_table_name = 'interacoes' and new.autor_id is null then new.autor_id := private.meu_membro_id(); end if;
  return new;
end; $$;
drop trigger if exists carimbar_autor on public.reunioes;
create trigger carimbar_autor before insert on public.reunioes for each row execute function private.carimbar_autor();
drop trigger if exists carimbar_autor on public.interacoes;
create trigger carimbar_autor before insert on public.interacoes for each row execute function private.carimbar_autor();

-- Saldo de créditos da IA (aprovado por Rodrigo em 15/12/2026): a Anthropic não informa o saldo pela API, só o gasto.
-- A equipe registra o saldo de partida e cada recarga; o vigia desconta o gasto real (relatório de custos da Anthropic)
-- e avisa por faixa (US$ 20 / 10 / 5) no portal e no WhatsApp dos sócios. Se a IA recusar por falta de crédito,
-- o vigia avisa na hora e abre um chamado.

create table if not exists public.ia_creditos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('saldo', 'recarga')),
  valor_usd numeric(10,2) not null check (valor_usd >= 0),
  momento timestamptz not null default now(),
  gasto_dia_no_momento numeric(10,4),  -- quanto já tinha sido gasto no dia (UTC) na hora do registro; evita descontar duas vezes
  obs text,
  registrado_por uuid references public.membros(id) on delete set null
);
alter table public.ia_creditos enable row level security;
create policy ia_creditos_ver on public.ia_creditos for select to authenticated using ((select private.pode('saude')));
grant select on public.ia_creditos to authenticated;

-- Aviso no WhatsApp dos sócios (os mesmos do ONE: one.automacoes 'agente' -> config.pessoas). Só pelo vigia.
create or replace function public.ia_avisar_socios(p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_pessoas jsonb;
begin
  select config->'pessoas' into v_pessoas from one.automacoes where id = 'agente';
  if v_pessoas is null or jsonb_array_length(v_pessoas) = 0 then return; end if;
  perform private.chamar_funcao('whatsapp', jsonb_build_object('aviso_one', p_texto, 'pessoas', v_pessoas));
end; $$;
revoke execute on function public.ia_avisar_socios(text) from anon, authenticated, public;
grant execute on function public.ia_avisar_socios(text) to service_role;

-- Chamado automático (um aberto por vez para o mesmo problema).
create or replace function public.ia_abrir_chamado(p_titulo text, p_descricao text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.chamados where origem = 'automatico' and titulo = p_titulo and status <> 'resolvido') then return; end if;
  insert into public.chamados (assunto, titulo, descricao, origem, prazo) values ('outros', p_titulo, p_descricao, 'automatico', current_date);
end; $$;
revoke execute on function public.ia_abrir_chamado(text, text) from anon, authenticated, public;
grant execute on function public.ia_abrir_chamado(text, text) to service_role;

insert into public.portal_config (chave, valor) values ('ia_saldo_aviso', '{"nivel": "ok"}') on conflict (chave) do nothing;

-- Gasto do portal (tokens x preço) desde um momento: usado quando a chave de administrador da Anthropic não está cadastrada.
create or replace function public.ia_gasto_portal_desde(p_desde timestamptz) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((private.custo_ia(p_desde)->>'custo_usd')::numeric, 0);
$$;
revoke execute on function public.ia_gasto_portal_desde(timestamptz) from anon, authenticated, public;
grant execute on function public.ia_gasto_portal_desde(timestamptz) to service_role;
grant select, insert on public.ia_creditos to service_role;

-- Saldo de partida: o do console em 15/12/2026, 07h41 (print do Rodrigo). Substitui o teste de 25/11 (portal_config.ia_saldo).
insert into public.ia_creditos (tipo, valor_usd, momento, obs)
select 'saldo', 5.68, '2026-12-15T10:41:00Z', 'Saldo do console da Anthropic informado pelo Rodrigo (15/12, 07h41)'
where not exists (select 1 from public.ia_creditos);

-- O vigia grava o último aviso enviado (upsert precisa de insert).
grant insert on public.portal_config to service_role;

-- Agente da Administração (09/12/2026), etapa 1: só consulta.
-- Quem usa: os membros listados em portal_config.agente_admin.membros (Rodrigo e Mennandro).
-- Teto de gasto no mês em portal_config.agente_admin.teto_usd_mes.

insert into public.portal_config (chave, valor)
values ('agente_admin', jsonb_build_object(
  'ligado', true,
  'teto_usd_mes', 10,
  'membros', (select coalesce(jsonb_agg(id), '[]'::jsonb) from public.membros where is_admin and nome in ('Rodrigo Aureliano', 'Mennandro Machado'))
)::text)
on conflict (chave) do nothing;

create table if not exists public.agente_admin_log (
  id bigint generated always as identity primary key,
  membro_id uuid references public.membros(id) on delete set null,
  pergunta text not null,
  resposta text,
  ferramentas text[] default '{}',
  entrada int default 0,
  saida int default 0,
  custo_usd numeric(10,5) default 0,
  erro text,
  criado_em timestamptz not null default now()
);
alter table public.agente_admin_log enable row level security;
revoke all on public.agente_admin_log from anon, authenticated;

-- Diz à tela se o usuário logado pode usar o agente (não revela a lista).
create or replace function public.agente_admin_liberado()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select (valor::jsonb -> 'membros') ? (private.meu_membro_id())::text
       and coalesce((valor::jsonb ->> 'ligado')::boolean, true)
    from public.portal_config where chave = 'agente_admin'
  ), false);
$$;
revoke all on function public.agente_admin_liberado() from public, anon;
grant execute on function public.agente_admin_liberado() to authenticated;

notify pgrst, 'reload schema';

-- Leitura pelo agente (função no servidor): permissões explícitas.
grant select, insert on public.agente_admin_log to service_role;
grant select on public.portal_acessos, public.portal_alertas, public.portal_vigia to service_role;
notify pgrst, 'reload schema';

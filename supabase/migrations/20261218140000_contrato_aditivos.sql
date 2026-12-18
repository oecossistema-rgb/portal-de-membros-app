-- Aditivo de contrato (18/12/2026): termo aditivo em texto livre, ligado a um contrato assinado ou aguardando assinaturas.
-- Fica numa tabela própria para não mexer no que vale para o contrato: vigência, renovação, "uma linha por membro" da
-- lista e boas-vindas continuam olhando só para public.contratos.
-- Fluxo: Em revisão (equipe escreve o que muda e confere as partes) -> Aguardando assinaturas (Autentique, mesmas partes
-- do contrato: participante(s), Mennandro e testemunhas) -> Assinado. Quem grava é a função "contratos" (service_role);
-- a tela da equipe só lê.
create table if not exists public.contrato_aditivos (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references public.contratos(id) on delete cascade,
  membro_id uuid not null references public.membros(id) on delete cascade,
  numero integer not null,
  status text not null default 'revisao' check (status in ('revisao', 'enviado', 'assinado', 'cancelado')),
  alteracoes text not null default '',
  dados jsonb,
  texto text,
  autentique_id text,
  autentique_teste boolean not null default false,
  assinaturas jsonb,
  arquivo_path text,
  assinado_path text,
  enviado_em timestamptz,
  assinado_em timestamptz,
  verificado_em timestamptz,
  criado_por uuid,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists contrato_aditivos_contrato_idx on public.contrato_aditivos (contrato_id);
create index if not exists contrato_aditivos_enviado_idx on public.contrato_aditivos (status) where status = 'enviado';

create or replace function private.contrato_aditivo_atualizado() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  return new;
end; $$;
drop trigger if exists contrato_aditivo_atualizado on public.contrato_aditivos;
create trigger contrato_aditivo_atualizado before update on public.contrato_aditivos
  for each row execute function private.contrato_aditivo_atualizado();

alter table public.contrato_aditivos enable row level security;
revoke all on public.contrato_aditivos from anon, authenticated;
grant select on public.contrato_aditivos to authenticated;
grant all on public.contrato_aditivos to service_role;
drop policy if exists contrato_aditivos_admin_le on public.contrato_aditivos;
create policy contrato_aditivos_admin_le on public.contrato_aditivos for select to authenticated
  using ((select private.is_admin()));

-- Financeiro do portal (08/12/2026), etapa básica.
-- Cada contrato assinado vira uma cobrança acompanhada: assinatura recorrente na Greenn, situação
-- (em dia, a vencer, vencido, inadimplente) calculada a partir dos pagamentos que a Greenn já manda.
-- O envio automático do link e dos lembretes ao membro nasce DESLIGADO (portal_config.cobranca.envio_automatico).

insert into public.portal_config (chave, valor)
values ('cobranca', '{"envio_automatico": false, "dias_inadimplente": 15, "lembrete_dias_antes": 3}')
on conflict (chave) do nothing;

-- Ofertas de assinatura da Greenn (cadastradas uma vez pela equipe; depois lidas pela API).
create table if not exists public.cobranca_ofertas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null check (tipo in ('adesao_mensalidade', 'mensalidade')),
  valor_mensal numeric(10,2),
  link_greenn text not null check (link_greenn ~ '^https://'),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table public.cobranca_ofertas enable row level security;
create policy co_ver on public.cobranca_ofertas for select using ((select private.pode('financeiro')));
create policy co_editar on public.cobranca_ofertas for all using ((select private.pode('financeiro', 'editar'))) with check ((select private.pode('financeiro', 'editar')));

create table if not exists public.cobrancas (
  id uuid primary key default gen_random_uuid(),
  membro_id uuid not null references public.membros(id) on delete cascade,
  contrato_id uuid unique references public.contratos(id) on delete set null,
  tipo text not null default 'mensalidade' check (tipo in ('adesao_mensalidade', 'mensalidade')),
  origem text not null default 'novo' check (origem in ('novo', 'existente')),
  oferta_id uuid references public.cobranca_ofertas(id),
  status text not null default 'aguardando_envio'
    check (status in ('aguardando_envio', 'aguardando_pagamento', 'em_dia', 'a_vencer', 'vencido', 'inadimplente', 'encerrada')),
  primeiro_vencimento date,
  proximo_vencimento date,
  ultimo_pagamento_em timestamptz,
  ultimo_valor numeric(10,2),
  dias_atraso int not null default 0,
  link_enviado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists cobrancas_membro_idx on public.cobrancas (membro_id);
alter table public.cobrancas enable row level security;
create policy cb_ver on public.cobrancas for select using ((select private.pode('financeiro')));
create policy cb_editar on public.cobrancas for update using ((select private.pode('financeiro', 'editar')));

-- Registro de cada mensagem de cobrança (acompanhamento da equipe).
create table if not exists public.cobranca_mensagens (
  id bigint generated always as identity primary key,
  cobranca_id uuid not null references public.cobrancas(id) on delete cascade,
  tipo text not null check (tipo in ('link', 'lembrete_antes', 'lembrete_atraso', 'aviso_inadimplente')),
  status text not null default 'pendente' check (status in ('pendente', 'enviado', 'falhou', 'nao_enviado')),
  motivo text,
  momento timestamptz not null default now()
);
alter table public.cobranca_mensagens enable row level security;
create policy cm_ver on public.cobranca_mensagens for select using ((select private.pode('financeiro')));

-- Calcula a situação de uma cobrança a partir dos pagamentos da Greenn do membro.
create or replace function private.atualizar_cobranca(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c record; cfg jsonb; ult record; v_prox date; v_status text; v_atraso int; v_fim date;
begin
  select * into c from public.cobrancas where id = p_id;
  if not found then return; end if;
  cfg := coalesce((select valor::jsonb from public.portal_config where chave = 'cobranca'), '{}'::jsonb);
  select vigencia_fim into v_fim from public.contratos where id = c.contrato_id;
  select pago_em, valor into ult from public.pagamentos_greenn
   where membro_id = c.membro_id and status = 'paid' and not exemplo and tipo in ('adesao', 'mensalidade', 'conferir')
   order by pago_em desc nulls last limit 1;
  if v_fim is not null and v_fim < current_date then
    v_status := 'encerrada'; v_prox := null; v_atraso := 0;
  elsif ult.pago_em is null then
    v_prox := c.primeiro_vencimento;
    v_atraso := greatest(0, current_date - coalesce(v_prox, current_date));
    v_status := case
      when c.link_enviado_em is null and c.origem = 'novo' then 'aguardando_envio'
      when v_prox is null or v_atraso = 0 then 'aguardando_pagamento'
      when v_atraso >= coalesce((cfg->>'dias_inadimplente')::int, 15) then 'inadimplente'
      else 'vencido' end;
  else
    v_prox := ((ult.pago_em at time zone 'America/Bahia')::date + interval '1 month')::date;
    v_atraso := greatest(0, current_date - v_prox);
    v_status := case
      when v_atraso >= coalesce((cfg->>'dias_inadimplente')::int, 15) then 'inadimplente'
      when v_atraso > 0 then 'vencido'
      when v_prox - current_date <= coalesce((cfg->>'lembrete_dias_antes')::int, 3) then 'a_vencer'
      else 'em_dia' end;
  end if;
  update public.cobrancas set status = v_status, proximo_vencimento = v_prox, dias_atraso = v_atraso,
         ultimo_pagamento_em = ult.pago_em, ultimo_valor = ult.valor, atualizado_em = now()
   where id = p_id and (status, proximo_vencimento, dias_atraso, ultimo_pagamento_em)
         is distinct from (v_status, v_prox, v_atraso, ult.pago_em);
end; $$;

create or replace function private.atualizar_cobrancas()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select id from public.cobrancas where status <> 'encerrada' loop
    perform private.atualizar_cobranca(r.id); n := n + 1;
  end loop;
  return n;
end; $$;

-- Contrato assinado (todas as assinaturas voltaram) -> nasce a cobrança.
create or replace function private.cobranca_do_contrato()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if new.status = 'assinado' and (tg_op = 'INSERT' or old.status is distinct from 'assinado') and new.membro_id is not null then
    insert into public.cobrancas (membro_id, contrato_id, tipo, origem, primeiro_vencimento)
    values (new.membro_id, new.id, case when new.renovacao_de is null then 'adesao_mensalidade' else 'mensalidade' end, 'novo',
            coalesce(new.vigencia_inicio, current_date))
    on conflict (contrato_id) do nothing
    returning id into v_id;
    if v_id is not null then perform private.atualizar_cobranca(v_id); end if;
  end if;
  return new;
end; $$;
drop trigger if exists contratos_cobranca on public.contratos;
create trigger contratos_cobranca after insert or update of status on public.contratos
  for each row execute function private.cobranca_do_contrato();

-- Pagamento novo ou atualizado da Greenn -> recalcula a cobrança do membro.
create or replace function private.cobranca_do_pagamento()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.membro_id is null or new.exemplo then return new; end if;
  for r in select id from public.cobrancas where membro_id = new.membro_id and status <> 'encerrada' loop
    perform private.atualizar_cobranca(r.id);
  end loop;
  return new;
end; $$;
drop trigger if exists pagamentos_cobranca on public.pagamentos_greenn;
create trigger pagamentos_cobranca after insert or update of status, membro_id, pago_em on public.pagamentos_greenn
  for each row execute function private.cobranca_do_pagamento();

-- Contratos já assinados e em vigor entram como acompanhamento (sem envio de link: já pagam pela Greenn).
insert into public.cobrancas (membro_id, contrato_id, tipo, origem, primeiro_vencimento)
select distinct on (ct.membro_id) ct.membro_id, ct.id, 'mensalidade', 'existente', coalesce(ct.vigencia_inicio, ct.assinado_em::date)
  from public.contratos ct
 where ct.status = 'assinado' and ct.membro_id is not null and (ct.vigencia_fim is null or ct.vigencia_fim >= current_date)
 order by ct.membro_id, ct.vigencia_inicio desc nulls last
on conflict (contrato_id) do nothing;
select private.atualizar_cobrancas();

-- Rotina diária (6h10 Bahia = 9h10 UTC).
select cron.schedule('portal-cobrancas', '10 9 * * *', $$select private.atualizar_cobrancas()$$);

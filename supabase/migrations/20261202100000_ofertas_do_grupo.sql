-- Ofertas do grupo dos membros (02/12/2026): quando um membro divulga uma oferta no grupo do WhatsApp
-- "ECOSSISTEMA MASTER BUSINESS (membros)", a IA monta um rascunho da oferta no perfil dele. A equipe aprova antes de publicar.
-- Mensagens que não são oferta não são guardadas. Depois da decisão, o texto original é apagado (fica só a oferta).
insert into public.portal_config (chave, valor) values ('grupo_membros_whatsapp', '120363198790142880-group')
  on conflict (chave) do nothing;

create table if not exists public.ofertas_sugeridas (
  id uuid primary key default gen_random_uuid(),
  membro_id uuid not null references public.membros(id) on delete cascade,
  zapi_id text unique,
  momento timestamptz not null default now(),
  texto_original text,
  imagem_url text,
  tipo text not null default 'servico' check (tipo in ('produto', 'servico')),
  titulo text, descricao text, preco text, link text, condicao_membro text,
  status text not null default 'nova' check (status in ('nova', 'aprovada', 'descartada')),
  oferta_id uuid references public.ofertas(id) on delete set null,
  decidido_por uuid references public.membros(id) on delete set null,
  decidido_em timestamptz,
  criado_em timestamptz not null default now()
);
alter table public.ofertas_sugeridas enable row level security;
grant select on public.ofertas_sugeridas to authenticated;
drop policy if exists "sugeridas_equipe" on public.ofertas_sugeridas;
create policy "sugeridas_equipe" on public.ofertas_sugeridas for select to authenticated using (private.is_admin());

-- Aprovar: vira oferta no perfil do membro (com os textos ajustados pela equipe). Descartar: só some da fila.
create or replace function public.decidir_oferta_sugerida(p_id uuid, p_aprovar boolean, p_oferta jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record; v_oferta uuid; v_eu uuid := private.meu_membro_id();
begin
  if not private.is_admin() then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  select * into s from public.ofertas_sugeridas where id = p_id and status = 'nova';
  if not found then return jsonb_build_object('erro', 'Sugestão não encontrada ou já decidida.'); end if;
  if p_aprovar then
    insert into public.ofertas (membro_id, tipo, titulo, descricao, preco, link, condicao_membro, imagem_url)
    values (s.membro_id,
            coalesce(nullif(p_oferta->>'tipo', ''), s.tipo),
            left(coalesce(nullif(trim(p_oferta->>'titulo'), ''), s.titulo), 90),
            left(coalesce(nullif(trim(p_oferta->>'descricao'), ''), s.descricao), 1200),
            nullif(trim(coalesce(p_oferta->>'preco', s.preco, '')), ''),
            nullif(trim(coalesce(p_oferta->>'link', s.link, '')), ''),
            nullif(trim(coalesce(p_oferta->>'condicao_membro', s.condicao_membro, '')), ''),
            s.imagem_url)
    returning id into v_oferta;
  end if;
  update public.ofertas_sugeridas set status = case when p_aprovar then 'aprovada' else 'descartada' end, oferta_id = v_oferta,
         texto_original = null, decidido_por = v_eu, decidido_em = now() where id = p_id;
  return jsonb_build_object('ok', true, 'oferta', v_oferta);
end; $$;
revoke execute on function public.decidir_oferta_sugerida(uuid, boolean, jsonb) from anon, public;
grant execute on function public.decidir_oferta_sugerida(uuid, boolean, jsonb) to authenticated;

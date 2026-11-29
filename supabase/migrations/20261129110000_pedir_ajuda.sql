-- Fase 2 · Etapa 7 (29/11/2026): Pedir Ajuda (substitui "Soluções Compatíveis").
-- O membro pede ajuda à comunidade; pode deixar o nome fora da LISTA PÚBLICA. Quem clica "Posso ajudar" sempre sabe quem pediu
-- (decisão de 28/11) e a conversa abre no WhatsApp. Avisa no sino de todos e no grupo da equipe. Até liberar, só a equipe vê.
-- Dados-modelo: exemplo = true, só a equipe vê, somem no primeiro pedido real.

create table if not exists public.pedidos_ajuda (
  id uuid primary key default gen_random_uuid(),
  membro_id uuid not null references public.membros(id) on delete cascade,
  texto text not null check (length(trim(texto)) between 10 and 1000),
  tema text not null default 'outro' check (tema in ('vendas', 'gestao', 'pessoas', 'juridico', 'financas', 'marketing', 'tecnologia', 'outro')),
  mostrar_nome boolean not null default true,
  status text not null default 'aberto' check (status in ('aberto', 'resolvido')),
  ajudou_id uuid references public.membros(id) on delete set null,
  agradecimento text,
  resolvido_em timestamptz,
  exemplo boolean not null default false,
  criado_em timestamptz not null default now()
);
create index if not exists pedidos_ajuda_criado_idx on public.pedidos_ajuda (criado_em desc);
create table if not exists public.pedidos_ajuda_ofertas (
  pedido_id uuid not null references public.pedidos_ajuda(id) on delete cascade,
  membro_id uuid not null references public.membros(id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (pedido_id, membro_id)
);
alter table public.pedidos_ajuda enable row level security;
alter table public.pedidos_ajuda_ofertas enable row level security;
grant select, update, delete on public.pedidos_ajuda, public.pedidos_ajuda_ofertas to authenticated;
grant all on public.pedidos_ajuda, public.pedidos_ajuda_ofertas to service_role;
-- Leitura direta só para a equipe com permissão; membros leem pela função (que esconde o nome quando pedido).
create policy "pedidos_equipe" on public.pedidos_ajuda for select to authenticated using ((select private.pode('pedidos_ajuda')));
create policy "pedidos_equipe_editar" on public.pedidos_ajuda for update to authenticated using ((select private.pode('pedidos_ajuda', 'editar'))) with check ((select private.pode('pedidos_ajuda', 'editar')));
create policy "pedidos_equipe_apagar" on public.pedidos_ajuda for delete to authenticated using ((select private.pode('pedidos_ajuda', 'editar')));
create policy "ofertas_ajuda_equipe" on public.pedidos_ajuda_ofertas for select to authenticated using ((select private.pode('pedidos_ajuda')));

insert into public.portal_config (chave, valor) values ('pedir_ajuda', '{"liberada": false}') on conflict (chave) do nothing;
create or replace function private.pedir_ajuda_liberada() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (valor::jsonb->>'liberada')::boolean from public.portal_config where chave = 'pedir_ajuda'), false);
$$;
create or replace function public.pedir_ajuda_liberada() returns boolean language sql stable security definer set search_path = '' as $$
  select private.pedir_ajuda_liberada();
$$;
revoke execute on function public.pedir_ajuda_liberada() from anon, public;
grant execute on function public.pedir_ajuda_liberada() to authenticated;

-- Sino: notificações de pedido de ajuda (para todos) e "Fulano quer te ajudar" (só para quem pediu).
alter table public.notificacoes drop constraint if exists notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in ('oferta', 'aviso', 'ajuda'));
alter table public.notificacoes add column if not exists para_membro uuid references public.membros(id) on delete cascade;
alter table public.notificacoes add column if not exists pedido_id uuid references public.pedidos_ajuda(id) on delete cascade;

create or replace function public.minhas_notificacoes() returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare v_id uuid; v_visto timestamptz; v_admin boolean; r jsonb;
begin
  select m.id, m.notificacoes_vistas_em, m.is_admin into v_id, v_visto, v_admin
    from public.membros m where m.auth_user_id = auth.uid() and m.ativo;
  if v_id is null or not (v_admin or private.membro_ativo()) then return jsonb_build_object('itens', '[]'::jsonb, 'novas', 0); end if;
  with n as (
    select n.* from public.notificacoes n
      left join public.ofertas o on o.id = n.oferta_id
      left join public.pedidos_ajuda p on p.id = n.pedido_id
     where n.autor_id is distinct from v_id
       and (n.para_membro is null or n.para_membro = v_id)
       and (n.oferta_id is null or (o.ativo and (v_admin or private.ofertas_liberada())))
       and (n.pedido_id is null or (not p.exemplo and (v_admin or private.pedir_ajuda_liberada())))
     order by n.criado_em desc limit 30
  )
  select jsonb_build_object(
    'novas', (select count(*) from n where n.criado_em > v_visto),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'tipo', n.tipo, 'etiqueta', n.etiqueta, 'titulo', n.titulo, 'quem', n.quem,
               'texto', n.texto, 'link', n.link, 'criado_em', n.criado_em, 'nova', n.criado_em > v_visto) order by n.criado_em desc) from n), '[]'::jsonb)
  ) into r;
  return r;
end; $function$;

create or replace function private.tema_rotulo(t text) returns text language sql immutable set search_path = '' as $$
  select case t when 'vendas' then 'Vendas' when 'gestao' then 'Gestão' when 'pessoas' then 'Pessoas' when 'juridico' then 'Jurídico'
    when 'financas' then 'Finanças' when 'marketing' then 'Marketing' when 'tecnologia' then 'Tecnologia' else 'Outro' end;
$$;

-- Pedido novo: sino para todos + aviso no grupo da equipe.
create or replace function private.pedido_ajuda_avisar() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_quem text;
begin
  if new.exemplo then return new; end if;
  select case when new.mostrar_nome then m.nome || coalesce(' · ' || nullif(trim(m.empresa), ''), '') else 'Um membro do Ecossistema' end
    into v_quem from public.membros m where m.id = new.membro_id;
  insert into public.notificacoes (tipo, etiqueta, titulo, quem, texto, link, autor_id, pedido_id)
  values ('ajuda', 'Pedido de ajuda · ' || private.tema_rotulo(new.tema), private.resumo(new.texto, 70), v_quem, null, 'ajuda/' || new.id, new.membro_id, new.id);
  perform private.chamar_funcao('whatsapp', jsonb_build_object('pedido_ajuda', new.id));
  return new;
end; $$;
drop trigger if exists pedido_ajuda_avisar on public.pedidos_ajuda;
create trigger pedido_ajuda_avisar after insert on public.pedidos_ajuda for each row execute function private.pedido_ajuda_avisar();
drop trigger if exists registrar_atividade on public.pedidos_ajuda;
create trigger registrar_atividade after insert or update or delete on public.pedidos_ajuda for each row execute function private.registrar_atividade();

create or replace function public.pedir_ajuda(p_texto text, p_tema text, p_mostrar_nome boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := private.meu_membro_id(); v_novo uuid;
begin
  if v_id is null or not private.membro_ativo() then return jsonb_build_object('erro', 'Somente membros podem pedir ajuda.'); end if;
  if length(trim(coalesce(p_texto, ''))) < 10 then return jsonb_build_object('erro', 'Conte um pouco mais sobre o desafio (pelo menos uma frase).'); end if;
  if (select count(*) from public.pedidos_ajuda where membro_id = v_id and criado_em > now() - interval '1 day') >= 5 then
    return jsonb_build_object('erro', 'Limite de 5 pedidos por dia.');
  end if;
  delete from public.pedidos_ajuda where exemplo;
  insert into public.pedidos_ajuda (membro_id, texto, tema, mostrar_nome)
  values (v_id, trim(p_texto), case when p_tema in ('vendas','gestao','pessoas','juridico','financas','marketing','tecnologia') then p_tema else 'outro' end, coalesce(p_mostrar_nome, true))
  returning id into v_novo;
  return jsonb_build_object('ok', true, 'id', v_novo);
end; $$;

-- Lista para a tela: abertos + resolvidos dos últimos 30 dias. Nome escondido quando o membro pediu (exceto para ele e a equipe).
create or replace function public.lista_pedidos_ajuda() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid := private.meu_membro_id(); v_equipe boolean := private.pode('pedidos_ajuda');
begin
  if not (v_equipe or (private.membro_ativo() and private.pedir_ajuda_liberada())) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x order by x->>'status', x->>'criado_em' desc) from (
    select jsonb_build_object(
      'id', p.id, 'texto', p.texto, 'tema', p.tema, 'status', p.status, 'criado_em', p.criado_em, 'exemplo', p.exemplo,
      'meu', p.membro_id = v_id, 'mostrar_nome', p.mostrar_nome,
      'autor', case when p.mostrar_nome or p.membro_id = v_id or v_equipe then jsonb_build_object('nome', m.nome, 'empresa', m.empresa, 'foto_url', m.foto_url) else null end,
      'ajudas', (select count(*) from public.pedidos_ajuda_ofertas o where o.pedido_id = p.id),
      'eu_ajudo', exists (select 1 from public.pedidos_ajuda_ofertas o where o.pedido_id = p.id and o.membro_id = v_id),
      'ajudantes', case when p.membro_id = v_id or v_equipe then (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'nome', h.nome, 'empresa', h.empresa, 'foto_url', h.foto_url, 'whatsapp', h.telefone_whatsapp) order by o.criado_em), '[]'::jsonb)
        from public.pedidos_ajuda_ofertas o join public.membros h on h.id = o.membro_id where o.pedido_id = p.id) else null end,
      'ajudou', (select h.nome from public.membros h where h.id = p.ajudou_id), 'agradecimento', p.agradecimento
    ) as x
    from public.pedidos_ajuda p join public.membros m on m.id = p.membro_id
    where (not p.exemplo or v_equipe) and (p.status = 'aberto' or p.resolvido_em > now() - interval '30 days' or p.membro_id = v_id)
    order by p.criado_em desc limit 100
  ) t), '[]'::jsonb);
end; $$;

-- "Posso ajudar": registra, avisa quem pediu e devolve o contato dele (quem ajuda sempre sabe quem pediu).
create or replace function public.posso_ajudar(p_pedido uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := private.meu_membro_id(); p record; v_eu text;
begin
  if v_id is null or not private.membro_ativo() then return jsonb_build_object('erro', 'Somente membros.'); end if;
  select pa.*, m.nome, m.telefone_whatsapp into p from public.pedidos_ajuda pa join public.membros m on m.id = pa.membro_id where pa.id = p_pedido;
  if p.id is null or p.exemplo then return jsonb_build_object('erro', 'Pedido não encontrado.'); end if;
  if p.membro_id = v_id then return jsonb_build_object('erro', 'Esse pedido é seu.'); end if;
  if p.status <> 'aberto' then return jsonb_build_object('erro', 'Esse pedido já foi resolvido.'); end if;
  insert into public.pedidos_ajuda_ofertas (pedido_id, membro_id) values (p.id, v_id) on conflict do nothing;
  if found then
    select nome || coalesce(' · ' || nullif(trim(empresa), ''), '') into v_eu from public.membros where id = v_id;
    insert into public.notificacoes (tipo, etiqueta, titulo, quem, texto, link, autor_id, pedido_id, para_membro)
    values ('ajuda', 'Quer te ajudar', private.resumo(p.texto, 70), v_eu, null, 'ajuda/' || p.id, v_id, p.id, p.membro_id);
  end if;
  return jsonb_build_object('ok', true, 'nome', p.nome, 'whatsapp', p.telefone_whatsapp);
end; $$;

create or replace function public.resolver_pedido_ajuda(p_pedido uuid, p_ajudou uuid, p_agradecimento text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := private.meu_membro_id();
begin
  update public.pedidos_ajuda set status = 'resolvido', resolvido_em = now(),
    ajudou_id = (select o.membro_id from public.pedidos_ajuda_ofertas o where o.pedido_id = p_pedido and o.membro_id = p_ajudou),
    agradecimento = nullif(trim(coalesce(p_agradecimento, '')), '')
  where id = p_pedido and membro_id = v_id and status = 'aberto';
  if not found then return jsonb_build_object('erro', 'Não foi possível encerrar esse pedido.'); end if;
  return jsonb_build_object('ok', true);
end; $$;

revoke execute on function public.pedir_ajuda(text, text, boolean), public.lista_pedidos_ajuda(), public.posso_ajudar(uuid), public.resolver_pedido_ajuda(uuid, uuid, text) from anon, public;
grant execute on function public.pedir_ajuda(text, text, boolean), public.lista_pedidos_ajuda(), public.posso_ajudar(uuid), public.resolver_pedido_ajuda(uuid, uuid, text) to authenticated;

-- Dados-modelo (só a equipe vê).
insert into public.pedidos_ajuda (membro_id, texto, tema, mostrar_nome, exemplo)
select m.id, x.t, x.tema, x.nome, true
from (select id from public.membros where ativo and not equipe order by nome limit 1) m
cross join (values
  ('Exemplo: preciso estruturar o funil de vendas da empresa, hoje tudo depende de indicação. Alguém já passou por isso e pode trocar uma ideia?', 'vendas', true),
  ('Exemplo: vamos contratar o primeiro gerente e não sei como montar o plano de cargos e salários. Quem já fez pode me orientar?', 'pessoas', false),
  ('Exemplo: estou avaliando trocar o sistema de gestão financeira. Qual vocês usam e recomendam?', 'financas', true)
) as x(t, tema, nome)
where not exists (select 1 from public.pedidos_ajuda);

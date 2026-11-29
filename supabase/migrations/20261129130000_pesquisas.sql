-- Fase 2 · Etapa 8 (29/11/2026): Pesquisas integradas.
-- A equipe cria (abertas, múltipla escolha, nota 0–10, sim/não), escolhe o público e publica. O membro responde no portal.
-- Resultados: % de resposta, gráficos, quem respondeu e quem falta, exportação. Pesquisa anônima: o portal sabe QUEM respondeu
-- (para a lista de quem falta), mas a resposta não fica ligada à pessoa.
-- O membro só vê a aba quando tem pesquisa publicada para ele: publicar é a aprovação.

create table if not exists public.pesquisas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(trim(titulo)) between 3 and 140),
  descricao text,
  anonima boolean not null default false,
  publico jsonb not null default '{"tipo": "todos"}'::jsonb,   -- todos | segmento (valor) | evento (valor = id) | lista (ids)
  prazo date,
  status text not null default 'rascunho' check (status in ('rascunho', 'publicada', 'encerrada')),
  criado_por uuid references public.membros(id) on delete set null,
  exemplo boolean not null default false,
  criado_em timestamptz not null default now(),
  publicada_em timestamptz,
  encerrada_em timestamptz
);
create table if not exists public.pesquisa_perguntas (
  id uuid primary key default gen_random_uuid(),
  pesquisa_id uuid not null references public.pesquisas(id) on delete cascade,
  ordem int not null default 0,
  tipo text not null check (tipo in ('aberta', 'multipla', 'nota', 'sim_nao')),
  texto text not null check (length(trim(texto)) between 3 and 300),
  opcoes jsonb not null default '[]'::jsonb,
  obrigatoria boolean not null default true
);
create index if not exists pesquisa_perguntas_idx on public.pesquisa_perguntas (pesquisa_id, ordem);
create table if not exists public.pesquisa_destinatarios (
  pesquisa_id uuid not null references public.pesquisas(id) on delete cascade,
  membro_id uuid not null references public.membros(id) on delete cascade,
  respondeu_em timestamptz,
  primary key (pesquisa_id, membro_id)
);
create table if not exists public.pesquisa_respostas (
  id uuid primary key default gen_random_uuid(),
  pesquisa_id uuid not null references public.pesquisas(id) on delete cascade,
  membro_id uuid references public.membros(id) on delete set null,   -- vazio na pesquisa anônima
  respostas jsonb not null,                                           -- { pergunta_id: valor }
  criado_em timestamptz not null default now()
);
create index if not exists pesquisa_respostas_idx on public.pesquisa_respostas (pesquisa_id);

alter table public.pesquisas enable row level security;
alter table public.pesquisa_perguntas enable row level security;
alter table public.pesquisa_destinatarios enable row level security;
alter table public.pesquisa_respostas enable row level security;
grant select, insert, update, delete on public.pesquisas, public.pesquisa_perguntas to authenticated;
grant select on public.pesquisa_destinatarios, public.pesquisa_respostas to authenticated;
grant all on public.pesquisas, public.pesquisa_perguntas, public.pesquisa_destinatarios, public.pesquisa_respostas to service_role;
create policy "pesquisas_ver" on public.pesquisas for select to authenticated using ((select private.pode('pesquisas')));
create policy "pesquisas_criar" on public.pesquisas for insert to authenticated with check ((select private.pode('pesquisas', 'editar')));
create policy "pesquisas_editar" on public.pesquisas for update to authenticated using ((select private.pode('pesquisas', 'editar'))) with check ((select private.pode('pesquisas', 'editar')));
create policy "pesquisas_apagar" on public.pesquisas for delete to authenticated using ((select private.pode('pesquisas', 'editar')) and status = 'rascunho');
create policy "perguntas_ver" on public.pesquisa_perguntas for select to authenticated using ((select private.pode('pesquisas')));
create policy "perguntas_editar" on public.pesquisa_perguntas for all to authenticated
  using ((select private.pode('pesquisas', 'editar')) and exists (select 1 from public.pesquisas p where p.id = pesquisa_id and p.status = 'rascunho'))
  with check ((select private.pode('pesquisas', 'editar')) and exists (select 1 from public.pesquisas p where p.id = pesquisa_id and p.status = 'rascunho'));
create policy "destinatarios_ver" on public.pesquisa_destinatarios for select to authenticated using ((select private.pode('pesquisas')));
create policy "respostas_ver" on public.pesquisa_respostas for select to authenticated using ((select private.pode('pesquisas')));
drop trigger if exists registrar_atividade on public.pesquisas;
create trigger registrar_atividade after insert or update or delete on public.pesquisas for each row execute function private.registrar_atividade();

-- Sino: pesquisa nova (uma notificação para cada destinatário).
alter table public.notificacoes drop constraint if exists notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in ('oferta', 'aviso', 'ajuda', 'pesquisa'));

-- Publicar: monta a lista de quem deve responder e avisa no sino. Só a equipe com permissão de editar.
create or replace function public.publicar_pesquisa(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p record; v_n int;
begin
  if not private.pode('pesquisas', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  select * into p from public.pesquisas where id = p_id;
  if p.id is null or p.status <> 'rascunho' then return jsonb_build_object('erro', 'Só dá para publicar um rascunho.'); end if;
  if p.exemplo then return jsonb_build_object('erro', 'Pesquisa de exemplo não pode ser publicada. Crie uma a partir do modelo.'); end if;
  if not exists (select 1 from public.pesquisa_perguntas where pesquisa_id = p_id) then return jsonb_build_object('erro', 'Coloque pelo menos uma pergunta.'); end if;
  insert into public.pesquisa_destinatarios (pesquisa_id, membro_id)
  select p_id, m.id from public.membros m
   where m.ativo and not m.equipe and m.auth_user_id is not null and not coalesce(m.contrato_pendente, false)
     and case p.publico->>'tipo'
           when 'segmento' then m.segmento ilike '%' || coalesce(p.publico->>'valor', '') || '%'
           when 'evento' then exists (select 1 from public.presencas pr where pr.user_id = m.auth_user_id and pr.evento_id::text = p.publico->>'valor')
           when 'lista' then m.id::text in (select jsonb_array_elements_text(coalesce(p.publico->'ids', '[]'::jsonb)))
           else true end
  on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then return jsonb_build_object('erro', 'Ninguém nesse público tem acesso ao portal ainda.'); end if;
  update public.pesquisas set status = 'publicada', publicada_em = now() where id = p_id;
  insert into public.notificacoes (tipo, etiqueta, titulo, texto, link, autor_id, para_membro)
  select 'pesquisa', 'Pesquisa', p.titulo, case when p.prazo is not null then 'Responda até ' || to_char(p.prazo, 'DD/MM') end, 'pesquisas/' || p_id, p.criado_por, d.membro_id
    from public.pesquisa_destinatarios d where d.pesquisa_id = p_id;
  return jsonb_build_object('ok', true, 'destinatarios', v_n);
end; $$;

create or replace function public.encerrar_pesquisa(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.pode('pesquisas', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  update public.pesquisas set status = 'encerrada', encerrada_em = now() where id = p_id and status = 'publicada';
  return jsonb_build_object('ok', found);
end; $$;

-- Membro: as pesquisas dele (para responder e já respondidas).
create or replace function public.minhas_pesquisas() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.titulo, 'descricao', p.descricao, 'anonima', p.anonima, 'prazo', p.prazo,
           'status', p.status, 'respondeu_em', d.respondeu_em, 'perguntas', (select count(*) from public.pesquisa_perguntas q where q.pesquisa_id = p.id))
           order by (d.respondeu_em is not null), p.publicada_em desc), '[]'::jsonb)
    from public.pesquisa_destinatarios d join public.pesquisas p on p.id = d.pesquisa_id
   where d.membro_id = private.meu_membro_id() and p.status in ('publicada', 'encerrada') and private.membro_ativo();
$$;
create or replace function public.perguntas_da_pesquisa(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'tipo', q.tipo, 'texto', q.texto, 'opcoes', q.opcoes, 'obrigatoria', q.obrigatoria) order by q.ordem), '[]'::jsonb)
    from public.pesquisa_perguntas q
   where q.pesquisa_id = p_id
     and (private.pode('pesquisas') or exists (select 1 from public.pesquisa_destinatarios d where d.pesquisa_id = p_id and d.membro_id = private.meu_membro_id()));
$$;
create or replace function public.responder_pesquisa(p_id uuid, p_respostas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := private.meu_membro_id(); p record; q record; v_limpo jsonb := '{}'::jsonb; v text;
begin
  select * into p from public.pesquisas where id = p_id;
  if p.id is null or p.status <> 'publicada' then return jsonb_build_object('erro', 'Essa pesquisa não está aberta.'); end if;
  if not exists (select 1 from public.pesquisa_destinatarios where pesquisa_id = p_id and membro_id = v_id) then return jsonb_build_object('erro', 'Essa pesquisa não é para você.'); end if;
  if exists (select 1 from public.pesquisa_destinatarios where pesquisa_id = p_id and membro_id = v_id and respondeu_em is not null) then return jsonb_build_object('erro', 'Você já respondeu. Obrigado!'); end if;
  for q in select * from public.pesquisa_perguntas where pesquisa_id = p_id loop
    v := nullif(trim(coalesce(p_respostas ->> q.id::text, '')), '');
    if v is null then
      if q.obrigatoria then return jsonb_build_object('erro', 'Responda: ' || q.texto); end if;
      continue;
    end if;
    if q.tipo = 'nota' and (v !~ '^\d{1,2}$' or v::int > 10) then return jsonb_build_object('erro', 'Nota inválida em: ' || q.texto); end if;
    if q.tipo = 'sim_nao' and v not in ('sim', 'nao') then return jsonb_build_object('erro', 'Resposta inválida em: ' || q.texto); end if;
    if q.tipo = 'multipla' and not (q.opcoes ? v) then return jsonb_build_object('erro', 'Opção inválida em: ' || q.texto); end if;
    v_limpo := v_limpo || jsonb_build_object(q.id::text, left(v, 2000));
  end loop;
  insert into public.pesquisa_respostas (pesquisa_id, membro_id, respostas) values (p_id, case when p.anonima then null else v_id end, v_limpo);
  update public.pesquisa_destinatarios set respondeu_em = now() where pesquisa_id = p_id and membro_id = v_id;
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.publicar_pesquisa(uuid), public.encerrar_pesquisa(uuid), public.minhas_pesquisas(), public.perguntas_da_pesquisa(uuid), public.responder_pesquisa(uuid, jsonb) from anon, public;
grant execute on function public.publicar_pesquisa(uuid), public.encerrar_pesquisa(uuid), public.minhas_pesquisas(), public.perguntas_da_pesquisa(uuid), public.responder_pesquisa(uuid, jsonb) to authenticated;

-- Dados-modelo: uma pesquisa de exemplo já encerrada, com respostas de exemplo, para ver o painel de resultados.
do $$
declare v_p uuid; q1 uuid; q2 uuid; q3 uuid; q4 uuid; i int;
begin
  if exists (select 1 from public.pesquisas) then return; end if;
  insert into public.pesquisas (titulo, descricao, anonima, status, exemplo, publicada_em, encerrada_em)
  values ('Exemplo · Satisfação com o último encontro', 'Pesquisa de exemplo para ver como ficam os resultados.', true, 'encerrada', true, now() - interval '7 days', now() - interval '1 day')
  returning id into v_p;
  insert into public.pesquisa_perguntas (pesquisa_id, ordem, tipo, texto, opcoes) values (v_p, 1, 'nota', 'De 0 a 10, quanto você recomendaria o encontro a um amigo empresário?', '[]') returning id into q1;
  insert into public.pesquisa_perguntas (pesquisa_id, ordem, tipo, texto, opcoes) values (v_p, 2, 'multipla', 'O que mais gerou valor para você?', '["Conexões com membros", "Conteúdo da palestra", "Mentoria em grupo", "Networking livre"]') returning id into q2;
  insert into public.pesquisa_perguntas (pesquisa_id, ordem, tipo, texto, opcoes) values (v_p, 3, 'sim_nao', 'Você fechou ou encaminhou algum negócio no encontro?', '[]') returning id into q3;
  insert into public.pesquisa_perguntas (pesquisa_id, ordem, tipo, texto, opcoes, obrigatoria) values (v_p, 4, 'aberta', 'O que podemos melhorar?', '[]', false) returning id into q4;
  for i in 1..14 loop
    insert into public.pesquisa_respostas (pesquisa_id, membro_id, respostas) values (v_p, null, jsonb_build_object(
      q1::text, (array['10','9','10','8','9','7','10','9','6','10','8','9','10','5'])[i],
      q2::text, (array['Conexões com membros','Conteúdo da palestra','Conexões com membros','Mentoria em grupo','Conexões com membros','Networking livre','Conteúdo da palestra','Conexões com membros','Mentoria em grupo','Conexões com membros','Networking livre','Conteúdo da palestra','Conexões com membros','Mentoria em grupo'])[i],
      q3::text, (array['sim','nao','sim','sim','nao','nao','sim','sim','nao','sim','nao','sim','sim','nao'])[i],
      q4::text, (array['Mais tempo para networking','','Começar no horário','','Lista de participantes antes','','','Café melhor','','Mais rodadas de apresentação','','','',''])[i]));
  end loop;
end $$;

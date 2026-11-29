-- Fase 2 · Etapas 4 a 6 (29/11/2026): mentores, carteiras, reuniões, compromissos, interações, termômetro e jornada.
-- Sem gravação: a reunião guarda só o resumo (do Zoom, quando ligarem o AI Companion, ou digitado pela equipe).
-- Dados-modelo: reuniões, compromissos e interações com exemplo = true servem para testar as telas;
-- só a equipe vê, nunca entram na carteira, no termômetro nem em contagem, e somem quando chega a primeira real.

-- Mentores (Hugo, Mennandro, Sandro). Cada um com o seu link fixo de reunião.
create table if not exists public.mentores (
  membro_id uuid primary key references public.membros(id) on delete cascade,
  link_reuniao text,           -- link fixo do Zoom de cada mentor (a preencher)
  email_zoom text,             -- e-mail do usuário Zoom do mentor (para reconhecer as reuniões)
  ativo boolean not null default true,
  ordem int not null default 0
);
insert into public.mentores (membro_id, ordem) values
  ('301faf1f-40c9-4860-9962-50fb25f1e835', 1),  -- Mennandro
  ('ac89d2a3-41e7-4e8c-b6cd-1311551e6b5a', 2),  -- Sandro
  ('2c5fd245-52e3-4e4d-96b5-1a1414905e7a', 3)   -- Hugo
on conflict (membro_id) do nothing;

-- Carteira: um mentor principal por membro. origem = auto (pelas reuniões) ou manual (ajuste da equipe, prevalece).
create table if not exists public.carteira (
  membro_id uuid primary key references public.membros(id) on delete cascade,
  mentor_id uuid not null references public.mentores(membro_id) on delete cascade,
  origem text not null default 'auto' check (origem in ('auto', 'manual')),
  desde timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table if not exists public.carteira_historico (
  id bigint generated always as identity primary key,
  membro_id uuid not null references public.membros(id) on delete cascade,
  de_mentor uuid, para_mentor uuid, origem text not null, quem uuid, quando timestamptz not null default now()
);

-- Reuniões (realizadas, agendadas ou canceladas).
create table if not exists public.reunioes (
  id uuid primary key default gen_random_uuid(),
  membro_id uuid not null references public.membros(id) on delete cascade,
  mentor_id uuid references public.mentores(membro_id) on delete set null,
  quando timestamptz not null,
  duracao_min int,
  status text not null default 'realizada' check (status in ('agendada', 'realizada', 'cancelada')),
  fonte text not null default 'manual' check (fonte in ('manual', 'zoom', 'agendamento')),
  zoom_meeting_id text unique,
  titulo text,
  assuntos jsonb not null default '[]'::jsonb,        -- lista de textos
  decisoes jsonb not null default '[]'::jsonb,        -- lista de textos (o membro vê)
  proximos_passos jsonb not null default '[]'::jsonb, -- lista de textos (o membro vê)
  notas_internas text,                                -- só a equipe vê
  resumo_original text,                               -- texto do Zoom (só a equipe vê)
  visivel_membro boolean not null default true,
  exemplo boolean not null default false,
  criado_por uuid references public.membros(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists reunioes_membro_idx on public.reunioes (membro_id, quando desc);

create table if not exists public.compromissos (
  id uuid primary key default gen_random_uuid(),
  reuniao_id uuid references public.reunioes(id) on delete cascade,
  membro_id uuid not null references public.membros(id) on delete cascade,
  responsavel text not null default 'membro' check (responsavel in ('membro', 'mentor', 'equipe')),
  texto text not null check (length(trim(texto)) between 2 and 400),
  prazo date,
  feito_em timestamptz,
  exemplo boolean not null default false,
  criado_em timestamptz not null default now()
);
create index if not exists compromissos_membro_idx on public.compromissos (membro_id, feito_em, prazo);

-- Interações fora do Zoom (ligação, almoço, mensagem...). Só a equipe vê.
create table if not exists public.interacoes (
  id uuid primary key default gen_random_uuid(),
  membro_id uuid not null references public.membros(id) on delete cascade,
  autor_id uuid references public.membros(id) on delete set null,
  tipo text not null default 'ligacao' check (tipo in ('ligacao', 'almoco', 'mensagem', 'visita', 'evento', 'outro')),
  quando timestamptz not null default now(),
  texto text not null check (length(trim(texto)) between 2 and 1000),
  exemplo boolean not null default false,
  criado_em timestamptz not null default now()
);
create index if not exists interacoes_membro_idx on public.interacoes (membro_id, quando desc);

-- Quem da equipe pode ver/editar o acompanhamento deste membro?
-- Administrador e Diretoria: todos. Mentoria (com permissão da área): só a própria carteira.
create or replace function private.ve_acompanhamento(p_membro uuid, p_area text default 'carteiras', p_nivel text default 'ver')
returns boolean language sql stable security definer set search_path = '' as $$
  select private.pode(p_area, p_nivel) and (
    private.is_admin()
    or exists (select 1 from public.membros m where m.auth_user_id = (select auth.uid()) and m.setor = 'diretoria')
    or exists (select 1 from public.carteira c where c.membro_id = p_membro and c.mentor_id = private.meu_membro_id())
  );
$$;

alter table public.mentores enable row level security;
alter table public.carteira enable row level security;
alter table public.carteira_historico enable row level security;
alter table public.reunioes enable row level security;
alter table public.compromissos enable row level security;
alter table public.interacoes enable row level security;
grant select, insert, update, delete on public.mentores, public.carteira, public.reunioes, public.compromissos, public.interacoes to authenticated, service_role;
grant select on public.carteira_historico to authenticated;
grant select, insert on public.carteira_historico to service_role;

create policy "mentores_ver" on public.mentores for select to authenticated using ((select private.pode('carteiras')));
create policy "mentores_editar" on public.mentores for all to authenticated
  using ((select private.pode('carteiras', 'editar')) and (select private.is_admin()))
  with check ((select private.pode('carteiras', 'editar')) and (select private.is_admin()));

create policy "carteira_ver" on public.carteira for select to authenticated using (private.ve_acompanhamento(membro_id));
-- Mudar mentor só pela função definir_mentor() (guarda o histórico).
create policy "carteira_hist_ver" on public.carteira_historico for select to authenticated using (private.ve_acompanhamento(membro_id));

create policy "reunioes_ver" on public.reunioes for select to authenticated using (private.ve_acompanhamento(membro_id, 'reunioes'));
create policy "reunioes_criar" on public.reunioes for insert to authenticated with check (private.ve_acompanhamento(membro_id, 'reunioes', 'editar') or ((select private.pode('reunioes', 'editar')) and not exists (select 1 from public.carteira c where c.membro_id = reunioes.membro_id)));
create policy "reunioes_editar" on public.reunioes for update to authenticated using (private.ve_acompanhamento(membro_id, 'reunioes', 'editar')) with check (private.ve_acompanhamento(membro_id, 'reunioes', 'editar'));
create policy "reunioes_apagar" on public.reunioes for delete to authenticated using (private.ve_acompanhamento(membro_id, 'reunioes', 'editar'));

create policy "compromissos_ver" on public.compromissos for select to authenticated using (private.ve_acompanhamento(membro_id, 'reunioes'));
create policy "compromissos_editar" on public.compromissos for all to authenticated using (private.ve_acompanhamento(membro_id, 'reunioes', 'editar')) with check (private.ve_acompanhamento(membro_id, 'reunioes', 'editar'));

create policy "interacoes_ver" on public.interacoes for select to authenticated using (private.ve_acompanhamento(membro_id, 'jornada'));
create policy "interacoes_editar" on public.interacoes for all to authenticated using (private.ve_acompanhamento(membro_id, 'jornada', 'editar')) with check (private.ve_acompanhamento(membro_id, 'jornada', 'editar'));

-- Carimbos, registro de atividades e "o primeiro dado real apaga os modelos".
create or replace function private.reuniao_carimbo() returns trigger language plpgsql set search_path = '' as $$
begin new.atualizado_em := now(); return new; end; $$;
drop trigger if exists reuniao_carimbo on public.reunioes;
create trigger reuniao_carimbo before update on public.reunioes for each row execute function private.reuniao_carimbo();

create or replace function private.apaga_modelos_acompanhamento() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.exemplo then
    if tg_table_name = 'reunioes' then delete from public.reunioes where exemplo; end if;
    if tg_table_name = 'interacoes' then delete from public.interacoes where exemplo; end if;
  end if;
  return new;
end; $$;
drop trigger if exists apaga_modelos on public.reunioes;
create trigger apaga_modelos after insert on public.reunioes for each row execute function private.apaga_modelos_acompanhamento();
drop trigger if exists apaga_modelos on public.interacoes;
create trigger apaga_modelos after insert on public.interacoes for each row execute function private.apaga_modelos_acompanhamento();

drop trigger if exists registrar_atividade on public.reunioes;
create trigger registrar_atividade after insert or update or delete on public.reunioes for each row execute function private.registrar_atividade();
drop trigger if exists registrar_atividade on public.compromissos;
create trigger registrar_atividade after insert or update or delete on public.compromissos for each row execute function private.registrar_atividade();
drop trigger if exists registrar_atividade on public.interacoes;
create trigger registrar_atividade after insert or update or delete on public.interacoes for each row execute function private.registrar_atividade();
drop trigger if exists registrar_atividade on public.carteira;
create trigger registrar_atividade after insert or update or delete on public.carteira for each row execute function private.registrar_atividade();
drop trigger if exists registrar_atividade on public.mentores;
create trigger registrar_atividade after insert or update or delete on public.mentores for each row execute function private.registrar_atividade();

-- Regra automática: o mentor principal é quem fez mais reuniões realizadas com o membro nos últimos 90 dias.
-- O ajuste manual prevalece. Reuniões-modelo não contam.
create or replace function private.recalcular_carteira(p_membro uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_mentor uuid; v_atual record;
begin
  select * into v_atual from public.carteira where membro_id = p_membro;
  if found and v_atual.origem = 'manual' then return; end if;
  select r.mentor_id into v_mentor from public.reunioes r
   where r.membro_id = p_membro and r.mentor_id is not null and not r.exemplo and r.status = 'realizada' and r.quando > now() - interval '90 days'
   group by r.mentor_id order by count(*) desc, max(r.quando) desc limit 1;
  if v_mentor is null then return; end if;   -- sem reunião recente: fica como está
  if not found or v_atual.mentor_id is distinct from v_mentor then
    insert into public.carteira (membro_id, mentor_id, origem) values (p_membro, v_mentor, 'auto')
    on conflict (membro_id) do update set mentor_id = excluded.mentor_id, origem = 'auto', desde = now(), atualizado_em = now();
    insert into public.carteira_historico (membro_id, de_mentor, para_mentor, origem) values (p_membro, v_atual.mentor_id, v_mentor, 'auto');
  end if;
end; $$;
create or replace function private.reuniao_carteira() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.exemplo then perform private.recalcular_carteira(new.membro_id); end if;
  return new;
end; $$;
drop trigger if exists reuniao_carteira on public.reunioes;
create trigger reuniao_carteira after insert or update of status, mentor_id, quando on public.reunioes for each row execute function private.reuniao_carteira();

-- Ajuste manual (ou "voltar para automático" com p_mentor nulo).
create or replace function public.definir_mentor(p_membro uuid, p_mentor uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ant uuid;
begin
  if not (private.is_admin() or exists (select 1 from public.membros m where m.auth_user_id = auth.uid() and m.setor = 'diretoria' and private.pode('carteiras', 'editar'))) then
    return jsonb_build_object('erro', 'Só a Diretoria distribui a carteira.');
  end if;
  select mentor_id into v_ant from public.carteira where membro_id = p_membro;
  if p_mentor is null then
    delete from public.carteira where membro_id = p_membro;
    perform private.recalcular_carteira(p_membro);
  else
    if not exists (select 1 from public.mentores where membro_id = p_mentor and ativo) then return jsonb_build_object('erro', 'Mentor não encontrado.'); end if;
    insert into public.carteira (membro_id, mentor_id, origem) values (p_membro, p_mentor, 'manual')
    on conflict (membro_id) do update set mentor_id = excluded.mentor_id, origem = 'manual', desde = now(), atualizado_em = now();
  end if;
  insert into public.carteira_historico (membro_id, de_mentor, para_mentor, origem, quem)
  values (p_membro, v_ant, p_mentor, case when p_mentor is null then 'auto' else 'manual' end, private.meu_membro_id());
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.definir_mentor(uuid, uuid) from anon, public;
grant execute on function public.definir_mentor(uuid, uuid) to authenticated;

-- Carteira com termômetro: uma linha por membro ativo (não equipe) que a pessoa pode acompanhar.
-- Termômetro: conta os sinais de alerta. 0 = verde, 1 a 2 = amarelo, 3 ou mais = vermelho.
create or replace function public.carteira_termometro() returns jsonb
language sql stable security definer set search_path = '' as $$
  with base as (
    select m.id, m.nome, m.empresa, m.foto_url, m.telefone_whatsapp,
      c.mentor_id, c.origem, (select mm.nome from public.membros mm where mm.id = c.mentor_id) as mentor_nome,
      (select max(r.quando) from public.reunioes r where r.membro_id = m.id and not r.exemplo and r.status = 'realizada') as ultima_reuniao,
      (select min(r.quando) from public.reunioes r where r.membro_id = m.id and not r.exemplo and r.status = 'agendada' and r.quando > now()) as proxima_reuniao,
      (select count(*) from public.compromissos k where k.membro_id = m.id and not k.exemplo and k.feito_em is null) as compromissos_abertos,
      (select count(*) from public.compromissos k where k.membro_id = m.id and not k.exemplo and k.feito_em is null and k.prazo < current_date) as compromissos_vencidos,
      (select max(a.dia) from public.portal_acessos a where a.membro_id = m.id) as ultimo_acesso,
      (select count(*) from public.presencas p where p.user_id = m.auth_user_id and p.confirmado_em > now() - interval '90 days') as presencas_90d,
      (select max(ct.vigencia_fim) from public.contratos ct where ct.membro_id = m.id and ct.status in ('assinado', 'ativo')) as contrato_fim,
      (select max(i.quando) from public.interacoes i where i.membro_id = m.id and not i.exemplo) as ultima_interacao
    from public.membros m
    left join public.carteira c on c.membro_id = m.id
    where m.ativo and not coalesce(m.equipe, false) and not exists (select 1 from public.mentores t where t.membro_id = m.id)
      and private.ve_acompanhamento(m.id)
  ), fontes as (
    -- Um alerta só conta quando a fonte dele já está funcionando (evita pintar todo mundo de vermelho no começo).
    select exists (select 1 from public.reunioes where not exemplo and status = 'realizada') as tem_reunioes,
           exists (select 1 from public.presencas where confirmado_em > now() - interval '90 days') as tem_presencas
  ), sinais as (
    select b.*, array_remove(array[
      case when not f.tem_reunioes then null when b.ultima_reuniao is null then 'Nenhuma reunião registrada'
           when b.ultima_reuniao < now() - interval '30 days' then 'Sem reunião há ' || (current_date - b.ultima_reuniao::date) || ' dias' end,
      case when b.ultimo_acesso is null then 'Nunca entrou no portal'
           when b.ultimo_acesso < current_date - 30 then 'Não entra no portal há ' || (current_date - b.ultimo_acesso) || ' dias' end,
      case when b.compromissos_vencidos > 0 then b.compromissos_vencidos || ' compromisso(s) vencido(s)' end,
      case when b.contrato_fim is not null and b.contrato_fim < current_date then 'Contrato vencido'
           when b.contrato_fim is not null and b.contrato_fim < current_date + 60 then 'Contrato vence em ' || (b.contrato_fim - current_date) || ' dias' end,
      case when f.tem_presencas and b.presencas_90d = 0 then 'Sem presença em evento nos últimos 90 dias' end
    ], null) as alertas,
    array_remove(array[
      case when not f.tem_reunioes then 'Reuniões: aguardando as primeiras reuniões registradas' end,
      case when not f.tem_presencas then 'Eventos: aguardando confirmações de presença' end
    ], null) as aguardando
    from base b cross join fontes f
  )
  select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('termometro',
    case when cardinality(s.alertas) = 0 then 'verde' when cardinality(s.alertas) <= 2 then 'amarelo' else 'vermelho' end)
    order by cardinality(s.alertas) desc, s.nome), '[]'::jsonb)
  from sinais s;
$$;
revoke execute on function public.carteira_termometro() from anon, public;
grant execute on function public.carteira_termometro() to authenticated;

-- Jornada do membro (linha do tempo). Versão da equipe: tudo. Versão do membro (minha_jornada): só o que é dele.
create or replace function private.jornada(p_membro uuid, p_equipe boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(e order by e->>'quando' desc), '[]'::jsonb) from (
    select jsonb_build_object('tipo', 'entrada', 'quando', m.created_at, 'titulo', 'Entrou no Ecossistema', 'texto', null) e
      from public.membros m where m.id = p_membro
    union all
    select jsonb_build_object('tipo', 'contrato', 'quando', coalesce(ct.assinado_em, ct.criado_em),
      'titulo', case when ct.renovacao_de is not null then 'Renovou o contrato' else 'Assinou o contrato' end,
      'texto', case when ct.vigencia_fim is not null then 'Vigência até ' || to_char(ct.vigencia_fim, 'DD/MM/YYYY') end)
      from public.contratos ct where ct.membro_id = p_membro and ct.assinado_em is not null
    union all
    select jsonb_build_object('tipo', 'onboarding', 'quando', o.onboarding_concluido_em, 'titulo', 'Concluiu o onboarding',
      'texto', case when p_equipe then nullif(concat_ws(' · ', nullif(o.principal_gargalo, ''), nullif(o.desafios_atuais, '')), '') end)
      from public.membros_onboarding o where o.membro_id = p_membro and o.onboarding_concluido_em is not null
    union all
    select jsonb_build_object('tipo', 'reuniao', 'quando', r.quando, 'id', r.id, 'exemplo', r.exemplo,
      'titulo', coalesce(r.titulo, 'Reunião') || coalesce(' com ' || split_part(mm.nome, ' ', 1), ''),
      'texto', (select string_agg(x, ' · ') from jsonb_array_elements_text(case when p_equipe then r.assuntos else r.decisoes end) x))
      from public.reunioes r left join public.membros mm on mm.id = r.mentor_id
     where r.membro_id = p_membro and r.status = 'realizada' and (p_equipe or (r.visivel_membro and not r.exemplo))
    union all
    select jsonb_build_object('tipo', 'compromisso', 'quando', k.feito_em, 'titulo', 'Compromisso cumprido', 'texto', k.texto, 'exemplo', k.exemplo)
      from public.compromissos k where k.membro_id = p_membro and k.feito_em is not null and (p_equipe or not k.exemplo)
    union all
    select jsonb_build_object('tipo', 'evento', 'quando', p.confirmado_em, 'titulo', 'Presença confirmada: ' || coalesce(p.evento, 'evento'), 'texto', p.data_evento)
      from public.presencas p join public.membros m on m.auth_user_id = p.user_id where m.id = p_membro
    union all
    select jsonb_build_object('tipo', 'oferta', 'quando', o.created_at, 'titulo', 'Publicou uma oferta', 'texto', o.titulo)
      from public.ofertas o where o.membro_id = p_membro
    union all
    select jsonb_build_object('tipo', 'ajuda', 'quando', a.criado_em, 'titulo', 'Pediu ajuda', 'texto', left(a.texto, 160))
      from public.pedidos_ajuda a where a.membro_id = p_membro and not a.exemplo
    union all
    select jsonb_build_object('tipo', 'ajuda', 'quando', a.resolvido_em, 'titulo', 'Ajudou outro membro', 'texto', a.agradecimento)
      from public.pedidos_ajuda a where a.ajudou_id = p_membro and not a.exemplo and a.resolvido_em is not null
    union all
    select jsonb_build_object('tipo', 'indicacao', 'quando', i.criado_em, 'titulo', 'Indicou ' || i.nome,
      'texto', case i.status when 'virou_membro' then 'Virou membro' when 'visitou' then 'Visitou / evento' when 'em_conversa' then 'Em conversa' when 'nao_avancou' then 'Não avançou' else 'Indicado' end)
      from public.indicacoes i where i.membro_id = p_membro and not i.exemplo
    union all
    select jsonb_build_object('tipo', 'interacao', 'quando', i.quando, 'exemplo', i.exemplo,
      'titulo', case i.tipo when 'ligacao' then 'Ligação' when 'almoco' then 'Almoço' when 'mensagem' then 'Mensagem' when 'visita' then 'Visita' when 'evento' then 'Conversa em evento' else 'Contato' end
        || coalesce(' · ' || split_part(a.nome, ' ', 1), ''),
      'texto', i.texto)
      from public.interacoes i left join public.membros a on a.id = i.autor_id where i.membro_id = p_membro and p_equipe
  ) t where e->>'quando' is not null;
$$;
create or replace function public.jornada_membro(p_membro uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.ve_acompanhamento(p_membro, 'jornada') then private.jornada(p_membro, true) else '[]'::jsonb end;
$$;
revoke execute on function public.jornada_membro(uuid) from anon, public;
grant execute on function public.jornada_membro(uuid) to authenticated;

-- Liberação para os membros (até liberar, só a equipe vê "Minhas Reuniões" e "Minha Jornada").
insert into public.portal_config (chave, valor) values ('reunioes_membro', '{"liberada": false}') on conflict (chave) do nothing;
create or replace function public.reunioes_membro_liberada() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (valor::jsonb->>'liberada')::boolean from public.portal_config where chave = 'reunioes_membro'), false);
$$;
revoke execute on function public.reunioes_membro_liberada() from anon, public;
grant execute on function public.reunioes_membro_liberada() to authenticated;

create or replace function public.minha_jornada() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.membro_ativo() then private.jornada(private.meu_membro_id(), false) else '[]'::jsonb end;
$$;
revoke execute on function public.minha_jornada() from anon, public;
grant execute on function public.minha_jornada() to authenticated;

-- "Minhas Reuniões" do membro: mentor, link, reuniões (só o que é dele, sem notas internas) e compromissos.
create or replace function public.minhas_reunioes() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mentor', (select jsonb_build_object('id', t.membro_id, 'nome', mm.nome, 'foto_url', mm.foto_url, 'link_reuniao', t.link_reuniao, 'whatsapp', mm.telefone_whatsapp)
                 from public.carteira c join public.mentores t on t.membro_id = c.mentor_id join public.membros mm on mm.id = t.membro_id
                where c.membro_id = private.meu_membro_id()),
    'reunioes', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'quando', r.quando, 'status', r.status, 'titulo', r.titulo,
                   'mentor', split_part(mm.nome, ' ', 1), 'decisoes', r.decisoes, 'proximos_passos', r.proximos_passos,
                   'compromissos', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'texto', k.texto, 'prazo', k.prazo, 'responsavel', k.responsavel, 'feito_em', k.feito_em) order by k.prazo nulls last)
                                  from public.compromissos k where k.reuniao_id = r.id and not k.exemplo), '[]'::jsonb)) order by r.quando desc)
                 from public.reunioes r left join public.membros mm on mm.id = r.mentor_id
                where r.membro_id = private.meu_membro_id() and r.visivel_membro and not r.exemplo and r.status <> 'cancelada'), '[]'::jsonb)
  ) where private.membro_ativo();
$$;
revoke execute on function public.minhas_reunioes() from anon, public;
grant execute on function public.minhas_reunioes() to authenticated;

-- O membro marca o próprio compromisso como feito (ou desfaz).
create or replace function public.marcar_compromisso(p_id uuid, p_feito boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.compromissos set feito_em = case when p_feito then now() else null end
   where id = p_id and membro_id = private.meu_membro_id() and responsavel = 'membro' and not exemplo and private.membro_ativo();
  if not found then return jsonb_build_object('erro', 'Compromisso não encontrado.'); end if;
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.marcar_compromisso(uuid, boolean) from anon, public;
grant execute on function public.marcar_compromisso(uuid, boolean) to authenticated;

-- Dados-modelo: 2 reuniões com Mennandro + compromissos + 1 interação, num membro de teste das telas.
-- Conteúdo fictício e genérico (sem nomes, sem números da empresa de ninguém).
do $$
declare v_m uuid; v_r1 uuid; v_r2 uuid;
begin
  if exists (select 1 from public.reunioes) then return; end if;
  select id into v_m from public.membros where ativo and not coalesce(equipe, false) and id not in (select membro_id from public.mentores) order by nome limit 1;
  if v_m is null then return; end if;
  insert into public.reunioes (membro_id, mentor_id, quando, duracao_min, status, fonte, titulo, assuntos, decisoes, proximos_passos, notas_internas, exemplo)
  values (v_m, '301faf1f-40c9-4860-9962-50fb25f1e835', now() - interval '35 days', 50, 'realizada', 'manual', 'Exemplo · Reunião de acompanhamento',
    '["Equipe comercial sem rotina de acompanhamento", "Margem caindo nos últimos 3 meses", "Interesse em conexões no setor de eventos"]',
    '["Implantar reunião semanal de vendas", "Revisar a tabela de preços dos 3 produtos principais"]',
    '["Apresentar o funil de vendas na próxima reunião", "Conectar com 2 membros do setor de eventos"]',
    'Exemplo: membro animado, mas sobrecarregado. Ver na próxima se delegou o financeiro.', true)
  returning id into v_r1;
  insert into public.reunioes (membro_id, mentor_id, quando, duracao_min, status, fonte, titulo, assuntos, decisoes, proximos_passos, notas_internas, exemplo)
  values (v_m, '301faf1f-40c9-4860-9962-50fb25f1e835', now() - interval '6 days', 45, 'realizada', 'manual', 'Exemplo · Reunião de acompanhamento',
    '["Funil de vendas apresentado", "Primeira reunião semanal de vendas feita"]',
    '["Manter a reunião semanal", "Testar uma oferta para clientes antigos"]',
    '["Trazer os números do primeiro mês da oferta"]', null, true)
  returning id into v_r2;
  insert into public.reunioes (membro_id, mentor_id, quando, status, fonte, titulo, exemplo)
  values (v_m, '301faf1f-40c9-4860-9962-50fb25f1e835', now() + interval '20 days', 'agendada', 'manual', 'Exemplo · Próxima reunião', true);
  insert into public.compromissos (reuniao_id, membro_id, responsavel, texto, prazo, feito_em, exemplo) values
    (v_r1, v_m, 'membro', 'Exemplo · Implantar a reunião semanal de vendas', current_date - 20, now() - interval '10 days', true),
    (v_r1, v_m, 'mentor', 'Exemplo · Apresentar 2 membros do setor de eventos', current_date - 5, null, true),
    (v_r2, v_m, 'membro', 'Exemplo · Testar a oferta para clientes antigos', current_date + 14, null, true);
  insert into public.interacoes (membro_id, autor_id, tipo, quando, texto, exemplo)
  values (v_m, '301faf1f-40c9-4860-9962-50fb25f1e835', 'ligacao', now() - interval '15 days', 'Exemplo · Ligação rápida para saber como foi a primeira reunião semanal de vendas.', true);
end $$;

-- Reuniões-modelo (só a equipe vê) para a tela da equipe.
create or replace function public.reunioes_exemplo() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('membro_id', r.membro_id) ), '[]'::jsonb) from (select distinct membro_id from public.reunioes where exemplo) r
  where private.pode('reunioes');
$$;
revoke execute on function public.reunioes_exemplo() from anon, public;
grant execute on function public.reunioes_exemplo() to authenticated;

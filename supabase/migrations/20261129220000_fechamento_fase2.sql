-- Fechamento da Fase 2 (29/11/2026, "conclui tudo, o que depende de alguém fica como modelo" — Rodrigo). Já aplicada.
-- 1) Agendamento com o mentor: horários-modelo por mentor (editáveis), sem depender da Google Agenda.
--    Uma conta Zoom só hospeda uma reunião por vez: o portal nunca oferece um horário já ocupado por qualquer mentor.
-- 2) Lembretes da reunião: 1 dia e 1 hora antes, no sino do membro e do mentor (rotina "reunioes-lembrete", a cada 15 min).
-- 3) Alertas do mentor: todo dia às 8h (Bahia), no sino do mentor, os membros da carteira que pedem contato ("mentores-alertas").
-- 4) Galeria institucional para indicações (modelo: vídeo e fotos da Imersão de novembro/2026).
-- 5) Minhas Reuniões e Minha Jornada liberadas para os membros.
create table if not exists public.mentor_horarios (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.mentores(membro_id) on delete cascade,
  dia_semana int not null check (dia_semana between 0 and 6),
  hora_inicio time not null, hora_fim time not null,
  duracao_min int not null default 60 check (duracao_min between 15 and 180),
  modelo boolean not null default false,
  check (hora_fim > hora_inicio)
);
alter table public.mentor_horarios enable row level security;
grant select, insert, update, delete on public.mentor_horarios to authenticated, service_role;
create policy "horarios_ver" on public.mentor_horarios for select to authenticated using (true);
create policy "horarios_editar" on public.mentor_horarios for all to authenticated
  using ((select private.pode('carteiras', 'editar'))) with check ((select private.pode('carteiras', 'editar')));
drop trigger if exists registrar_atividade on public.mentor_horarios;
create trigger registrar_atividade after insert or update or delete on public.mentor_horarios for each row execute function private.registrar_atividade();

-- Modelo: Mennandro ter/qui manhã · Sandro seg/qua tarde · Hugo qua/sex manhã (não se cruzam).
insert into public.mentor_horarios (mentor_id, dia_semana, hora_inicio, hora_fim, duracao_min, modelo)
select x.m::uuid, x.d, x.i::time, x.f::time, 60, true from (values
  ('301faf1f-40c9-4860-9962-50fb25f1e835', 2, '09:00', '12:00'), ('301faf1f-40c9-4860-9962-50fb25f1e835', 4, '09:00', '12:00'),
  ('ac89d2a3-41e7-4e8c-b6cd-1311551e6b5a', 1, '14:00', '17:00'), ('ac89d2a3-41e7-4e8c-b6cd-1311551e6b5a', 3, '14:00', '17:00'),
  ('2c5fd245-52e3-4e4d-96b5-1a1414905e7a', 3, '09:00', '12:00'), ('2c5fd245-52e3-4e4d-96b5-1a1414905e7a', 5, '09:00', '12:00')
) as x(m, d, i, f)
where not exists (select 1 from public.mentor_horarios);

alter table public.reunioes add column if not exists lembrete_24h_em timestamptz;
alter table public.reunioes add column if not exists lembrete_1h_em timestamptz;

create or replace function public.horarios_livres(p_mentor uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with dias as (select (now() at time zone 'America/Bahia')::date + g as dia from generate_series(1, 14) g),
  slots as (
    select (s.ts at time zone 'America/Bahia') as inicio, h.duracao_min
      from dias d join public.mentor_horarios h on h.mentor_id = p_mentor and h.dia_semana = extract(dow from d.dia)
      cross join lateral generate_series(d.dia + h.hora_inicio, d.dia + h.hora_fim - make_interval(mins => h.duracao_min), make_interval(mins => h.duracao_min)) s(ts)
  )
  select coalesce(jsonb_agg(jsonb_build_object('inicio', s.inicio, 'duracao', s.duracao_min) order by s.inicio), '[]'::jsonb)
    from slots s
   where s.inicio > now() + interval '12 hours'
     and not exists (select 1 from public.reunioes r where r.status = 'agendada' and not r.exemplo
                       and tstzrange(r.quando, r.quando + make_interval(mins => coalesce(r.duracao_min, 60))) && tstzrange(s.inicio, s.inicio + make_interval(mins => s.duracao_min)))
     and (private.membro_ativo() or private.pode('reunioes'));
$$;
revoke execute on function public.horarios_livres(uuid) from anon, public;
grant execute on function public.horarios_livres(uuid) to authenticated;

create or replace function public.agendar_reuniao(p_mentor uuid, p_inicio timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_m uuid := private.meu_membro_id(); v_dur int; v_id uuid; v_nome text;
begin
  if v_m is null or not private.membro_ativo() then return jsonb_build_object('erro', 'Somente membros.'); end if;
  if exists (select 1 from public.carteira where membro_id = v_m and mentor_id <> p_mentor) then
    return jsonb_build_object('erro', 'Agende com o seu mentor.');
  end if;
  if exists (select 1 from public.reunioes where membro_id = v_m and status = 'agendada' and quando > now() and not exemplo) then
    return jsonb_build_object('erro', 'Você já tem uma reunião marcada. Para trocar o horário, fale com a equipe.');
  end if;
  select (x->>'duracao')::int into v_dur from jsonb_array_elements(public.horarios_livres(p_mentor)) x where (x->>'inicio')::timestamptz = p_inicio;
  if v_dur is null then return jsonb_build_object('erro', 'Esse horário não está mais livre. Escolha outro.'); end if;
  insert into public.reunioes (membro_id, mentor_id, quando, duracao_min, status, fonte, titulo, visivel_membro, criado_por)
  values (v_m, p_mentor, p_inicio, v_dur, 'agendada', 'agendamento', 'Reunião de acompanhamento', true, v_m) returning id into v_id;
  select nome into v_nome from public.membros where id = v_m;
  insert into public.notificacoes (tipo, etiqueta, titulo, quem, texto, link, autor_id, para_membro)
  values ('ajuda', 'Reunião agendada', 'Reunião de acompanhamento', v_nome,
          to_char(p_inicio at time zone 'America/Bahia', 'DD/MM "às" HH24:MI'), 'reunioes', v_m, p_mentor);
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;
revoke execute on function public.agendar_reuniao(uuid, timestamptz) from anon, public;
grant execute on function public.agendar_reuniao(uuid, timestamptz) to authenticated;

create or replace function public.desmarcar_reuniao(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.reunioes where id = p_id and membro_id = private.meu_membro_id() and status = 'agendada';
  if not found then return jsonb_build_object('erro', 'Reunião não encontrada.'); end if;
  if r.quando < now() + interval '2 hours' then return jsonb_build_object('erro', 'Falta pouco para a reunião. Fale com o seu mentor pelo WhatsApp.'); end if;
  update public.reunioes set status = 'cancelada' where id = p_id;
  if r.mentor_id is not null then
    insert into public.notificacoes (tipo, etiqueta, titulo, quem, texto, link, autor_id, para_membro)
    select 'ajuda', 'Reunião desmarcada', 'Reunião de acompanhamento', m.nome, to_char(r.quando at time zone 'America/Bahia', 'DD/MM "às" HH24:MI'), 'reunioes', m.id, r.mentor_id
      from public.membros m where m.id = r.membro_id;
  end if;
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.desmarcar_reuniao(uuid) from anon, public;
grant execute on function public.desmarcar_reuniao(uuid) to authenticated;

create or replace function private.lembretes_reunioes() returns void
language plpgsql security definer set search_path = '' as $$
declare r record; v_txt text;
begin
  for r in select x.*, m.nome membro_nome, (select link_reuniao from public.mentores t where t.membro_id = x.mentor_id) sala
             from public.reunioes x join public.membros m on m.id = x.membro_id
            where x.status = 'agendada' and not x.exemplo and x.quando > now()
              and ((x.lembrete_24h_em is null and x.quando <= now() + interval '24 hours')
                or (x.lembrete_1h_em is null and x.quando <= now() + interval '65 minutes')) loop
    v_txt := to_char(r.quando at time zone 'America/Bahia', 'DD/MM "às" HH24:MI') || case when r.sala is not null then ' · a sala está em Minhas Reuniões' else '' end;
    insert into public.notificacoes (tipo, etiqueta, titulo, texto, link, autor_id, para_membro)
    values ('ajuda', case when r.quando <= now() + interval '65 minutes' then 'Sua reunião é daqui a pouco' else 'Lembrete: reunião amanhã' end,
            'Reunião de acompanhamento', v_txt, 'reunioes', r.mentor_id, r.membro_id);
    if r.mentor_id is not null then
      insert into public.notificacoes (tipo, etiqueta, titulo, quem, texto, link, autor_id, para_membro)
      values ('ajuda', case when r.quando <= now() + interval '65 minutes' then 'Reunião daqui a pouco' else 'Reunião amanhã' end,
              'Reunião de acompanhamento', r.membro_nome, v_txt, 'reunioes', r.membro_id, r.mentor_id);
    end if;
    if r.quando <= now() + interval '65 minutes' then update public.reunioes set lembrete_1h_em = now(), lembrete_24h_em = coalesce(lembrete_24h_em, now()) where id = r.id;
    else update public.reunioes set lembrete_24h_em = now() where id = r.id; end if;
  end loop;
end; $$;
select cron.schedule('reunioes-lembrete', '*/15 * * * *', 'select private.lembretes_reunioes()')
 where not exists (select 1 from cron.job where jobname = 'reunioes-lembrete');

create table if not exists public.mentor_alertas_enviados (
  mentor_id uuid not null, membro_id uuid not null, enviado_em timestamptz not null default now(), primary key (mentor_id, membro_id)
);
alter table public.mentor_alertas_enviados enable row level security;
grant select, insert, update, delete on public.mentor_alertas_enviados to service_role;

create or replace function private.alertas_mentores() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select c.mentor_id, m.id membro_id, m.nome,
      array_remove(array[
        case when exists (select 1 from public.reunioes where not exemplo and status = 'realizada')
              and coalesce((select max(quando) from public.reunioes x where x.membro_id = m.id and not x.exemplo and x.status = 'realizada'), '-infinity') < now() - interval '30 days' then 'sem reunião há mais de 30 dias' end,
        case when (select count(*) from public.compromissos k where k.membro_id = m.id and not k.exemplo and k.feito_em is null and k.prazo < current_date) > 0 then 'compromisso vencido' end,
        case when (select max(vigencia_fim) from public.contratos ct where ct.membro_id = m.id and ct.status = 'assinado') between current_date and current_date + 60 then 'contrato vence em menos de 60 dias' end,
        case when exists (select 1 from public.indicacoes i where i.membro_id = m.id and not i.exemplo and i.criado_em > now() - interval '1 day') then 'indicou alguém (agradeça)' end
      ], null) motivos
    from public.carteira c join public.membros m on m.id = c.membro_id and m.ativo
  loop
    continue when cardinality(r.motivos) = 0;
    continue when exists (select 1 from public.mentor_alertas_enviados a where a.mentor_id = r.mentor_id and a.membro_id = r.membro_id and a.enviado_em > now() - interval '7 days')
                  and not ('indicou alguém (agradeça)' = any(r.motivos));
    insert into public.notificacoes (tipo, etiqueta, titulo, quem, texto, link, autor_id, para_membro)
    values ('ajuda', 'Sua carteira', 'Acompanhamento: ' || split_part(r.nome, ' ', 1), r.nome, array_to_string(r.motivos, ' · '), 'admin', r.membro_id, r.mentor_id);
    insert into public.mentor_alertas_enviados (mentor_id, membro_id) values (r.mentor_id, r.membro_id)
    on conflict (mentor_id, membro_id) do update set enviado_em = now();
  end loop;
end; $$;
select cron.schedule('mentores-alertas', '0 11 * * *', 'select private.alertas_mentores()')
 where not exists (select 1 from cron.job where jobname = 'mentores-alertas');

insert into public.portal_config (chave, valor)
select 'indicacao_galeria', jsonb_build_object('modelo', true, 'itens',
  jsonb_build_array(jsonb_build_object('tipo', 'video', 'titulo', 'Imersão Ecossistema Master Business', 'url', e.video_url, 'capa', e.video_previa_url))
  || coalesce((select jsonb_agg(jsonb_build_object('tipo', 'foto', 'titulo', 'Imersão · novembro/2026', 'url', it->>'c')) from (
       select it, row_number() over () n from jsonb_array_elements(e.galeria->'itens') it where it->>'c' like 'https://%') q where q.n % 140 = 1), '[]'::jsonb)
)::text
from public.eventos e where e.id = 'imersao-nov-2026' and e.video_url is not null
on conflict (chave) do nothing;

create or replace function public.indicacao_galeria() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select valor::jsonb from public.portal_config where chave = 'indicacao_galeria'), '{"itens": []}'::jsonb)
   where private.membro_ativo() or private.pode('indicacoes');
$$;
revoke execute on function public.indicacao_galeria() from anon, public;
grant execute on function public.indicacao_galeria() to authenticated;

update public.portal_config set valor = '{"liberada": true}', atualizado_em = now() where chave = 'reunioes_membro';

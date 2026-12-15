-- Central de Chamados (aprovada por Rodrigo em 15/12/2026): tudo o que está em aberto com cada membro, num lugar só.
-- Entra pela equipe ("Abrir chamado") e pelo membro (o "Falar com a equipe" do chat de ajuda também abre um chamado).
-- Nada é enviado ao membro a partir daqui. Chamados automáticos (o portal abrindo sozinho) ficam para uma etapa seguinte.

create table if not exists public.chamados (
  id uuid primary key default gen_random_uuid(),
  numero serial unique,
  membro_id uuid references public.membros(id) on delete set null,
  assunto text not null default 'outros' check (assunto in ('acesso', 'contrato', 'financeiro', 'eventos', 'outros')),
  titulo text not null check (length(trim(titulo)) >= 3),
  descricao text,
  origem text not null default 'equipe' check (origem in ('membro', 'equipe', 'automatico')),
  status text not null default 'aberto' check (status in ('aberto', 'andamento', 'aguardando_membro', 'resolvido')),
  responsavel_id uuid references public.membros(id) on delete set null,
  prazo date,
  criado_por uuid references public.membros(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  resolvido_em timestamptz
);
create index if not exists chamados_status_idx on public.chamados (status, prazo);
create index if not exists chamados_membro_idx on public.chamados (membro_id);

create table if not exists public.chamado_comentarios (
  id uuid primary key default gen_random_uuid(),
  chamado_id uuid not null references public.chamados(id) on delete cascade,
  autor_id uuid references public.membros(id) on delete set null,
  tipo text not null default 'comentario' check (tipo in ('comentario', 'sistema')),
  texto text not null check (length(trim(texto)) >= 1),
  criado_em timestamptz not null default now()
);
create index if not exists chamado_comentarios_idx on public.chamado_comentarios (chamado_id, criado_em);

alter table public.chamados enable row level security;
alter table public.chamado_comentarios enable row level security;
create policy chamados_ver on public.chamados for select to authenticated using ((select private.pode('chamados')));
create policy chamados_criar on public.chamados for insert to authenticated with check ((select private.pode('chamados', 'editar')));
create policy chamados_editar on public.chamados for update to authenticated using ((select private.pode('chamados', 'editar'))) with check ((select private.pode('chamados', 'editar')));
create policy chamado_com_ver on public.chamado_comentarios for select to authenticated using ((select private.pode('chamados')));
create policy chamado_com_criar on public.chamado_comentarios for insert to authenticated
  with check ((select private.pode('chamados', 'editar')) and tipo = 'comentario' and autor_id = (select private.meu_membro_id()));
grant select, insert, update on public.chamados to authenticated;
grant select, insert on public.chamado_comentarios to authenticated;
grant usage on sequence public.chamados_numero_seq to authenticated;

-- Histórico automático: quem mudou a situação, o responsável ou o prazo fica escrito no próprio chamado.
create or replace function private.chamado_historico() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := private.meu_membro_id(); v_nome text; t text := '';
  rotulo jsonb := '{"aberto":"Aberto","andamento":"Em andamento","aguardando_membro":"Aguardando o membro","resolvido":"Resolvido"}';
begin
  if tg_op = 'INSERT' then
    new.criado_por := coalesce(new.criado_por, v_eu);
    return new;
  end if;
  new.atualizado_em := now();
  if new.status is distinct from old.status then
    t := t || 'Situação: ' || (rotulo ->> old.status) || ' → ' || (rotulo ->> new.status) || '. ';
    new.resolvido_em := case when new.status = 'resolvido' then now() else null end;
  end if;
  if new.responsavel_id is distinct from old.responsavel_id then
    select nome into v_nome from public.membros where id = new.responsavel_id;
    t := t || 'Responsável: ' || coalesce(v_nome, 'ninguém') || '. ';
  end if;
  if new.prazo is distinct from old.prazo then
    t := t || 'Prazo: ' || coalesce(to_char(new.prazo, 'DD/MM/YYYY'), 'sem prazo') || '. ';
  end if;
  if t <> '' then
    insert into public.chamado_comentarios (chamado_id, autor_id, tipo, texto) values (new.id, v_eu, 'sistema', trim(t));
  end if;
  return new;
end; $$;
drop trigger if exists chamado_historico on public.chamados;
create trigger chamado_historico before insert or update on public.chamados for each row execute function private.chamado_historico();
drop trigger if exists registrar_atividade on public.chamados;
create trigger registrar_atividade after insert or update or delete on public.chamados for each row execute function private.registrar_atividade();

-- Permissão da área nova: Diretoria, Relacionamento e Operação editam; os outros setores veem.
insert into public.equipe_permissoes (setor, area, nivel)
select s.id, 'chamados', case when s.id in ('diretoria', 'relacionamento', 'operacao') then 'editar' else 'ver' end
  from public.equipe_setores s
on conflict (setor, area) do nothing;

-- "Falar com a equipe" do chat de ajuda: continua caindo nas Conversas e agora também abre um chamado.
create or replace function public.chat_falar_equipe(p_texto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_m uuid := private.meu_membro_id(); v_txt text := left(trim(coalesce(p_texto, '')), 1500);
begin
  if v_m is null then return jsonb_build_object('ok', false, 'erro', 'membro não encontrado'); end if;
  if v_txt = '' then return jsonb_build_object('ok', false, 'erro', 'escreva a sua dúvida'); end if;
  if (select count(*) from public.wa_mensagens where membro_id = v_m and origem = 'portal' and momento > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('ok', false, 'erro', 'Você já mandou várias mensagens agora. A equipe vai responder no seu WhatsApp.');
  end if;
  insert into public.wa_mensagens (membro_id, direcao, texto, origem, lida, momento)
  values (v_m, 'entrada', '[Pelo chat do portal] ' || v_txt, 'portal', false, now());
  begin
    insert into public.chamados (membro_id, assunto, titulo, descricao, origem, criado_por)
    values (v_m, 'outros', left(regexp_replace(v_txt, '\s+', ' ', 'g'), 90), v_txt, 'membro', v_m);
  exception when others then null;  -- o chamado nunca impede a mensagem de chegar
  end;
  return jsonb_build_object('ok', true);
end $$;

-- Lista da equipe com nomes (para a tela).
create or replace function public.chamados_lista() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not private.pode('chamados') then '[]'::jsonb else coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'numero', c.numero, 'membro_id', c.membro_id, 'membro', m.nome, 'empresa', m.empresa, 'assunto', c.assunto,
    'titulo', c.titulo, 'descricao', c.descricao, 'origem', c.origem, 'status', c.status, 'responsavel_id', c.responsavel_id,
    'responsavel', r.nome, 'prazo', c.prazo, 'criado_em', c.criado_em, 'atualizado_em', c.atualizado_em, 'resolvido_em', c.resolvido_em,
    'criado_por', a.nome, 'comentarios', (select count(*) from public.chamado_comentarios k where k.chamado_id = c.id and k.tipo = 'comentario'))
    order by (c.status = 'resolvido'), c.prazo nulls last, c.criado_em desc), '[]'::jsonb) end
  from public.chamados c
  left join public.membros m on m.id = c.membro_id
  left join public.membros r on r.id = c.responsavel_id
  left join public.membros a on a.id = c.criado_por
  where c.status <> 'resolvido' or c.resolvido_em > now() - interval '60 days';
$$;
revoke execute on function public.chamados_lista() from anon, public;
grant execute on function public.chamados_lista() to authenticated;

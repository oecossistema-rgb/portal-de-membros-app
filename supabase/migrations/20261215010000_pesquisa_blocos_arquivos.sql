-- Pesquisas em blocos e com envio de arquivo (Rodrigo, 14/12/2026).
-- Blocos: cada pesquisa pode ter blocos (título, descrição e um anexo opcional da equipe, ex.: um PDF ou imagem para ler
-- antes de responder). Cada pergunta diz em qual bloco está (índice em pesquisas.blocos; 0 quando não há blocos).
-- Envio de arquivo: tipo novo de pergunta. O arquivo do membro vai para um bucket privado; só a equipe com acesso a
-- Pesquisas abre. A resposta guarda o caminho do arquivo. Na pesquisa anônima o caminho não leva o nome nem o id da pessoa.

alter table public.pesquisas add column if not exists blocos jsonb not null default '[]'::jsonb;
alter table public.pesquisa_perguntas add column if not exists bloco int not null default 0;
alter table public.pesquisa_perguntas drop constraint if exists pesquisa_perguntas_tipo_check;
alter table public.pesquisa_perguntas add constraint pesquisa_perguntas_tipo_check check (tipo in ('aberta', 'multipla', 'nota', 'sim_nao', 'arquivo'));

insert into storage.buckets (id, name, public, file_size_limit)
values ('pesquisa-arquivos', 'pesquisa-arquivos', false, 20971520)
on conflict (id) do nothing;

-- Enviar: só quem está no público de uma pesquisa aberta e ainda não respondeu, na pasta daquela pesquisa.
drop policy if exists "pesquisa_arquivos_enviar" on storage.objects;
create policy "pesquisa_arquivos_enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'pesquisa-arquivos' and exists (
    select 1 from public.pesquisa_destinatarios d join public.pesquisas p on p.id = d.pesquisa_id
     where p.status = 'publicada' and d.respondeu_em is null and d.membro_id = private.meu_membro_id()
       and d.pesquisa_id::text = (storage.foldername(name))[1]));
-- Ver: só a equipe com acesso a Pesquisas.
drop policy if exists "pesquisa_arquivos_ver" on storage.objects;
create policy "pesquisa_arquivos_ver" on storage.objects for select to authenticated
  using (bucket_id = 'pesquisa-arquivos' and (select private.pode('pesquisas')));

-- Membro: as pesquisas dele, agora com os blocos.
create or replace function public.minhas_pesquisas() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.titulo, 'descricao', p.descricao, 'anonima', p.anonima, 'prazo', p.prazo,
           'status', p.status, 'respondeu_em', d.respondeu_em, 'blocos', p.blocos,
           'perguntas', (select count(*) from public.pesquisa_perguntas q where q.pesquisa_id = p.id))
           order by (d.respondeu_em is not null), p.publicada_em desc), '[]'::jsonb)
    from public.pesquisa_destinatarios d join public.pesquisas p on p.id = d.pesquisa_id
   where d.membro_id = private.meu_membro_id() and p.status in ('publicada', 'encerrada') and private.membro_ativo();
$$;

create or replace function public.perguntas_da_pesquisa(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'tipo', q.tipo, 'texto', q.texto, 'opcoes', q.opcoes, 'obrigatoria', q.obrigatoria, 'bloco', q.bloco) order by q.bloco, q.ordem), '[]'::jsonb)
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
    -- arquivo: "caminho|nome original"; o caminho tem de estar na pasta desta pesquisa e o arquivo tem de existir.
    if q.tipo = 'arquivo' and (split_part(v, '|', 1) not like p_id::text || '/%'
        or not exists (select 1 from storage.objects o where o.bucket_id = 'pesquisa-arquivos' and o.name = split_part(v, '|', 1))) then
      return jsonb_build_object('erro', 'Envie o arquivo de novo em: ' || q.texto);
    end if;
    v_limpo := v_limpo || jsonb_build_object(q.id::text, left(v, 2000));
  end loop;
  insert into public.pesquisa_respostas (pesquisa_id, membro_id, respostas) values (p_id, case when p.anonima then null else v_id end, v_limpo);
  update public.pesquisa_destinatarios set respondeu_em = now() where pesquisa_id = p_id and membro_id = v_id;
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.minhas_pesquisas(), public.perguntas_da_pesquisa(uuid), public.responder_pesquisa(uuid, jsonb) from anon, public;
grant execute on function public.minhas_pesquisas(), public.perguntas_da_pesquisa(uuid), public.responder_pesquisa(uuid, jsonb) to authenticated;

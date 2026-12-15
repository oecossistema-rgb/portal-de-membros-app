-- Testar uma pesquisa antes de publicar (Rodrigo, 14/12/2026).
-- "Testar" libera o rascunho só para quem clicou (pode ser da equipe): ninguém mais recebe, não há sino nem WhatsApp.
-- A pessoa responde pelo portal como um membro. "Apagar teste" limpa respostas, arquivos e a lista, e a pesquisa
-- volta a rascunho. Publicar de verdade só a partir do rascunho (o teste nunca entra no resultado real).

alter table public.pesquisas drop constraint if exists pesquisas_status_check;
alter table public.pesquisas add constraint pesquisas_status_check check (status in ('rascunho', 'teste', 'publicada', 'encerrada'));

create or replace function public.testar_pesquisa(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p record; v_eu uuid := private.meu_membro_id();
begin
  if not private.pode('pesquisas', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  select * into p from public.pesquisas where id = p_id;
  if p.id is null or p.status <> 'rascunho' then return jsonb_build_object('erro', 'Só dá para testar um rascunho.'); end if;
  if not exists (select 1 from public.pesquisa_perguntas where pesquisa_id = p_id) then return jsonb_build_object('erro', 'Coloque pelo menos uma pergunta.'); end if;
  if v_eu is null then return jsonb_build_object('erro', 'Seu cadastro não foi encontrado.'); end if;
  insert into public.pesquisa_destinatarios (pesquisa_id, membro_id) values (p_id, v_eu) on conflict do nothing;
  update public.pesquisas set status = 'teste' where id = p_id;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.apagar_teste_pesquisa(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.pode('pesquisas', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  if not exists (select 1 from public.pesquisas where id = p_id and status = 'teste') then return jsonb_build_object('erro', 'Essa pesquisa não está em teste.'); end if;
  delete from public.pesquisa_respostas where pesquisa_id = p_id;
  delete from public.pesquisa_destinatarios where pesquisa_id = p_id;
  update public.pesquisas set status = 'rascunho' where id = p_id;
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.testar_pesquisa(uuid), public.apagar_teste_pesquisa(uuid) from anon, public;
grant execute on function public.testar_pesquisa(uuid), public.apagar_teste_pesquisa(uuid) to authenticated;

-- Quem está testando vê e responde a pesquisa em teste (mesmo sendo da equipe).
create or replace function public.minhas_pesquisas() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.titulo, 'descricao', p.descricao, 'anonima', p.anonima, 'prazo', p.prazo,
           'status', p.status, 'respondeu_em', d.respondeu_em, 'blocos', p.blocos,
           'perguntas', (select count(*) from public.pesquisa_perguntas q where q.pesquisa_id = p.id))
           order by (d.respondeu_em is not null), p.publicada_em desc), '[]'::jsonb)
    from public.pesquisa_destinatarios d join public.pesquisas p on p.id = d.pesquisa_id
   where d.membro_id = private.meu_membro_id()
     and (p.status = 'teste' or (p.status in ('publicada', 'encerrada') and private.membro_ativo()));
$$;

create or replace function public.responder_pesquisa(p_id uuid, p_respostas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := private.meu_membro_id(); p record; q record; v_limpo jsonb := '{}'::jsonb; v text;
begin
  select * into p from public.pesquisas where id = p_id;
  if p.id is null or p.status not in ('publicada', 'teste') then return jsonb_build_object('erro', 'Essa pesquisa não está aberta.'); end if;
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

-- Apagar os arquivos do teste: a tela da equipe apaga pela API do Storage antes de chamar apagar_teste_pesquisa.
drop policy if exists "pesquisa_arquivos_apagar" on storage.objects;
create policy "pesquisa_arquivos_apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'pesquisa-arquivos' and (select private.pode('pesquisas', 'editar'))
         and exists (select 1 from public.pesquisas p where p.status = 'teste' and p.id::text = (storage.foldername(name))[1]));

-- Envio de arquivo: vale também na pesquisa em teste.
drop policy if exists "pesquisa_arquivos_enviar" on storage.objects;
create policy "pesquisa_arquivos_enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'pesquisa-arquivos' and exists (
    select 1 from public.pesquisa_destinatarios d join public.pesquisas p on p.id = d.pesquisa_id
     where p.status in ('publicada', 'teste') and d.respondeu_em is null and d.membro_id = private.meu_membro_id()
       and d.pesquisa_id::text = (storage.foldername(name))[1]));

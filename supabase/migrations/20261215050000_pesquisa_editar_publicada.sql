-- Editar pesquisa publicada (Rodrigo, 14/12/2026). Títulos, textos, prazo, blocos e perguntas novas: sempre.
-- Depois da primeira resposta, as perguntas que já existem não podem ser apagadas, nem mudar de tipo, nem perder opções
-- (as respostas guardam o id da pergunta e o texto da opção escolhida). Público e anonimato não mudam depois de publicar.
create or replace function public.editar_pesquisa_publicada(p_id uuid, p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p record; v_resp boolean; q jsonb; v_q record; v_ids uuid[] := '{}'; v_ordem int := 0; v_id uuid; v_nb int; v_bloco int;
begin
  if not private.pode('pesquisas', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  select * into p from public.pesquisas where id = p_id;
  if p.id is null or p.status <> 'publicada' then return jsonb_build_object('erro', 'Só dá para editar assim uma pesquisa publicada.'); end if;
  if length(trim(coalesce(p_dados->>'titulo', ''))) < 3 then return jsonb_build_object('erro', 'Escreva o título da pesquisa.'); end if;
  if jsonb_typeof(p_dados->'perguntas') <> 'array' or jsonb_array_length(p_dados->'perguntas') = 0 then return jsonb_build_object('erro', 'Coloque pelo menos uma pergunta.'); end if;
  v_resp := exists (select 1 from public.pesquisa_respostas where pesquisa_id = p_id);
  v_nb := coalesce(jsonb_array_length(case when jsonb_typeof(p_dados->'blocos') = 'array' then p_dados->'blocos' end), 0);

  for q in select * from jsonb_array_elements(p_dados->'perguntas') loop
    if nullif(q->>'id', '') is not null then
      select * into v_q from public.pesquisa_perguntas where id = (q->>'id')::uuid and pesquisa_id = p_id;
      if v_q.id is null then return jsonb_build_object('erro', 'Pergunta não encontrada. Recarregue a página.'); end if;
      if v_resp and q->>'tipo' <> v_q.tipo then return jsonb_build_object('erro', 'Já tem respostas: não dá para mudar o tipo de "' || v_q.texto || '".'); end if;
      if v_resp and v_q.tipo = 'multipla' and exists (select 1 from jsonb_array_elements_text(v_q.opcoes) o where not (coalesce(q->'opcoes', '[]'::jsonb) ? o)) then
        return jsonb_build_object('erro', 'Já tem respostas: não dá para tirar ou renomear opções de "' || v_q.texto || '".');
      end if;
      v_ids := v_ids || v_q.id;
    end if;
  end loop;
  if v_resp and exists (select 1 from public.pesquisa_perguntas where pesquisa_id = p_id and not (id = any(v_ids))) then
    return jsonb_build_object('erro', 'Já tem respostas: não dá para apagar perguntas.');
  end if;

  delete from public.pesquisa_perguntas where pesquisa_id = p_id and not (id = any(v_ids));
  for q in select * from jsonb_array_elements(p_dados->'perguntas') loop
    v_ordem := v_ordem + 1;
    v_bloco := case when v_nb > 0 then least(greatest(coalesce((q->>'bloco')::int, 0), 0), v_nb - 1) else 0 end;
    if nullif(q->>'id', '') is not null then
      update public.pesquisa_perguntas set texto = left(trim(q->>'texto'), 500), tipo = q->>'tipo', ordem = v_ordem, bloco = v_bloco,
             opcoes = case when q->>'tipo' = 'multipla' then coalesce(q->'opcoes', '[]'::jsonb) else '[]'::jsonb end,
             obrigatoria = coalesce((q->>'obrigatoria')::boolean, false)
       where id = (q->>'id')::uuid;
    else
      insert into public.pesquisa_perguntas (pesquisa_id, ordem, bloco, tipo, texto, opcoes, obrigatoria)
      values (p_id, v_ordem, v_bloco, q->>'tipo', left(trim(q->>'texto'), 500),
              case when q->>'tipo' = 'multipla' then coalesce(q->'opcoes', '[]'::jsonb) else '[]'::jsonb end, coalesce((q->>'obrigatoria')::boolean, false));
    end if;
  end loop;

  update public.pesquisas set titulo = left(trim(p_dados->>'titulo'), 200), descricao = nullif(trim(coalesce(p_dados->>'descricao', '')), ''),
         prazo = nullif(p_dados->>'prazo', '')::date, blocos = case when v_nb > 0 then p_dados->'blocos' else '[]'::jsonb end
   where id = p_id;
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.editar_pesquisa_publicada(uuid, jsonb) from anon, public;
grant execute on function public.editar_pesquisa_publicada(uuid, jsonb) to authenticated;

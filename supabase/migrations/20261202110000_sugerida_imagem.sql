-- Ofertas do grupo: a equipe pode trocar/adicionar a imagem antes de aprovar.
create or replace function public.decidir_oferta_sugerida(p_id uuid, p_aprovar boolean, p_oferta jsonb default null::jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
            coalesce(nullif(trim(p_oferta->>'imagem_url'), ''), s.imagem_url))
    returning id into v_oferta;
  end if;
  update public.ofertas_sugeridas set status = case when p_aprovar then 'aprovada' else 'descartada' end, oferta_id = v_oferta,
         texto_original = null, decidido_por = v_eu, decidido_em = now() where id = p_id;
  return jsonb_build_object('ok', true, 'oferta', v_oferta);
end; $function$;

-- A equipe grava a imagem escolhida no rascunho (fica salva mesmo antes de aprovar).
create or replace function public.imagem_oferta_sugerida(p_id uuid, p_url text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not private.is_admin() then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  update public.ofertas_sugeridas set imagem_url = nullif(trim(p_url), '') where id = p_id and status = 'nova';
  return jsonb_build_object('ok', found);
end; $function$;
revoke all on function public.imagem_oferta_sugerida(uuid, text) from public, anon;
grant execute on function public.imagem_oferta_sugerida(uuid, text) to authenticated;

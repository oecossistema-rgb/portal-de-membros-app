-- Pedir Ajuda · PA.2 (aprovado 29/11/2026): a IA sugere até 3 membros que podem ajudar, com o motivo.
-- Quem pediu vê as sugestões (com WhatsApp); cada sugerido recebe um aviso no sino. Custo ~US$ 0,03 por pedido.
alter table public.pedidos_ajuda add column if not exists sugestoes jsonb;   -- [{membro_id, motivo}]

create or replace function private.pedido_ajuda_avisar() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_quem text;
begin
  if new.exemplo then return new; end if;
  select case when new.mostrar_nome then m.nome || coalesce(' · ' || nullif(trim(m.empresa), ''), '') else 'Um membro do Ecossistema' end
    into v_quem from public.membros m where m.id = new.membro_id;
  insert into public.notificacoes (tipo, etiqueta, titulo, quem, texto, link, autor_id, pedido_id)
  values ('ajuda', 'Pedido de ajuda · ' || private.tema_rotulo(new.tema), private.resumo(new.texto, 70), v_quem, null, 'ajuda/' || new.id, new.membro_id, new.id);
  perform private.chamar_funcao('whatsapp', jsonb_build_object('pedido_ajuda', new.id));
  perform private.chamar_funcao('sugerir-ajuda', jsonb_build_object('pedido', new.id));
  return new;
end; $$;

-- Grava as sugestões (chamada pela função sugerir-ajuda) e avisa cada sugerido.
create or replace function public.gravar_sugestoes_ajuda(p_pedido uuid, p_sugestoes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p record; s jsonb; v_quem text;
begin
  select * into p from public.pedidos_ajuda where id = p_pedido and not exemplo;
  if not found or p.sugestoes is not null then return jsonb_build_object('ok', false); end if;
  update public.pedidos_ajuda set sugestoes = coalesce(p_sugestoes, '[]'::jsonb) where id = p_pedido;
  select case when p.mostrar_nome then m.nome || coalesce(' · ' || nullif(trim(m.empresa), ''), '') else 'Um membro do Ecossistema' end
    into v_quem from public.membros m where m.id = p.membro_id;
  for s in select * from jsonb_array_elements(coalesce(p_sugestoes, '[]'::jsonb)) loop
    insert into public.notificacoes (tipo, etiqueta, titulo, quem, texto, link, autor_id, pedido_id, para_membro)
    values ('ajuda', 'Você pode ajudar', private.resumo(p.texto, 70), v_quem, s->>'motivo', 'ajuda/' || p.id, p.membro_id, p.id, (s->>'membro_id')::uuid);
  end loop;
  return jsonb_build_object('ok', true);
end; $$;
revoke execute on function public.gravar_sugestoes_ajuda(uuid, jsonb) from anon, authenticated, public;
grant execute on function public.gravar_sugestoes_ajuda(uuid, jsonb) to service_role;

-- Lista: quem pediu (e a equipe) vê as sugestões com contato; o sugerido vê o motivo de ter sido lembrado.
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
      'sugestoes', case when p.membro_id = v_id or v_equipe then (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'nome', h.nome, 'empresa', h.empresa, 'foto_url', h.foto_url, 'whatsapp', h.telefone_whatsapp, 'motivo', s->>'motivo')), '[]'::jsonb)
        from jsonb_array_elements(coalesce(p.sugestoes, '[]'::jsonb)) s join public.membros h on h.id = (s->>'membro_id')::uuid and h.ativo) else null end,
      'sugerido_para_mim', (select s->>'motivo' from jsonb_array_elements(coalesce(p.sugestoes, '[]'::jsonb)) s where (s->>'membro_id')::uuid = v_id limit 1),
      'ajudou', (select h.nome from public.membros h where h.id = p.ajudou_id), 'agradecimento', p.agradecimento
    ) as x
    from public.pedidos_ajuda p join public.membros m on m.id = p.membro_id
    where (not p.exemplo or v_equipe) and (p.status = 'aberto' or p.resolvido_em > now() - interval '30 days' or p.membro_id = v_id)
    order by p.criado_em desc limit 100
  ) t), '[]'::jsonb);
end; $$;

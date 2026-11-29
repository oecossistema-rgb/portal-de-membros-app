-- Correção do Rodrigo (29/11/2026): o registro de atividades é só da EQUIPE INTERNA.
-- Ações de membros e rotinas automáticas não entram. Equipe = administrador, marcado como equipe ou com setor.
create or replace function private.registrar_atividade() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_quem uuid; v_nome text; v_old jsonb; v_new jsonb; v_mud jsonb := '{}'::jsonb; k text;
  ignorar text[] := array['texto', 'dados', 'assinaturas', 'atualizado_em', 'updated_at', 'verificado_em', 'proximo_envio_em', 'notificacoes_vistas_em', 'token'];
begin
  if auth.uid() is null then return coalesce(new, old); end if;   -- rotina automática: não registra
  select m.id, m.nome into v_quem, v_nome from public.membros m
   where m.auth_user_id = auth.uid() and (m.is_admin or m.equipe or m.setor is not null);
  if v_quem is null then return coalesce(new, old); end if;       -- membro: não registra
  v_old := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  v_new := case when tg_op in ('UPDATE', 'INSERT') then to_jsonb(new) else null end;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_new) loop
      if not (k = any(ignorar)) and (v_old -> k) is distinct from (v_new -> k) then
        v_mud := v_mud || jsonb_build_object(k, jsonb_build_object('antes', left((v_old ->> k), 300), 'depois', left((v_new ->> k), 300)));
      end if;
    end loop;
    if v_mud = '{}'::jsonb then return new; end if;
  else
    for k in select jsonb_object_keys(coalesce(v_new, v_old)) loop
      if not (k = any(ignorar)) and coalesce(v_new, v_old) ->> k is not null then
        v_mud := v_mud || jsonb_build_object(k, left(coalesce(v_new, v_old) ->> k, 300));
      end if;
    end loop;
  end if;
  insert into public.registro_atividades (quem, quem_nome, origem, acao, tabela, registro_id, registro_nome, mudancas)
  values (v_quem, v_nome, 'portal',
    case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'alterou' else 'apagou' end,
    tg_table_name, coalesce(v_new, v_old) ->> 'id',
    coalesce(coalesce(v_new, v_old) ->> 'nome', coalesce(v_new, v_old) ->> 'titulo', coalesce(coalesce(v_new, v_old) ->> 'chave', left(coalesce(v_new, v_old) ->> 'texto', 60))),
    v_mud);
  return coalesce(new, old);
end; $$;
-- Limpa o que já tinha entrado de membros e de rotinas automáticas.
delete from public.registro_atividades r
 where r.quem is null
    or not exists (select 1 from public.membros m where m.id = r.quem and (m.is_admin or m.equipe or m.setor is not null));

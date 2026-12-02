-- Reuniões (02/12/2026): a equipe agenda a reunião de um membro com o mentor, pelos horários livres (mesma regra do membro:
-- sem cruzar salas, que a conta do Zoom só hospeda uma reunião por vez). Membro e mentor recebem aviso no sino.
create or replace function public.agendar_reuniao_equipe(p_membro uuid, p_mentor uuid, p_inicio timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_dur int; v_id uuid; v_nome text; v_eu uuid := private.meu_membro_id();
begin
  if not private.pode('reunioes', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  if not exists (select 1 from public.membros where id = p_membro and ativo) then return jsonb_build_object('erro', 'Membro não encontrado.'); end if;
  if exists (select 1 from public.reunioes where membro_id = p_membro and status = 'agendada' and quando > now() and not exemplo) then
    return jsonb_build_object('erro', 'Esse membro já tem uma reunião marcada. Desmarque a outra antes.');
  end if;
  select (x->>'duracao')::int into v_dur from jsonb_array_elements(public.horarios_livres(p_mentor)) x where (x->>'inicio')::timestamptz = p_inicio;
  if v_dur is null then return jsonb_build_object('erro', 'Esse horário não está mais livre. Escolha outro.'); end if;
  insert into public.reunioes (membro_id, mentor_id, quando, duracao_min, status, fonte, titulo, visivel_membro, criado_por)
  values (p_membro, p_mentor, p_inicio, v_dur, 'agendada', 'agendamento', 'Reunião de acompanhamento', true, v_eu) returning id into v_id;
  select nome into v_nome from public.membros where id = p_membro;
  insert into public.notificacoes (tipo, etiqueta, titulo, quem, texto, link, autor_id, para_membro)
  values ('ajuda', 'Reunião agendada', 'Reunião de acompanhamento', 'Equipe Ecossistema',
          to_char(p_inicio at time zone 'America/Bahia', 'DD/MM "às" HH24:MI'), 'reunioes', v_eu, p_membro),
         ('ajuda', 'Reunião agendada', 'Reunião de acompanhamento', v_nome,
          to_char(p_inicio at time zone 'America/Bahia', 'DD/MM "às" HH24:MI'), 'reunioes', v_eu, p_mentor);
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;
revoke execute on function public.agendar_reuniao_equipe(uuid, uuid, timestamptz) from anon, public;
grant execute on function public.agendar_reuniao_equipe(uuid, uuid, timestamptz) to authenticated;

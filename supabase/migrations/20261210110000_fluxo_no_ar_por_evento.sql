-- Aprovação por evento (aprovada por Rodrigo em 10/12/2026): a equipe revê todas as mensagens do evento no formato
-- do celular, aprova uma a uma e coloca o fluxo no ar. Só eventos com o fluxo no ar disparam mensagens automáticas.
-- Mudou título, data, horário, local ou vagas: o fluxo sai do ar e as mensagens que ainda não saíram voltam para aprovação.
-- Mudou o texto/imagem/destino de uma mensagem (ela perde a aprovação): o fluxo do evento sai do ar.

alter table public.eventos add column if not exists fluxo_no_ar_em timestamptz, add column if not exists fluxo_no_ar_por text;

create or replace function public.eventos_fluxo_revisar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.titulo, new.data_inicio, new.hora_inicio, new.hora_fim, new.local, new.vagas)
     is distinct from (old.titulo, old.data_inicio, old.hora_inicio, old.hora_fim, old.local, old.vagas) then
    new.fluxo_no_ar_em := null; new.fluxo_no_ar_por := null;
    update public.evento_msgs set aprovada_em = null, aprovada_por = null
     where evento_id = new.id and enviado_em is null and coalesce(status, 'programada') not in ('enviada', 'pulada');
  end if;
  return new;
end; $$;
drop trigger if exists eventos_fluxo_revisar on public.eventos;
create trigger eventos_fluxo_revisar before update on public.eventos for each row execute function public.eventos_fluxo_revisar();

create or replace function public.evento_msgs_fluxo_revisar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.aprovada_em is null and new.enviado_em is null and coalesce(new.status, 'programada') not in ('enviada', 'pulada', 'desligada', 'pausada')
     and (tg_op = 'INSERT' or old.aprovada_em is not null) and pg_trigger_depth() = 1 then
    update public.eventos set fluxo_no_ar_em = null, fluxo_no_ar_por = null where id = new.evento_id and fluxo_no_ar_em is not null;
  end if;
  return new;
end; $$;
drop trigger if exists evento_msgs_fluxo_revisar on public.evento_msgs;
create trigger evento_msgs_fluxo_revisar after insert or update on public.evento_msgs for each row execute function public.evento_msgs_fluxo_revisar();

-- Eventos que já estão com todas as mensagens pendentes aprovadas entram no ar (hoje: a Growth Session de 17/12).
update public.eventos e set fluxo_no_ar_em = now(), fluxo_no_ar_por = 'aprovação anterior'
 where e.ativo and e.data_inicio >= current_date and e.fluxo_no_ar_em is null
   and exists (select 1 from public.evento_msg_modelos m where m.trilha = e.trilha and m.ativo)
   and not exists (
     select 1 from public.evento_msg_modelos m left join public.evento_msgs a on a.evento_id = e.id and a.chave = m.chave
      where m.trilha = e.trilha and m.ativo and coalesce(a.ativo, true)
        and coalesce(a.status, 'programada') not in ('enviada', 'pulada', 'desligada', 'pausada') and a.aprovada_em is null);

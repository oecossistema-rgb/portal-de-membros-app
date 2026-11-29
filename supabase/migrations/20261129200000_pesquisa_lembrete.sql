-- Pesquisas · 3.4 (aprovado 29/11/2026): lembrete para quem ainda não respondeu.
-- Automático: 1 dia antes do prazo, todo dia às 9h (Bahia). Manual: botão "Lembrar quem falta" (equipe).
-- Só pelo sino do portal (o WhatsApp fica de fora até decidirem).
alter table public.pesquisas add column if not exists lembrete_enviado_em timestamptz;

create or replace function private.lembrar_pesquisa(p_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare p record; v_n int;
begin
  select * into p from public.pesquisas where id = p_id and status = 'publicada' and not exemplo;
  if not found then return 0; end if;
  insert into public.notificacoes (tipo, etiqueta, titulo, texto, link, autor_id, para_membro)
  select 'pesquisa', 'Lembrete', p.titulo,
         case when p.prazo is not null then 'Falta a sua resposta. Responda até ' || to_char(p.prazo, 'DD/MM') || '.' else 'Falta a sua resposta.' end,
         'pesquisas/' || p.id, p.criado_por, d.membro_id
    from public.pesquisa_destinatarios d where d.pesquisa_id = p.id and d.respondeu_em is null;
  get diagnostics v_n = row_count;
  update public.pesquisas set lembrete_enviado_em = now() where id = p.id;
  return v_n;
end; $$;

create or replace function public.lembrar_quem_falta(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if not private.pode('pesquisas', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  if exists (select 1 from public.pesquisas where id = p_id and lembrete_enviado_em > now() - interval '12 hours') then
    return jsonb_build_object('erro', 'Já foi enviado um lembrete nas últimas 12 horas.');
  end if;
  v_n := private.lembrar_pesquisa(p_id);
  return jsonb_build_object('ok', true, 'avisados', v_n);
end; $$;
revoke execute on function public.lembrar_quem_falta(uuid) from anon, public;
grant execute on function public.lembrar_quem_falta(uuid) to authenticated;

create or replace function private.lembretes_pesquisas() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id from public.pesquisas
            where status = 'publicada' and not exemplo and prazo is not null
              and prazo::date = (now() at time zone 'America/Bahia')::date + 1
              and (lembrete_enviado_em is null or lembrete_enviado_em < now() - interval '20 hours')
  loop perform private.lembrar_pesquisa(r.id); end loop;
end; $$;

select cron.schedule('pesquisas-lembrete', '0 12 * * *', 'select private.lembretes_pesquisas()')
 where not exists (select 1 from cron.job where jobname = 'pesquisas-lembrete');

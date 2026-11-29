-- Fase 2 · Etapa 3 (29/11/2026): Indicações, parte 1 (sem cashback; a ligação com o Kommo vem na etapa 1.2).
-- O membro indica alguém (nome, WhatsApp, por que combina), acompanha o status e vê o ranking por indicações que viraram membro.
-- Dados-modelo: linhas com exemplo = true servem para testar as telas; só a equipe vê, nunca entram no ranking
-- e somem sozinhas quando chega a primeira indicação real.

create table if not exists public.indicacoes (
  id uuid primary key default gen_random_uuid(),
  membro_id uuid not null references public.membros(id) on delete cascade,   -- quem indicou
  nome text not null check (length(trim(nome)) between 2 and 120),
  whatsapp text not null check (length(regexp_replace(whatsapp, '\D', '', 'g')) between 10 and 13),
  empresa text,
  motivo text,
  indicado_sabe boolean not null default false,  -- LGPD: o membro confirma que o indicado sabe da indicação
  status text not null default 'indicado' check (status in ('indicado', 'em_conversa', 'visitou', 'virou_membro', 'nao_avancou')),
  observacao_equipe text,                          -- só a equipe vê
  kommo_lead_id text,
  exemplo boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists indicacoes_membro_idx on public.indicacoes (membro_id, criado_em desc);
alter table public.indicacoes enable row level security;
grant select, insert, update, delete on public.indicacoes to authenticated, service_role;

-- Ver: o próprio membro (as dele, reais) ou a equipe com permissão.
create policy "indicacoes_ver" on public.indicacoes for select to authenticated using (
  (select private.pode('indicacoes'))
  or (not exemplo and membro_id = (select private.meu_membro_id()) and (select private.membro_ativo()))
);
-- Mudar status e observação: só a equipe com permissão de editar.
create policy "indicacoes_editar" on public.indicacoes for update to authenticated
  using ((select private.pode('indicacoes', 'editar'))) with check ((select private.pode('indicacoes', 'editar')));
create policy "indicacoes_apagar" on public.indicacoes for delete to authenticated using ((select private.pode('indicacoes', 'editar')));
-- Criar: só pela função indicar() (valida tudo e evita duplicadas).

create or replace function public.indicar(p_nome text, p_whatsapp text, p_empresa text, p_motivo text, p_sabe boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_fone text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g'); v_nova uuid;
begin
  v_id := private.meu_membro_id();
  if v_id is null or not private.membro_ativo() then return jsonb_build_object('erro', 'Somente membros podem indicar.'); end if;
  if length(trim(coalesce(p_nome, ''))) < 2 then return jsonb_build_object('erro', 'Escreva o nome de quem você está indicando.'); end if;
  if length(v_fone) not between 10 and 13 then return jsonb_build_object('erro', 'Confira o WhatsApp: DDD + número.'); end if;
  if not coalesce(p_sabe, false) then return jsonb_build_object('erro', 'Confirme que a pessoa sabe que você está indicando ela.'); end if;
  if exists (select 1 from public.indicacoes where not exemplo and right(regexp_replace(whatsapp, '\D', '', 'g'), 8) = right(v_fone, 8)) then
    return jsonb_build_object('erro', 'Essa pessoa já foi indicada. A equipe já está cuidando do contato.');
  end if;
  if exists (select 1 from public.membros where ativo and right(regexp_replace(coalesce(telefone_whatsapp, ''), '\D', '', 'g'), 8) = right(v_fone, 8)) then
    return jsonb_build_object('erro', 'Esse WhatsApp já é de um membro do Ecossistema.');
  end if;
  if (select count(*) from public.indicacoes where membro_id = v_id and criado_em > now() - interval '1 day') >= 20 then
    return jsonb_build_object('erro', 'Limite de 20 indicações por dia. Continue amanhã.');
  end if;
  delete from public.indicacoes where exemplo;   -- chegou a primeira real: os modelos somem
  insert into public.indicacoes (membro_id, nome, whatsapp, empresa, motivo, indicado_sabe)
  values (v_id, trim(p_nome), v_fone, nullif(trim(coalesce(p_empresa, '')), ''), nullif(trim(coalesce(p_motivo, '')), ''), true)
  returning id into v_nova;
  return jsonb_build_object('ok', true, 'id', v_nova);
end; $$;
revoke execute on function public.indicar(text, text, text, text, boolean) from anon, public;
grant execute on function public.indicar(text, text, text, text, boolean) to authenticated;

-- Ranking: quantidade de indicações que viraram membro (sem valores). Só reais.
create or replace function public.ranking_indicacoes() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(r order by r.convertidas desc, r.total desc, r.nome), '[]'::jsonb) from (
    select m.id, m.nome, m.foto_url, count(*) filter (where i.status = 'virou_membro') as convertidas, count(*) as total
      from public.indicacoes i join public.membros m on m.id = i.membro_id
     where not i.exemplo and m.ativo
     group by m.id, m.nome, m.foto_url
     having count(*) filter (where i.status = 'virou_membro') > 0
     order by 4 desc, 5 desc limit 10
  ) r
  where private.membro_ativo() or private.pode('indicacoes');
$$;
revoke execute on function public.ranking_indicacoes() from anon, public;
grant execute on function public.ranking_indicacoes() to authenticated;

create or replace function private.indicacao_carimbo() returns trigger language plpgsql set search_path = '' as $$
begin new.atualizado_em := now(); return new; end; $$;
drop trigger if exists indicacao_carimbo on public.indicacoes;
create trigger indicacao_carimbo before update on public.indicacoes for each row execute function private.indicacao_carimbo();
-- Registro de atividades (bloco 7) também acompanha as indicações.
drop trigger if exists registrar_atividade on public.indicacoes;
create trigger registrar_atividade after insert or update or delete on public.indicacoes for each row execute function private.registrar_atividade();

-- Aba liberada para membros? (igual às Ofertas: até liberar, só a equipe vê.)
insert into public.portal_config (chave, valor) values ('indicacoes', '{"liberada": false}') on conflict (chave) do nothing;
create or replace function public.indicacoes_liberada() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (valor::jsonb->>'liberada')::boolean from public.portal_config where chave = 'indicacoes'), false);
$$;
revoke execute on function public.indicacoes_liberada() from anon, public;
grant execute on function public.indicacoes_liberada() to authenticated;

-- Textos prontos e link de indicação (editáveis pela equipe em portal_config).
insert into public.portal_config (chave, valor) values ('indicacao_textos', jsonb_build_object(
  'link_base', 'https://oecossistemabusiness.com/',
  'textos', jsonb_build_array(
    jsonb_build_object('nome', 'Curto', 'texto', 'Oi, {nome}! Faço parte do Ecossistema Master Business, um grupo de empresários que trocam negócios e experiência de verdade. Acho que tem tudo a ver com você. Posso te apresentar?'),
    jsonb_build_object('nome', 'Médio', 'texto', 'Oi, {nome}, tudo bem? Estou no Ecossistema Master Business e tem feito diferença no meu negócio: encontros com empresários, conexões que viram clientes e parceiros, e acompanhamento de perto. Lembrei de você na hora. Quer conhecer? A equipe te chama para uma conversa rápida.'),
    jsonb_build_object('nome', 'Para empresário', 'texto', '{nome}, você que está à frente da sua empresa: o Ecossistema Master Business reúne empresários para crescer junto, com conexões estratégicas, mentoria e eventos. Indiquei você porque acho que vai aproveitar muito. Posso passar seu contato para a equipe?')
  ),
  'politica', 'As regras de recompensa (cashback em mensalidade) estão sendo definidas e aparecem aqui assim que forem publicadas. Toda indicação já fica registrada no seu nome.'
)::text) on conflict (chave) do nothing;

-- Dados-modelo (só a equipe vê; somem na primeira indicação real).
insert into public.indicacoes (membro_id, nome, whatsapp, empresa, motivo, indicado_sabe, status, exemplo)
select m.id, x.nome, x.fone, x.emp, x.motivo, true, x.st, true
from (select id from public.membros where ativo and not equipe order by nome limit 1) m
cross join (values
  ('Exemplo · Carla Mendes', '71900000001', 'Clínica Exemplo', 'Empresária do setor de saúde, quer expandir.', 'indicado'),
  ('Exemplo · João Prado', '71900000002', 'Prado Construções', 'Busca networking com fornecedores.', 'em_conversa'),
  ('Exemplo · Lia Souza', '71900000003', 'Souza Tech', 'Já foi a um evento como convidada.', 'visitou'),
  ('Exemplo · Rui Lima', '71900000004', 'Lima Alimentos', 'Fechou com o Ecossistema.', 'virou_membro')
) as x(nome, fone, emp, motivo, st)
where not exists (select 1 from public.indicacoes);

-- Textos, política e link de indicação do próprio membro (o membro não lê portal_config direto).
create or replace function public.indicacao_textos() returns jsonb
language sql stable security definer set search_path = '' as $$
  select (c.valor::jsonb) || jsonb_build_object('codigo', left(replace(m.id::text, '-', ''), 8))
    from public.portal_config c, public.membros m
   where c.chave = 'indicacao_textos' and m.id = private.meu_membro_id() and m.ativo;
$$;
revoke execute on function public.indicacao_textos() from anon, public;
grant execute on function public.indicacao_textos() to authenticated;

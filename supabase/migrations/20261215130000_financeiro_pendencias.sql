-- Financeiro: pendências de dados (15/12/2026)
-- 1) A equipe pode ligar uma venda da Greenn a um membro (casal, sócio, comprador com outro e-mail) ou marcar "não é membro".
--    Essa escolha é protegida: a sincronização não desfaz.
-- 2) financeiro_pendencias(): pagamentos do Master Business sem membro e membros ativos sem nenhum dado na Greenn.
create or replace function private.greenn_vendas_manual() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.ligacao in ('manual', 'nao_membro') and new.ligacao is distinct from 'liberar' then
    new.membro_id := old.membro_id; new.ligacao := old.ligacao;
  elsif new.ligacao = 'liberar' then
    new.ligacao := null; new.membro_id := null;
  end if;
  return new;
end; $$;
drop trigger if exists greenn_vendas_manual on public.greenn_vendas;
create trigger greenn_vendas_manual before update on public.greenn_vendas for each row execute function private.greenn_vendas_manual();

create or replace function public.financeiro_ligar_venda(p_venda bigint, p_membro uuid, p_nao_membro boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.pode('financeiro', 'editar') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  if p_membro is null and not p_nao_membro then
    update public.greenn_vendas set ligacao = 'liberar' where id = p_venda;   -- desfaz a escolha manual
  else
    update public.greenn_vendas set ligacao = 'liberar' where id = p_venda and ligacao in ('manual', 'nao_membro');
    update public.greenn_vendas set membro_id = p_membro, ligacao = case when p_nao_membro then 'nao_membro' else 'manual' end where id = p_venda;
  end if;
  perform private.financeiro_espelhar();
  -- acompanhamento que só existia por causa dessa venda e ficou vazio
  delete from public.cobrancas c where c.origem = 'greenn' and c.plano_conferido_em is null
     and not exists (select 1 from public.cobranca_parcelas p where p.cobranca_id = c.id)
     and not exists (select 1 from public.cobranca_recebimentos r where r.cobranca_id = c.id);
  return jsonb_build_object('ok', true);
end; $$;
revoke all on function public.financeiro_ligar_venda(bigint, uuid, boolean) from public, anon;
grant execute on function public.financeiro_ligar_venda(bigint, uuid, boolean) to authenticated;

create or replace function public.financeiro_pendencias() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.pode('financeiro', 'ver') then return jsonb_build_object('erro', 'Sem permissão.'); end if;
  return jsonb_build_object(
    'sem_membro', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'oferta', coalesce(o.nome, v.produto), 'valor', v.total,
        'pago_em', (v.pago_em at time zone 'America/Bahia')::date, 'metodo', lower(v.metodo)) order by v.pago_em desc)
      from public.greenn_vendas v left join public.greenn_ofertas o on o.id = v.offer_id
     where v.membro_id is null and coalesce(v.ligacao, '') <> 'nao_membro' and v.status in ('paid', 'paid_externally') and v.total > 0
       and v.reembolsado_em is null and v.pago_em > now() - interval '400 days' and private.venda_master_business(v.produto, o.nome)), '[]'::jsonb),
    'sem_dados', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome,
        'abertas', (select count(*) from public.greenn_vendas v where v.membro_id = m.id and v.status in ('waiting_payment', 'refused'))) order by m.nome)
      from public.membros m where m.ativo and not m.equipe and not exists (select 1 from public.cobrancas c where c.membro_id = m.id)), '[]'::jsonb),
    'ligadas_manual', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'oferta', coalesce(o.nome, v.produto), 'valor', v.total,
        'pago_em', (v.pago_em at time zone 'America/Bahia')::date, 'membro', m.nome, 'nao_membro', v.ligacao = 'nao_membro') order by v.pago_em desc)
      from public.greenn_vendas v left join public.greenn_ofertas o on o.id = v.offer_id left join public.membros m on m.id = v.membro_id
     where v.ligacao in ('manual', 'nao_membro')), '[]'::jsonb));
end; $$;
revoke all on function public.financeiro_pendencias() from public, anon;
grant execute on function public.financeiro_pendencias() to authenticated;

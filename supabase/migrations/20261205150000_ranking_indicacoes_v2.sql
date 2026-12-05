-- Ranking v2 (05/12/2026): entra quem tem indicação; ordem por indicados que viraram membro, depois em andamento (até 12 meses).
create or replace function public.ranking_indicacoes_v2()
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select coalesce(jsonb_agg(r order by r.convertidas desc, r.em_andamento desc, r.total desc, r.nome), '[]'::jsonb) from (
    select m.id, m.nome, m.foto_url,
           count(*) filter (where i.status = 'virou_membro') as convertidas,
           count(*) filter (where i.status not in ('virou_membro','nao_avancou') and i.criado_em > now() - interval '12 months') as em_andamento,
           count(*) as total
      from public.indicacoes i join public.membros m on m.id = i.membro_id
     where not i.exemplo and m.ativo
     group by m.id, m.nome, m.foto_url
     order by 4 desc, 5 desc, 6 desc limit 10
  ) r
  where private.membro_ativo() or private.pode('indicacoes');
$function$;
revoke all on function public.ranking_indicacoes_v2() from public, anon;
grant execute on function public.ranking_indicacoes_v2() to authenticated;

-- meu_cashback: o histórico passa a trazer indicacao_id (para mostrar o realizado em cada indicação). Nada mais muda.
create or replace function public.meu_cashback()
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  with me as (select private.meu_membro_id() id)
  select jsonb_build_object(
    'liberado', coalesce((select (valor::jsonb->>'liberado')::boolean from public.portal_config where chave = 'cashback'), false),
    'adesao_gerado', coalesce((select sum(valor) from public.cashback_creditos, me where indicador_id = me.id and tipo = 'adesao' and liberado and not exemplo), 0),
    'adesao_aguardando', coalesce((select sum(valor) from public.cashback_creditos, me where indicador_id = me.id and tipo = 'adesao' and not liberado and not exemplo), 0),
    'adesao_usado', coalesce((select sum(valor) from public.cashback_usos, me where indicador_id = me.id and tipo = 'adesao' and not exemplo), 0),
    'renovacao_gerado', coalesce((select sum(valor) from public.cashback_creditos, me where indicador_id = me.id and tipo = 'renovacao' and not exemplo), 0),
    'renovacao_usado', coalesce((select sum(valor) from public.cashback_usos, me where indicador_id = me.id and tipo = 'renovacao' and not exemplo), 0),
    'historico', coalesce((select jsonb_agg(jsonb_build_object('quando', c.criado_em, 'tipo', c.tipo, 'valor', c.valor, 'indicado', split_part(i.nome, ' ', 1), 'indicacao_id', c.indicacao_id) order by c.criado_em desc)
                   from public.cashback_creditos c left join public.indicacoes i on i.id = c.indicacao_id, me where c.indicador_id = me.id and not c.exemplo), '[]'::jsonb)
  ) where private.membro_ativo();
$function$;

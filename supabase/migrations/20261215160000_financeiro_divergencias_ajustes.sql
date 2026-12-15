-- Ajustes da aba Contrato x Greenn (15/12/2026): valores em reais no formato brasileiro e adesão paga contada só
-- quando o pagamento avulso é de adesão/entrada pelo nome, ou grande (>= R$ 3.500) e perto do início (1º pagamento ou vigência).
create or replace function private.brl(v numeric) returns text language sql immutable set search_path = '' as $$
  select 'R$ ' || translate(to_char(coalesce(v, 0), 'FM999,999,990.00'), ',.', '.,');
$$;
do $$
declare d text := pg_get_functiondef('public.financeiro_divergencias()'::regprocedure);
begin
  d := regexp_replace(d, 'to_char\(([^;]*?), ''FM999G990D00''\)', 'private.brl(\1)', 'g');
  d := replace(d, 'g.primeiro, g.ultimo, g.adesao_paga,',
    'g.primeiro, g.ultimo, (select sum(x.total) from mb x where x.membro_id = m.id and x.oferta_n = 1 and (x.oferta ~* ''ades|sinal|entrada'' or (x.total >= 3500 and (x.dia <= g.primeiro + 10 or abs(x.dia - k.vigencia_inicio) <= 15)))) adesao_paga,');
  execute d;
end $$;

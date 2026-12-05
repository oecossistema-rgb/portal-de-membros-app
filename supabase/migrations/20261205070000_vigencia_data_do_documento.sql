-- Regra (Rodrigo, 05/12/2026): a vigência começa na DATA ESCRITA NO CONTRATO (o "Salvador, 1 de dezembro de 2026" do fim),
-- não no dia da assinatura. Vale para contrato novo e renovação. Sem data legível no texto, continua valendo a assinatura.
create or replace function private.data_do_texto(p_texto text) returns date
language plpgsql immutable set search_path = '' as $$
declare r text[]; v_mes int;
begin
  if p_texto is null then return null; end if;
  -- a última data por extenso do texto é a do local e data, antes das assinaturas
  select m into r from regexp_matches(p_texto, '(\d{1,2})\s+de\s+([[:alpha:]çÇ]+)\s+de\s+(\d{4})', 'g') with ordinality as t(m, n)
    order by n desc limit 1;
  if r is null then return null; end if;
  v_mes := array_position(array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'], lower(r[2]));
  if v_mes is null then return null; end if;
  return make_date(r[3]::int, v_mes, r[1]::int);
exception when others then return null;
end; $$;

create or replace function private.contrato_vigencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_part int; v_ok int; v_data timestamptz; v_doc date;
begin
  v_doc := private.data_do_texto(new.texto);
  if new.vigencia_inicio is null and jsonb_typeof(new.assinaturas) = 'array' then
    select count(*), count(a->>'assinado_em'), max((a->>'assinado_em')::timestamptz)
      into v_part, v_ok, v_data
      from jsonb_array_elements(new.assinaturas) a where a->>'papel' = 'Participante';
    if v_part > 0 and v_ok = v_part then
      new.vigencia_inicio := coalesce(v_doc, (v_data at time zone 'America/Bahia')::date);
    end if;
  end if;
  if new.status = 'assinado' and new.vigencia_inicio is null then
    new.vigencia_inicio := coalesce(v_doc, (coalesce(new.assinado_em, now()) at time zone 'America/Bahia')::date);
  end if;
  if new.vigencia_inicio is not null and new.vigencia_fim is null then
    new.vigencia_fim := (new.vigencia_inicio + interval '12 months')::date;
  end if;
  return new;
end; $$;

-- Corrige os contratos do portal que já tinham vigência pela assinatura.
update public.contratos c
   set vigencia_inicio = private.data_do_texto(c.texto),
       vigencia_fim = (private.data_do_texto(c.texto) + interval '12 months')::date
 where c.texto is not null and c.status in ('enviado','assinado') and c.vigencia_inicio is not null
   and private.data_do_texto(c.texto) is not null and private.data_do_texto(c.texto) <> c.vigencia_inicio;

-- Renovação (Rodrigo, 05/12/2026): a vigência emenda no contrato que venceu e fica escrita na cláusula 3.2
-- ("... de 19/09/2026 a 19/09/2027, em continuidade ao contrato anterior."). O portal passa a ler a vigência do texto.
create or replace function private.vigencia_da_clausula(p_texto text) returns daterange
language plpgsql immutable set search_path = '' as $$
declare r text[];
begin
  r := regexp_match(coalesce(p_texto, ''), 'vigência de doze meses, de (\d{2})/(\d{2})/(\d{4}) a (\d{2})/(\d{2})/(\d{4})');
  if r is null then return null; end if;
  return daterange(make_date(r[3]::int, r[2]::int, r[1]::int), make_date(r[6]::int, r[5]::int, r[4]::int), '[]');
exception when others then return null;
end; $$;

create or replace function private.contrato_vigencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_part int; v_ok int; v_data timestamptz; v_doc date; v_cl daterange;
begin
  -- 1) Vigência escrita na cláusula 3.2: é ela que vale, enquanto o contrato não está assinado por todos.
  v_cl := private.vigencia_da_clausula(new.texto);
  if v_cl is not null and (tg_op = 'INSERT' or old.status is distinct from 'assinado') then
    new.vigencia_inicio := lower(v_cl);
    new.vigencia_fim := upper(v_cl) - 1;
    return new;
  end if;
  -- 2) Sem datas na cláusula: data escrita no fim do contrato; sem ela, a da assinatura do membro.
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

-- Renovações ainda em revisão: a cláusula 3.2 ganha as datas (início = fim do contrato anterior).
update public.contratos r
   set texto = replace(r.texto, '3.2. O presente contrato terá vigência de doze meses, contados de sua assinatura.',
       '3.2. Por se tratar de renovação, o presente contrato terá vigência de doze meses, de ' || to_char(a.vigencia_fim, 'DD/MM/YYYY')
       || ' a ' || to_char(a.vigencia_fim + interval '12 months', 'DD/MM/YYYY') || ', em continuidade ao contrato anterior.')
  from public.contratos a
 where a.id = r.renovacao_de and r.status = 'revisao' and a.vigencia_fim is not null
   and r.texto like '%3.2. O presente contrato terá vigência de doze meses, contados de sua assinatura.%';

-- Renovação já enviada (texto na Autentique não muda): a vigência no portal também emenda no contrato anterior.
update public.contratos r
   set vigencia_inicio = a.vigencia_fim, vigencia_fim = (a.vigencia_fim + interval '12 months')::date
  from public.contratos a
 where a.id = r.renovacao_de and r.status = 'enviado' and a.vigencia_fim is not null;

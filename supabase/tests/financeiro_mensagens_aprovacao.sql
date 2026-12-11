-- Teste: mensagens do financeiro SEM APROVAÇÃO NÃO SAEM (migração 20261211230000_financeiro_mensagens.sql).
-- Só dados fictícios, tudo dentro de uma transação que termina em ROLLBACK: nada fica gravado e nada é enviado
-- (este teste não chama a Z-API nem a função de envio; só as funções do banco que decidem o que pode sair).
-- Rodar (no SQL Editor ou psql), depois da migração aplicada:  \i supabase/tests/financeiro_mensagens_aprovacao.sql
-- Resultado esperado: só linhas "OK" (NOTICE). Qualquer "FALHOU" interrompe o teste com erro.
-- Os membros fictícios não têm login nem contrato pendente: os gatilhos de membros não chamam nenhuma função.
-- Conferido em 11/12/2026 num Postgres local com as tabelas reduzidas: OK 1 a OK 10.

begin;


do $$
declare m1 uuid; m2 uuid; c1 uuid; c2 uuid; v_hoje date := private.fin_hoje(); n int; r jsonb; id1 bigint; ok boolean;
begin
  -- Membros e cobranças fictícios.
  insert into public.membros (nome, telefone_whatsapp, ativo, equipe) values ('Fulano Teste Fictício', '(71) 90000-0001', true, false) returning id into m1;
  insert into public.membros (nome, telefone_whatsapp, ativo, equipe) values ('Ciclano Teste Fictício', '(71) 90000-0002', true, false) returning id into m2;
  insert into public.cobrancas (membro_id, tipo, origem, status, proximo_vencimento, dias_atraso, plano)
    values (m1, 'mensalidade', 'existente', 'a_vencer', v_hoje, 0, '{"valor_mensalidade": 1234.5}') returning id into c1;
  insert into public.cobrancas (membro_id, tipo, origem, status, proximo_vencimento, dias_atraso, plano)
    values (m2, 'mensalidade', 'existente', 'conferir', v_hoje, 0, '{"valor_mensalidade": 999}') returning id into c2;

  -- 1) Modelos desligados: nada é gerado.
  update public.fin_msg_modelos set ativo = false;
  perform private.gerar_mensagens_financeiro('teste');
  if exists (select 1 from public.fin_msgs where cobranca_id in (c1, c2)) then raise exception 'FALHOU: gerou mensagem com modelo desligado'; end if;
  raise notice 'OK 1: modelo desligado não gera nada';

  -- 2) Liga "vence hoje" com texto fictício: nasce PENDENTE, com o texto final montado.
  update public.fin_msg_modelos set texto = 'Oi {nome}, sua mensalidade de {valor} vence hoje ({vencimento}).', ativo = true where chave = 'vence_hoje';
  perform private.gerar_mensagens_financeiro('teste');
  select id into id1 from public.fin_msgs where cobranca_id = c1 and modelo_chave = 'vence_hoje';
  if id1 is null then raise exception 'FALHOU: não gerou a pendente da cobrança fictícia'; end if;
  if (select status from public.fin_msgs where id = id1) <> 'pendente' then raise exception 'FALHOU: mensagem não nasceu pendente'; end if;
  if (select texto from public.fin_msgs where id = id1) not like 'Oi Fulano, sua mensalidade de R$ 1.234,50 vence hoje (%' then
    raise exception 'FALHOU: texto final errado: %', (select texto from public.fin_msgs where id = id1); end if;
  raise notice 'OK 2: pendente criada com texto final';

  -- 3) "conferir" não gera mensagem nem pendente.
  if exists (select 1 from public.fin_msgs where cobranca_id = c2) then raise exception 'FALHOU: cobrança em conferir gerou mensagem'; end if;
  raise notice 'OK 3: cobrança em conferir fica de fora';

  -- 4) Gerar de novo não duplica.
  perform private.gerar_mensagens_financeiro('teste');
  select count(*) into n from public.fin_msgs where cobranca_id = c1;
  if n <> 1 then raise exception 'FALHOU: duplicou a mensagem (% linhas)', n; end if;
  raise notice 'OK 4: não duplica';

  -- 5) TRAVA: a reserva para envio NUNCA entrega a pendente (sem aprovação).
  r := public.fin_msg_reservar();
  if (r->>'id')::bigint = id1 then raise exception 'FALHOU: reserva entregou mensagem sem aprovação'; end if;
  if (select status from public.fin_msgs where id = id1) <> 'pendente' then raise exception 'FALHOU: pendente mudou de status na reserva'; end if;
  raise notice 'OK 5: reserva não entrega pendente (resposta: %)', r;

  -- 6) TRAVA: mesmo direto no banco, não dá para marcar como enviando/enviada sem aprovação.
  ok := false;
  begin update public.fin_msgs set status = 'enviando', enviando_em = now() where id = id1; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: banco aceitou "enviando" sem aprovação'; end if;
  ok := false;
  begin update public.fin_msgs set status = 'enviada', enviada_em = now() where id = id1; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: banco aceitou "enviada" sem aprovação'; end if;
  ok := false;
  begin update public.fin_msgs set status = 'aprovada' where id = id1; exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: banco aceitou "aprovada" sem quem aprovou'; end if;
  raise notice 'OK 6: banco recusa envio sem aprovação registrada';

  -- 7) TRAVA: mensagem não pode nascer aprovada.
  ok := false;
  begin
    insert into public.fin_msgs (modelo_chave, cobranca_id, membro_id, referencia, valida_ate, texto, status, aprovada_em, aprovada_por)
    values ('em_atraso', c1, m1, v_hoje, v_hoje, 'x', 'aprovada', now(), 'ninguém');
  exception when others then ok := true; end;
  if not ok then raise exception 'FALHOU: aceitou mensagem nascendo aprovada'; end if;
  raise notice 'OK 7: ninguém cria mensagem já aprovada';

  -- 8) Resultado de envio só vale para mensagem em envio (não dá para "dar como enviada" uma pendente).
  if public.fin_msg_resultado(id1, true, null, null) then raise exception 'FALHOU: resultado aceito para pendente'; end if;
  if (select status from public.fin_msgs where id = id1) <> 'pendente' then raise exception 'FALHOU: pendente virou outra coisa'; end if;
  raise notice 'OK 8: resultado de envio recusado para pendente';

  -- 9) Rejeitada não sai e não é gerada de novo para o mesmo vencimento.
  update public.fin_msgs set status = 'rejeitada', rejeitada_em = now(), rejeitada_por = 'teste' where id = id1;
  perform private.gerar_mensagens_financeiro('teste');
  select count(*) into n from public.fin_msgs where cobranca_id = c1;
  if n <> 1 or (select status from public.fin_msgs where id = id1) <> 'rejeitada' then raise exception 'FALHOU: rejeitada voltou'; end if;
  r := public.fin_msg_reservar();
  if (r->>'id')::bigint = id1 then raise exception 'FALHOU: reserva entregou rejeitada'; end if;
  raise notice 'OK 9: rejeitada não sai e não volta';

  -- 10) Nenhuma mensagem fictícia saiu.
  if exists (select 1 from public.fin_msgs where cobranca_id in (c1, c2) and status in ('enviando', 'enviada')) then
    raise exception 'FALHOU: alguma mensagem fictícia foi para envio'; end if;
  raise notice 'OK 10: sem aprovação, nada foi enviado';
end $$;

rollback;

-- 15/12/2026 (aplicado pelo painel):
-- 1) greenn_vendas.valor_combinado = "amount" da Greenn (valor sem os juros do parcelamento pagos pelo comprador);
--    o Financeiro usa esse valor nos pagamentos e nas parcelas avulsas (a taxa e o líquido continuam da Greenn).
-- 2) cobranca_extras.venda_id: cobrança manual (patrocínio, permuta...) quitada sozinha pela venda da Greenn do mesmo membro,
--    mesmo valor (±R$1) e até 60 dias do vencimento (private.financeiro_casar_extras, chamada no espelho e ao salvar).
--    Esse pagamento aparece na lista e no "Pago", mas não entra na baixa das parcelas do contrato.
-- 3) private.inicio_combinado devolve nulo (a janela por contrato foi desfeita: tirava pagamentos certos).
-- 4) Adonias: parcelas montadas pela observação do Mennandro (adesão R$ 6.000 = 2 patrocínios + R$ 397 de cashback + saldo R$ 2.603; 12x R$ 1.735).
alter table public.greenn_vendas add column if not exists valor_combinado numeric;
alter table public.cobranca_extras add column if not exists venda_id bigint;

-- Aplicada pelo painel em 15/12/2026: coluna taxa em cobranca_recebimentos, financeiro_receber com p_taxa
-- e private.cobranca_pagamentos devolvendo líquido = valor - taxa nos recebimentos manuais.
alter table public.cobranca_recebimentos add column if not exists taxa numeric not null default 0 check (taxa >= 0);

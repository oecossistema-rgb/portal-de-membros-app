-- Condição negociada do contrato (15/12/2026): lida do PDF pela função financeiro-plano (modo "condicao") e guardada em
-- contratos.plano_pagamento->condicao_especial {existe, clausula, nome, valor_adesao, valor_mensalidade, numero_mensalidades, valor_avista}.
-- financeiro_acompanhamento passa a trazer contrato.vigencia_fim; financeiro_divergencias aceita como válido tanto o padrão
-- quanto o negociado (mensalidade, parcelas e adesão). Aplicado pelo painel (troca de texto nas funções existentes).
select 1;

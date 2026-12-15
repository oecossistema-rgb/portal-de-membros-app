-- 15/12/2026: o Financeiro só conta pagamentos do combinado em vigor: a partir do início do último contrato ASSINADO
-- (com 45 dias de folga para a adesão paga antes da assinatura). Pagamentos de ciclos anteriores ficam de fora.
-- Renovação ainda não assinada não corta nada. Aplicado pelo painel (troca de texto em financeiro_espelhar e cobranca_pagamentos).
create or replace function private.inicio_combinado(p_membro uuid) returns date
language sql stable security definer set search_path = '' as $$
  select k.vigencia_inicio - 45 from public.contratos k
   where k.membro_id = p_membro and k.status = 'assinado' and k.vigencia_inicio is not null
   order by k.vigencia_inicio desc limit 1;
$$;

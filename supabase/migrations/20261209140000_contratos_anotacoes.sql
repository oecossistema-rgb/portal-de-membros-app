-- 09/12/2026: observações da equipe no contrato (só interno).
alter table public.contratos add column if not exists anotacoes text;

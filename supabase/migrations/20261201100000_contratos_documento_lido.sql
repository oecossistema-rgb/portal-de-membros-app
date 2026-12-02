-- Contratos (01/12/2026): leitura do PDF assinado pela IA. Guarda participantes e datas escritas no documento,
-- e a vigência anterior quando a auditoria corrige as datas (dá para desfazer).
alter table public.contratos add column if not exists documento_lido jsonb;

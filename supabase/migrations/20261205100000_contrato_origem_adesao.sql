-- Novo contrato de adesão (com taxa) para quem já tem cadastro (05/12/2026).
alter table public.contratos drop constraint contratos_origem_check;
alter table public.contratos add constraint contratos_origem_check check (origem = any (array['manual','onboarding','formulario','renovacao','adesao']));

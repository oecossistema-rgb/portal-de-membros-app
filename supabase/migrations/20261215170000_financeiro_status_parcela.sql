-- Situação da parcela definida pela equipe (15/12/2026): Paga (confirmada pela equipe), Isenta, Cancelada ou volta ao automático.
-- Guardada por membro + vencimento, para sobreviver à sincronização com a Greenn (que recria as parcelas).
-- Isenta/Cancelada saem do total, do a receber e do atraso. Também: financeiro_pode_editar() para a tela
-- (a lista minhas_permissoes não trazia a área financeiro e escondia os botões) e o contrato (status, datas, plano lido do PDF)
-- passa a vir em cada acompanhamento. Aplicado pelo painel com o mesmo conteúdo das funções do banco.
create table if not exists public.cobranca_parcela_ajustes (
  cobranca_id uuid not null references public.cobrancas(id) on delete cascade,
  vencimento date not null,
  status text not null check (status in ('paga_equipe', 'isenta', 'cancelada')),
  obs text, registrado_por uuid, registrado_em timestamptz not null default now(),
  primary key (cobranca_id, vencimento));
alter table public.cobranca_parcela_ajustes enable row level security;
-- (função financeiro_status_parcela, financeiro_pode_editar e ajustes em financeiro_acompanhamento: ver o banco)

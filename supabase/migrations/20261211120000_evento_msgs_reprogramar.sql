-- Programar data e hora de uma mensagem de evento (11/12/2026): botão "Programar" em Mensagens programadas.
alter table public.evento_msgs add column if not exists reprogramado_para timestamptz, add column if not exists reprogramado_por text;
create index if not exists evento_msgs_reprogramado_idx on public.evento_msgs (reprogramado_para) where reprogramado_para is not null;

-- 09/12/2026: vaga liberada (fila) entra no fluxo; status pausada.
alter table public.evento_msg_modelos drop constraint evento_msg_modelos_gatilho_check;
alter table public.evento_msg_modelos add constraint evento_msg_modelos_gatilho_check check (gatilho in ('antes_abertura', 'abertura', 'ultimas_vagas', 'encerradas', 'ao_confirmar', 'ao_promover', 'dias_antes'));
alter table public.evento_msgs drop constraint evento_msgs_status_check;
alter table public.evento_msgs add constraint evento_msgs_status_check check (status in ('programada', 'enviada', 'falhou', 'desligada', 'pulada', 'pausada'));

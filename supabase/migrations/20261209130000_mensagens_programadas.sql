-- Mensagens programadas dos eventos (09/12/2026). Fluxos do Trello "GESTÃO DE MEMBROS" viram modelos por tipo de evento.
-- Campos que se preenchem sozinhos: {nome} {titulo} {data} {dia_semana} {horario} {local} {vagas} {link}
-- O envio pelo novo fluxo nasce DESLIGADO (portal_config.mensagens_programadas.envio = false).

insert into public.portal_config (chave, valor) values ('mensagens_programadas', '{"envio": false}') on conflict (chave) do nothing;

create table if not exists public.evento_msg_modelos (
  id bigint generated always as identity primary key,
  trilha text not null,
  chave text not null,
  ordem int not null,
  titulo text not null,
  gatilho text not null check (gatilho in ('antes_abertura', 'abertura', 'ultimas_vagas', 'encerradas', 'ao_confirmar', 'dias_antes')),
  dias int,
  hora time,
  publico text not null check (publico in ('grupo', 'inscritos')),
  texto text not null,
  ativo boolean not null default true,
  atualizado_em timestamptz not null default now(),
  unique (trilha, chave)
);
alter table public.evento_msg_modelos enable row level security;
create policy emm_ver on public.evento_msg_modelos for select using ((select private.pode('disparos')));
create policy emm_editar on public.evento_msg_modelos for update using ((select private.pode('disparos', 'editar')));

-- Ajuste por evento (texto próprio da edição, ligar/desligar) e registro do envio.
create table if not exists public.evento_msgs (
  evento_id text not null references public.eventos(id) on delete cascade,
  chave text not null,
  texto text,
  ativo boolean not null default true,
  status text not null default 'programada' check (status in ('programada', 'enviada', 'falhou', 'desligada')),
  enviado_em timestamptz,
  enviados int,
  erro text,
  atualizado_em timestamptz not null default now(),
  primary key (evento_id, chave)
);
alter table public.evento_msgs enable row level security;
create policy em_ver on public.evento_msgs for select using ((select private.pode('disparos')));
create policy em_editar on public.evento_msgs for all using ((select private.pode('disparos', 'editar'))) with check ((select private.pode('disparos', 'editar')));

grant select, insert, update, delete on public.evento_msg_modelos, public.evento_msgs to service_role;
grant select, update on public.evento_msg_modelos to authenticated;
grant select, insert, update on public.evento_msgs to authenticated;

-- ---------- Modelos (textos do Trello, com os campos automáticos) ----------
insert into public.evento_msg_modelos (trilha, chave, ordem, titulo, gatilho, dias, hora, publico, texto) values
-- Growth Session
('growth', 'anuncio', 1, 'Anúncio da próxima edição', 'antes_abertura', 1, null, 'grupo',
$t$🚀 _Vem aí mais uma edição da Growth Session do Ecossistema Master Business!_

A Growth Session é um encontro estratégico e colaborativo com foco na construção de iniciativas para gerar mais receita e acelerar o crescimento das empresas participantes.

Cada empresário conta com um momento exclusivo para desenvolver uma estratégia para sua empresa, com a contribuição e a inteligência coletiva dos demais membros.

📅 _Data:_ {data}
🕘 _Horário:_ {horario}
📍 _Local:_ {local}

⚠️ _A participação é limitada a apenas {vagas} empresários por edição_, garantindo aproximadamente 1 hora dedicada à construção da estratégia de cada participante.

Em breve enviaremos o link para confirmação de participação.$t$),
('growth', 'abertura', 2, 'Abertura das confirmações', 'abertura', null, null, 'grupo',
$t$🚀 _As confirmações para a próxima Growth Session estão abertas!_

Se você deseja participar desta edição, confirme sua presença pelo portal.

📅 _Data:_ {data}

⚠️ _Serão apenas {vagas} vagas_, preenchidas por ordem de confirmação.

👉 _Confirme aqui:_ {link}

Sua confirmação reserva uma vaga exclusiva. Por isso, contamos com seu compromisso de participar durante todo o encontro.$t$),
('growth', 'ultimas', 3, 'Últimas vagas', 'ultimas_vagas', null, null, 'grupo',
$t$⚠️ _Últimas vagas para a Growth Session!_

Restam poucas vagas para a próxima edição.

Se você ainda deseja participar, este é o momento de confirmar sua presença.

👉 _Confirme aqui:_ {link}

As vagas são preenchidas por ordem de confirmação.$t$),
('growth', 'encerradas', 4, 'Vagas encerradas', 'encerradas', null, null, 'grupo',
$t$🚀 _As vagas da próxima Growth Session foram preenchidas!_

Agradecemos a todos que confirmaram sua participação.

Os membros que não conseguiram garantir uma vaga terão prioridade para acompanhar a abertura das confirmações da próxima edição.

Em breve divulgaremos a nova data.$t$),
('growth', 'confirmacao', 5, 'Confirmação aos participantes', 'ao_confirmar', null, null, 'inscritos',
$t$✅ _Sua participação na Growth Session está confirmada!_

Estamos preparando um encontro de muito conteúdo, colaboração e construção estratégica.

📅 _Data:_ {data}
🕘 _Horário:_ {horario}
📍 _Local:_ {local}

Reserve sua agenda para participar durante todo o encontro. Será um dia dedicado à construção da estratégia de crescimento da sua empresa.$t$),
('growth', 'lembrete7', 6, 'Lembrete (7 dias antes)', 'dias_antes', 7, '09:00', 'inscritos',
$t$⏰ _Lembrete_ Growth Session.

📅 _Data:_ {data}
🕘 _Horário:_ {horario}
📍 _Local:_ {local}

Reserve na sua agenda para não esquecer 🚀$t$),
('growth', 'amanha', 7, 'Amanhã (1 dia antes)', 'dias_antes', 1, '09:00', 'inscritos',
$t$⏰ _Lembrete_ Growth Session (Amanhã)

📅 _Data:_ {data}
🕘 _Horário:_ {horario}
📍 _Local:_ {local}

Chegue no horário para aproveitarmos ao máximo o tempo de cada participante.

Nos vemos amanhã! 🚀$t$),
-- Reunião de Conselho
('conselho', 'anuncio', 1, 'Anúncio da próxima edição', 'antes_abertura', 1, null, 'grupo',
$t$⚠️ _Atenção, membros!_

Amanhã vamos abrir as inscrições para a próxima edição da nossa *Reunião de Conselho Empresarial do Ecossistema Master Business!*

A *Reunião de Conselho* é um encontro de inteligência coletiva onde cada empresário tem a oportunidade de apresentar ao Conselho seus *desafios, decisões, oportunidades ou projetos estratégicos*. O objetivo é ampliar a qualidade das reflexões, enxergar novas perspectivas e fortalecer o processo de tomada de decisões estratégicas e sobre o futuro das nossas empresas.

📅 _Data:_ {data}
🕘 _Horário:_ {horario}
📍 _Local:_ {local}

⚠️ _As vagas são limitadas a {vagas} participantes por edição_, garantindo profundidade nas discussões e a participação ativa de todos.$t$),
('conselho', 'abertura', 2, 'Abertura das confirmações', 'abertura', null, null, 'grupo',
$t$🚀 _Estão abertas as inscrições para a próxima Reunião de Conselho Empresarial!_

📅 _Data:_ {data}
🕘 _Horário:_ {horario}
📍 _Local:_ {local}

⚠️ _São apenas {vagas} vagas por edição_, garantindo profundidade nas discussões e a participação ativa de todos.

👉 _Confirme sua participação:_ {link}

_Importante:_ ao confirmar, você estará reservando uma vaga que poderia ser ocupada por outro membro. Por isso, contamos com seu compromisso de participar durante todo o encontro.$t$),
('conselho', 'ultimas', 3, 'Últimas vagas', 'ultimas_vagas', null, null, 'grupo',
$t$⚠️ _Últimas vagas para a próxima Reunião de Conselho!_

Se você deseja participar desta edição, confirme sua presença:

👉 {link}

As vagas serão preenchidas por ordem de confirmação.$t$),
('conselho', 'encerradas', 4, 'Vagas encerradas', 'encerradas', null, null, 'grupo',
$t$_As vagas da próxima Reunião de Conselho foram preenchidas!_

Agradecemos a todos os membros que confirmaram sua participação.

Para quem não conseguiu garantir uma vaga nesta edição, em breve divulgaremos a próxima data e abriremos um novo período de confirmações.

Nos vemos no Conselho! 🤝$t$),
('conselho', 'confirmacao', 5, 'Confirmação aos participantes', 'ao_confirmar', null, null, 'inscritos',
$t$✅ _Sua participação na Reunião de Conselho está confirmada!_

Estamos preparando um encontro de muita troca, inteligência coletiva e decisões estratégicas.

📅 _Data:_ {data}
🕘 _Horário:_ {horario}
📍 _Local:_ {local}

Reserve sua agenda para participar durante todo o encontro.

_Prepare-se também para contribuir com os demais membros. No Conselho, cada empresário participa como conselheiro e como aconselhado._

Nos vemos em breve! 🚀$t$),
('conselho', 'lembrete7', 6, 'Lembrete (7 dias antes)', 'dias_antes', 7, '09:00', 'inscritos',
$t$⚠️ _Falta menos de 7 dias para a nossa Reunião de Conselho!_

Será um momento para compartilhar desafios, decisões, oportunidades e projetos estratégicos, além de contribuir com a visão e experiência dos demais empresários.

_Data:_ {data}
_Horário:_ {horario}
_Local:_ {local}

👉 _Reserve sua agenda e organize-se para participar durante todo o encontro._

Nos vemos em breve! 🤝$t$),
('conselho', 'amanha', 7, 'Amanhã (1 dia antes)', 'dias_antes', 1, '09:00', 'inscritos',
$t$⏰ _Lembrete, importante!_

Amanhã acontece a nossa *Reunião de Conselho Master Business*.

_Data:_ {data}
_Horário:_ {horario}
_Local:_ {local}

Chegue no horário e esteja preparado para compartilhar seu desafio, decisão ou oportunidade estratégica e, principalmente, para contribuir com os demais empresários.

Nos vemos amanhã! 🤝$t$),
-- Business Day
('business-day', 'faltam5', 1, 'Faltam 5 dias', 'dias_antes', 5, '09:00', 'inscritos',
$t$Está chegando o grande dia do Business Day! 🚀

Estamos na contagem regressiva. Fique atento às informações abaixo para aproveitar ao máximo cada momento do evento.

📍 Local: {local}
📅 Data: {data}
🕘 Horário do evento: {horario}

O Business Day foi planejado para proporcionar uma experiência intensa de conexões, troca de experiências e visão estratégica em gestão, marketing e vendas.

Por isso, a sua pontualidade será fundamental. Chegue cedo, participe ativamente e aproveite cada minuto dessa experiência.$t$),
('business-day', 'almoco', 2, 'Informação do almoço (2 dias antes)', 'dias_antes', 2, '09:00', 'inscritos',
$t$Experiência de Almoço — Business Day

Pensando em proporcionar ainda mais conexão e networking entre os empresários presentes no Business Day, preparamos uma experiência especial de almoço durante o evento.

[Ajuste nesta edição: local, horário, vagas, valor e o que inclui.]$t$),
('business-day', 'amanha', 3, 'É amanhã (1 dia antes)', 'dias_antes', 1, '09:00', 'inscritos',
$t$É amanhã! 🚀

Chegou o dia do Business Day.

📍 Local: {local}
📅 Data: {data}
🕘 Horário do evento: {horario}

Queremos reforçar principalmente a importância da pontualidade. Chegar no horário fará toda diferença para que você aproveite a experiência completa desde o início.

Nos vemos amanhã! 🚀$t$),
-- Imersão (modelo; cada edição ajusta local, convidados e detalhes)
('imersao', 'anuncio', 1, 'Anúncio (20 dias antes)', 'dias_antes', 20, '10:00', 'grupo',
$t$Atenção, membros! 🚀

Faltam menos de *20 dias* para a nossa *{titulo}*.

Serão dias com todos os membros do ecossistema reunidos, vivendo uma experiência intensa de troca, visão estratégica e crescimento empresarial.

📅 *{data}* já temos nosso encontro marcado.

Reserve essas datas e confirme sua presença pelo portal:
👉 {link}

*Contamos com a presença de todos.*$t$),
('imersao', 'confirmacao', 2, 'Confirmação de presença', 'ao_confirmar', null, null, 'inscritos',
$t$✅ {nome}, sua presença na *{titulo}* está confirmada!

📅 {data}
🕘 {horario}
📍 {local}

Nos próximos dias enviaremos programação e orientações.$t$),
('imersao', 'faltam6', 3, 'Faltam 6 dias', 'dias_antes', 6, '10:00', 'inscritos',
$t$🚀 *Estamos nos aproximando!*

Faltam *6 dias* para a nossa *{titulo}*.

📅 *Datas:* {data}
📍 *Local:* {local}
🕘 *Horário:* {horario}

Serão dias de muito *networking, troca de experiências, visão estratégica e construção de novas ideias para os negócios*.$t$),
('imersao', 'faltam2', 4, 'Programação (2 dias antes)', 'dias_antes', 2, '10:00', 'inscritos',
$t$Atenção, {nome}!

Passando para reforçar as informações importantes sobre o início da nossa Imersão:

[Ajuste nesta edição: credenciamento, programação dos dias, dress code, estacionamento e happy hour.]

Contamos com a sua presença desde o início para começarmos no horário.$t$),
('imersao', 'amanha', 5, 'Véspera', 'dias_antes', 1, '18:00', 'inscritos',
$t$É amanhã, {nome}! 🚀

📅 {data}
🕘 {horario}
📍 {local}

Está tudo preparado para receber você. Nos vemos amanhã!$t$),
-- Outros eventos (modelo do Advisor Day)
('outros', 'confirmacao', 1, 'Confirmação da participação', 'ao_confirmar', null, null, 'inscritos',
$t$Parabéns pela confirmação, {nome}! 👋

Você fará parte do *{titulo}*.

Nos próximos dias enviaremos todas as orientações para que você aproveite essa experiência ao máximo.

Seja muito bem-vindo! 🚀$t$),
('outros', 'local', 2, 'Local e informações de chegada (7 dias antes)', 'dias_antes', 7, '10:00', 'inscritos',
$t$Olá, *{nome}!* 📍

Passando para reforçar as informações do *{titulo}*.

*📅 Data:* {data} ({dia_semana})
*🕘 Horário:* {horario}
*📍 Local:* {local}

Até mais! 🚀$t$),
('outros', 'programacao', 3, 'Programação e orientações (2 dias antes)', 'dias_antes', 2, '10:00', 'inscritos',
$t$Olá, *{nome}!* 😊

Estamos nos aproximando do *{titulo}* e queremos compartilhar a programação resumida para que você possa se organizar.

[Ajuste nesta edição: horários da programação e informações do almoço.]

Até breve! 🚀$t$),
('outros', 'vespera', 4, 'Véspera do evento', 'dias_antes', 1, '18:00', 'inscritos',
$t$Olá, *{nome}!* 😊

Amanhã é o nosso *{titulo}*!

Está tudo preparado para receber você. A programação começa pontualmente às {horario}.

*Está tudo certo para sua participação amanhã?* 🚀$t$)
on conflict (trilha, chave) do nothing;

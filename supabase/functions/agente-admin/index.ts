// Função "agente-admin" (09/12/2026): o agente da Administração do portal, etapa 1 (só consulta).
// Quem usa: só os membros listados em portal_config.agente_admin.membros (Rodrigo e Mennandro).
// O que faz: responde perguntas da diretoria sobre o portal consultando os dados por ferramentas de LEITURA.
// Não altera nada, não envia mensagem, não mostra telefone, e-mail nem CPF.
// Travas: teto de gasto no mês (teto_usd_mes), resposta curta, no máximo 6 consultas por pergunta.
// Cada pergunta fica registrada em agente_admin_log (quem perguntou, o que consultou, quanto custou).
import { createClient } from "jsr:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const MODELO = Deno.env.get("AGENTE_ADMIN_MODEL") || "claude-haiku-5-5";
const PRECO = { entrada: 0.10, saida: 0.50, cache_leitura: 0.01, cache_escrita: 0.125 }; // US$ por milhão de tokens (Haiku 5.5)
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-portal-interno", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
// deno-lint-ignore no-explicit-any
type Reg = Record<string, any>;

const TZ = "America/Bahia";
const dataHora = (iso?: string | null) => iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null;
const dia = (iso?: string | null) => iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }) : null;
const diasAtras = (n: number) => new Date(Date.now() - n * 864e5).toISOString();
const hojeSalvador = () => new Date().toLocaleDateString("sv-SE", { timeZone: TZ }); // AAAA-MM-DD

// ---------- Ferramentas (todas só leitura) ----------
const FERRAMENTAS = [
  { name: "panorama", description: "Números gerais do portal agora: membros ativos, quem já criou senha, acessos de hoje/7/30 dias, sem WhatsApp, onboarding pendente, pedidos de acesso, conversas não lidas no WhatsApp, alertas e erros abertos, perguntas do chat sem resposta.", input_schema: { type: "object", properties: {} } },
  { name: "membros", description: "Lista membros (nome, empresa, cidade e situação) por filtro. Não traz telefone nem e-mail.", input_schema: { type: "object", properties: {
    filtro: { type: "string", enum: ["todos", "sem_senha", "nunca_acessou", "acessaram_hoje", "acessaram_7d", "sem_acesso_30d", "sem_whatsapp", "onboarding_pendente", "busca"] },
    texto: { type: "string", description: "Nome, empresa, cidade ou segmento (só com filtro=busca)." } }, required: ["filtro"] } },
  { name: "eventos", description: "Eventos futuros (ou um evento) com data, local, vagas, inscrições abertas e confirmados. Com evento_id traz também os nomes de quem confirmou.", input_schema: { type: "object", properties: {
    evento_id: { type: "string" }, incluir_passados: { type: "boolean" } } } },
  { name: "mensagens_programadas", description: "Use evento_id (da ferramenta eventos) quando a pergunta for sobre um evento. Mensagens do fluxo de cada evento (anúncio, abertura, últimas vagas, encerradas, confirmação, lembretes): situação (programada, enviada, pulada, pausada), se está aprovada, quando foi enviada e erros. Também os últimos envios feitos.", input_schema: { type: "object", properties: { evento_id: { type: "string" } } } },
  { name: "disparos_whatsapp", description: "Últimos disparos feitos pela equipe no WhatsApp (título, público, situação, quantos enviados, entregues, lidos e com erro) e conversas de membros não lidas.", input_schema: { type: "object", properties: { dias: { type: "number", description: "Últimos N dias (padrão 15)." } } } },
  { name: "chat_suporte", description: "Perguntas que os membros fizeram no chat de ajuda, dizendo quais o chat não soube responder, e quantas vezes pediram para falar com a equipe.", input_schema: { type: "object", properties: { dias: { type: "number", description: "Padrão 7." }, so_sem_resposta: { type: "boolean" } } } },
  { name: "contratos", description: "Contratos: quantos em cada etapa, os que estão parados (formulário ou assinatura há mais de 3 dias, erro de envio) e os que vencem nos próximos 90 dias.", input_schema: { type: "object", properties: {} } },
  { name: "financeiro", description: "Cobranças dos membros: quantas em cada situação e quem está em atraso (dias).", input_schema: { type: "object", properties: {} } },
  { name: "reunioes", description: "Reuniões dos membros com os mentores: próximas e as dos últimos dias.", input_schema: { type: "object", properties: { dias: { type: "number", description: "Últimos N dias e próximos N dias (padrão 14)." } } } },
  { name: "saude_sistema", description: "Saúde do portal: alertas e erros abertos, última verificação do vigia, gasto de IA do mês por função.", input_schema: { type: "object", properties: {} } },
  { name: "atividades_equipe", description: "Registro do que a equipe fez no portal (quem, o quê, quando).", input_schema: { type: "object", properties: { dias: { type: "number", description: "Padrão 3." }, quem: { type: "string" } } } },
  { name: "indicacoes", description: "Indicações dos membros: quantas por situação e as mais recentes (quem indicou, empresa indicada, situação).", input_schema: { type: "object", properties: {} } },
];

async function membrosBase() {
  const { data } = await db.from("membros").select("id, nome, empresa, cidade, estado, segmento, auth_user_id, telefone_whatsapp, created_at").eq("ativo", true).eq("equipe", false).order("nome");
  return (data || []) as Reg[];
}
async function ultimosAcessos() {
  const { data } = await db.from("portal_acessos").select("membro_id, dia").gte("dia", diasAtras(400).slice(0, 10)).order("dia", { ascending: false }).limit(20000);
  const m = new Map<string, string>();
  for (const a of (data || []) as Reg[]) if (!m.has(a.membro_id)) m.set(a.membro_id, a.dia);
  return m;
}
async function onboardingOk() {
  const { data } = await db.from("membros_onboarding").select("membro_id, onboarding_concluido_em");
  return new Set(((data || []) as Reg[]).filter((o) => o.onboarding_concluido_em).map((o) => o.membro_id));
}
const nomes = async (ids: string[]) => {
  const u = [...new Set(ids.filter(Boolean))];
  if (!u.length) return new Map<string, string>();
  const { data } = await db.from("membros").select("id, nome").in("id", u);
  return new Map(((data || []) as Reg[]).map((x) => [x.id, x.nome]));
};

async function executar(nome: string, a: Reg): Promise<unknown> {
  const hoje = hojeSalvador();
  switch (nome) {
    case "panorama": {
      const [ms, ac, ob] = await Promise.all([membrosBase(), ultimosAcessos(), onboardingOk()]);
      const d7 = diasAtras(7).slice(0, 10), d30 = diasAtras(30).slice(0, 10);
      const [sol, naoLidas, alertas, erros, semResp] = await Promise.all([
        db.from("solicitacoes_acesso").select("id", { count: "exact", head: true }).eq("status", "pendente"),
        db.from("wa_mensagens").select("id", { count: "exact", head: true }).eq("direcao", "entrada").eq("lida", false),
        db.from("portal_alertas").select("chave", { count: "exact", head: true }).is("resolvido_em", null),
        db.from("portal_erros").select("id", { count: "exact", head: true }).is("resolvido_em", null),
        db.from("chat_perguntas").select("id", { count: "exact", head: true }).eq("sem_resposta", true).gte("criado_em", diasAtras(7)),
      ]);
      return {
        data_de_hoje: hoje,
        membros_ativos: ms.length,
        criaram_senha: ms.filter((m) => m.auth_user_id).length,
        acessaram_hoje: ms.filter((m) => ac.get(m.id) === hoje).length,
        acessaram_7_dias: ms.filter((m) => (ac.get(m.id) || "") >= d7).length,
        acessaram_30_dias: ms.filter((m) => (ac.get(m.id) || "") >= d30).length,
        nunca_acessaram: ms.filter((m) => !ac.has(m.id)).length,
        sem_whatsapp_no_cadastro: ms.filter((m) => !m.telefone_whatsapp).length,
        onboarding_pendente: ms.filter((m) => !ob.has(m.id)).length,
        pedidos_de_acesso_pendentes: sol.count || 0,
        conversas_whatsapp_nao_lidas: naoLidas.count || 0,
        alertas_abertos: alertas.count || 0,
        erros_abertos: erros.count || 0,
        perguntas_do_chat_sem_resposta_7_dias: semResp.count || 0,
      };
    }
    case "membros": {
      const [ms, ac, ob] = await Promise.all([membrosBase(), ultimosAcessos(), onboardingOk()]);
      const d7 = diasAtras(7).slice(0, 10), d30 = diasAtras(30).slice(0, 10);
      const t = String(a.texto || "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
      const norm = (s: string) => (s || "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
      const f: Record<string, (m: Reg) => boolean> = {
        todos: () => true,
        sem_senha: (m) => !m.auth_user_id,
        nunca_acessou: (m) => !ac.has(m.id),
        acessaram_hoje: (m) => ac.get(m.id) === hoje,
        acessaram_7d: (m) => (ac.get(m.id) || "") >= d7,
        sem_acesso_30d: (m) => !((ac.get(m.id) || "") >= d30),
        sem_whatsapp: (m) => !m.telefone_whatsapp,
        onboarding_pendente: (m) => !ob.has(m.id),
        busca: (m) => !!t && [m.nome, m.empresa, m.cidade, m.segmento].some((x) => norm(x).includes(t)),
      };
      const lista = ms.filter(f[a.filtro] || f.todos);
      return { total: lista.length, membros: lista.slice(0, 80).map((m) => ({
        nome: m.nome, empresa: m.empresa || null, cidade: [m.cidade, m.estado].filter(Boolean).join("/") || null, segmento: m.segmento || null,
        criou_senha: !!m.auth_user_id, ultimo_acesso: ac.get(m.id) || "nunca", tem_whatsapp: !!m.telefone_whatsapp, onboarding: ob.has(m.id) ? "concluído" : "pendente",
      })) };
    }
    case "eventos": {
      let q = db.from("eventos").select("id, titulo, trilha, data_inicio, hora_inicio, hora_fim, local, vagas, inscricoes_abertas, vagas_abrem_em, ativo").order("data_inicio");
      if (a.evento_id) q = q.eq("id", a.evento_id);
      else { q = q.eq("ativo", true); if (!a.incluir_passados) q = q.gte("data_inicio", hoje); }
      const { data: evs } = await q.limit(30);
      const ids = ((evs || []) as Reg[]).map((e) => e.id);
      const { data: pres } = ids.length ? await db.from("presencas").select("evento_id, membro, confirmado_em").in("evento_id", ids) : { data: [] };
      return ((evs || []) as Reg[]).map((e) => {
        const p = ((pres || []) as Reg[]).filter((x) => x.evento_id === e.id);
        return { evento_id: e.id, titulo: e.titulo, trilha: e.trilha, data: e.data_inicio ? e.data_inicio.split("-").reverse().join("/") : null, horario: [e.hora_inicio, e.hora_fim].filter(Boolean).map((h: string) => String(h).slice(0, 5)).join(" às ") || null, local: e.local || null,
          vagas: e.vagas ?? null, inscricoes_abertas: !!e.inscricoes_abertas, vagas_abrem_em: dataHora(e.vagas_abrem_em), ativo: e.ativo, confirmados: p.length,
          ...(a.evento_id ? { quem_confirmou: p.map((x) => x.membro).filter(Boolean) } : {}) };
      });
    }
    case "mensagens_programadas": {
      let q = db.from("evento_msgs").select("evento_id, chave, status, aprovada_em, enviado_em, enviados, erro, publico, grupo_nome, individual, midia_nome, sem_midia");
      if (a.evento_id) q = q.eq("evento_id", a.evento_id);
      const { data: ms } = await q;
      const ids = [...new Set(((ms || []) as Reg[]).map((m) => m.evento_id))];
      const { data: evs } = ids.length ? await db.from("eventos").select("id, titulo, data_inicio").in("id", ids) : { data: [] };
      const ev = new Map(((evs || []) as Reg[]).map((e) => [e.id, e]));
      const { data: envs } = await db.from("evento_msg_envios").select("evento_id, chave, destino, ok, erro, momento").gte("momento", diasAtras(15)).order("momento", { ascending: false }).limit(60);
      const { data: cfg } = await db.from("portal_config").select("valor").eq("chave", "mensagens_programadas").maybeSingle();
      return {
        envio_ligado: (() => { try { return JSON.parse(cfg?.valor || "{}").envio === true; } catch { return null; } })(),
        observacao: "Nenhuma mensagem sai sem aprovação. 'pulada' = a fase já tinha passado quando o evento foi ativado. 'enviados' conta destinos: um grupo de WhatsApp conta como 1. A data exata de envio de cada mensagem aparece em WhatsApp › Programadas.",
        mensagens: ((ms || []) as Reg[]).filter((m) => ev.get(m.evento_id)).sort((x, y) => String(ev.get(x.evento_id)?.data_inicio).localeCompare(String(ev.get(y.evento_id)?.data_inicio))).map((m) => ({
          evento: ev.get(m.evento_id)?.titulo, evento_id: m.evento_id, data_do_evento: ev.get(m.evento_id)?.data_inicio ? String(ev.get(m.evento_id).data_inicio).split("-").reverse().join("/") : null, mensagem: m.chave, situacao: m.status, aprovada: !!m.aprovada_em,
          enviada_em: dataHora(m.enviado_em), enviados: m.enviados ?? null, erro: m.erro || null,
          destino: [m.publico === "grupo" || m.publico === "ambos" ? `grupo ${m.grupo_nome || ""}`.trim() : null, m.publico !== "grupo" ? (m.individual === "todos" ? "todos os membros" : "inscritos") : null].filter(Boolean).join(" + "),
          arquivo: m.sem_midia ? "sem arquivo" : (m.midia_nome || null) })),
        ultimos_envios: ((envs || []) as Reg[]).map((e) => ({ evento: ev.get(e.evento_id)?.titulo || e.evento_id, mensagem: e.chave, destino: /\d{8,}/.test(String(e.destino || "")) ? "individual" : e.destino, ok: e.ok, erro: e.erro || null, quando: dataHora(e.momento) })),
      };
    }
    case "disparos_whatsapp": {
      const dias = Math.min(Number(a.dias) || 15, 90);
      const { data: ds } = await db.from("wa_disparos").select("id, titulo, publico, status, agendado_para, criado_em, concluido_em").gte("criado_em", diasAtras(dias)).order("criado_em", { ascending: false }).limit(30);
      const ids = ((ds || []) as Reg[]).map((d) => d.id);
      const { data: es } = ids.length ? await db.from("wa_envios").select("disparo_id, status, entregue_em, lido_em").in("disparo_id", ids) : { data: [] };
      const { count: naoLidas } = await db.from("wa_mensagens").select("id", { count: "exact", head: true }).eq("direcao", "entrada").eq("lida", false);
      return { conversas_nao_lidas: naoLidas || 0, disparos: ((ds || []) as Reg[]).map((d) => {
        const e = ((es || []) as Reg[]).filter((x) => x.disparo_id === d.id);
        let pub = d.publico; try { const p = typeof pub === "string" ? JSON.parse(pub) : pub; pub = p?.tipo || p; } catch { /* */ }
        return { titulo: d.titulo, publico: pub, situacao: d.status, criado: dataHora(d.criado_em), agendado_para: dataHora(d.agendado_para), concluido: dataHora(d.concluido_em),
          total: e.length, enviados: e.filter((x) => x.status === "enviado" || x.status === "entregue" || x.status === "lido").length, entregues: e.filter((x) => x.entregue_em).length, lidos: e.filter((x) => x.lido_em).length,
          com_erro: e.filter((x) => x.status === "erro" || x.status === "falhou").length, pulados: e.filter((x) => x.status === "pulado").length, na_fila: e.filter((x) => x.status === "pendente" || x.status === "fila").length };
      }) };
    }
    case "chat_suporte": {
      const dias = Math.min(Number(a.dias) || 7, 90);
      let q = db.from("chat_perguntas").select("membro_id, pergunta, sem_resposta, resolvida, criado_em").gte("criado_em", diasAtras(dias)).order("criado_em", { ascending: false }).limit(60);
      if (a.so_sem_resposta) q = q.eq("sem_resposta", true);
      const { data: ps } = await q;
      const n = await nomes(((ps || []) as Reg[]).map((p) => p.membro_id));
      const { count: equipe } = await db.from("wa_mensagens").select("id", { count: "exact", head: true }).eq("origem", "portal").gte("momento", diasAtras(dias));
      return { pedidos_para_falar_com_a_equipe: equipe || 0, perguntas: ((ps || []) as Reg[]).map((p) => ({ membro: n.get(p.membro_id) || null, pergunta: p.pergunta, chat_respondeu: !p.sem_resposta, quando: dataHora(p.criado_em) })) };
    }
    case "contratos": {
      const { data: cs } = await db.from("contratos").select("membro_id, titulo, status, vigencia_fim, enviado_em, formulario_enviado_em, formulario_respondido_em, whatsapp_erro, google_erro, autentique_teste, renovacao_de").neq("status", "cancelado");
      const lista = ((cs || []) as Reg[]).filter((c) => !c.autentique_teste);
      const n = await nomes(lista.map((c) => c.membro_id));
      const por: Record<string, number> = {}; for (const c of lista) por[c.status] = (por[c.status] || 0) + 1;
      const d3 = diasAtras(3), em90 = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10), hj = hoje;
      const renovados = new Set(lista.map((c) => c.renovacao_de).filter(Boolean));
      return {
        por_etapa: por,
        parados: lista.filter((c) => (c.status === "aguardando_formulario" && c.formulario_enviado_em && c.formulario_enviado_em < d3) || (c.status === "enviado" && c.enviado_em && c.enviado_em < d3) || c.whatsapp_erro || c.google_erro)
          .map((c) => ({ membro: n.get(c.membro_id), etapa: c.status, desde: dia(c.status === "enviado" ? c.enviado_em : c.formulario_enviado_em), erro: c.whatsapp_erro ? "WhatsApp" : c.google_erro ? "Google" : null })),
        vencem_em_90_dias: lista.filter((c) => c.status === "assinado" && c.vigencia_fim && c.vigencia_fim >= hj && c.vigencia_fim <= em90)
          .map((c) => ({ membro: n.get(c.membro_id), vence: dia(c.vigencia_fim + "T12:00:00Z") })),
        observacao: renovados.size ? `${renovados.size} contrato(s) já têm renovação criada.` : undefined,
      };
    }
    case "financeiro": {
      const { data: cs } = await db.from("cobrancas").select("membro_id, status, dias_atraso, proximo_vencimento, ultimo_pagamento_em, plano");
      const lista = (cs || []) as Reg[];
      const n = await nomes(lista.map((c) => c.membro_id));
      const por: Record<string, number> = {}; for (const c of lista) por[c.status] = (por[c.status] || 0) + 1;
      return { por_situacao: por, observacao: "'conferir' = contrato antigo sem histórico completo de pagamentos; não significa atraso.",
        em_atraso: lista.filter((c) => Number(c.dias_atraso) > 0).sort((x, y) => y.dias_atraso - x.dias_atraso).map((c) => ({ membro: n.get(c.membro_id), dias_atraso: c.dias_atraso, situacao: c.status })) };
    }
    case "reunioes": {
      const dias = Math.min(Number(a.dias) || 14, 60);
      const { data: rs } = await db.from("reunioes").select("membro_id, mentor_id, quando, status").eq("exemplo", false).gte("quando", diasAtras(dias)).lte("quando", new Date(Date.now() + dias * 864e5).toISOString()).order("quando");
      const n = await nomes(((rs || []) as Reg[]).flatMap((r) => [r.membro_id, r.mentor_id]));
      return ((rs || []) as Reg[]).map((r) => ({ membro: n.get(r.membro_id), mentor: n.get(r.mentor_id), quando: dataHora(r.quando), situacao: r.status }));
    }
    case "saude_sistema": {
      const inicioMes = new Date(); inicioMes.setUTCDate(1); inicioMes.setUTCHours(3, 0, 0, 0);
      const [al, er, vg, ia, pr] = await Promise.all([
        db.from("portal_alertas").select("titulo, nivel, como_resolver, aba, ultima_vez").is("resolvido_em", null),
        db.from("portal_erros").select("origem, mensagem, vezes, ultima_vez").is("resolvido_em", null).order("ultima_vez", { ascending: false }).limit(15),
        db.from("portal_vigia").select("verificado_em").order("verificado_em", { ascending: false }).limit(1).maybeSingle(),
        db.from("portal_uso_ia").select("funcao, entrada, saida, cache_leitura, cache_escrita, modelo").gte("criado_em", inicioMes.toISOString()),
        db.from("portal_config").select("valor").eq("chave", "preco_ia").maybeSingle(),
      ]);
      void pr;
      const gasto: Record<string, number> = {};
      for (const u of (ia.data || []) as Reg[]) {
        const caro = /sonnet|opus/i.test(u.modelo || "");
        const p = caro ? { entrada: 2, saida: 10, cache_leitura: 0.2, cache_escrita: 2.5 } : PRECO;
        gasto[u.funcao] = (gasto[u.funcao] || 0) + ((u.entrada || 0) * p.entrada + (u.saida || 0) * p.saida + (u.cache_leitura || 0) * p.cache_leitura + (u.cache_escrita || 0) * p.cache_escrita) / 1e6;
      }
      return { ultima_verificacao_do_vigia: dataHora(vg.data?.verificado_em),
        alertas_abertos: ((al.data || []) as Reg[]).map((x) => ({ titulo: x.titulo, nivel: x.nivel, como_resolver: x.como_resolver, desde: dataHora(x.ultima_vez) })),
        erros_abertos: ((er.data || []) as Reg[]).map((x) => ({ origem: x.origem, erro: x.mensagem, vezes: x.vezes, ultima_vez: dataHora(x.ultima_vez) })),
        gasto_ia_no_mes_usd_estimado: Object.fromEntries(Object.entries(gasto).map(([k, v]) => [k, Math.round(v * 10000) / 10000])) };
    }
    case "atividades_equipe": {
      const dias = Math.min(Number(a.dias) || 3, 30);
      let q = db.from("registro_atividades").select("quando, quem_nome, origem, acao, tabela, registro_nome").gte("quando", diasAtras(dias)).order("quando", { ascending: false }).limit(60);
      if (a.quem) q = q.ilike("quem_nome", `%${String(a.quem).slice(0, 40)}%`);
      const { data } = await q;
      return ((data || []) as Reg[]).map((x) => ({ quando: dataHora(x.quando), quem: x.quem_nome, acao: x.acao, onde: x.tabela, registro: x.registro_nome }));
    }
    case "indicacoes": {
      const { data } = await db.from("indicacoes").select("membro_id, empresa, status, criado_em").eq("exemplo", false).order("criado_em", { ascending: false });
      const lista = (data || []) as Reg[];
      const n = await nomes(lista.map((x) => x.membro_id));
      const por: Record<string, number> = {}; for (const x of lista) por[x.status] = (por[x.status] || 0) + 1;
      return { por_situacao: por, recentes: lista.slice(0, 20).map((x) => ({ quem_indicou: n.get(x.membro_id), empresa_indicada: x.empresa || null, situacao: x.status, quando: dia(x.criado_em) })) };
    }
  }
  return { erro: "ferramenta desconhecida" };
}

const SISTEMA = `Você é o agente da Administração do Portal do Membro do Ecossistema Master Business. Quem fala com você é a diretoria (Rodrigo ou Mennandro).
Nesta etapa você SÓ CONSULTA: use as ferramentas para buscar os dados e responda. Você não altera nada, não envia mensagens e não aprova nada; se pedirem uma ação, diga em uma frase onde fazer no portal (ex.: WhatsApp › Programadas) e que essa função do agente vem na próxima etapa.
Regras:
- Responda só com o que as ferramentas trouxeram. Nunca invente números, nomes ou datas, e não especule sobre inconsistências: se dois números parecerem não bater, consulte de novo com o filtro certo antes de responder. Se não houver ferramenta para a pergunta, diga que ainda não consegue ver isso.
- Português do Brasil, direto e curto: comece pela resposta, depois no máximo alguns itens. Use listas só quando ajudarem. Datas no formato dd/mm.
- Nunca mostre telefone, e-mail, CPF ou valores de contrato.
- Quando algo precisar de atenção (mensagem sem aprovação perto da data, erro, membro sem WhatsApp, pergunta sem resposta), aponte isso no fim, em uma linha.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp(405, { erro: "método não permitido" });
  let c: Reg = {};
  try { c = await req.json(); } catch { /* */ }

  const { data: cfgRow } = await db.from("portal_config").select("valor").eq("chave", "agente_admin").maybeSingle();
  let cfg: Reg = {}; try { cfg = JSON.parse(cfgRow?.valor || "{}"); } catch { /* */ }
  const liberados: string[] = Array.isArray(cfg.membros) ? cfg.membros : [];

  // Quem está perguntando: sessão do portal, ou teste interno (só o banco, com o código interno).
  let m: Reg | null = null;
  const interno = req.headers.get("x-portal-interno");
  if (interno && c.teste_membro) {
    const { data: ok } = await db.rpc("token_interno_valido", { p_token: interno });
    if (ok === true) m = (await db.from("membros").select("id, nome").eq("id", c.teste_membro).maybeSingle()).data;
  } else {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(token);
    if (!u?.user) return resp(401, { erro: "entre no portal" });
    m = (await db.from("membros").select("id, nome").eq("auth_user_id", u.user.id).eq("ativo", true).maybeSingle()).data;
  }
  if (!m || !liberados.includes(m.id)) return resp(403, { erro: "o agente está liberado só para a diretoria" });
  if (cfg.ligado === false) return resp(200, { resposta: "O agente está desligado no momento." });

  const inicioMes = new Date(); inicioMes.setUTCDate(1); inicioMes.setUTCHours(3, 0, 0, 0);
  const { data: gastos } = await db.from("agente_admin_log").select("custo_usd").gte("criado_em", inicioMes.toISOString());
  const gasto = ((gastos || []) as Reg[]).reduce((s, g) => s + Number(g.custo_usd || 0), 0);
  if (gasto >= (Number(cfg.teto_usd_mes) || 10)) return resp(200, { resposta: `O agente chegou ao teto de US$ ${Number(cfg.teto_usd_mes) || 10} deste mês. Volta no dia 1º, ou aumente o teto em Saúde do sistema.` });

  const pergunta = String(c.pergunta || "").trim().slice(0, 1500);
  if (pergunta.length < 2) return resp(400, { erro: "escreva a pergunta" });
  // Histórico curto da conversa (só texto), para entender "e desses?", "e o outro evento?".
  const hist = (Array.isArray(c.historico) ? c.historico : []).slice(-8)
    .filter((h: Reg) => (h.de === "eu" || h.de === "agente") && typeof h.texto === "string")
    .map((h: Reg) => ({ role: h.de === "eu" ? "user" : "assistant", content: String(h.texto).slice(0, 1500) }));
  while (hist.length && hist[0].role !== "user") hist.shift();
  // deno-lint-ignore no-explicit-any
  const msgs: any[] = [...hist, { role: "user", content: `Hoje é ${new Date().toLocaleString("pt-BR", { timeZone: TZ, weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })} (Salvador). Quem pergunta: ${m.nome}.\n\n${pergunta}` }];
  // Junta mensagens seguidas do mesmo papel (a API pede alternância).
  for (let i = msgs.length - 1; i > 0; i--) if (msgs[i].role === msgs[i - 1].role) { msgs[i - 1].content += "\n\n" + msgs[i].content; msgs.splice(i, 1); }

  const chave = Deno.env.get("ANTHROPIC_API_KEY");
  if (!chave) return resp(200, { resposta: "O agente está sem a chave da IA configurada." });

  const usadas: string[] = [];
  let entrada = 0, saida = 0, cacheL = 0, cacheE = 0, texto = "", erro: string | null = null;
  try {
    for (let volta = 0; volta < 7; volta++) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: MODELO, max_tokens: 2500, system: [{ type: "text", text: SISTEMA, cache_control: { type: "ephemeral" } }],
          tools: FERRAMENTAS.map((f, i) => i === FERRAMENTAS.length - 1 ? { ...f, cache_control: { type: "ephemeral" } } : f),
          tool_choice: volta >= 6 ? { type: "none" } : { type: "auto" }, messages: msgs }),
      });
      if (!r.ok) throw new Error(`ia_${r.status}: ${(await r.text()).slice(0, 200)}`);
      const j: Reg = await r.json();
      const us = j.usage || {};
      entrada += us.input_tokens || 0; saida += us.output_tokens || 0; cacheL += us.cache_read_input_tokens || 0; cacheE += us.cache_creation_input_tokens || 0;
      const blocos = (j.content || []) as Reg[];
      texto = blocos.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
      const pedidos = blocos.filter((b) => b.type === "tool_use");
      if (j.stop_reason !== "tool_use" || !pedidos.length) break;
      msgs.push({ role: "assistant", content: blocos });
      const resultados = [];
      for (const p of pedidos) {
        usadas.push(p.name);
        let out: unknown;
        try { out = await executar(p.name, p.input || {}); } catch (e) { out = { erro: String(e).slice(0, 200) }; }
        resultados.push({ type: "tool_result", tool_use_id: p.id, content: JSON.stringify(out).slice(0, 30000) });
      }
      msgs.push({ role: "user", content: resultados });
    }
  } catch (e) {
    erro = String(e).slice(0, 300);
    await db.from("portal_erros").insert({ origem: "agente-admin", mensagem: "Agente da Administração: a IA não respondeu", detalhe: erro }).then(() => {}, () => {});
  }
  const custo = (entrada * PRECO.entrada + saida * PRECO.saida + cacheL * PRECO.cache_leitura + cacheE * PRECO.cache_escrita) / 1e6;
  try { await db.from("portal_uso_ia").insert({ funcao: "agente-admin", modelo: MODELO, entrada, saida, cache_leitura: cacheL, cache_escrita: cacheE }); } catch { /* */ }
  const resposta = texto || (erro ? "Não consegui responder agora. Tente de novo em instantes." : "Não encontrei essa informação.");
  await db.from("agente_admin_log").insert({ membro_id: m.id, pergunta, resposta, ferramentas: usadas, entrada: entrada + cacheL + cacheE, saida, custo_usd: custo, erro });
  return resp(200, { resposta, consultou: [...new Set(usadas)], custo_usd: Math.round(custo * 10000) / 10000 });
});

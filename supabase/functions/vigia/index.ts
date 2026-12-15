// Função "vigia": confere de hora em hora se as peças do portal estão funcionando (sem IA, sem custo extra).
// Cada problema vira um alerta no Painel da Administração, com "como resolver"; quando o problema some, o alerta some.
// Quem vigia o vigia: o painel mostra quando foi a última verificação e fica vermelho se ela ficar velha.
// Chamado pelo banco (x-portal-interno, rotina "vigia") ou por um administrador (botão "Verificar agora").
// Confere: rotinas do banco, chamadas internas com erro, segredos, WhatsApp (Z-API) conectado, chave da Autentique
// e documentos da Autentique usados no mês. { acao: "custos" } devolve o gasto real da IA na Anthropic.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-portal-interno" };
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
type Alerta = { chave: string; nivel: "erro" | "atencao"; titulo: string; detalhe?: string; como_resolver: string; aba?: string };

// O que cada rotina faz e de quanto em quanto tempo deveria rodar (minutos de tolerância).
const ROTINAS: Record<string, { nome: string; limite: number; diaria?: boolean }> = {
  "contratos-verificar": { nome: "Contratos (assinaturas e planilha do contrato)", limite: 60 },
  "portal-varredura": { nome: "Resumo do membro, oportunidades e planilha do onboarding", limite: 60 },
  "eventos-avisos": { nome: "Avisos de eventos no WhatsApp", limite: 60 },
  "galeria-miniaturas": { nome: "Miniaturas das fotos dos eventos", limite: 60 },
  "youtube-sincronizar": { nome: "Vídeos do YouTube na aba Conteúdo", limite: 150 },
  "galeria-renovar": { nome: "Galerias de fotos dos eventos", limite: 240 },
  "vigia": { nome: "Vigia do portal", limite: 150 },
  "pesquisas-lembrete": { nome: "Lembrete das pesquisas (1 vez por dia, às 9h)", limite: 1500, diaria: true },
  "mentores-alertas": { nome: "Alertas do mentor (1 vez por dia, às 8h)", limite: 1500, diaria: true },
  "reunioes-lembrete": { nome: "Lembretes das reuniões agendadas", limite: 45 },
  "one-reuniao-geral": { nome: "ONE: aviso da Reunião Geral (segundas, 8h50)", limite: 10200, diaria: true },
  "greenn-sincronizar": { nome: "Financeiro: histórico e ofertas da Greenn (1 vez por dia, às 6h)", limite: 1500, diaria: true },
  "portal-cobrancas": { nome: "Financeiro: situação das cobranças (1 vez por dia, às 6h10)", limite: 1500, diaria: true },
};
const SUPABASE_LOGS = "https://supabase.com/dashboard/project/tpsujbvwpqptrzeqcgcb/functions";

async function verificar(): Promise<{ alertas: Alerta[]; resultado: Record<string, unknown> }> {
  const alertas: Alerta[] = [];
  const resultado: Record<string, unknown> = {};

  // 1. Rotinas do banco e chamadas internas
  const { data: d, error } = await db.rpc("vigia_dados_internos");
  if (error) alertas.push({ chave: "vigia:dados", nivel: "erro", titulo: "O vigia não conseguiu ler as rotinas do banco", detalhe: error.message, como_resolver: "Peça para a equipe técnica conferir a função vigia_dados_internos no Supabase." });
  const rotinas: { nome: string; ativa: boolean; ultima: string | null; falhas_2h: number; erro: string | null }[] = d?.rotinas || [];
  resultado.rotinas = rotinas.map((r) => ({ nome: r.nome, ultima: r.ultima, falhas_2h: r.falhas_2h }));
  for (const r of rotinas) {
    const info = ROTINAS[r.nome] || { nome: r.nome, limite: 120 };
    if (!r.ativa) { alertas.push({ chave: `rotina:${r.nome}:desligada`, nivel: "erro", titulo: `Rotina desligada: ${info.nome}`, como_resolver: "Essa rotina está desativada no banco. Peça para a equipe técnica reativar (cron.job, coluna active)." }); continue; }
    const minutos = r.ultima ? (Date.now() - new Date(r.ultima).getTime()) / 60000 : Infinity;
    // Rotina diária recém-criada ainda não teve a primeira execução: não é problema.
    if (info.diaria && !r.ultima) continue;
    if (r.nome !== "vigia" && minutos > info.limite) alertas.push({ chave: `rotina:${r.nome}:parada`, nivel: "erro", titulo: `Rotina parada: ${info.nome}`, detalhe: r.ultima ? `Última execução há ${Math.round(minutos)} minutos.` : "Nunca executou.", como_resolver: "Confira no Supabase se o projeto está ativo (não pausado) e se a extensão pg_cron está ligada." });
    if (r.falhas_2h > 0) alertas.push({ chave: `rotina:${r.nome}:falhou`, nivel: "erro", titulo: `Rotina com erro: ${info.nome}`, detalhe: `${r.falhas_2h} falha(s) nas últimas 2 horas. ${r.erro || ""}`.trim(), como_resolver: "Veja a mensagem de erro. Se for passageira, some sozinha na próxima verificação; se repetir, peça para a equipe técnica olhar." });
  }
  const falhas = Number(d?.http_falhas_1h || 0);
  resultado.chamadas_com_erro_1h = falhas;
  if (falhas >= 3) alertas.push({ chave: "funcoes:erros", nivel: falhas >= 10 ? "erro" : "atencao", titulo: `${falhas} chamadas internas com erro na última hora`, detalhe: d?.http_exemplo || undefined, como_resolver: `Abra os registros das funções no Supabase (${SUPABASE_LOGS}) e veja qual função está falhando.` });

  // 2. Segredos (sem eles as integrações param)
  const faltando = ["AUTENTIQUE_TOKEN", "ZAPI_INSTANCE_ID", "ZAPI_TOKEN", "ZAPI_CLIENT_TOKEN"].filter((k) => !Deno.env.get(k));
  if (faltando.length) alertas.push({ chave: "segredos", nivel: "erro", titulo: "Chaves de integração faltando", detalhe: faltando.join(", "), como_resolver: "Cadastre as chaves em Supabase > Edge Functions > Secrets." });

  // 3. WhatsApp (Z-API) conectado
  const inst = Deno.env.get("ZAPI_INSTANCE_ID"), tok = Deno.env.get("ZAPI_TOKEN"), cli = Deno.env.get("ZAPI_CLIENT_TOKEN");
  if (inst && tok && cli) {
    try {
      const r = await fetch(`https://api.z-api.io/instances/${inst}/token/${tok}/status`, { headers: { "Client-Token": cli } });
      const j = await r.json().catch(() => ({}));
      resultado.whatsapp = { http: r.status, conectado: !!j.connected, celular: j.smartphoneConnected ?? null };
      if (!r.ok) alertas.push({ chave: "whatsapp", nivel: "erro", titulo: "Não foi possível consultar o WhatsApp do portal (Z-API)", detalhe: `Z-API respondeu ${r.status}. ${j.error || j.message || ""}`.trim(), como_resolver: "Entre no painel da Z-API e confira se a instância está ativa e a assinatura em dia." });
      else if (!j.connected) alertas.push({ chave: "whatsapp", nivel: "erro", titulo: "WhatsApp do portal desconectado", detalhe: j.error || undefined, como_resolver: "Entre no painel da Z-API, abra a instância e leia o QR Code com o celular do WhatsApp do portal. Até lá, nenhuma mensagem sai." });
    } catch (e) {
      alertas.push({ chave: "whatsapp", nivel: "erro", titulo: "Z-API não respondeu", detalhe: String(e).slice(0, 200), como_resolver: "Pode ser instabilidade da Z-API. Se continuar na próxima verificação, confira o painel da Z-API." });
    }
  }

  // 4. Autentique: chave funcionando e documentos do mês
  if (Deno.env.get("AUTENTIQUE_TOKEN")) {
    try {
      const r = await fetch("https://api.autentique.com.br/v2/graphql", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("AUTENTIQUE_TOKEN")}` }, body: JSON.stringify({ query: "query { me { id } }" }),
      });
      const j = await r.json().catch(() => ({}));
      resultado.autentique = { http: r.status, ok: !!j?.data?.me?.id };
      if (!j?.data?.me?.id) alertas.push({ chave: "autentique", nivel: "erro", titulo: "A chave da Autentique não está funcionando", detalhe: (j.errors || []).map((e: { message: string }) => e.message).join("; ").slice(0, 200) || `HTTP ${r.status}`, como_resolver: "No painel da Autentique (conta do Ecossistema): Configurações > Acesso a API. Gere uma nova chave e cadastre em Supabase > Edge Functions > Secrets (AUTENTIQUE_TOKEN).", aba: "contratos" });
    } catch (e) {
      alertas.push({ chave: "autentique", nivel: "atencao", titulo: "Autentique não respondeu", detalhe: String(e).slice(0, 200), como_resolver: "Pode ser instabilidade da Autentique. Se continuar na próxima verificação, confira status.autentique.com.br." });
    }
  }
  const inicioMes = new Date(); inicioMes.setUTCDate(1); inicioMes.setUTCHours(3, 0, 0, 0);
  const { count } = await db.from("contratos").select("id", { count: "exact", head: true }).not("autentique_id", "is", null).gte("enviado_em", inicioMes.toISOString());
  resultado.autentique_documentos_mes = count || 0;
  if ((count || 0) >= 8) alertas.push({ chave: "autentique:cota", nivel: "atencao", titulo: `Autentique: ${count} documentos enviados neste mês`, detalhe: "O plano grátis cobre 10 por mês; depois cada documento custa cerca de R$ 0,10.", como_resolver: "Só informativo: o portal continua funcionando. Avalie o plano se o volume crescer.", aba: "contratos" });

  const ia = await custoAnthropic().catch((e) => ({ configurado: true, erro: String(e).slice(0, 200) }));
  resultado.ia_fonte = ia;
  // Chave de administrador faltando ou inválida: antes ficava em silêncio (15/12/2026).
  if (ia.erro) alertas.push({ chave: "anthropic:custos", nivel: "atencao", titulo: "Não foi possível ler o gasto da IA na Anthropic", detalhe: String(ia.erro), como_resolver: "Confira a chave de administrador (ANTHROPIC_ADMIN_KEY) no Supabase > Edge Functions > Secrets; ela é criada no console da Anthropic em Settings > Admin keys." });
  else if (!ia.configurado) alertas.push({ chave: "anthropic:custos", nivel: "atencao", titulo: "Gasto da IA sem a fonte oficial: falta a chave de administrador da Anthropic", detalhe: "Sem ela o saldo é estimado só pelo que o portal gasta; o que outras automações gastam com a mesma conta não entra.", como_resolver: "No console da Anthropic: Settings > Admin keys > criar. Depois cadastre em Supabase > Edge Functions > Secrets com o nome ANTHROPIC_ADMIN_KEY." });
  await saldoIA(ia, alertas, resultado).catch((e) => { resultado.ia_saldo = { erro: String(e).slice(0, 200) }; });
  return { alertas, resultado };
}

// ---------- Saldo de créditos da IA (15/12/2026) ----------
// A Anthropic não informa o saldo pela API, só o gasto. Parte do último saldo registrado (ia_creditos), soma as recargas
// e desconta o gasto: o real da Anthropic (com a chave de administrador) ou, sem ela, o que o portal gastou.
const FAIXAS = [{ nivel: "critico", ate: 5 }, { nivel: "urgente", ate: 10 }, { nivel: "atencao", ate: 20 }] as const;
const ORDEM: Record<string, number> = { ok: 0, atencao: 1, urgente: 2, critico: 3, sem_credito: 4 };
type Reg = Record<string, unknown>;

async function porDia(chave: string, desde: Date): Promise<Record<string, number>> {
  const dias: Record<string, number> = {};
  let pagina: string | null = null;
  const fim = new Date(Date.now() + 86400000);
  for (let i = 0; i < 6; i++) {
    const u = new URL("https://api.anthropic.com/v1/organizations/cost_report");
    u.searchParams.set("starting_at", `${desde.toISOString().slice(0, 10)}T00:00:00Z`); u.searchParams.set("ending_at", `${fim.toISOString().slice(0, 10)}T00:00:00Z`); u.searchParams.set("limit", "31");
    if (pagina) u.searchParams.set("page", pagina);
    const r = await fetch(u, { headers: { "x-api-key": chave, "anthropic-version": "2023-06-01" } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Anthropic respondeu ${r.status}`);
    for (const b of j.data || []) dias[String(b.starting_at).slice(0, 10)] = (b.results || []).reduce((t: number, x: { amount?: string }) => t + (Number(x.amount) || 0), 0) / 100;
    if (!j.has_more || !j.next_page) break;
    pagina = j.next_page;
  }
  return dias;
}

// Gasto do dia (UTC) até agora, para guardar junto com o registro de saldo/recarga.
async function gastoHojeAgora(): Promise<number | null> {
  const chave = Deno.env.get("ANTHROPIC_ADMIN_KEY");
  if (!chave) return null;
  const hoje = new Date(); hoje.setUTCHours(0, 0, 0, 0);
  const d = await porDia(chave, hoje).catch(() => null);
  return d ? d[hoje.toISOString().slice(0, 10)] ?? 0 : null;
}

// Sonda: uma chamada mínima (1 token) para saber se a IA está aceitando pedidos. Custo desprezível.
async function sondaIA(): Promise<{ ok: boolean; sem_credito?: boolean; erro?: string }> {
  const k = Deno.env.get("ANTHROPIC_API_KEY");
  if (!k) return { ok: false, erro: "ANTHROPIC_API_KEY não cadastrada" };
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "x-api-key": k, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: Deno.env.get("ANTHROPIC_MODEL_SONDA") || "claude-haiku-5-5", max_tokens: 1, messages: [{ role: "user", content: "ok" }] }),
  });
  if (r.ok) { await r.body?.cancel(); return { ok: true }; }
  const j = await r.json().catch(() => ({}));
  const msg = String(j?.error?.message || "");
  return { ok: false, sem_credito: /credit|balance|billing/i.test(msg), erro: `${r.status}: ${msg.slice(0, 160)}` };
}

async function saldoIA(ia: Reg, alertas: Alerta[], resultado: Reg) {
  const usd = (n: number) => `US$ ${n.toFixed(2).replace(".", ",")}`;
  const { data: regs } = await db.from("ia_creditos").select("tipo,valor_usd,momento,gasto_dia_no_momento").order("momento", { ascending: false }).limit(200);
  const lista = (regs || []) as { tipo: string; valor_usd: number; momento: string; gasto_dia_no_momento: number | null }[];
  const base = lista.find((x) => x.tipo === "saldo");
  const sonda = await sondaIA().catch((e) => ({ ok: false, erro: String(e).slice(0, 160) } as { ok: boolean; sem_credito?: boolean; erro?: string }));
  const out: Reg = { sonda };
  let nivel = "ok";
  if (base) {
    const recargas = lista.filter((x) => x.tipo === "recarga" && x.momento > base.momento).reduce((t, x) => t + Number(x.valor_usd), 0);
    const chave = Deno.env.get("ANTHROPIC_ADMIN_KEY");
    let gasto = 0, media = 0, hoje = 0, fonte = "portal";
    const diaBase = base.momento.slice(0, 10);
    if (chave && ia.configurado && !ia.erro) {
      const desde = new Date(Math.min(new Date(`${diaBase}T00:00:00Z`).getTime(), Date.now() - 8 * 86400000));
      const dias = await porDia(chave, desde);
      for (const [d, v] of Object.entries(dias)) {
        if (d > diaBase) gasto += v;
        // No dia do registro, só o que veio depois dele (se não foi anotado, desconta o dia inteiro: estimativa mais baixa, mais segura).
        if (d === diaBase) gasto += Math.max(0, v - (base.gasto_dia_no_momento ?? 0));
      }
      const hojeIso = new Date().toISOString().slice(0, 10);
      hoje = dias[hojeIso] ?? 0;
      const ult7 = Object.entries(dias).filter(([d]) => d < hojeIso).sort().slice(-7);
      media = ult7.length ? ult7.reduce((t, [, v]) => t + v, 0) / ult7.length : 0;
      fonte = "anthropic";
    } else {
      const { data: g } = await db.rpc("ia_gasto_portal_desde", { p_desde: base.momento });
      const { data: g7 } = await db.rpc("ia_gasto_portal_desde", { p_desde: new Date(Date.now() - 7 * 86400000).toISOString() });
      const hojeIni = new Date(); hojeIni.setUTCHours(3, 0, 0, 0); if (hojeIni.getTime() > Date.now()) hojeIni.setUTCDate(hojeIni.getUTCDate() - 1);
      const { data: gh } = await db.rpc("ia_gasto_portal_desde", { p_desde: hojeIni.toISOString() });
      gasto = Number(g) || 0; media = (Number(g7) || 0) / 7; hoje = Number(gh) || 0;
    }
    const saldo = Math.round((Number(base.valor_usd) + recargas - gasto) * 100) / 100;
    const diasRest = media > 0.001 ? Math.floor(saldo / media) : null;
    Object.assign(out, { saldo, fonte, base_valor: Number(base.valor_usd), base_em: base.momento, recargas, gasto_desde_base: Math.round(gasto * 100) / 100, hoje: Math.round(hoje * 100) / 100, media_dia: Math.round(media * 100) / 100, dias_restantes: diasRest });
    const faixa = FAIXAS.find((f) => saldo < f.ate);
    if (faixa) {
      nivel = faixa.nivel;
      const tit = faixa.nivel === "critico" ? `IA quase sem crédito: saldo estimado ${usd(saldo)}` : faixa.nivel === "urgente" ? `Crédito da IA baixo: saldo estimado ${usd(saldo)}` : `Crédito da IA abaixo de US$ 20: ${usd(saldo)}`;
      alertas.push({ chave: "anthropic:saldo", nivel: faixa.nivel === "atencao" ? "atencao" : "erro", titulo: tit,
        detalhe: `${diasRest !== null ? `No ritmo atual (${usd(media)} por dia), dura cerca de ${diasRest} dia(s). ` : ""}${fonte === "portal" ? "Estimativa só com o gasto do portal." : "Gasto lido da Anthropic."}`,
        como_resolver: "Compre créditos no console da Anthropic (Billing) ou ligue a recarga automática. Depois registre a recarga aqui em Saúde do sistema > Custos e limites." });
    }
  } else {
    alertas.push({ chave: "anthropic:saldo", nivel: "atencao", titulo: "Saldo da IA sem ponto de partida", como_resolver: "Em Saúde do sistema > Custos e limites, registre o saldo que aparece no console da Anthropic (Billing)." });
  }
  if (sonda.sem_credito) {
    nivel = "sem_credito";
    alertas.push({ chave: "anthropic:sem_credito", nivel: "erro", titulo: "A IA parou: a Anthropic recusou por falta de crédito", detalhe: sonda.erro, como_resolver: "Compre créditos no console da Anthropic (Billing) agora. Resumo, chat de ajuda, leitura de contratos e pesquisa a partir de texto estão parados até lá." });
    await db.rpc("ia_abrir_chamado", { p_titulo: "IA parada por falta de crédito na Anthropic", p_descricao: `A verificação do portal recebeu recusa por falta de crédito (${sonda.erro}). Comprar créditos no console da Anthropic e registrar a recarga em Saúde do sistema.` });
  } else if (!sonda.ok && sonda.erro) {
    alertas.push({ chave: "anthropic:sonda", nivel: "atencao", titulo: "A verificação da IA não respondeu como esperado", detalhe: sonda.erro, como_resolver: "Se repetir, confira a chave ANTHROPIC_API_KEY e o status da Anthropic (status.anthropic.com)." });
  }
  out.nivel = nivel;
  resultado.ia_saldo = out;

  // WhatsApp dos sócios: quando piora de faixa; no crítico e sem crédito, repete a cada 6 horas.
  const { data: cfg } = await db.from("portal_config").select("valor").eq("chave", "ia_saldo_aviso").maybeSingle();
  const ant = (typeof cfg?.valor === "string" ? JSON.parse(cfg.valor) : cfg?.valor || {}) as { nivel?: string; em?: string };
  const piorou = (ORDEM[nivel] ?? 0) > (ORDEM[ant.nivel || "ok"] ?? 0);
  const repetir = (nivel === "critico" || nivel === "sem_credito") && (!ant.em || Date.now() - new Date(ant.em).getTime() > 6 * 3600000);
  if (nivel !== "ok" && (piorou || repetir)) {
    const s = out.saldo as number | undefined;
    const texto = nivel === "sem_credito"
      ? "*Portal · IA parada*\n\nA Anthropic recusou os pedidos por falta de crédito. Resumos, chat de ajuda, contratos e pesquisas com IA estão parados.\n\nCompre créditos no console da Anthropic (Billing) e registre a recarga em Saúde do sistema."
      : `*Portal · Crédito da IA*\n\nSaldo estimado: *${usd(s ?? 0)}*${out.dias_restantes != null ? ` (dura cerca de ${out.dias_restantes} dia(s) no ritmo atual)` : ""}.\n\nCompre créditos ou ligue a recarga automática no console da Anthropic (Billing) e registre a recarga em Saúde do sistema.`;
    await db.rpc("ia_avisar_socios", { p_texto: texto });
    await db.from("portal_config").upsert({ chave: "ia_saldo_aviso", valor: JSON.stringify({ nivel, em: new Date().toISOString() }), atualizado_em: new Date().toISOString() });
  } else if (nivel !== ant.nivel && (ORDEM[nivel] ?? 0) < (ORDEM[ant.nivel || "ok"] ?? 0)) {
    await db.from("portal_config").upsert({ chave: "ia_saldo_aviso", valor: JSON.stringify({ nivel, em: ant.em || null }), atualizado_em: new Date().toISOString() });
  }
}

// Gasto real da IA, direto da fonte (relatório de custos da Anthropic; chave de administrador ANTHROPIC_ADMIN_KEY).
// O valor chega em centavos de dólar; a Anthropic leva uns 5 minutos para registrar cada uso.
async function custoAnthropic(): Promise<Record<string, unknown>> {
  const chave = Deno.env.get("ANTHROPIC_ADMIN_KEY");
  if (!chave) return { configurado: false };
  const agora = new Date();
  const dia = (d: Date) => `${d.toISOString().slice(0, 10)}T00:00:00Z`;
  const inicioMes = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1));
  const fim = new Date(agora.getTime() + 86400000);
  let total = 0, hoje = 0, pagina: string | null = null;
  const hojeIso = agora.toISOString().slice(0, 10);
  for (let i = 0; i < 5; i++) {
    const u = new URL("https://api.anthropic.com/v1/organizations/cost_report");
    u.searchParams.set("starting_at", dia(inicioMes)); u.searchParams.set("ending_at", dia(fim)); u.searchParams.set("limit", "31");
    if (pagina) u.searchParams.set("page", pagina);
    const r = await fetch(u, { headers: { "x-api-key": chave, "anthropic-version": "2023-06-01" } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { configurado: true, erro: `Anthropic respondeu ${r.status}: ${(j?.error?.message || "").slice(0, 160)}` };
    for (const b of j.data || []) {
      const soma = (b.results || []).reduce((t: number, x: { amount?: string }) => t + (Number(x.amount) || 0), 0) / 100;
      total += soma;
      if (String(b.starting_at || "").slice(0, 10) === hojeIso) hoje += soma;
    }
    if (!j.has_more || !j.next_page) break;
    pagina = j.next_page;
  }
  return { configurado: true, mes_usd: Math.round(total * 100) / 100, hoje_usd: Math.round(hoje * 100) / 100, consultado_em: agora.toISOString() };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp(405, { erro: "método não permitido" });
  const interno = req.headers.get("x-portal-interno");
  if (interno) {
    const { data: ok } = await db.rpc("token_interno_valido", { p_token: interno });
    if (ok !== true) return resp(401, { erro: "código interno inválido" });
  } else {
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = jwt ? await db.auth.getUser(jwt) : { data: null };
    if (!u?.user) return resp(401, { erro: "não autenticado" });
    const { data: m } = await db.from("membros").select("is_admin, ativo").eq("auth_user_id", u.user.id).maybeSingle();
    if (!m?.ativo || !m.is_admin) return resp(403, { erro: "somente administradores" });
  }
  let corpo: Record<string, unknown> = {};
  try { corpo = await req.json(); } catch { /* vazio */ }
  // Painel aberto: busca o gasto real da IA na hora, sem rodar a verificação inteira.
  if (corpo.acao === "custos") return resp(200, await custoAnthropic().catch((e) => ({ configurado: true, erro: String(e).slice(0, 200) })));
  // Registrar saldo do console ou recarga (só administradores com login; o código interno não registra).
  if (corpo.acao === "ia_registrar") {
    if (interno) return resp(403, { erro: "só pela tela" });
    const tipo = corpo.tipo === "recarga" ? "recarga" : corpo.tipo === "saldo" ? "saldo" : null;
    const valor = Math.round(Number(corpo.valor) * 100) / 100;
    if (!tipo || !(valor >= 0) || valor > 100000) return resp(400, { erro: "Informe o tipo e um valor válido." });
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(jwt);
    const { data: eu } = await db.from("membros").select("id").eq("auth_user_id", u?.user?.id || "").maybeSingle();
    const { error } = await db.from("ia_creditos").insert({ tipo, valor_usd: valor, gasto_dia_no_momento: await gastoHojeAgora(), registrado_por: eu?.id || null, obs: String(corpo.obs || "").slice(0, 200) || null });
    if (error) return resp(500, { erro: "Não foi possível registrar." });
  }
  try {
    const { alertas, resultado } = await verificar();
    const { error } = await db.rpc("vigia_registrar", { p_alertas: alertas, p_resultado: resultado });
    if (error) return resp(500, { erro: error.message });
    return resp(200, { ok: true, alertas: alertas.length });
  } catch (e) {
    console.error("vigia", e);
    return resp(500, { erro: e instanceof Error ? e.message : String(e) });
  }
});

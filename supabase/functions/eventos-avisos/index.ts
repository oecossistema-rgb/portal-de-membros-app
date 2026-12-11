// Função "eventos-avisos": mensagens de WhatsApp (Z-API) dos eventos com vagas limitadas.
// Chamada só pelo banco (cabeçalho x-portal-interno):
//   { tipo: "confirmado" | "promovido", evento_id, user_id }  -> na hora em que a vaga é garantida
//   { varredura: true }  -> a cada 5 min: "as vagas abriram" (para quem pediu aviso) e lembrete na véspera (para os confirmados)
// Credenciais da Z-API: ZAPI_INSTANCE_ID, ZAPI_TOKEN, ZAPI_CLIENT_TOKEN (as mesmas da aprovação de acesso).
// 09/12/2026: cada mensagem do fluxo só sai depois de aprovada na aba Programadas (evento_msgs.aprovada_em).
// 09/12/2026: fluxo do Trello (WhatsApp › Programadas). Quando portal_config.mensagens_programadas.envio = true,
// as mensagens seguem os modelos de evento_msg_modelos (com o ajuste de cada evento em evento_msgs) e as antigas
// "vaga garantida", "é amanhã", "vagas abriram" e "abriu uma vaga" (fila) deixam de sair pelo motor antigo: tudo sai pelo fluxo, aprovado.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const PORTAL = "portal.oecossistemabusiness.com";

type Reg = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Evento = { id: string; titulo: string; quando: string; dia_semana: string | null; local: string | null; vagas: number | null; data_inicio: string; hora_inicio?: string | null; hora_fim?: string | null };

export function telefoneZapi(bruto: string): string {
  const d = (bruto || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) return d;
  return d.length === 10 || d.length === 11 ? `55${d}` : d;
}

const primeiro = (nome: string | null) => (nome || "").trim().split(/\s+/)[0] || "";
const hh = (t: string) => { const [h, m] = t.slice(0, 5).split(":"); return `${Number(h)}h${m && m !== "00" ? m : ""}`; };
const horario = (e: Evento) => (e.hora_inicio ? (e.hora_fim ? `${hh(e.hora_inicio)} às ${hh(e.hora_fim)}` : hh(e.hora_inicio)) : "");
const quando = (e: Evento) => [e.quando, e.dia_semana, horario(e)].filter(Boolean).join(" · ");

export function mensagem(tipo: string, e: Evento, nome: string | null): string {
  const oi = primeiro(nome) ? `${primeiro(nome)}, ` : "";
  const linhaEvento = `*${e.titulo}*\n${quando(e)}${e.local ? `\n${e.local}` : ""}`;
  switch (tipo) {
    case "confirmado":
      return `*Vaga garantida.*\n\n${linhaEvento}\n\n${oi}sua presença está confirmada. Se não puder ir, cancele no portal até a véspera para liberar a vaga para quem está na fila.\n${PORTAL}`;
    case "promovido":
      return `*Abriu uma vaga e ela é sua.*\n\n${linhaEvento}\n\n${oi}você estava na fila de espera e sua presença agora está confirmada. Se não puder ir, cancele no portal até a véspera.\n${PORTAL}`;
    case "abertura":
      return `*As vagas abriram.*\n\n${linhaEvento}\n\n${oi}${e.vagas ? `são só ${e.vagas} vagas` : "as vagas são limitadas"}. Garanta a sua no portal:\n${PORTAL}`;
    case "lembrete":
      return `*É amanhã.*\n\n${linhaEvento}\n\n${oi}sua presença está confirmada. Até lá.`;
    default:
      return "";
  }
}

type Midia = { url: string; nome: string; tipo: string };
// Com mídia: imagem e vídeo vão com o texto como legenda; outro arquivo (PDF etc.) vai como documento e o texto logo depois.
async function enviarTexto(telefone: string, texto: string, midia?: Midia | null): Promise<{ ok: boolean; erro?: string }> {
  const inst = Deno.env.get("ZAPI_INSTANCE_ID"), tok = Deno.env.get("ZAPI_TOKEN"), cli = Deno.env.get("ZAPI_CLIENT_TOKEN");
  if (!inst || !tok || !cli) return { ok: false, erro: "credenciais da Z-API não configuradas" };
  const grupo = /-group$|@g\.us$/.test(telefone.trim()); // id de grupo do WhatsApp vai como está
  const phone = grupo ? telefone.trim() : telefoneZapi(telefone);
  if (!grupo && phone.length < 12) return { ok: false, erro: "sem WhatsApp no cadastro" };
  try {
    const base = `https://api.z-api.io/instances/${inst}/token/${tok}`;
    const post = (rota: string, corpo: unknown) => fetch(`${base}/${rota}`, { method: "POST", headers: { "Content-Type": "application/json", "Client-Token": cli }, body: JSON.stringify(corpo) });
    let r: Response;
    if (midia?.tipo.startsWith("image/")) r = await post("send-image", { phone, image: midia.url, caption: texto });
    else if (midia?.tipo.startsWith("video/")) r = await post("send-video", { phone, video: midia.url, caption: texto });
    else if (midia) {
      const ext = (midia.nome.split(".").pop() || "pdf").toLowerCase();
      const d = await post(`send-document/${ext}`, { phone, document: midia.url, fileName: midia.nome });
      if (!d.ok) return { ok: false, erro: `z-api documento ${d.status}` };
      r = await post("send-text", { phone, message: texto });
    } else r = await post("send-text", { phone, message: texto });
    return r.ok ? { ok: true } : { ok: false, erro: `z-api ${r.status}` };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
}

async function avisar(tipo: string, e: Evento, userId: string) {
  const { data: m } = await db.from("membros").select("nome, telefone_whatsapp").eq("auth_user_id", userId).eq("ativo", true).maybeSingle();
  if (!m?.telefone_whatsapp) return { user_id: userId, ok: false, erro: "sem WhatsApp no cadastro" };
  const r = await enviarTexto(m.telefone_whatsapp, mensagem(tipo, e, m.nome));
  if (!r.ok) console.error("aviso", tipo, e.id, r.erro);
  return { user_id: userId, ...r };
}

const CAMPOS = "id, trilha, titulo, quando, dia_semana, local, vagas, data_inicio, hora_inicio, hora_fim, vagas_abrem_em, inscricoes_abertas, midias, fluxo_no_ar_em";

// ---------- Fluxo programado (Trello) ----------
type Modelo = { trilha: string; chave: string; ordem: number; gatilho: string; dias: number | null; hora: string | null; publico: string; texto: string; ativo: boolean };
const LINK = "portal.oecossistemabusiness.com/#agenda";
async function cfgProgramadas(): Promise<{ envio: boolean; ligado_em?: string }> {
  const { data } = await db.from("portal_config").select("valor").eq("chave", "mensagens_programadas").maybeSingle();
  try { const v = typeof data?.valor === "string" ? JSON.parse(data.valor) : data?.valor; return { envio: !!v?.envio, ligado_em: v?.ligado_em }; } catch { return { envio: false }; }
}
function preencher(t: string, e: Evento, nome: string | null) {
  return t.replaceAll("{nome}", primeiro(nome) || "").replaceAll("{titulo}", e.titulo).replaceAll("{data}", e.quando || "")
    .replaceAll("{dia_semana}", e.dia_semana || "").replaceAll("{horario}", horario(e)).replaceAll("{local}", e.local || "")
    .replaceAll("{vagas}", e.vagas ? String(e.vagas) : "").replaceAll("{link}", LINK);
}
async function modelosDo(e: Evento): Promise<(Modelo & { textoFinal: string; midia: Midia | null; aprovada: boolean; grupoId: string | null; individual?: string })[]> {
  // Mensagens do padrão do tipo de evento + as criadas só para este evento (10/12/2026).
  const { data: ms } = await db.from("evento_msg_modelos").select("*").eq("trilha", (e as Reg).trilha).eq("ativo", true)
    .or(`evento_id.is.null,evento_id.eq."${String(e.id).replace(/"/g, "")}"`).order("ordem");
  const { data: aj } = await db.from("evento_msgs").select("chave, texto, ativo, midia_url, midia_nome, midia_tipo, sem_midia, aprovada_em, publico, grupo_id, individual").eq("evento_id", e.id);
  const a = Object.fromEntries((aj || []).map((x: Reg) => [x.chave, x]));
  const arte = (((e as Reg).midias || []) as Midia[]).find((x) => (x.tipo || "").startsWith("image/")) || null;
  return ((ms || []) as Modelo[]).filter((m) => a[m.chave]?.ativo !== false).map((m) => {
    const x = a[m.chave];
    const midia = x?.sem_midia ? null : x?.midia_url ? { url: x.midia_url, nome: x.midia_nome || "arquivo", tipo: x.midia_tipo || "" } : (m as Reg).usa_arte ? arte : null;
    // Para onde vai: o ajuste do evento (outro grupo ou os inscritos) ou o que o fluxo diz.
    return { ...m, publico: x?.publico || m.publico, grupoId: x?.grupo_id || null, individual: x?.individual || "inscritos", textoFinal: x?.texto || m.texto, midia, aprovada: !!x?.aprovada_em };
  });
}
// Registro de cada envio (evita mandar duas vezes a mesma mensagem para a mesma pessoa/grupo).
const jaEnviado = (evento: string, chave: string, destino: string) => jaEnviadoReg(evento, chave, destino);
async function jaEnviadoReg(evento: string, chave: string, destino: string) {
  const { data } = await db.from("evento_msg_envios").select("evento_id").eq("evento_id", evento).eq("chave", chave).eq("destino", destino).maybeSingle();
  return !!data;
}
async function registrar(evento: string, chave: string, destino: string, r: { ok: boolean; erro?: string }) {
  await db.from("evento_msg_envios").insert({ evento_id: evento, chave, destino, ok: r.ok, erro: r.erro || null });
}
async function grupoMembros(): Promise<string | null> {
  const { data } = await db.from("portal_config").select("valor").eq("chave", "grupo_membros_whatsapp").maybeSingle();
  return data?.valor ? String(data.valor).trim() : null;
}
async function enviarProgramada(e: Evento, m: Modelo & { textoFinal: string; midia: Midia | null; aprovada: boolean; grupoId: string | null; individual?: string }, forcar = false) {
  const out: unknown[] = [];
  // forcar (botão "Enviar agora / Reenviar" da equipe, 10/12/2026): manda de novo mesmo que já tenha saído ou sido pulada.
  const jaEnviado = (ev: string, ch: string, de: string) => (forcar ? Promise.resolve(false) : jaEnviadoReg(ev, ch, de));
  // "ambos": sai no grupo e também no privado de cada inscrito.
  if (m.publico === "ambos") {
    out.push(...(await enviarProgramada(e, { ...m, publico: "grupo" }, forcar)));
    out.push(...(await enviarProgramada(e, { ...m, publico: "inscritos" }, forcar)));
    return out;
  }
  if (m.publico === "grupo") {
    if (await jaEnviado(e.id, m.chave, "grupo")) return out;
    const g = m.grupoId || await grupoMembros();
    const r = g ? await enviarTexto(g, preencher(m.textoFinal, e, null), m.midia) : { ok: false, erro: "grupo de membros não configurado" };
    await registrar(e.id, m.chave, "grupo", r); out.push({ evento: e.id, chave: m.chave, grupo: true, ...r });
    await db.from("evento_msgs").upsert({ evento_id: e.id, chave: m.chave, status: r.ok ? "enviada" : "falhou", enviado_em: new Date().toISOString(), enviados: r.ok ? 1 : 0, erro: r.erro || null }, { onConflict: "evento_id,chave" });
    return out;
  }
  // Individual para TODOS os membros: entra na fila de disparos (um por vez, com intervalo de segurança), não sai de uma vez.
  if (m.individual === "todos") {
    if (await jaEnviado(e.id, m.chave, "todos")) return out;
    const { data: mbs } = await db.from("membros").select("id, telefone_whatsapp, whatsapp_sem_disparo").eq("ativo", true).eq("equipe", false);
    const vistos = new Set<string>();
    const alvo = ((mbs || []) as Reg[]).filter((x) => {
      const f = telefoneZapi(x.telefone_whatsapp || "");
      if (x.whatsapp_sem_disparo || f.length < 12 || vistos.has(f.slice(-8))) return false;
      vistos.add(f.slice(-8)); return true;
    });
    const md = m.midia ? { midia_url: m.midia.url, midia_nome: m.midia.nome, midia_tipo: m.midia.tipo.startsWith("image/") ? "imagem" : "documento" } : {};
    const { data: d, error } = await db.from("wa_disparos").insert({ titulo: `${e.titulo} · ${m.titulo}`.slice(0, 120), texto: preencher(m.textoFinal, e, "{primeiro_nome}"),
      ...md, publico: { tipo: "todos" }, status: "enviando", proximo_envio_em: new Date().toISOString() }).select("id").single();
    const r = error || !d ? { ok: false, erro: error?.message || "não foi possível criar o disparo" } : { ok: true };
    if (d && alvo.length) await db.from("wa_envios").insert(alvo.map((x) => ({ disparo_id: d.id, membro_id: x.id, telefone: telefoneZapi(x.telefone_whatsapp) })));
    await registrar(e.id, m.chave, "todos", r); out.push({ evento: e.id, chave: m.chave, todos: alvo.length, ...r });
    await db.from("evento_msgs").upsert({ evento_id: e.id, chave: m.chave, status: r.ok ? "enviada" : "falhou", enviado_em: new Date().toISOString(), enviados: r.ok ? alvo.length : 0, erro: r.erro || null }, { onConflict: "evento_id,chave" });
    return out;
  }
  const { data: conf } = await db.from("presencas").select("user_id").eq("evento_id", e.id);
  let n = 0;
  for (const p of conf || []) {
    if (await jaEnviado(e.id, m.chave, p.user_id)) continue;
    const { data: mb } = await db.from("membros").select("nome, telefone_whatsapp").eq("auth_user_id", p.user_id).eq("ativo", true).maybeSingle();
    const r = mb?.telefone_whatsapp ? await enviarTexto(mb.telefone_whatsapp, preencher(m.textoFinal, e, mb.nome), m.midia) : { ok: false, erro: "sem WhatsApp no cadastro" };
    await registrar(e.id, m.chave, p.user_id, r); if (r.ok) n++;
    out.push({ evento: e.id, chave: m.chave, ...r });
  }
  if ((conf || []).length) await db.from("evento_msgs").upsert({ evento_id: e.id, chave: m.chave, status: "enviada", enviado_em: new Date().toISOString(), enviados: n }, { onConflict: "evento_id,chave" });
  return out;
}
// Momento em que cada mensagem com data deve sair (null = depende de outra coisa).
function momento(m: Modelo, e: Evento): Date | null {
  const hora = (m.hora || "09:00").slice(0, 5);
  if (m.gatilho === "dias_antes") return new Date(new Date(`${e.data_inicio}T${hora}:00-03:00`).getTime() - (m.dias || 0) * 864e5);
  const abre = (e as Reg).vagas_abrem_em ? new Date((e as Reg).vagas_abrem_em) : null;
  if (m.gatilho === "abertura") return abre;
  if (m.gatilho === "antes_abertura") return abre ? new Date(abre.getTime() - (m.dias || 1) * 864e5) : null;
  return null;
}
// Evento ativado tarde (ou envio ligado no meio do caminho): a regra do atraso.
// - Cada mensagem com data só vale até a próxima fase: o anúncio até a abertura; a abertura enquanto houver vaga e
//   inscrição aberta; o lembrete de 7 dias até o de véspera; a véspera até o evento começar.
// - Se várias já passaram da hora, sai só a mais recente que ainda vale; as anteriores ficam como "pulada".
// - Nada sai depois que o evento começou.
async function pular(e: Evento, m: Modelo, motivo: string) {
  if (await jaEnviado(e.id, m.chave, "pulada")) return;
  await registrar(e.id, m.chave, "pulada", { ok: false, erro: motivo });
  await db.from("evento_msgs").upsert({ evento_id: e.id, chave: m.chave, status: "pulada", erro: motivo }, { onConflict: "evento_id,chave" });
}
async function varreduraProgramada(_ligadoEm?: string) {
  const feitos: unknown[] = [];
  const agora = new Date();
  const { data: evs } = await db.from("eventos").select(CAMPOS).eq("ativo", true).gte("data_inicio", hojeBahia());
  for (const e of (evs || []) as Evento[]) {
    const inicio = new Date(`${e.data_inicio}T${((e.hora_inicio as string | null) || "08:00").slice(0, 5)}:00-03:00`);
    if (agora >= inicio) continue;
    // Só eventos com o fluxo no ar (todas as mensagens revistas e aprovadas pela equipe, 10/12/2026); e só as aprovadas.
    if (!(e as Reg).fluxo_no_ar_em) continue;
    const ms = (await modelosDo(e)).filter((m) => m.aprovada);
    const { count: conf } = await db.from("presencas").select("id", { count: "exact", head: true }).eq("evento_id", e.id);
    const v = (e as Reg).vagas as number | null;
    const lotado = !!v && (conf || 0) >= v;
    const abertas = (e as Reg).inscricoes_abertas !== false && !lotado;
    // Mensagens com data que já passaram da hora, da mais antiga para a mais recente.
    const vencidas = ms.filter((m) => ["antes_abertura", "abertura", "dias_antes"].includes(m.gatilho))
      .map((m) => ({ m, t: momento(m, e) })).filter((x) => x.t && x.t <= agora).sort((a, b) => a.t!.getTime() - b.t!.getTime());
    const ultimaLembrete = [...vencidas].reverse().find((x) => x.m.gatilho === "dias_antes");
    const aberturaVencida = vencidas.some((x) => x.m.gatilho === "abertura");
    for (const { m } of vencidas) {
      if (m.publico === "grupo" ? await jaEnviado(e.id, m.chave, "grupo") : false) continue;
      if (await jaEnviado(e.id, m.chave, "pulada")) continue;
      if (m.gatilho === "antes_abertura" && aberturaVencida) { await pular(e, m, "as vagas já abriram"); continue; }
      if (m.gatilho === "abertura" && !abertas) { await pular(e, m, lotado ? "as vagas já acabaram" : "inscrições fechadas"); continue; }
      if (m.gatilho === "dias_antes" && ultimaLembrete && ultimaLembrete.m.chave !== m.chave) {
        const { count: feita } = await db.from("evento_msg_envios").select("chave", { count: "exact", head: true }).eq("evento_id", e.id).eq("chave", m.chave);
        if (!feita) await pular(e, m, "já passou; vale o lembrete mais próximo do evento");
        continue;
      }
      feitos.push(...(await enviarProgramada(e, m)));
    }
    for (const m of ms) {
      if (m.gatilho === "ultimas_vagas" && !!v && (conf || 0) >= v - 2 && !lotado && abertas) feitos.push(...(await enviarProgramada(e, m)));
      if (m.gatilho === "encerradas" && lotado) feitos.push(...(await enviarProgramada(e, m)));
    }
  }
  return feitos;
}
// Confirmação (ao confirmar) e vaga liberada da fila (ao ser promovido): com o fluxo ligado, só saem se aprovadas
// na aba Programadas (decisão do Rodrigo em 09/12/2026: tudo depende de aprovação).
async function confirmacaoProgramada(e: Evento, userId: string, gatilho = "ao_confirmar") {
  if (!(e as Reg).fluxo_no_ar_em) return { ok: true, fluxo_fora_do_ar: true };
  const m = (await modelosDo(e)).find((x) => x.gatilho === gatilho);
  if (!m || !m.aprovada) return { ok: true, sem_aprovacao: true };
  if (await jaEnviado(e.id, m.chave, userId)) return { ok: true, ja_enviada: true };
  const { data: mb } = await db.from("membros").select("nome, telefone_whatsapp").eq("auth_user_id", userId).eq("ativo", true).maybeSingle();
  const r = mb?.telefone_whatsapp ? await enviarTexto(mb.telefone_whatsapp, preencher(m.textoFinal, e, mb.nome), m.midia) : { ok: false, erro: "sem WhatsApp no cadastro" };
  await registrar(e.id, m.chave, userId, r);
  return r;
}
const hojeBahia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia" }).format(new Date());
const horaBahia = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bahia", hour: "2-digit", hour12: false }).format(new Date()));
const amanha = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

async function varredura() {
  const feitos: unknown[] = [];
  const agora = new Date().toISOString();
  const hoje = hojeBahia();

  // 1) Vagas abriram: avisa quem pediu "me avise quando abrir".
  const { data: abertos } = await db.from("eventos").select(CAMPOS).eq("ativo", true).eq("inscricoes_abertas", true)
    .not("vagas_abrem_em", "is", null).lte("vagas_abrem_em", agora).is("abertura_avisada_em", null).gte("data_inicio", hoje);
  for (const e of (abertos || []) as Evento[]) {
    await db.from("eventos").update({ abertura_avisada_em: agora }).eq("id", e.id);
    const { data: lista } = await db.from("eventos_lista").select("id, user_id").eq("evento_id", e.id).eq("tipo", "aviso").is("avisado_em", null);
    for (const l of lista || []) {
      feitos.push({ tipo: "abertura", evento: e.id, ...(await avisar("abertura", e, l.user_id)) });
      await db.from("eventos_lista").update({ avisado_em: new Date().toISOString() }).eq("id", l.id);
    }
  }

  // 2) Lembrete na véspera (a partir das 9h): todos os confirmados de eventos com vagas limitadas.
  if (horaBahia() >= 9) {
    const { data: vespera } = await db.from("eventos").select(CAMPOS).eq("ativo", true).not("vagas", "is", null)
      .eq("data_inicio", amanha(hoje)).is("lembrete_enviado_em", null);
    for (const e of (vespera || []) as Evento[]) {
      await db.from("eventos").update({ lembrete_enviado_em: agora }).eq("id", e.id);
      const { data: conf } = await db.from("presencas").select("user_id").eq("evento_id", e.id);
      for (const p of conf || []) feitos.push({ tipo: "lembrete", evento: e.id, ...(await avisar("lembrete", e, p.user_id)) });
    }
  }
  return feitos;
}

// Administrador logado (botão "Enviar agora / Reenviar" na aba Programadas).
async function souAdmin(req: Request): Promise<Reg | null> {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data: u } = await db.auth.getUser(jwt);
  if (!u?.user) return null;
  const { data: m } = await db.from("membros").select("id, nome, is_admin, ativo").eq("auth_user_id", u.user.id).maybeSingle();
  return m?.ativo && m.is_admin ? m : null;
}
async function enviarAgora(eventoId: string, chave: string, quem: Reg) {
  const { data: e } = await db.from("eventos").select(CAMPOS).eq("id", eventoId).maybeSingle();
  if (!e) return { ok: false, erro: "evento não encontrado" };
  const m = (await modelosDo(e as Evento)).find((x) => x.chave === chave);
  if (!m) return { ok: false, erro: "mensagem não encontrada ou desligada neste evento" };
  // O clique da equipe vale como aprovação desta mensagem.
  await db.from("evento_msgs").upsert({ evento_id: eventoId, chave, aprovada_em: new Date().toISOString(), aprovada_por: String(quem.nome || "equipe"), ativo: true }, { onConflict: "evento_id,chave" });
  const r = await enviarProgramada(e as Evento, { ...m, aprovada: true }, true) as Reg[];
  return { ok: r.length > 0 && r.every((x) => x.ok), resultado: r };
}

// Mensagens que a equipe programou para uma data e hora (botão "Programar", 11/12/2026): saem uma vez, na hora marcada.
async function enviarReprogramadas() {
  const agora = new Date();
  const { data } = await db.from("evento_msgs").select("evento_id, chave, reprogramado_por, reprogramado_para")
    .lte("reprogramado_para", agora.toISOString()).gte("reprogramado_para", new Date(agora.getTime() - 24 * 3600e3).toISOString());
  const out: unknown[] = [];
  for (const r of (data || []) as Reg[]) {
    // Limpa antes de enviar: se algo falhar no meio, a mensagem não sai duas vezes.
    const { data: lim } = await db.from("evento_msgs").update({ reprogramado_para: null }).eq("evento_id", r.evento_id).eq("chave", r.chave).eq("reprogramado_para", r.reprogramado_para).select("chave");
    if (!lim?.length) continue;
    out.push({ evento: r.evento_id, chave: r.chave, ...(await enviarAgora(String(r.evento_id), String(r.chave), { nome: r.reprogramado_por || "equipe" })) });
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp(405, { erro: "método não permitido" });
  const interno = req.headers.get("x-portal-interno");
  if (!interno) {
    const admin = await souAdmin(req);
    if (!admin) return resp(401, { erro: "somente administradores" });
    let b: { acao?: string; evento_id?: string; chave?: string } = {};
    try { b = await req.json(); } catch { /* vazio */ }
    if (b.acao === "enviar_agora" && b.evento_id && b.chave) return resp(200, await enviarAgora(b.evento_id, b.chave, admin));
    return resp(400, { erro: "pedido inválido" });
  }
  const { data: valido } = await db.rpc("token_interno_valido", { p_token: interno });
  if (valido !== true) return resp(401, { erro: "código interno inválido" });
  let c: { tipo?: string; evento_id?: string; user_id?: string; varredura?: boolean; previa?: boolean } = {};
  try { c = await req.json(); } catch { /* vazio */ }
  if (c.previa) {
    // Só mostra os textos (não envia nada): para conferir as mensagens.
    const e: Evento = { id: "x", titulo: "Growth Session", quando: "16 de Dezembro de 2026", dia_semana: "Quarta-feira", local: null, vagas: 5, data_inicio: "2026-12-16", hora_inicio: "19:00", hora_fim: "22:00" };
    return resp(200, Object.fromEntries(["confirmado", "promovido", "abertura", "lembrete"].map((t) => [t, mensagem(t, e, "Rodrigo Aureliano")])));
  }
  const prog = await cfgProgramadas();
  if (c.varredura) {
    const reprogramadas = await enviarReprogramadas();
    return resp(200, { reprogramadas, feitos: prog.envio ? await varreduraProgramada(prog.ligado_em) : await varredura() });
  }
  if ((c.tipo === "confirmado" || c.tipo === "promovido") && c.evento_id && c.user_id) {
    const { data: e } = await db.from("eventos").select(CAMPOS).eq("id", c.evento_id).maybeSingle();
    if (!e) return resp(404, { erro: "evento não encontrado" });
    // Com o fluxo do Trello ligado, confirmação e vaga liberada (fila) usam o texto do fluxo e só saem aprovadas.
    if (prog.envio) return resp(200, await confirmacaoProgramada(e as Evento, c.user_id, c.tipo === "promovido" ? "ao_promover" : "ao_confirmar"));
    return resp(200, await avisar(c.tipo, e as Evento, c.user_id));
  }
  return resp(400, { erro: "pedido inválido" });
});

// Função "zoom-resumo" (29/11/2026): o resumo do Zoom (AI Companion) vira reunião no portal. Nada é gravado.
//   Zoom (webhook do app "Portal Ecossistema - Resumos"): meeting.summary_completed
//     -> busca o resumo e os participantes, reconhece o membro e o mentor, a IA organiza em
//        assuntos / decisões / compromissos / próximos passos, e grava em reunioes + compromissos.
//   Equipe logada (pode editar reuniões): { organizar: "texto do resumo" } -> devolve o resumo organizado (não grava).
//   Banco (x-portal-interno): { meeting_uuid } -> reprocessa uma reunião.
// Segredos no cofre do banco (zoom_account_id, zoom_client_id, zoom_client_secret, zoom_webhook_token) e ANTHROPIC_API_KEY.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const MODELO = Deno.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-5";
// deno-lint-ignore no-explicit-any
type Reg = Record<string, any>;

let cofre: Reg | null = null;
async function segredos(): Promise<Reg> {
  if (!cofre) { const { data } = await db.rpc("segredos_zoom"); cofre = (data || {}) as Reg; }
  return cofre!;
}
async function hmac(chave: string, texto: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(texto));
  return [...new Uint8Array(s)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function iguais(a: string, b: string) {
  const x = new TextEncoder().encode(a || ""), y = new TextEncoder().encode(b || "");
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0 && x.length > 0;
}
async function erro(msg: string, detalhe: string) {
  try { await db.from("portal_erros").insert({ origem: "zoom-resumo", mensagem: msg, detalhe: detalhe.slice(0, 500) }); } catch { /* */ }
}

// ---------- Zoom ----------
let tokenZoom = { valor: "", ate: 0 };
async function zoomToken(): Promise<string> {
  if (tokenZoom.valor && Date.now() < tokenZoom.ate) return tokenZoom.valor;
  const s = await segredos();
  const r = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(s.zoom_account_id || "")}`, {
    method: "POST", headers: { Authorization: "Basic " + btoa(`${s.zoom_client_id}:${s.zoom_client_secret}`) },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`zoom_token_${r.status}`);
  tokenZoom = { valor: j.access_token, ate: Date.now() + (Number(j.expires_in || 3600) - 120) * 1000 };
  return tokenZoom.valor;
}
const uuidZoom = (u: string) => (u.startsWith("/") || u.includes("//")) ? encodeURIComponent(encodeURIComponent(u)) : encodeURIComponent(u);
async function zoomGet(caminho: string): Promise<Reg | null> {
  const r = await fetch("https://api.zoom.us/v2" + caminho, { headers: { Authorization: `Bearer ${await zoomToken()}` } });
  if (r.status === 404 || (r.status === 400 && caminho.includes("meeting_summary"))) return null;
  if (!r.ok) throw new Error(`zoom_${r.status}:${caminho.split("?")[0].slice(0, 60)}`);
  return await r.json();
}

// ---------- quem é quem ----------
const norm = (t: string) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
function mesmoNome(a: string, b: string): boolean {
  const x = norm(a).split(" ").filter((p) => p.length > 1), y = norm(b).split(" ").filter((p) => p.length > 1);
  if (!x.length || !y.length) return false;
  if (x[0] !== y[0]) return false;            // primeiro nome igual
  if (x.length === 1 || y.length === 1) return false; // só o primeiro nome não basta
  return x.slice(1).some((p) => y.slice(1).includes(p)); // e um sobrenome em comum
}
async function reconhecer(participantes: Reg[], numeroSala = "") {
  const { data: membros } = await db.from("membros").select("id, nome, email, equipe, ativo").eq("ativo", true);
  const { data: mentores } = await db.from("mentores").select("membro_id, email_zoom, link_reuniao").eq("ativo", true);
  // Sala fixa do mentor: o número da reunião diz quem é o mentor, sem depender do nome na tela.
  const daSala = numeroSala ? (mentores || []).find((t) => String(t.link_reuniao || "").includes(`/j/${numeroSala}`)) : null;
  const idsMentor = new Set((mentores || []).map((m) => m.membro_id));
  const achar = (p: Reg) => (membros || []).find((m) =>
    (p.user_email && m.email && String(p.user_email).toLowerCase() === String(m.email).toLowerCase()) ||
    (p.user_email && (mentores || []).some((t) => t.membro_id === m.id && t.email_zoom && String(t.email_zoom).toLowerCase() === String(p.user_email).toLowerCase())) ||
    mesmoNome(p.name || p.user_name || "", m.nome));
  const vistos = new Map<string, Reg>();
  for (const p of participantes) { const m = achar(p); if (m) vistos.set(m.id, m); }
  const todos = [...vistos.values()];
  return {
    mentor: (daSala && (membros || []).find((m) => m.id === daSala.membro_id)) || todos.find((m) => idsMentor.has(m.id)) || null,
    membros: todos.filter((m) => !idsMentor.has(m.id) && !m.equipe),
  };
}

// ---------- IA ----------
const FERRAMENTA = {
  name: "reuniao_organizada",
  description: "Resumo da reunião de acompanhamento organizado para o portal.",
  input_schema: {
    type: "object",
    properties: {
      titulo: { type: "string", description: "Título curto (até 60 caracteres)." },
      assuntos: { type: "array", items: { type: "string" }, description: "Principais assuntos e desafios tratados (até 6, frases curtas)." },
      decisoes: { type: "array", items: { type: "string" }, description: "O que ficou decidido (até 6). O membro vê." },
      proximos_passos: { type: "array", items: { type: "string" }, description: "Próximos passos combinados (até 6). O membro vê." },
      compromissos: {
        type: "array",
        items: {
          type: "object",
          properties: {
            responsavel: { type: "string", enum: ["membro", "mentor", "equipe"] },
            texto: { type: "string" },
            prazo: { type: "string", description: "AAAA-MM-DD se o resumo disser um prazo; senão vazio." },
          },
          required: ["responsavel", "texto"],
        },
      },
      notas_internas: { type: "string", description: "Observações só para a equipe (percepções, riscos). Pode ficar vazio." },
    },
    required: ["titulo", "assuntos", "decisoes", "proximos_passos", "compromissos"],
  },
};
const SISTEMA = `Você organiza resumos de reuniões de acompanhamento entre um mentor e um membro do Ecossistema Master Business (comunidade de empresários).
Use só o que está no resumo; não invente. Português do Brasil, frases curtas e diretas.
Decisões, próximos passos e compromissos são vistos pelo membro: escreva de forma respeitosa e prática.
Valores de faturamento, problemas pessoais ou de saúde e opiniões sobre pessoas vão só em notas_internas, nunca nas listas que o membro vê.`;
async function organizar(texto: string, contexto = ""): Promise<Reg> {
  const chave = Deno.env.get("ANTHROPIC_API_KEY");
  if (!chave) throw new Error("ANTHROPIC_API_KEY não configurada");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODELO, max_tokens: 2000, system: SISTEMA, tools: [FERRAMENTA], tool_choice: { type: "auto" }, // o modelo atual não aceita ferramenta forçada
      messages: [{ role: "user", content: `Responda usando a ferramenta ${FERRAMENTA.name}.\n\n${contexto}Hoje é ${new Date().toISOString().slice(0, 10)}.\n\nResumo da reunião:\n${texto.slice(0, 20000)}` }],
    }),
  });
  if (!r.ok) throw new Error(`ia_${r.status}`);
  const j = await r.json();
  try {
    const u = j?.usage || {};
    await db.from("portal_uso_ia").insert({ funcao: "zoom-resumo", modelo: j?.model || MODELO, entrada: u.input_tokens || 0, saida: u.output_tokens || 0,
      cache_leitura: u.cache_read_input_tokens || 0, cache_escrita: u.cache_creation_input_tokens || 0 });
  } catch { /* */ }
  const t = (j.content || []).find((c: Reg) => c.type === "tool_use");
  if (!t) throw new Error("ia_sem_resposta");
  const o = t.input as Reg;
  const lista = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 8);
  return {
    titulo: String(o.titulo || "Reunião de acompanhamento").slice(0, 80),
    assuntos: lista(o.assuntos), decisoes: lista(o.decisoes), proximos_passos: lista(o.proximos_passos),
    compromissos: (Array.isArray(o.compromissos) ? o.compromissos : []).slice(0, 10).map((c: Reg) => ({
      responsavel: ["membro", "mentor", "equipe"].includes(c.responsavel) ? c.responsavel : "membro",
      texto: String(c.texto || "").trim().slice(0, 400),
      prazo: /^\d{4}-\d{2}-\d{2}$/.test(String(c.prazo || "")) ? c.prazo : null,
    })).filter((c: Reg) => c.texto.length >= 2),
    notas_internas: String(o.notas_internas || "").trim() || null,
  };
}

// ---------- reunião do Zoom -> portal ----------
function textoDoResumo(s: Reg): string {
  if (s.summary_content) return String(s.summary_content);
  const partes = [s.summary_overview, ...(s.summary_details || []).map((d: Reg) => `${d.label || ""}: ${d.summary || ""}`),
    (s.next_steps || []).length ? "Próximos passos: " + (s.next_steps || []).join("; ") : ""];
  return partes.filter(Boolean).join("\n");
}
async function processar(meetingUuid: string, topicoAviso = ""): Promise<Reg> {
  const { data: ja } = await db.from("reunioes").select("id").like("zoom_meeting_id", `${meetingUuid}%`).limit(1);
  if (ja?.length) return { ok: true, ja_existia: true };
  const resumo = await zoomGet(`/meetings/${uuidZoom(meetingUuid)}/meeting_summary`);
  if (!resumo) return { ok: false, motivo: "sem_resumo" };
  const texto = textoDoResumo(resumo);
  if (texto.length < 40) return { ok: false, motivo: "resumo_curto" };
  const part = await zoomGet(`/past_meetings/${uuidZoom(meetingUuid)}/participants?page_size=300`).catch(() => null);
  const { mentor, membros } = await reconhecer(part?.participants || [], String(resumo.meeting_id || ""));
  if (!membros.length) return { ok: true, ignorada: "sem_membro" };          // reunião só da equipe
  if (membros.length > 3) return { ok: true, ignorada: "reuniao_de_grupo" }; // encontro com muitos membros
  const quando = resumo.meeting_start_time || new Date().toISOString();
  const fim = resumo.meeting_end_time ? new Date(resumo.meeting_end_time).getTime() : 0;
  const duracao = fim ? Math.round((fim - new Date(quando).getTime()) / 60000) : null;
  const nomes = membros.map((m) => m.nome).join(", ");
  const org = await organizar(texto, `Membro(s): ${nomes}. Mentor: ${mentor?.nome || "não identificado"}. Tópico: ${resumo.meeting_topic || topicoAviso}.\n`);
  const criadas: string[] = [];
  for (const m of membros) {
    const { data: r, error } = await db.from("reunioes").insert({
      membro_id: m.id, mentor_id: mentor?.id || null, quando, duracao_min: duracao, status: "realizada", fonte: "zoom",
      zoom_meeting_id: membros.length > 1 ? `${meetingUuid}#${m.id.slice(0, 8)}` : meetingUuid,
      titulo: org.titulo, assuntos: org.assuntos, decisoes: org.decisoes, proximos_passos: org.proximos_passos,
      notas_internas: org.notas_internas, visivel_membro: true, // o texto completo do Zoom não é guardado: o portal usa o Zoom como fonte, não como arquivo
    }).select("id").single();
    if (error) { await erro("Reunião do Zoom não foi gravada", `${error.message}`); continue; }
    if (org.compromissos.length) {
      await db.from("compromissos").insert(org.compromissos.map((c: Reg) => ({ ...c, reuniao_id: r.id, membro_id: m.id })));
    }
    criadas.push(r.id);
  }
  if (!mentor) await erro("Reunião do Zoom sem mentor reconhecido", `${resumo.meeting_topic || ""} · ${nomes}. Ajuste o mentor na reunião.`);
  return { ok: true, criadas: criadas.length };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp(405, { erro: "método não permitido" });
  const bruto = await req.text();
  let c: Reg = {};
  try { c = JSON.parse(bruto); } catch { /* */ }
  try {
    // 1) Zoom
    const assinatura = req.headers.get("x-zm-signature");
    if (assinatura || c.event === "endpoint.url_validation") {
      const tokenWebhook = String((await segredos()).zoom_webhook_token || "");
      if (!tokenWebhook) return resp(503, { erro: "não configurado" });
      if (c.event === "endpoint.url_validation") {
        const plain = String(c.payload?.plainToken || "");
        return resp(200, { plainToken: plain, encryptedToken: await hmac(tokenWebhook, plain) });
      }
      const ts = req.headers.get("x-zm-request-timestamp") || "";
      if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return resp(401, { erro: "fora do prazo" });
      if (!iguais(assinatura || "", "v0=" + await hmac(tokenWebhook, `v0:${ts}:${bruto}`))) return resp(401, { erro: "assinatura inválida" });
      if (c.event === "meeting.summary_completed") {
        const o = c.payload?.object || {};
        const uuid = String(o.meeting_uuid || o.uuid || "");
        if (uuid) {
          // responde logo ao Zoom e processa em seguida
          // deno-lint-ignore no-explicit-any
          (globalThis as any).EdgeRuntime?.waitUntil(processar(uuid, o.meeting_topic || "").catch((e) => erro("Resumo do Zoom não processado", `${o.meeting_topic || uuid}: ${e?.message || e}`)));
        }
      }
      return resp(200, { ok: true });
    }
    // 2) Banco
    const interno = req.headers.get("x-portal-interno");
    if (interno) {
      const { data: ok } = await db.rpc("token_interno_valido", { p_token: interno });
      if (ok !== true) return resp(401, { erro: "código interno inválido" });
      if (c.meeting_uuid) return resp(200, await processar(String(c.meeting_uuid)));
      return resp(400, { erro: "pedido inválido" });
    }
    // 3) Equipe logada: organizar um resumo colado
    const auth = req.headers.get("authorization") || "";
    if (auth.startsWith("Bearer ") && c.organizar) {
      const u = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
      const { data: pode } = await u.rpc("posso_editar_reunioes");
      if (pode !== true) return resp(403, { erro: "Sem permissão." });
      const texto = String(c.organizar).trim();
      if (texto.length < 40) return resp(400, { erro: "Cole um resumo um pouco maior." });
      return resp(200, { ok: true, ...(await organizar(texto)) });
    }
    return resp(400, { erro: "pedido inválido" });
  } catch (e) {
    console.error("zoom-resumo", e);
    return resp(500, { erro: e instanceof Error ? e.message : String(e) });
  }
});

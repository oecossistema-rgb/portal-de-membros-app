// Função "zoom-resumo": quando o Zoom termina uma reunião, o portal registra só que ela aconteceu (sem resumo). Nada é gravado.
//   Zoom (webhook do app "Portal Ecossistema - Resumos"): meeting.summary_completed
//     -> busca o resumo e os participantes, reconhece o membro e o mentor, a IA organiza em
//        assuntos / decisões / compromissos / próximos passos, e grava em reunioes + compromissos.
//   Equipe logada (pode editar reuniões): { organizar: "texto do resumo" } -> devolve o resumo organizado (não grava).
//   Banco (x-portal-interno): { meeting_uuid } -> reprocessa uma reunião.
// Segredos no cofre do banco (zoom_account_id, zoom_client_id, zoom_client_secret, zoom_webhook_token).
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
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

// ---------- reunião do Zoom -> portal ----------
async function processar(meetingUuid: string, topicoAviso = ""): Promise<Reg> {
  const { data: ja } = await db.from("reunioes").select("id").like("zoom_meeting_id", `${meetingUuid}%`).limit(1);
  if (ja?.length) return { ok: true, ja_existia: true };
  const resumo = await zoomGet(`/meetings/${uuidZoom(meetingUuid)}/meeting_summary`);
  if (!resumo) return { ok: false, motivo: "sem_resumo" };
  const part = await zoomGet(`/past_meetings/${uuidZoom(meetingUuid)}/participants?page_size=300`).catch(() => null);
  const { mentor, membros } = await reconhecer(part?.participants || [], String(resumo.meeting_id || ""));
  if (!membros.length) return { ok: true, ignorada: "sem_membro" };          // reunião só da equipe
  if (membros.length > 3) return { ok: true, ignorada: "reuniao_de_grupo" }; // encontro com muitos membros
  const quando = resumo.meeting_start_time || new Date().toISOString();
  const fim = resumo.meeting_end_time ? new Date(resumo.meeting_end_time).getTime() : 0;
  const duracao = fim ? Math.round((fim - new Date(quando).getTime()) / 60000) : null;
  // 03/12/2026 (Rodrigo): o portal não guarda resumo, assuntos nem compromissos — isso fica no Zoom.
  // Aqui só fica registrado QUE a reunião aconteceu (membro, mentor, data e duração), para o termômetro e a carteira.
  const criadas: string[] = [];
  const ini = new Date(new Date(quando).getTime() - 3 * 3600e3).toISOString(), fimJ = new Date(new Date(quando).getTime() + 3 * 3600e3).toISOString();
  for (const m of membros) {
    const { data: marcada } = await db.from("reunioes").select("id").eq("membro_id", m.id).eq("status", "agendada").gte("quando", ini).lte("quando", fimJ).limit(1);
    const dados = { mentor_id: mentor?.id || null, quando, duracao_min: duracao, status: "realizada", fonte: "zoom",
      zoom_meeting_id: membros.length > 1 ? `${meetingUuid}#${m.id.slice(0, 8)}` : meetingUuid };
    const { data: r, error } = marcada?.length
      ? await db.from("reunioes").update(dados).eq("id", marcada[0].id).select("id").single()
      : await db.from("reunioes").insert({ ...dados, membro_id: m.id, titulo: "Reunião de acompanhamento", visivel_membro: true }).select("id").single();
    if (error) { await erro("Reunião do Zoom não foi registrada", `${error.message}`); continue; }
    criadas.push(r.id);
  }
  if (!mentor) await erro("Reunião do Zoom sem mentor reconhecido", `${resumo.meeting_topic || ""} · ${membros.map((m) => m.nome).join(", ")}. Ajuste o mentor na reunião.`);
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
    return resp(400, { erro: "pedido inválido" });
  } catch (e) {
    console.error("zoom-resumo", e);
    return resp(500, { erro: e instanceof Error ? e.message : String(e) });
  }
});

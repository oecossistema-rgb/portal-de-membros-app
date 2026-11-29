// Função "indicacoes-kommo" (29/11/2026): liga as Indicações do portal ao Kommo, usando a integração que já existe
// (worker acompanhamento-business, que tem o acesso ao Kommo). Nenhuma chave do Kommo fica no portal.
//   Banco (x-portal-interno): { indicacao: id }        -> cria o lead no Kommo (tag "Indicação") e guarda o número do lead
//                             { numero_ecossistema: 1 } -> lê na Z-API o WhatsApp do Ecossistema e guarda em portal_config
//   Worker (x-portal-segredo): { tipo: "kommo_leads", itens: [{ action, leadId }] } -> atualiza o status das indicações
// O segredo compartilhado com o worker fica no cofre do banco (acomp_portal); ZAPI_* já existentes.
import { createClient } from "jsr:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { "Content-Type": "application/json" } });
// deno-lint-ignore no-explicit-any
type Reg = Record<string, any>;
const ORDEM = ["indicado", "em_conversa", "visitou", "virou_membro"];

function iguais(a: string, b: string) {
  const x = new TextEncoder().encode(a || ""), y = new TextEncoder().encode(b || "");
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0 && x.length > 0;
}
const ACOMP_URL = "https://acompanhamento-business.oecossistema.workers.dev";
let segredoCache = "";
async function segredo(): Promise<string> {
  if (!segredoCache) { const { data } = await db.rpc("segredo_acomp"); segredoCache = String(data || ""); }
  return segredoCache;
}
async function worker(rota: string, corpo?: Reg): Promise<Reg> {
  const base = ACOMP_URL, seg = await segredo();
  if (!base || !seg) return { ok: false, error: "integracao_nao_configurada" };
  const r = await fetch(base + rota, { method: corpo ? "POST" : "GET", headers: { "Content-Type": "application/json", "x-portal-segredo": seg }, body: corpo ? JSON.stringify(corpo) : undefined });
  return await r.json().catch(() => ({ ok: false, error: `http_${r.status}` }));
}
async function erro(msg: string, detalhe: string) {
  try { await db.from("portal_erros").insert({ origem: "indicacoes-kommo", mensagem: msg, detalhe: detalhe.slice(0, 500) }); } catch { /* */ }
}

async function criarLead(id: string): Promise<Reg> {
  const { data: i } = await db.from("indicacoes").select("id, nome, whatsapp, empresa, motivo, exemplo, kommo_lead_id, membro_id").eq("id", id).maybeSingle();
  if (!i || i.exemplo) return { ignorado: true };
  if (i.kommo_lead_id) return { ok: true, ja_existia: true };
  const { data: m } = await db.from("membros").select("nome, telefone_whatsapp").eq("id", i.membro_id).maybeSingle();
  const r = await worker("/portal/indicacao", { nome: i.nome, whatsapp: i.whatsapp, empresa: i.empresa, motivo: i.motivo, indicado_por: m?.nome, indicado_por_whatsapp: m?.telefone_whatsapp });
  if (!r.ok || !r.lead_id) { await erro("Indicação não chegou ao Kommo", `${i.nome}: ${r.error || r.status || "sem resposta"}`); return { ok: false, error: r.error }; }
  await db.from("indicacoes").update({ kommo_lead_id: String(r.lead_id) }).eq("id", i.id);
  return { ok: true, lead_id: r.lead_id };
}

function statusDoKommo(l: Reg): string | null {
  if (Number(l.status_id) === 142) return "virou_membro";       // ganho
  if (Number(l.status_id) === 143) return "nao_avancou";        // perdido
  const e = String(l.status || "").trim();
  // Funil Master Business: as etapas de entrada (onde a indicação nasce) não mexem no status.
  if (!e || /incoming|recebid|prospec|conex|entrada|ativa/i.test(e)) return null;
  if (/n[aã]o renov|perdid|lost/i.test(e)) return "nao_avancou";
  if (/^membros?$|onboarding|renova|venda ganha|won/i.test(e)) return "virou_membro";
  if (/visit|evento|imers|business day|network|experience|presen|encontro|convidad/i.test(e)) return "visitou";
  return "em_conversa";   // call agendada, call realizada, negociação…
}
async function sincronizar(itens: Reg[]): Promise<Reg> {
  const ids = [...new Set((itens || []).map((x) => String(x.leadId || "")).filter(Boolean))];
  if (!ids.length) return { ok: true, nada: true };
  const { data: lista } = await db.from("indicacoes").select("id, status, kommo_lead_id").in("kommo_lead_id", ids);
  let mudou = 0;
  for (const i of lista || []) {
    const l = await worker(`/portal/lead/${i.kommo_lead_id}`);
    if (!l.ok) continue;
    const novo = statusDoKommo(l);
    if (!novo || novo === i.status) continue;
    // Só anda para frente (ou fecha como ganho/perdido); "virou membro" não volta.
    if (i.status === "virou_membro") continue;
    if (novo !== "nao_avancou" && ORDEM.indexOf(novo) < ORDEM.indexOf(i.status)) continue;
    await db.from("indicacoes").update({ status: novo }).eq("id", i.id);
    mudou++;
  }
  return { ok: true, mudou };
}

async function numeroEcossistema(): Promise<Reg> {
  const inst = Deno.env.get("ZAPI_INSTANCE_ID"), tok = Deno.env.get("ZAPI_TOKEN"), cli = Deno.env.get("ZAPI_CLIENT_TOKEN");
  const r = await fetch(`https://api.z-api.io/instances/${inst}/token/${tok}/device`, { headers: { "Client-Token": cli || "" } });
  const j = await r.json().catch(() => ({}));
  const fone = String(j?.phone || j?.id || "").replace(/\D/g, "");
  if (fone.length < 12) return { ok: false, status: r.status };
  await db.from("portal_config").upsert({ chave: "whatsapp_ecossistema", valor: fone, atualizado_em: new Date().toISOString() });
  return { ok: true, final: fone.slice(-4) };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return resp(405, { erro: "método não permitido" });
  let c: Reg = {};
  try { c = await req.json(); } catch { /* */ }
  try {
    const seg = req.headers.get("x-portal-segredo");
    if (seg) {
      if (!iguais(seg, await segredo())) return resp(401, { erro: "não autorizado" });
      if (c.tipo === "kommo_leads") return resp(200, await sincronizar(c.itens || []));
      return resp(400, { erro: "pedido inválido" });
    }
    const interno = req.headers.get("x-portal-interno");
    if (interno) {
      const { data: ok } = await db.rpc("token_interno_valido", { p_token: interno });
      if (ok !== true) return resp(401, { erro: "código interno inválido" });
      if (c.indicacao) return resp(200, await criarLead(String(c.indicacao)));
      if (c.numero_ecossistema) return resp(200, await numeroEcossistema());
    }
    return resp(400, { erro: "pedido inválido" });
  } catch (e) {
    console.error("indicacoes-kommo", e);
    return resp(500, { erro: e instanceof Error ? e.message : String(e) });
  }
});

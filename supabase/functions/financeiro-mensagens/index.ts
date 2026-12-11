// Função "financeiro-mensagens" (11/12/2026): envia pelo WhatsApp do portal (Z-API) as mensagens do financeiro
// (cobranças) que a equipe APROVOU em Financeiro › Mensagens. Nada sai sem aprovação.
// Chamada só pelo banco (cabeçalho x-portal-interno), a cada minuto, quando há mensagem aprovada esperando:
//   { fila: true } -> envia as próximas aprovadas, uma por vez, com intervalo aleatório entre envios
//                     (o mesmo da fila de disparos: portal_config.whatsapp_disparo).
// Quem decide o que pode sair é o banco (public.fin_msg_reservar): só entrega mensagem aprovada, reconfere a cobrança
// (pagou, encerrada, em "conferir", passou do dia combinado = cancela) e respeita o intervalo e o limite do dia.
// O resultado de cada envio volta para o banco (public.fin_msg_resultado), que registra e manda para o quadro de acontecimentos.
// Segredos: ZAPI_INSTANCE_ID, ZAPI_TOKEN, ZAPI_CLIENT_TOKEN (os mesmos das outras mensagens do portal).
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-portal-interno" };
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
// deno-lint-ignore no-explicit-any
type Reg = Record<string, any>;

export function telefoneZapi(bruto: string): string {
  const d = (bruto || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) return d;
  return d.length === 10 || d.length === 11 ? `55${d}` : d;
}
const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Só texto, para o número do membro (nunca grupo).
async function enviarTexto(telefone: string, texto: string): Promise<{ ok: boolean; id?: string; erro?: string }> {
  const inst = Deno.env.get("ZAPI_INSTANCE_ID"), tok = Deno.env.get("ZAPI_TOKEN"), cli = Deno.env.get("ZAPI_CLIENT_TOKEN");
  if (!inst || !tok || !cli) return { ok: false, erro: "credenciais da Z-API não configuradas" };
  const phone = telefoneZapi(telefone);
  if (phone.length < 12 || /-group$|@g\.us$/.test(telefone)) return { ok: false, erro: "sem WhatsApp no cadastro" };
  try {
    const r = await fetch(`https://api.z-api.io/instances/${inst}/token/${tok}/send-text`, {
      method: "POST", headers: { "Content-Type": "application/json", "Client-Token": cli }, body: JSON.stringify({ phone, message: texto }),
    });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, id: j.messageId || j.zaapId || j.id } : { ok: false, erro: `Z-API ${r.status}` };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : String(e) };
  }
}

async function fila(): Promise<Reg> {
  const inicio = Date.now();
  const { data: cfgRow } = await db.from("portal_config").select("valor").eq("chave", "whatsapp_disparo").maybeSingle();
  let cfg = { intervalo_min_seg: 20, intervalo_max_seg: 60 };
  try { cfg = { ...cfg, ...JSON.parse(cfgRow?.valor || "{}") }; } catch { /* usa o padrão */ }
  const espera = () => (cfg.intervalo_min_seg + Math.random() * Math.max(0, cfg.intervalo_max_seg - cfg.intervalo_min_seg)) * 1000;
  const feitos: Reg[] = [];
  while (true) {
    // O banco entrega UMA mensagem aprovada (ou diz por que não há nenhuma agora).
    const { data: m, error } = await db.rpc("fin_msg_reservar");
    if (error) return { erro: error.message, feitos };
    if (!m?.id) return { parou: m, feitos };
    // Segunda checagem (a primeira é no banco): sem aprovação registrada, não envia.
    if (!m.aprovada_em || !String(m.aprovada_por || "").trim()) {
      await db.rpc("fin_msg_resultado", { p_id: m.id, p_ok: false, p_motivo: "sem aprovação registrada: não enviada", p_zapi_id: null });
      feitos.push({ id: m.id, ok: false, erro: "sem aprovação" });
      continue;
    }
    const r = await enviarTexto(String(m.telefone || ""), String(m.texto || ""));
    await db.rpc("fin_msg_resultado", { p_id: m.id, p_ok: r.ok, p_motivo: r.erro || null, p_zapi_id: r.id || null });
    if (r.ok) {
      // Aparece na conversa do membro (WhatsApp › Conversas), como as outras mensagens que o portal manda.
      await db.from("wa_mensagens").upsert({ membro_id: m.membro_id, direcao: "saida", texto: m.texto, zapi_id: r.id || null, status: "enviado",
        origem: "portal", enviado_por: m.aprovada_por_id || null, momento: new Date().toISOString(), lida: true }, { onConflict: "zapi_id" });
    } else console.error("financeiro-mensagens", m.id, r.erro);
    feitos.push({ id: m.id, ok: r.ok, erro: r.erro });
    const w = espera();
    if (Date.now() - inicio + w > 100e3) break; // a próxima rodada (a cada minuto) continua
    await dorme(w);
  }
  return { feitos };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp(405, { erro: "método não permitido" });
  const interno = req.headers.get("x-portal-interno");
  if (!interno) return resp(401, { erro: "somente o banco do portal" });
  const { data: valido } = await db.rpc("token_interno_valido", { p_token: interno });
  if (valido !== true) return resp(401, { erro: "código interno inválido" });
  let c: { fila?: boolean } = {};
  try { c = await req.json(); } catch { /* vazio */ }
  if (c.fila) return resp(200, await fila());
  return resp(400, { erro: "pedido inválido" });
});

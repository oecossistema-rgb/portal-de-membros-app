// Função "greenn-pagamentos" (29/11/2026): recebe do worker assessor-kommo-monitor (painel comercial) a cópia de cada
// pagamento da Greenn e grava em pagamentos_greenn. O banco liga ao membro e gera o cashback (regulamento oficial).
// Corpo: { pagamentos: [ { id, status, valor, liquido, metodo, parcelas, produto, oferta, cliente, email, telefone, cpf, pago_em, assinatura_id } ] }
// Cabeçalho x-portal-segredo = código do cofre "greenn_portal". Endereço do cliente nunca é enviado nem guardado.
import { createClient } from "jsr:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { "Content-Type": "application/json" } });
let segredo = "";
function iguais(a: string, b: string) {
  const x = new TextEncoder().encode(a || ""), y = new TextEncoder().encode(b || "");
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0 && x.length > 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return resp(405, { erro: "método não permitido" });
  if (!segredo) { const { data } = await db.rpc("segredo_greenn"); segredo = String(data || ""); }
  if (!iguais(req.headers.get("x-portal-segredo") || "", segredo)) return resp(401, { erro: "não autorizado" });
  let c: { pagamentos?: Record<string, unknown>[] } = {};
  try { c = await req.json(); } catch { return resp(400, { erro: "corpo inválido" }); }
  const lista = (c.pagamentos || []).slice(0, 500);
  let ok = 0;
  for (const p of lista) {
    if (!p?.id) continue;
    const { error } = await db.rpc("receber_pagamento_greenn", { p });
    if (error) {
      await db.from("portal_erros").insert({ origem: "greenn-pagamentos", mensagem: "Pagamento da Greenn não gravado", detalhe: `${p.id}: ${error.message}`.slice(0, 500) }).then(() => {}, () => {});
      continue;
    }
    ok++;
  }
  return resp(200, { ok: true, gravados: ok, recebidos: lista.length });
});

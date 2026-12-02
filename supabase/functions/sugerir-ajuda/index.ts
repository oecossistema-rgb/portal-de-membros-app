// Função "sugerir-ajuda" (29/11/2026 · PA.2): quando um membro pede ajuda, a IA lê o pedido e os perfis públicos dos
// membros (empresa, segmento, o que oferece, como pode contribuir, resumo publicado) e sugere até 3 que podem ajudar.
// Chamada só pelo banco (x-portal-interno): { pedido: id }. Não usa dados sensíveis do onboarding (faturamento etc.).
import { createClient } from "jsr:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const MODELO = Deno.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-5";
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { "Content-Type": "application/json" } });
// deno-lint-ignore no-explicit-any
type Reg = Record<string, any>;

const FERRAMENTA = {
  name: "sugestoes",
  description: "Até 3 membros que podem ajudar no pedido, do mais indicado para o menos.",
  input_schema: {
    type: "object",
    properties: {
      sugestoes: {
        type: "array", maxItems: 3,
        items: {
          type: "object",
          properties: {
            membro: { type: "string", description: "O código do membro (campo cod da lista)." },
            motivo: { type: "string", description: "Uma frase curta, dirigida ao membro sugerido, dizendo por que ele pode ajudar. Ex.: 'Você trabalha com tráfego pago para clínicas.'" },
          },
          required: ["membro", "motivo"],
        },
      },
    },
    required: ["sugestoes"],
  },
};
const SISTEMA = `Você conecta empresários de uma comunidade (Ecossistema Master Business).
Recebe um pedido de ajuda e a lista de membros com o que cada um faz. Sugira no máximo 3 membros que realmente podem ajudar, pela experiência ou pelo negócio deles.
Se ninguém combina de verdade, devolva a lista vazia. Não invente experiência que não está no perfil. Português do Brasil, frase curta e respeitosa.`;

async function sugerir(id: string): Promise<Reg> {
  const { data: p } = await db.from("pedidos_ajuda").select("id, membro_id, texto, tema, exemplo, sugestoes").eq("id", id).maybeSingle();
  if (!p || p.exemplo || p.sugestoes) return { ignorado: true };
  const { data: ms } = await db.from("membros")
    .select("id, nome, empresa, segmento, produtos_servicos, modelo_negocio, como_pode_contribuir, resumo_publico, equipe, ativo")
    .eq("ativo", true).neq("id", p.membro_id);
  const lista = (ms || []).filter((m) => !m.equipe).map((m, i) => ({
    cod: `m${i + 1}`, id: m.id,
    perfil: [m.empresa, m.segmento, m.produtos_servicos, m.modelo_negocio, m.como_pode_contribuir,
      typeof m.resumo_publico === "object" && m.resumo_publico ? JSON.stringify(m.resumo_publico).slice(0, 600) : ""]
      .filter(Boolean).join(" | ").slice(0, 900),
  })).filter((m) => m.perfil.length > 10);
  if (!lista.length) { await db.rpc("gravar_sugestoes_ajuda", { p_pedido: id, p_sugestoes: [] }); return { ok: true, vazio: true }; }
  const chave = Deno.env.get("ANTHROPIC_API_KEY");
  if (!chave) throw new Error("ANTHROPIC_API_KEY não configurada");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODELO, max_tokens: 800, system: SISTEMA, tools: [FERRAMENTA], tool_choice: { type: "auto" }, // o modelo atual não aceita ferramenta forçada
      messages: [{ role: "user", content: `Responda usando a ferramenta ${FERRAMENTA.name}.\n\nPedido (tema ${p.tema}): ${p.texto}\n\nMembros:\n${lista.map((m) => `${m.cod}: ${m.perfil}`).join("\n")}` }],
    }),
  });
  if (!r.ok) throw new Error(`ia_${r.status}`);
  const j = await r.json();
  try {
    const u = j?.usage || {};
    await db.from("portal_uso_ia").insert({ funcao: "sugerir-ajuda", modelo: j?.model || MODELO, entrada: u.input_tokens || 0, saida: u.output_tokens || 0,
      cache_leitura: u.cache_read_input_tokens || 0, cache_escrita: u.cache_creation_input_tokens || 0 });
  } catch { /* */ }
  const t = (j.content || []).find((c: Reg) => c.type === "tool_use");
  const porCod = Object.fromEntries(lista.map((m) => [m.cod, m.id]));
  const sugestoes = ((t?.input?.sugestoes as Reg[]) || [])
    .map((s) => ({ membro_id: porCod[String(s.membro || "").trim()], motivo: String(s.motivo || "").trim().slice(0, 200) }))
    .filter((s) => s.membro_id && s.motivo).slice(0, 3);
  await db.rpc("gravar_sugestoes_ajuda", { p_pedido: id, p_sugestoes: sugestoes });
  return { ok: true, sugestoes: sugestoes.length };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return resp(405, { erro: "método não permitido" });
  const interno = req.headers.get("x-portal-interno");
  if (!interno) return resp(401, { erro: "não autorizado" });
  const { data: ok } = await db.rpc("token_interno_valido", { p_token: interno });
  if (ok !== true) return resp(401, { erro: "código interno inválido" });
  let c: Reg = {};
  try { c = await req.json(); } catch { /* */ }
  if (!c.pedido) return resp(400, { erro: "pedido inválido" });
  try { return resp(200, await sugerir(String(c.pedido))); }
  catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.from("portal_erros").insert({ origem: "sugerir-ajuda", mensagem: "Sugestão de quem pode ajudar falhou", detalhe: msg.slice(0, 500) }).then(() => {}, () => {});
    return resp(500, { erro: msg });
  }
});

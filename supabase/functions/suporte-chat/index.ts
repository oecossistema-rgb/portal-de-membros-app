// Função "suporte-chat" (09/12/2026): camada 2 do chat de suporte do membro.
// A IA (modelo mais barato) responde só com base nos artigos da Central de Ajuda. Travas de custo:
//  - limite de perguntas por membro por dia (portal_config.chat_suporte.por_dia);
//  - teto de gasto no mês (teto_usd_mes): passou, o chat manda direto para a equipe;
//  - resposta curta (max_tokens baixo) e os artigos vão em cache.
// Chamada pelo portal com a sessão do membro. Não lê dados de outros membros.
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const db = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const MODELO = Deno.env.get("SUPORTE_MODEL") || "claude-haiku-5-5";
const PRECO = { entrada: 0.10, saida: 0.50, cache_leitura: 0.01, cache_escrita: 0.125 }; // US$ por milhão de tokens (Haiku 5.5, até 100 mil tokens)
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
// deno-lint-ignore no-explicit-any
type Reg = Record<string, any>;

const FERRAMENTA = {
  name: "responder",
  description: "A resposta ao membro.",
  input_schema: {
    type: "object",
    properties: {
      encontrou: { type: "boolean", description: "true só se os artigos respondem à pergunta." },
      resposta: { type: "string", description: "Resposta curta (até 5 linhas), em passos simples, só com o que está nos artigos." },
      artigos: { type: "array", items: { type: "string" }, maxItems: 2, description: "ids dos artigos usados." },
    },
    required: ["encontrou", "resposta", "artigos"],
  },
};
const SISTEMA = `Você é o suporte do Portal do Membro do Ecossistema Master Business.
Responda SOMENTE com base nos artigos abaixo. Se os artigos não respondem, diga com gentileza que não encontrou e marque encontrou=false: a equipe vai ajudar.
Nunca invente telas, botões, prazos, valores ou regras. Não fale de outros assuntos. Não peça senha nem dados pessoais.
Português do Brasil, tom cordial e direto, no máximo 5 linhas. Use os nomes exatos dos botões entre aspas.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp(405, { erro: "método não permitido" });
  let c: Reg = {};
  try { c = await req.json(); } catch { /* */ }
  // Teste interno (só o banco, com o código interno): responde como um membro escolhido, sem passar pela sessão.
  let m: Reg | null = null;
  const interno = req.headers.get("x-portal-interno");
  if (interno && c.teste_membro) {
    const { data: ok } = await db.rpc("token_interno_valido", { p_token: interno });
    if (ok === true) m = (await db.from("membros").select("id, nome").eq("id", c.teste_membro).maybeSingle()).data;
  } else {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(token);
    if (!u?.user) return resp(401, { erro: "entre no portal para usar o chat" });
    m = (await db.from("membros").select("id, nome").eq("auth_user_id", u.user.id).eq("ativo", true).maybeSingle()).data;
  }
  if (!m) return resp(403, { erro: "membro não encontrado" });
  const pergunta = String(c.pergunta || "").trim().slice(0, 500);
  if (pergunta.length < 3) return resp(400, { erro: "escreva a sua dúvida" });

  // Travas.
  const { data: cfgRow } = await db.from("portal_config").select("valor").eq("chave", "chat_suporte").maybeSingle();
  let cfg: Reg = {}; try { cfg = typeof cfgRow?.valor === "string" ? JSON.parse(cfgRow.valor) : (cfgRow?.valor || {}); } catch { /* */ }
  if (cfg.ligado === false) return resp(200, { encaminhar: true, motivo: "desligado" });
  const hoje = new Date(); hoje.setUTCHours(3, 0, 0, 0); if (hoje > new Date()) hoje.setUTCDate(hoje.getUTCDate() - 1); // meia-noite em Salvador
  const { count: nHoje } = await db.from("chat_perguntas").select("id", { count: "exact", head: true }).eq("membro_id", m.id).gte("criado_em", hoje.toISOString());
  if ((nHoje || 0) >= (Number(cfg.por_dia) || 5)) return resp(200, { encaminhar: true, motivo: "limite_dia" });
  const inicioMes = new Date(); inicioMes.setUTCDate(1); inicioMes.setUTCHours(3, 0, 0, 0);
  const { data: gastos } = await db.from("chat_perguntas").select("custo_usd").gte("criado_em", inicioMes.toISOString());
  const gasto = (gastos || []).reduce((s: number, g: Reg) => s + Number(g.custo_usd || 0), 0);
  if (gasto >= (Number(cfg.teto_usd_mes) || 5)) return resp(200, { encaminhar: true, motivo: "teto_mes" });

  const { data: arts } = await db.from("ajuda_artigos").select("id, titulo, resumo, passos, pagina").eq("publicado", true).eq("publico", "membro").order("assunto").order("ordem");
  const base = (arts || []).map((a: Reg) => `[${a.id}] ${a.titulo}\n${a.resumo || ""}\n${(a.passos || []).map((p: Reg, i: number) => `${i + 1}. ${p.texto}`).join("\n")}`).join("\n\n");
  const chave = Deno.env.get("ANTHROPIC_API_KEY");
  if (!chave) return resp(200, { encaminhar: true, motivo: "sem_chave" });

  let j: Reg;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: MODELO, max_tokens: 1000, tools: [FERRAMENTA], tool_choice: { type: "auto" },
        system: [{ type: "text", text: SISTEMA }, { type: "text", text: `Artigos da Central de Ajuda:\n\n${base}`, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: `Responda usando a ferramenta ${FERRAMENTA.name}.\n\nPergunta do membro: ${pergunta}` }],
      }),
    });
    if (!r.ok) throw new Error(`ia_${r.status}`);
    j = await r.json();
  } catch (e) {
    await db.from("portal_erros").insert({ origem: "suporte-chat", mensagem: "Chat de suporte: a IA não respondeu", detalhe: String(e).slice(0, 300) }).then(() => {}, () => {});
    await db.from("chat_perguntas").insert({ membro_id: m.id, pergunta, sem_resposta: true });
    return resp(200, { encaminhar: true, motivo: "erro" });
  }
  const us = j.usage || {};
  const custo = ((us.input_tokens || 0) * PRECO.entrada + (us.output_tokens || 0) * PRECO.saida + (us.cache_read_input_tokens || 0) * PRECO.cache_leitura + (us.cache_creation_input_tokens || 0) * PRECO.cache_escrita) / 1e6;
  try {
    await db.from("portal_uso_ia").insert({ funcao: "suporte-chat", modelo: j.model || MODELO, entrada: us.input_tokens || 0, saida: us.output_tokens || 0,
      cache_leitura: us.cache_read_input_tokens || 0, cache_escrita: us.cache_creation_input_tokens || 0 });
  } catch { /* */ }
  const t = (j.content || []).find((x: Reg) => x.type === "tool_use")?.input || {};
  const ids = new Set((arts || []).map((a: Reg) => a.id));
  const artigos = ((t.artigos as string[]) || []).filter((id) => ids.has(id)).slice(0, 2);
  const encontrou = t.encontrou === true && !!String(t.resposta || "").trim();
  const resposta = String(t.resposta || "").trim().slice(0, 900);
  await db.from("chat_perguntas").insert({ membro_id: m.id, pergunta, resposta, artigos, sem_resposta: !encontrou, entrada: us.input_tokens || 0, saida: us.output_tokens || 0, custo_usd: custo });
  return resp(200, { encontrou, resposta, artigos, restam: Math.max(0, (Number(cfg.por_dia) || 5) - (nHoje || 0) - 1) });
});

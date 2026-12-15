// Função "pesquisa-do-texto" (14/12/2026): a equipe cola o texto de uma pesquisa (Word, Google Forms, WhatsApp) e a IA
// devolve título, descrição, blocos e perguntas com o tipo certo. Não grava nada: o portal abre o editor para conferir
// e só vira rascunho quando a pessoa salva. Exige permissão de editar Pesquisas.
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const db = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const MODELO = Deno.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-5";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
// deno-lint-ignore no-explicit-any
type Reg = Record<string, any>;

const FERRAMENTA = {
  name: "pesquisa",
  description: "A pesquisa montada a partir do texto colado.",
  input_schema: {
    type: "object",
    properties: {
      titulo: { type: "string", description: "Título curto da pesquisa." },
      descricao: { type: "string", description: "Texto de abertura para quem vai responder (pode ficar vazio)." },
      anonima: { type: "boolean", description: "true só se o texto disser que a pesquisa é anônima." },
      blocos: {
        type: "array", description: "Seções ou temas do texto, na ordem. Vazio se o texto não tiver seções.",
        items: { type: "object", properties: { titulo: { type: "string" }, descricao: { type: "string" } }, required: ["titulo"] },
      },
      perguntas: {
        type: "array",
        items: {
          type: "object",
          properties: {
            bloco: { type: "integer", description: "Posição (começa em 0) do bloco a que a pergunta pertence. 0 se não houver blocos." },
            texto: { type: "string" },
            tipo: { type: "string", enum: ["nota", "sim_nao", "multipla", "aberta", "arquivo"],
              description: "nota = escala 0 a 10 (ou qualquer nota/escala numérica); sim_nao = sim ou não; multipla = escolher uma opção da lista; aberta = resposta escrita; arquivo = enviar arquivo, foto ou documento." },
            opcoes: { type: "array", items: { type: "string" }, description: "Só para multipla: as opções, sem letras ou números na frente." },
            obrigatoria: { type: "boolean", description: "false só se o texto disser que é opcional." },
          },
          required: ["bloco", "texto", "tipo"],
        },
      },
    },
    required: ["titulo", "perguntas"],
  },
};
const SISTEMA = `Você transforma o texto de uma pesquisa em perguntas estruturadas para o portal do Ecossistema Master Business.
Mantenha as perguntas e as opções com as palavras do texto (corrija só erros óbvios de digitação). Não invente perguntas.
Seções, temas ou títulos que agrupam perguntas viram blocos. Instruções gerais viram a descrição.
Escala 1 a 5 ou 1 a 10 vira "nota". Pergunta com várias opções em que se marca mais de uma vira "multipla" com as mesmas opções.
Português do Brasil.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp(405, { erro: "método não permitido" });
  const auth = req.headers.get("Authorization") || "";
  const jwt = auth.replace(/^Bearer\s+/i, "");
  const { data: u } = await db.auth.getUser(jwt);
  if (!u?.user) return resp(401, { erro: "Entre no portal de novo." });
  const comoEu = createClient(URL_SB, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: perm } = await comoEu.rpc("minhas_permissoes");
  if ((perm as Reg | null)?.pesquisas !== "editar") return resp(403, { erro: "Você não tem permissão para criar pesquisas." });

  let corpo: { texto?: string } = {};
  try { corpo = await req.json(); } catch { /* vazio */ }
  const texto = String(corpo.texto || "").trim();
  if (texto.length < 20) return resp(400, { erro: "Cole o texto da pesquisa." });
  if (texto.length > 30000) return resp(400, { erro: "Texto muito grande. Divida em duas pesquisas." });

  const chave = Deno.env.get("ANTHROPIC_API_KEY");
  if (!chave) return resp(500, { erro: "IA não configurada." });
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODELO, max_tokens: 8000, system: SISTEMA, tools: [FERRAMENTA], tool_choice: { type: "auto" },
      messages: [{ role: "user", content: `Responda usando a ferramenta ${FERRAMENTA.name}.\n\nTexto da pesquisa:\n<texto>\n${texto}\n</texto>` }],
    }),
  });
  if (!r.ok) return resp(502, { erro: "A IA não respondeu. Tente de novo." });
  const j = await r.json();
  try {
    const us = j?.usage || {};
    await db.from("portal_uso_ia").insert({ funcao: "pesquisa-do-texto", modelo: j?.model || MODELO, entrada: us.input_tokens || 0, saida: us.output_tokens || 0,
      cache_leitura: us.cache_read_input_tokens || 0, cache_escrita: us.cache_creation_input_tokens || 0 });
  } catch { /* */ }
  const t = (j.content || []).find((c: Reg) => c.type === "tool_use")?.input as Reg | undefined;
  if (!t) return resp(502, { erro: "Não consegui entender o texto. Confira e tente de novo." });

  const tipos = ["nota", "sim_nao", "multipla", "aberta", "arquivo"];
  const blocos = ((t.blocos as Reg[]) || []).map((b) => ({ titulo: String(b.titulo || "").slice(0, 200), descricao: String(b.descricao || "").slice(0, 1000) || undefined })).filter((b) => b.titulo);
  const nb = blocos.length;
  const perguntas = ((t.perguntas as Reg[]) || []).map((q) => {
    let tipo = tipos.includes(q.tipo) ? q.tipo : "aberta";
    const opcoes = tipo === "multipla" ? ((q.opcoes as unknown[]) || []).map((o) => String(o).trim().slice(0, 200)).filter(Boolean).slice(0, 20) : [];
    if (tipo === "multipla" && opcoes.length < 2) tipo = "aberta";
    const bloco = nb ? Math.min(Math.max(0, Number(q.bloco) || 0), nb - 1) : undefined;
    return { tipo, texto: String(q.texto || "").trim().slice(0, 500), opcoes: tipo === "multipla" ? opcoes : [], obrigatoria: q.obrigatoria !== false, bloco };
  }).filter((q) => q.texto).slice(0, 100);
  if (!perguntas.length) return resp(422, { erro: "Não encontrei perguntas nesse texto." });
  return resp(200, {
    ok: true,
    titulo: String(t.titulo || "").slice(0, 200), descricao: String(t.descricao || "").slice(0, 2000), anonima: t.anonima === true,
    blocos, perguntas: perguntas.sort((a, b) => (a.bloco || 0) - (b.bloco || 0)),
  });
});

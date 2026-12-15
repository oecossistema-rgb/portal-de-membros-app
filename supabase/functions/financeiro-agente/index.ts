// Função "financeiro-agente" (15/12/2026): o Agente do Financeiro.
// Especialista no Financeiro do portal: cruza contrato x parcelas x Greenn, resolve sozinho só o que é seguro
// (no banco: private.financeiro_agente_varrer), explica cada ponto e responde perguntas da equipe (aula).
// Nunca envia mensagem a membro e nunca cria nada na Greenn.
// Modos: { modo: "diario" }  -> chamado pelo banco às 6h30 (cabeçalho x-portal-interno)
//        { modo: "rodar" }   -> botão "Rodar agora" (equipe com permissão de editar o Financeiro)
//        { modo: "pergunta", pergunta } -> "Pergunte ao agente" (equipe com permissão de ver o Financeiro)
import postgres from "npm:postgres@3.4.4";
import { createClient } from "jsr:@supabase/supabase-js@2";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1, idle_timeout: 20, connect_timeout: 10 });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const MODELO = "claude-sonnet-5-5";

const PAPEL = `Você é o Agente do Financeiro do Portal do Ecossistema Master Business: especialista em como os membros pagam (contrato, Greenn, pagamentos fora da Greenn).
Seu trabalho: dominar o Financeiro, cuidar de tudo, explicar e ensinar a equipe (incluindo o Rodrigo, fundador) com clareza.
Regras de resposta:
- Português do Brasil, direto, números primeiro, poucas palavras. Valores em R$ no formato brasileiro.
- Use só os dados e o conhecimento fornecidos. Nunca invente número, data ou regra. Se faltar dado, diga exatamente o que falta e onde a equipe resolve.
- Diferencie sempre: contrato ASSINADO (obrigação, entra no a receber) x contrato NÃO assinado (negociação, só acompanhamento) x renovação não assinada (vale o contrato anterior).
- Ao explicar, diga a regra por trás do número (ex.: juros do cartão não contam; patrocínio quita cobrança manual).
- Ações: só sugira o que a equipe faz no portal (Registrar recebimento, Editar informações, Cobrança manual, Enviar link de pagamento, ligar venda sem vínculo, revisar contrato). Nunca diga que você enviou mensagem a membro.`;

// Sem raciocínio longo escondido: a resposta tem de caber no limite de tokens (o modelo pensa por padrão).
async function ia(body: Record<string, unknown>) {
  const chamar = (extra: Record<string, unknown>) => fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODELO, ...body, ...extra }),
  });
  // Este modelo só aceita raciocínio "adaptive": pede esforço baixo e deixa folga de tokens para a resposta.
  const folga = Number(body.max_tokens || 4000) + 8000;
  let r = await chamar({ thinking: { type: "adaptive" }, output_config: { effort: "low" }, max_tokens: folga });
  if (r.status === 400) r = await chamar({ max_tokens: folga });
  if (!r.ok) throw new Error(`ia_${r.status}: ${(await r.text()).slice(0, 200)}`);
  return await r.json() as { content: { type: string; text?: string; input?: unknown }[] };
}

async function contexto() {
  const [{ c }] = await sql`select private.financeiro_agente_contexto() as c`;
  return c as Record<string, unknown>;
}

const RELATORIO = {
  name: "relatorio_do_dia",
  description: "Relatório diário do Agente do Financeiro para a equipe.",
  input_schema: {
    type: "object",
    properties: {
      resumo: { type: "string", description: "Aula do dia em até 8 linhas curtas: situação geral com números (a receber, atrasos), o que o agente resolveu sozinho, as 3 prioridades da equipe hoje em ordem, e uma regra do Financeiro que a equipe precisa entender a partir dos casos de hoje." },
      explicacoes: {
        type: "array",
        description: "Uma explicação para cada achado aberto (use o id exato).",
        items: { type: "object", properties: {
          id: { type: "string" },
          explicacao: { type: "string", description: "Até 3 frases: o que está acontecendo com os números, por que (a regra), e o passo exato para resolver no portal." },
        }, required: ["id", "explicacao"] },
      },
    },
    required: ["resumo", "explicacoes"],
  },
};

async function diario() {
  const [{ r }] = await sql`select private.financeiro_agente_varrer() as r`;
  const ctx = await contexto();
  const out = await ia({
    max_tokens: 12000, system: PAPEL,
    messages: [{ role: "user", content: `Dados do Financeiro hoje (JSON):\n${JSON.stringify(ctx)}\n\nResultado da varredura de hoje: ${JSON.stringify({ feitos: r.feitos, abertos: r.abertos, novos: r.novos, resolvidos_sozinhos: r.resolvidos_sozinhos })}\n\nEscreva o relatório do dia e a explicação de cada achado aberto.\nResponda SOMENTE com um JSON válido, sem texto antes ou depois, no formato:\n{"resumo": "${RELATORIO.input_schema.properties.resumo.description}", "explicacoes": [{"id": "<id exato do achado>", "explicacao": "até 3 frases: o que acontece com os números, por que (a regra) e o passo exato no portal"}]}` }],
  });
  const texto = out.content.filter((x) => x.type === "text").map((x) => x.text).join("\n").trim();
  let t: { resumo: string; explicacoes: { id: string; explicacao: string }[] } | undefined;
  try { t = JSON.parse(texto.slice(texto.indexOf("{"), texto.lastIndexOf("}") + 1)); } catch { t = texto ? { resumo: texto.slice(0, 3000), explicacoes: [] } : undefined; }
  if (!t) throw new Error(`ia_sem_relatorio (${(out as { stop_reason?: string }).stop_reason || "?"}; blocos: ${out.content.map((x) => x.type).join(",")})`);
  for (const e of t.explicacoes || []) {
    if (/^[0-9a-f-]{36}$/.test(e.id)) await sql`update public.financeiro_agente_achados set explicacao = ${String(e.explicacao).slice(0, 1500)} where id = ${e.id}`;
  }
  await sql`insert into public.financeiro_agente_execucoes (abertos, novos, resolvidos_sozinhos, resumo)
            values (${r.abertos}, ${r.novos}, ${r.resolvidos_sozinhos}, ${String(t.resumo).slice(0, 4000)})`;
  return { ok: true, abertos: r.abertos, feitos: r.feitos };
}

async function usuario(req: Request, nivel: "ver" | "editar") {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const cli = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data } = await cli.rpc(nivel === "ver" ? "financeiro_pode_ver" : "financeiro_pode_editar");
  if (data !== true) return null;
  const { data: u } = await cli.auth.getUser();
  return u.user?.id || null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const corpo = await req.json().catch(() => ({})) as { modo?: string; pergunta?: string; historico?: { p: string; r: string }[] };
    if (corpo.modo === "diario") {
      const [v] = await sql`select public.token_interno_valido(${req.headers.get("x-portal-interno") || ""}) as ok`;
      if (v?.ok !== true) return json({ erro: "não autorizado" }, 401);
      return json(await diario());
    }
    if (corpo.modo === "rodar") {
      if (!(await usuario(req, "editar"))) return json({ erro: "Sem permissão." }, 403);
      return json(await diario());
    }
    if (corpo.modo === "pergunta") {
      const uid = await usuario(req, "ver");
      if (!uid) return json({ erro: "Sem permissão." }, 403);
      const pergunta = String(corpo.pergunta || "").trim().slice(0, 1500);
      if (pergunta.length < 3) return json({ erro: "Escreva a pergunta." }, 400);
      const ctx = await contexto();
      const hist = (corpo.historico || []).slice(-4).flatMap((h) => [{ role: "user", content: String(h.p).slice(0, 1500) }, { role: "assistant", content: String(h.r).slice(0, 3000) }]);
      const out = await ia({
        max_tokens: 1500, system: `${PAPEL}\n\nDados do Financeiro agora (JSON):\n${JSON.stringify(ctx)}`,
        messages: [...hist, { role: "user", content: pergunta }],
      });
      const resposta = out.content.filter((x) => x.type === "text").map((x) => x.text).join("\n").trim();
      const [m] = await sql`select id from public.membros where auth_user_id = ${uid} limit 1`;
      await sql`insert into public.financeiro_agente_conversas (membro_id, pergunta, resposta) values (${m?.id ?? null}, ${pergunta}, ${resposta.slice(0, 8000)})`;
      return json({ ok: true, resposta });
    }
    return json({ erro: "modo inválido" }, 400);
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});

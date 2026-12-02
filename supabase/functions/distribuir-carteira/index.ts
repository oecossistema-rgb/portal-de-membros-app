// Função "distribuir-carteira": a IA sugere o mentor de cada membro olhando tudo o que o portal sabe dele
// (cadastro, onboarding, o que busca, desafios, áreas em que quer apoio, perfil de gestão) e o perfil de cada mentor.
// Só SUGERE: a equipe confere na tela e aplica (RPC aplicar_distribuicao). Ajuste manual e reuniões já feitas prevalecem.
// Quem chama: administrador ou Diretoria (login do portal) -> { todos?: boolean }
//   todos=false: só quem está sem mentor; todos=true: também refaz quem foi distribuído pela IA antes.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const MODELO = Deno.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-5";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

// Números financeiros e campos pessoais não entram: não ajudam a escolher o mentor.
const CAMPOS_ONB = ["cidade_estado", "modelo_comercial", "melhor_canal_hoje", "principal_gargalo", "avancos_12m", "visao_5anos", "papel_5anos",
  "desafios_atuais", "areas_apoio", "areas_apoio_outro", "decisoes_pendentes", "planejamento_anual", "perfil_gestao", "ponto_forte",
  "maior_limitacao", "expectativas", "motivacao_entrada"];

const SISTEMA = `Você distribui os membros do Ecossistema Master Business entre os mentores da equipe.
Cada membro recebe UM mentor principal, que vai acompanhá-lo nas reuniões.

Como escolher:
- Cruze o que o membro precisa (gargalo, desafios, áreas em que quer apoio, decisões pendentes, perfil de gestão, segmento, modelo comercial)
  com o perfil e a experiência de cada mentor.
- Mantenha as carteiras equilibradas: a diferença entre o mentor com mais e o com menos membros (contando os que já têm) não deve passar de 3,
  a não ser que o perfil do membro peça muito um mentor específico.
- Membro com pouca informação: use o segmento e o modelo de negócio; se nem isso, use o equilíbrio.
- Use só o que está escrito. Não invente.
- "motivo": 1 frase curta (máximo 20 palavras), concreta, para a equipe entender a escolha. Sem números financeiros.
Responda usando a ferramenta distribuir, com um item para CADA membro da lista.`;

const FERRAMENTA = {
  name: "distribuir",
  description: "Mentor escolhido para cada membro",
  input_schema: {
    type: "object",
    properties: {
      itens: {
        type: "array",
        items: {
          type: "object",
          properties: { membro: { type: "string", description: "código do membro (M1, M2…)" }, mentor: { type: "string", description: "código do mentor (A, B…)" }, motivo: { type: "string" } },
          required: ["membro", "mentor", "motivo"],
        },
      },
    },
    required: ["itens"],
  },
};

async function quemChama(req: Request) {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data: u } = await db.auth.getUser(jwt);
  if (!u?.user) return null;
  const { data: m } = await db.from("membros").select("id, is_admin, ativo, setor").eq("auth_user_id", u.user.id).maybeSingle();
  if (!m?.ativo) return null;
  return m.is_admin || m.setor === "diretoria" ? m.id : null;
}

const texto = (v: unknown) => Array.isArray(v) ? v.filter(Boolean).join("; ") : (v == null ? "" : String(v));
function limpar(o: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, texto(v).slice(0, 400)]).filter(([, v]) => v));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (!(await quemChama(req))) return resp(403, { erro: "Só a Diretoria distribui a carteira." });
    const corpo = await req.json().catch(() => ({}));
    const todos = !!corpo?.todos;

    const [{ data: mentores }, { data: membros }, { data: carteira }, { data: onbs }] = await Promise.all([
      db.from("mentores").select("membro_id, perfil, ativo, membros(nome, empresa, segmento, produtos_servicos, como_pode_contribuir)").eq("ativo", true).order("ordem"),
      db.from("membros").select("id, nome, empresa, segmento, cidade, estado, produtos_servicos, modelo_negocio, conexoes_buscadas, como_pode_contribuir, equipe, ativo").eq("ativo", true),
      db.from("carteira").select("membro_id, mentor_id, origem"),
      db.from("membros_onboarding").select(["membro_id", ...CAMPOS_ONB].join(",")),
    ]);
    if (!mentores?.length) return resp(400, { erro: "Nenhum mentor ativo." });
    const idsMentores = new Set(mentores.map((m) => m.membro_id));
    const cart = new Map((carteira || []).map((c) => [c.membro_id, c]));
    const onb = new Map((onbs || []).map((o: Record<string, unknown>) => [o.membro_id as string, o]));
    const elegiveis = (membros || []).filter((m) => !m.equipe && !idsMentores.has(m.id) && !String(m.nome).startsWith("[duplicado]"));
    const alvo = elegiveis.filter((m) => { const c = cart.get(m.id); return !c || (todos && c.origem === "ia"); });
    if (!alvo.length) return resp(200, { ok: true, sugestoes: [], aviso: "Todos os membros já têm mentor." });

    // Carga que fica de fora da distribuição (manual, por reuniões e, se não for refazer tudo, a da IA).
    const carga: Record<string, number> = Object.fromEntries(mentores.map((m) => [m.membro_id, 0]));
    for (const m of elegiveis) { const c = cart.get(m.id); if (c && !alvo.includes(m) && carga[c.mentor_id] != null) carga[c.mentor_id]++; }

    const codMentor = new Map(mentores.map((m, i) => [String.fromCharCode(65 + i), m]));
    const codMembro = new Map(alvo.map((m, i) => [`M${i + 1}`, m]));
    const linhasMentores = [...codMentor].map(([cod, m]) => {
      const p = (m.membros || {}) as Record<string, unknown>;
      const o = onb.get(m.membro_id);
      return `${cod}: ${p.nome} | já acompanha ${carga[m.membro_id]} | perfil: ${m.perfil || "(não descrito)"} | ` +
        JSON.stringify(limpar({ empresa: p.empresa, segmento: p.segmento, oferece: p.produtos_servicos, contribui: p.como_pode_contribuir, ponto_forte: o?.ponto_forte, perfil_gestao: o?.perfil_gestao }));
    });
    const linhasMembros = [...codMembro].map(([cod, m]) => {
      const o = onb.get(m.id) || {};
      return `${cod}: ` + JSON.stringify(limpar({ empresa: m.empresa, segmento: m.segmento, cidade: [m.cidade, m.estado].filter(Boolean).join("/"),
        oferece: m.produtos_servicos, modelo: m.modelo_negocio, busca: m.conexoes_buscadas,
        ...Object.fromEntries(CAMPOS_ONB.map((k) => [k, (o as Record<string, unknown>)[k]])) }));
    });
    const pedido = `MENTORES:\n${linhasMentores.join("\n")}\n\nMEMBROS A DISTRIBUIR (${alvo.length}):\n${linhasMembros.join("\n")}`;

    const chave = Deno.env.get("ANTHROPIC_API_KEY");
    if (!chave) return resp(500, { erro: "ANTHROPIC_API_KEY não configurada" });
    let r: Response | null = null;
    for (let t = 0; t < 4; t++) {
      r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: MODELO, max_tokens: 8000, system: SISTEMA, messages: [{ role: "user", content: pedido }], tools: [FERRAMENTA], tool_choice: { type: "auto" } }),
      });
      if (r.ok || !(r.status === 429 || r.status >= 500)) break;
      await new Promise((ok) => setTimeout(ok, Math.min(Number(r!.headers.get("retry-after")) || 4 * (t + 1), 20) * 1000));
    }
    if (!r!.ok) { console.error("IA", r!.status, (await r!.text()).slice(0, 300)); return resp(502, { erro: "A IA não respondeu agora. Tente de novo em instantes." }); }
    const j = await r!.json();
    try {
      const u = j?.usage || {};
      await db.from("portal_uso_ia").insert({ funcao: "distribuir-carteira", modelo: j?.model || MODELO, entrada: u.input_tokens || 0, saida: u.output_tokens || 0,
        cache_leitura: u.cache_read_input_tokens || 0, cache_escrita: u.cache_creation_input_tokens || 0 });
    } catch (e) { console.error("uso da IA", e); }
    const uso = (j.content || []).find((c: { type: string }) => c.type === "tool_use");
    const itens = (uso?.input?.itens || []) as { membro: string; mentor: string; motivo: string }[];

    const sugestoes = itens.map((it) => {
      const m = codMembro.get(it.membro); const t = codMentor.get(it.mentor);
      if (!m || !t) return null;
      return { membro_id: m.id, nome: m.nome, empresa: m.empresa, mentor_id: t.membro_id, mentor_nome: (t.membros as { nome?: string } | null)?.nome || "", motivo: String(it.motivo || "").slice(0, 300) };
    }).filter(Boolean);
    return resp(200, { ok: true, sugestoes, faltaram: alvo.length - sugestoes.length, carga_atual: carga });
  } catch (e) {
    console.error(e);
    return resp(500, { erro: "Não foi possível montar a distribuição agora." });
  }
});

// Função "financeiro-plano" (08/12/2026): lê UMA vez o PDF assinado de cada contrato com cobrança e tira,
// com IA, o plano de pagamento escrito no contrato (adesão, mensalidade, parcelas, forma, dia). Guarda em
// cobrancas.plano. Com o plano + o que a Greenn recebeu, o banco calcula a situação de cada membro.
// Chamada só pelo banco (cabeçalho x-portal-interno). Usa a chave de IA que o portal já usa.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { extractText, getDocumentProxy } from "npm:unpdf@0.12.1";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "Content-Type": "application/json" } });

const FERRAMENTA = {
  name: "plano_pagamento",
  description: "Plano de pagamento escrito no contrato de adesão ao Ecossistema Master Business.",
  input_schema: {
    type: "object",
    properties: {
      valor_adesao: { type: "number", description: "Valor total da taxa de adesão/entrada em reais. 0 se não houver." },
      adesao_parcelas: { type: "number", description: "Em quantas vezes a adesão é paga. 1 se à vista." },
      valor_mensalidade: { type: "number", description: "Valor de cada mensalidade em reais." },
      numero_mensalidades: { type: "number", description: "Quantidade de mensalidades do contrato (ex.: 12)." },
      forma_pagamento: { type: "string", description: "Como paga, em poucas palavras (ex.: cartão em 12x, PIX mensal, boleto)." },
      dia_vencimento: { type: "number", description: "Dia do mês do vencimento, se escrito. 0 se não estiver." },
      valor_total: { type: "number", description: "Valor total do contrato, se escrito. 0 se não estiver." },
      observacao: { type: "string", description: "Algo que chame atenção (desconto, carência, condição especial). Pode ficar vazio." },
    },
    required: ["valor_adesao", "valor_mensalidade", "numero_mensalidades", "forma_pagamento"],
  },
};

const COND = {
  name: "condicao_negociada",
  description: "Condição especial/negociada escrita no contrato (desconto, promoção, cláusula de negociação), além da condição padrão.",
  input_schema: { type: "object", properties: {
    existe: { type: "boolean", description: "true só se o contrato escreve uma condição de pagamento diferente da padrão." },
    clausula: { type: "string", description: "Número da cláusula, ex.: 6.8. Vazio se não houver." },
    nome: { type: "string", description: "Nome curto da condição, ex.: Business Day. Vazio se não houver." },
    valor_adesao: { type: "number", description: "Adesão nessa condição, em reais. 0 se não escrito." },
    valor_mensalidade: { type: "number", description: "Valor de cada parcela/mensalidade nessa condição. 0 se não escrito." },
    numero_mensalidades: { type: "number", description: "Quantidade de parcelas nessa condição. 0 se não escrito." },
    valor_avista: { type: "number", description: "Valor à vista do residual (sem a adesão) nessa condição. 0 se não escrito." },
  }, required: ["existe"] },
};

async function textoContrato(path: string | null, textoPronto?: string | null) {
  if (!path) return String(textoPronto || "").slice(0, 60000);
  const { data } = await db.storage.from("contratos").download(path);
  if (!data) return "";
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(await data.arrayBuffer())), { mergePages: true });
  return String(text || "").slice(0, 60000);
}

async function lerCondicao(texto: string) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 600, tools: [COND], tool_choice: { type: "tool", name: "condicao_negociada" },
      system: "Você copia números de contratos exatamente como estão escritos. Não invente nem calcule: valor não escrito = 0.",
      messages: [{ role: "user", content: `Texto do contrato:\n\n${texto}` }] }),
  });
  if (!r.ok) throw new Error(`ia_${r.status}`);
  const j = await r.json();
  try { const u = j?.usage || {}; await db.from("portal_uso_ia").insert({ funcao: "financeiro-plano", modelo: j?.model || "", entrada: u.input_tokens || 0, saida: u.output_tokens || 0, cache_leitura: 0, cache_escrita: 0 }); } catch { /* */ }
  const t = (j.content || []).find((c: { type: string }) => c.type === "tool_use");
  return t ? t.input : null;
}

async function lerPlano(path: string | null, textoPronto?: string | null, modelo?: string) {
  let texto = String(textoPronto || "").slice(0, 60000);
  if (path) {
    const { data } = await db.storage.from("contratos").download(path);
    if (!data) return null;
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(await data.arrayBuffer())), { mergePages: true });
    texto = String(text || "").slice(0, 60000);
  }
  if (texto.length < 200) return null;
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: modelo || Deno.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-5", max_tokens: 1200, tools: [FERRAMENTA], tool_choice: { type: "auto" },
      system: "Você lê contratos assinados e copia o plano de pagamento exatamente como está escrito. Não invente: se um valor não estiver escrito, use 0.",
      messages: [{ role: "user", content: `Responda usando a ferramenta plano_pagamento.\n\nTexto do contrato:\n\n${texto}` }],
    }),
  });
  if (!r.ok) throw new Error(`ia_${r.status}`);
  const j = await r.json();
  try {
    const u = j?.usage || {};
    await db.from("portal_uso_ia").insert({ funcao: "financeiro-plano", modelo: j?.model || "", entrada: u.input_tokens || 0, saida: u.output_tokens || 0, cache_leitura: 0, cache_escrita: 0 });
  } catch { /* */ }
  const t = (j.content || []).find((c: { type: string }) => c.type === "tool_use");
  return t ? { ...t.input, lido_em: new Date().toISOString() } : null;
}

Deno.serve(async (req) => {
  try {
    const { data: ok } = await db.rpc("token_interno_valido", { p_token: req.headers.get("x-portal-interno") || "" });
    if (ok !== true) return json({ erro: "não autorizado" }, 401);
    const corpo = await req.json().catch(() => ({})) as { modo?: string };
    if (corpo.modo === "condicao") {
      // 15/12/2026: números da condição negociada (ex.: cláusula 6.8 Business Day), guardados dentro do plano do contrato.
      const { data: lista } = await db.from("contratos").select("id, assinado_path, arquivo_path, texto, plano_pagamento")
        .not("plano_pagamento", "is", null).neq("status", "cancelado").limit(200);
      const fila = (lista || []).filter((k) => !k.plano_pagamento?.sem_leitura && !("condicao_especial" in (k.plano_pagamento || {}))).slice(0, 12);
      const out: string[] = [];
      for (const k of fila) {
        try {
          const texto = await textoContrato(k.assinado_path || k.arquivo_path, k.texto);
          const cond = texto.length >= 200 ? await lerCondicao(texto) : { existe: false };
          await db.from("contratos").update({ plano_pagamento: { ...k.plano_pagamento, condicao_especial: cond || { existe: false } } }).eq("id", k.id);
          out.push(cond?.existe ? "negociado" : "sem");
        } catch (e) { out.push("erro: " + (e instanceof Error ? e.message : String(e)).slice(0, 60)); }
      }
      await db.from("greenn_sincronizacao").insert({ acao: "condicao_contratos", resultado: { contratos: out.length, detalhe: out } });
      return json({ ok: true, out });
    }
    if (corpo.modo === "contratos") {
      // 15/12/2026: lê o plano de pagamento de TODOS os contratos (não só dos que têm acompanhamento), para cruzar com a Greenn.
      // Modelo mais barato (só copiar números do texto). Cada contrato é lido uma vez só.
      const { data: lista } = await db.from("contratos").select("id, assinado_path, arquivo_path, texto, membro_id")
        .is("plano_pagamento", null).neq("status", "cancelado").limit(12);
      const out: string[] = [];
      for (const k of lista || []) {
        const path = k.assinado_path || k.arquivo_path;
        try {
          const plano = (path || k.texto) ? await lerPlano(path, k.texto, "claude-haiku-5-5") : null;
          await db.from("contratos").update({ plano_pagamento: plano || { sem_leitura: true, motivo: path || k.texto ? "sem_texto" : "sem_arquivo", lido_em: new Date().toISOString() } }).eq("id", k.id);
          out.push(plano ? "lido" : "sem_leitura");
        } catch (e) { out.push("erro: " + (e instanceof Error ? e.message : String(e)).slice(0, 60)); }
      }
      await db.from("greenn_sincronizacao").insert({ acao: "plano_contratos", resultado: { contratos: out.length, detalhe: out } });
      return json({ ok: true, out });
    }
    const { data: lista } = await db.from("cobrancas").select("id, contrato_id, plano").is("plano", null).limit(15);
    const out: { id: string; resultado: string }[] = [];
    for (const c of lista || []) {
      const { data: k } = await db.from("contratos").select("assinado_path, arquivo_path").eq("id", c.contrato_id).maybeSingle();
      const path = k?.assinado_path || k?.arquivo_path;
      if (!path) { out.push({ id: c.id, resultado: "sem_pdf" }); continue; }
      try {
        const plano = await lerPlano(path);
        await db.from("cobrancas").update({ plano: plano || { sem_leitura: true, lido_em: new Date().toISOString() } }).eq("id", c.id);
        out.push({ id: c.id, resultado: plano ? "lido" : "sem_texto" });
      } catch (e) { out.push({ id: c.id, resultado: "erro: " + (e instanceof Error ? e.message : String(e)).slice(0, 80) }); }
    }
    await db.rpc("financeiro_recalcular");
    await db.from("greenn_sincronizacao").insert({ acao: "plano", resultado: { contratos: out.length, lidos: out.filter((x) => x.resultado === "lido").length, detalhe: out.map((x) => x.resultado) } });
    return json({ ok: true, out });
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});

// Função "greenn-api" (08/12/2026): leitura da API da Greenn (só consulta; nunca altera nada lá).
// Chamada só pelo banco (cabeçalho x-portal-interno). Chave em GREENN_API_TOKEN (cofre das funções).
// Ações: { acao: "sonda" } -> formato das respostas (sem dados pessoais), gravado em greenn_sincronizacao.
//        { acao: "sincronizar" } -> espelha produtos, ofertas e vendas em greenn_ofertas / greenn_vendas,
//                                   liga as vendas aos membros e recalcula as cobranças.
import postgres from "npm:postgres@3.4.4";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1, idle_timeout: 20, connect_timeout: 10 });
const BASE = "https://apiadm.greenn.com.br/api/v1";
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "Content-Type": "application/json" } });

// Aceita a chave colada com "Bearer ", aspas, chaves ou texto em volta: usa só o trecho grn_live_….
function chave() {
  const t = (Deno.env.get("GREENN_API_TOKEN") || "").trim().replace(/^["']|["']$/g, "").replace(/^Bearer\s+/i, "").trim();
  const m = t.match(/grn_live_[A-Za-z0-9_\-.|]+/);
  return m ? m[0] : t;
}
async function get(caminho: string) {
  const r = await fetch(BASE + caminho, { headers: { Authorization: `Bearer ${chave()}`, Accept: "application/json" } });
  let corpo: unknown = null;
  try { corpo = await r.json(); } catch { corpo = null; }
  return { status: r.status, corpo };
}

// Descreve a forma de um valor sem copiar o conteúdo (nada de nome, e-mail, CPF ou telefone).
function forma(v: unknown, prof = 0): unknown {
  if (Array.isArray(v)) return { lista: v.length, item: v.length ? forma(v[0], prof + 1) : null };
  if (v && typeof v === "object") {
    if (prof > 3) return "objeto";
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, forma(x, prof + 1)]));
  }
  return v === null ? "null" : typeof v;
}

Deno.serve(async (req) => {
  try {
    const [v] = await sql`select public.token_interno_valido(${req.headers.get("x-portal-interno") || ""}) as ok`;
    if (v?.ok !== true) return json({ erro: "não autorizado" }, 401);
    if (!Deno.env.get("GREENN_API_TOKEN")) return json({ erro: "GREENN_API_TOKEN não cadastrada" }, 500);
    const c = await req.json().catch(() => ({}));
    if (c.acao === "sonda") {
      const t = Deno.env.get("GREENN_API_TOKEN") || "";
      const out: Record<string, unknown> = { chave: { prefixo_grn_live: t.startsWith("grn_live_"), contem_grn_live: t.includes("grn_live_"), comeca_bearer: /^\s*bearer/i.test(t), aspas: /["']/.test(t), quebra_linha: /\n/.test(t), tamanho: t.length, depois_de_limpar: chave().length, limpa_ok: chave().startsWith("grn_live_") } };
      for (const p of ["/products", "/offers", "/sales?page=1&per_page=5", "/subscriptions?page=1&per_page=5", "/contracts?page=1&per_page=5"]) {
        const r = await get(p);
        const err = (r.corpo as { error?: { code?: string; message?: string } })?.error;
        out[p] = { status: r.status, forma: forma(r.corpo), ...(err ? { erro: `${err.code || ""} ${err.message || ""}`.slice(0, 200) } : {}) };
      }
      await sql`insert into public.greenn_sincronizacao (acao, resultado) values ('sonda', ${sql.json(out)})`;
      return json({ ok: true });
    }
    if (c.acao === "sonda2") {
      const [v1] = await sql`select id, client_id from public.greenn_vendas where client_id is not null order by pago_em desc nulls last limit 1`;
      const out: Record<string, unknown> = {};
      for (const p of [`/sales/${v1.id}`, `/clients/${v1.client_id}`, `/clients?page=1&per_page=2`, `/sales?page=1&per_page=2&include=client`, `/customers/${v1.client_id}`]) {
        const r = await get(p);
        const err = (r.corpo as { error?: { code?: string; message?: string } })?.error;
        out[p.replace(/\d+/g, "N")] = { status: r.status, forma: forma(r.corpo), ...(err ? { erro: `${err.code || ""} ${err.message || ""}`.slice(0, 200) } : {}) };
      }
      await sql`insert into public.greenn_sincronizacao (acao, resultado) values ('sonda2', ${sql.json(out)})`;
      return json({ ok: true });
    }
    if (c.acao === "sincronizar") {
      const inicio = Date.now();
      // Produtos (para saber o nome de cada venda e oferta).
      const produtos: Record<string, string> = {};
      for (let pg = 1; pg <= 20; pg++) {
        const r = await get(`/products?page=${pg}&per_page=100`);
        if (r.status !== 200) throw new Error(`produtos: ${r.status}`);
        const d = r.corpo as { data: { id: string; name: string }[]; meta: { last_page: number } };
        for (const x of d.data) produtos[String(x.id)] = x.name;
        if (pg >= d.meta.last_page) break;
      }
      // Ofertas.
      let nOf = 0;
      for (let pg = 1; pg <= 20; pg++) {
        const r = await get(`/offers?page=${pg}&per_page=100`);
        if (r.status !== 200) throw new Error(`ofertas: ${r.status}`);
        const d = r.corpo as { data: Record<string, unknown>[]; meta: { last_page: number } };
        const linhas = d.data.map((o) => ({ id: Number(o.id), product_id: String(o.product_id ?? ""), produto: produtos[String(o.product_id)] ?? null,
          nome: String(o.name ?? ""), valor: Number(o.amount ?? 0), periodo: o.period == null ? null : Number(o.period), cobrancas: o.charges == null ? null : Number(o.charges),
          metodo: String(o.method ?? ""), hash: String(o.hash ?? ""), ativo: !!o.active, sincronizado_em: new Date() }));
        if (linhas.length) await sql`insert into public.greenn_ofertas ${sql(linhas)} on conflict (id) do update set
          product_id = excluded.product_id, produto = excluded.produto, nome = excluded.nome, valor = excluded.valor, periodo = excluded.periodo,
          cobrancas = excluded.cobrancas, metodo = excluded.metodo, hash = excluded.hash, ativo = excluded.ativo, sincronizado_em = excluded.sincronizado_em`;
        nOf += linhas.length;
        if (pg >= d.meta.last_page) break;
      }
      // Vendas (histórico completo).
      let nV = 0; let paginas = 0;
      const status: Record<string, number> = {};
      for (let pg = 1; pg <= 200; pg++) {
        const r = await get(`/sales?page=${pg}&per_page=100`);
        if (r.status !== 200) throw new Error(`vendas página ${pg}: ${r.status}`);
        const d = r.corpo as { data: Record<string, unknown>[]; meta: { last_page: number } };
        const linhas = d.data.map((v) => {
          status[String(v.status)] = (status[String(v.status)] || 0) + 1;
          return { id: Number(v.id), status: String(v.status ?? ""), total: Number(v.total ?? v.amount ?? 0), pago_em: v.paid_at ? new Date(String(v.paid_at)) : null,
            criado_em: v.created_at ? new Date(String(v.created_at)) : null, reembolsado_em: v.refunded_at ? new Date(String(v.refunded_at)) : null,
            metodo: String(v.method ?? ""), parcelas: v.installments == null ? null : Number(v.installments), offer_id: v.offer_id == null ? null : Number(v.offer_id),
            product_id: v.product_id == null ? null : String(v.product_id), produto: produtos[String(v.product_id)] ?? null,
            client_id: v.client_id == null ? null : Number(v.client_id), sincronizado_em: new Date() };
        });
        if (linhas.length) await sql`insert into public.greenn_vendas ${sql(linhas)} on conflict (id) do update set
          status = excluded.status, total = excluded.total, pago_em = excluded.pago_em, reembolsado_em = excluded.reembolsado_em,
          offer_id = excluded.offer_id, product_id = excluded.product_id, produto = excluded.produto, client_id = excluded.client_id, sincronizado_em = excluded.sincronizado_em`;
        nV += linhas.length; paginas = pg;
        if (pg >= d.meta.last_page) break;
      }
      // Detalhe das vendas do Master Business: comprador (só para achar o membro; nada pessoal é guardado),
      // assinatura e número da cobrança. Respeita o limite de 100 chamadas por minuto da Greenn.
      // 15/12/2026: as ofertas de cada membro ("ECOSSISTEMA MASTER BUSINESS - Fulano") ficam em produtos que a lista
      // /products não traz (produto vazio). Por isso a venda também entra pelo nome da oferta.
      const pend = await sql`select v.id from public.greenn_vendas v left join public.greenn_ofertas o on o.id = v.offer_id
        where (v.produto ilike '%master business%' or (o.nome ilike '%master business%' and o.nome !~* '(hospedagem|imers|simula)'))
          and (v.detalhado_em is null or (v.status not in ('paid','paid_externally','refunded') and v.detalhado_em < now() - interval '20 hours'))
        order by (v.status in ('paid','paid_externally')) desc, v.criado_em desc nulls last limit 150`;
      let nDet = 0, nLig = 0;
      for (const x of pend) {
        if (Date.now() - inicio > 120_000) break;
        const r = await get(`/sales/${x.id}`);
        await new Promise((ok) => setTimeout(ok, 650));
        if (r.status !== 200) continue;
        const d = r.corpo as { client?: { email?: string; document?: string; cellphone?: string }; subscription_id?: string | null; charge?: number | null; status?: string; fee?: number | null; seller_balance?: number | null };
        const [m] = await sql`select membro, ligacao from private.membro_por_contato(${d.client?.email ?? null}, ${d.client?.document ?? null}, ${d.client?.cellphone ?? null})`;
        // 15/12/2026: taxa da Greenn e valor líquido que fica para a empresa (seller_balance).
        await sql`update public.greenn_vendas set assinatura_id = ${d.subscription_id ? String(d.subscription_id) : null}, cobranca_num = ${d.charge ?? null},
          taxa = ${d.fee == null ? null : Number(d.fee)}, liquido = ${d.seller_balance == null ? null : Number(d.seller_balance)},
          membro_id = coalesce(${m?.membro ?? null}::uuid, membro_id), ligacao = coalesce(${m?.ligacao ?? null}, ligacao), detalhado_em = now() where id = ${x.id}`;
        nDet++; if (m?.membro) nLig++;
      }
      const [lig] = await sql`select private.ligar_vendas_greenn() as n`;
      const [esp] = await sql`select private.financeiro_espelhar() as n`;
      const [cob] = await sql`select private.atualizar_cobrancas() as n`;
      const resumo = { produtos: Object.keys(produtos).length, ofertas: nOf, vendas: nV, paginas, status, vendas_detalhadas: nDet, ligadas_pelo_comprador: nLig, vendas_ligadas_agora: lig.n, acompanhamentos_espelhados: esp.n, cobrancas_recalculadas: cob.n, segundos: Math.round((Date.now() - inicio) / 1000) };
      await sql`insert into public.greenn_sincronizacao (acao, resultado) values ('sincronizar', ${sql.json(resumo)})`;
      return json({ ok: true, ...resumo });
    }
    return json({ erro: "pedido inválido" }, 400);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await sql`insert into public.greenn_sincronizacao (acao, resultado) values ('erro', ${sql.json({ erro: msg.slice(0, 300) })})`.catch(() => {});
    return json({ erro: msg }, 500);
  }
});

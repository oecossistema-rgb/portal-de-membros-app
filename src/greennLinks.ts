// Links da Greenn de cada membro (18/12/2026). Só leitura: junta, a partir das ofertas e vendas já espelhadas
// da Greenn (greenn_ofertas / greenn_vendas, sincronizadas todo dia pela função greenn-api), todos os links de
// checkout ligados a um membro, para o campo de seleção da janela "Enviar link de pagamento".
// Ligação: (1) ofertas que o membro já comprou (venda ligada por e-mail, CPF ou telefone);
//          (2) ofertas com o nome do membro (primeiro nome + outro nome dele) ou o nome da empresa.
// A API da Greenn não tem lista de assinaturas nem de contratos (respondem 404): uma assinatura aparece como
// oferta recorrente (várias cobranças) ou como venda com assinatura.
import { supabase } from "./supabase";

export type GrupoLink = "assinatura" | "avulso" | "mesmo_valor";
export type LinkGreenn = { url: string; rotulo: string; grupo: GrupoLink; mesmo_valor: boolean; do_membro: boolean; via?: "venda" | "nome" | "empresa" };
export const GRUPO_LINK: Record<GrupoLink, string> = {
  assinatura: "Assinaturas e contratos recorrentes do membro",
  avulso: "Pagamentos avulsos do membro",
  mesmo_valor: "Outras ofertas com o mesmo valor",
};

type Oferta = { id: number; product_id: string; produto: string | null; nome: string; valor: number; cobrancas: number | null; hash: string };
type Venda = { offer_id: number | null; membro_id: string | null; assinatura_id: string | null; criado_em: string | null; pago_em: string | null; status: string };

const sem = (t: string) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const palavras = (t: string) => sem(t).split(/[^a-z0-9]+/).filter(Boolean);
const brl = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const GENERICO = new Set(["ecossistema", "master", "business"]);
const EMP_GENERICA = /ecossistema/;
const masterBusiness = (o: Oferta) => /master business/i.test(`${o.produto || ""} ${o.nome}`) && !/(hospedagem|patroc|business day|imers|ingresso|simula)/i.test(o.nome);

// Texto onde procurar o nome: o nome da oferta; se ele for genérico ("Ecossistema Master Business"), o nome do produto.
function textoOferta(o: Oferta) {
  const n = palavras(o.nome);
  return n.some((w) => !GENERICO.has(w) && w.length >= 3) ? n : palavras(o.produto || "");
}
function casaNome(o: Oferta, nome: string, empresa: string | null) {
  const t = textoOferta(o);
  const tk = palavras(nome);
  if (tk.length >= 2 && t.includes(tk[0]) && tk.slice(1).some((x) => x.length >= 4 && t.includes(x))) return "nome" as const;
  const emp = sem(empresa || "").trim();
  if (emp.length >= 5 && !EMP_GENERICA.test(emp) && sem(`${o.nome} ${o.produto || ""}`).includes(emp)) return "empresa" as const;
  return null;
}

export async function linksDoMembro(m: { id: string; nome: string; empresa: string | null }, valor: number): Promise<LinkGreenn[]> {
  const [{ data: of }, { data: vs }] = await Promise.all([
    supabase.from("greenn_ofertas").select("id, product_id, produto, nome, valor, cobrancas, hash").eq("ativo", true).neq("hash", ""),
    supabase.from("greenn_vendas").select("offer_id, membro_id, assinatura_id, criado_em, pago_em, status").not("offer_id", "is", null).limit(5000),
  ]);
  const ofertas = (of as Oferta[] | null) || [];
  const vendas = (vs as Venda[] | null) || [];
  const comAssinatura = new Set(vendas.filter((v) => v.assinatura_id).map((v) => v.offer_id));
  const ultimaCompra = new Map<number, string>();
  for (const v of vendas) if (v.membro_id === m.id && v.offer_id != null) {
    const d = v.pago_em || v.criado_em || "";
    if (d > (ultimaCompra.get(v.offer_id) || "")) ultimaCompra.set(v.offer_id, d);
  }
  const out: LinkGreenn[] = [];
  for (const o of ofertas) {
    if (!o.hash || !o.product_id) continue;
    const url = `https://payfast.greenn.com.br/${o.product_id}/offer/${o.hash}`;
    const mesmo = Math.abs(Number(o.valor) - valor) <= 1;
    const via = ultimaCompra.has(o.id) ? "venda" as const : casaNome(o, m.nome, m.empresa);
    const n = Number(o.cobrancas || 1);
    const valorTxt = n > 1 ? `${brl(Number(o.valor))} por mês (${n}x)` : brl(Number(o.valor));
    if (via) {
      const recorrente = n > 1 || comAssinatura.has(o.id);
      const origem = via === "venda" ? `comprou em ${dt(ultimaCompra.get(o.id))}` : via === "empresa" ? "nome da empresa" : "nome do membro";
      out.push({ url, grupo: recorrente ? "assinatura" : "avulso", mesmo_valor: mesmo, do_membro: true, via,
        rotulo: `${o.nome.trim()} · ${valorTxt} · ${origem}` });
    } else if (mesmo && n === 1 && masterBusiness(o) && !/ - /.test(o.nome) && !/\((?!adesão|sinal|80%|simulação)/i.test(o.nome)) {
      out.push({ url, grupo: "mesmo_valor", mesmo_valor: true, do_membro: false, rotulo: `${o.nome.trim()} · ${valorTxt}` });
    }
  }
  const ordem: Record<GrupoLink, number> = { avulso: 0, assinatura: 1, mesmo_valor: 2 };
  return out.sort((a, b) => ordem[a.grupo] - ordem[b.grupo] || Number(b.mesmo_valor) - Number(a.mesmo_valor) || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

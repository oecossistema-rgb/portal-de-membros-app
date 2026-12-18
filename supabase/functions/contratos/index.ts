// Função "contratos": contrato do membro NOVO, do formulário até as assinaturas na Autentique (23/11/2026).
//
// Público (sem login, só com o link que o membro recebeu no WhatsApp):
//   { acao: "formulario", token }          -> dados básicos para abrir o formulário
//   { acao: "responder", token, dados }    -> guarda as respostas, gera o contrato do modelo e manda para revisão
// Administradores (login):
//   { acao: "convidar", membro_id, socio? } -> cria o contrato e envia no WhatsApp o link do formulário
//   { acao: "reenviar_link", id }          -> manda o link do formulário de novo
//   { acao: "salvar_dados", id, dados }   -> equipe edita os dados (campos do formulário) e o texto é gerado de novo
//   { acao: "regerar", id }                -> refaz o texto a partir do modelo (descarta edições)
//   { acao: "enviar", id, teste? }         -> PDF + Autentique; cada assinante recebe o link pelo WhatsApp
//   { acao: "reenviar_assinatura", id }    -> manda de novo os links de assinatura de quem ainda não assinou
//   { acao: "verificar", id }              -> consulta as assinaturas agora
//   { acao: "voltar_revisao", id }         -> contrato enviado volta para revisão para editar (apaga o documento na Autentique)
//   { acao: "trocar_tipo", id, tipo }      -> na revisão: renovação (sem taxa) <-> novo contrato de adesão (com taxa)
//   { acao: "nova_adesao", id }            -> novo contrato com taxa de adesão para quem já tem cadastro (nasce em revisão)
//   { acao: "renovar", id }                -> renovação: mesma estrutura, sem a entrada, só a mensalidade (contrato antigo sem dados: começa pelo formulário)
//   { acao: "cancelar", id }               -> cancela (e tira o documento da Autentique, se já tiver ido)
//   { acao: "auditar_datas", aplicar? }    -> lê o PDF assinado de cada contrato antigo e acerta a vigência pela data escrita no documento
//   Renovar contrato antigo (sem dados do formulário): a IA lê o PDF assinado, preenche os dados e a renovação já nasce "Em revisão".
// Banco (cabeçalho x-portal-interno):
//   { varredura: true }                    -> a cada 10 min: confere assinaturas e reenvia ao Google Forms o que faltou
//   { acao: "importar_modelo", id }        -> monta o texto-modelo a partir de um contrato padrão já assinado na Autentique
//   { acao: "autentique_listar", pagina }  -> lista os documentos da Autentique (só leitura)
//   { acao: "autentique_texto", id }        -> texto do PDF original de um documento da Autentique (só leitura)
//   { acao: "importar_assinado", membro_id, autentique_id } -> traz um contrato antigo já assinado (PDF + vigência), sem mensagens
//   (e qualquer ação de administrador acima, para testes da equipe; o banco chama "convidar" quando o membro novo cria a senha)
// Membro novo logado: { acao: "meu_contrato" } -> em que passo está o contrato (tela de contrato em andamento)
// Avisos no grupo "GESTÃO DE CONTRATO": contrato gerado (para revisar/enviar) e contrato assinado por todos.
// Quando TODOS assinam: guarda o PDF assinado e dispara a mensagem de boas-vindas que já existe (cartão de membro).
// Segredos: AUTENTIQUE_TOKEN, ZAPI_INSTANCE_ID, ZAPI_TOKEN, ZAPI_CLIENT_TOKEN. Nenhum dado de membro fica no código.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { PDFDocument, PDFFont, rgb, StandardFonts } from "npm:pdf-lib@1.17.1";
import { extractText, getDocumentProxy } from "npm:unpdf@0.12.1";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-portal-interno" };
const resp = (s: number, c: unknown) => new Response(JSON.stringify(c), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const PORTAL = "https://portal.oecossistemabusiness.com";
const GOOGLE_FORM = "https://docs.google.com/forms/d/e/1FAIpQLSdjNoYX4JlZ10yqYnlXODxC4TyYLkrwEuVKyttkBXejgcRa9A/formResponse";

type Participante = {
  nome: string; whatsapp: string; email: string; nacionalidade: string; estado_civil: string; profissao: string;
  rg: string; orgao_emissor: string; documento: string; endereco: string; cidade: string; estado: string; cep: string;
};
type Dados = { participantes: Participante[]; pagamento: "avista" | "cartao" | "boleto" | "renovacao"; dia_boleto?: string };
type Assinatura = { nome: string; email?: string | null; papel: string; link: string | null; public_id: string; assinado_em: string | null; recusado_em: string | null; avisado: boolean; aviso?: string | null };
// deno-lint-ignore no-explicit-any
type Reg = Record<string, any>;

const PAGAMENTOS: Record<string, string> = {
  avista: "R$28.000 à vista",
  cartao: "12x de R$ 3.084,45 (Cartão de crédito)",
  boleto: "R$8.000 (Adesão) + 12x de R$1.835,00 (Boleto)",
  renovacao: "Renovação: 12x de R$1.835,00 (Boleto), sem adesão",
};

// ---------- utilidades ----------
// Nome completo com iniciais maiúsculas ("MONALISSA DE ABREU" → "Monalissa de Abreu").
const nomeBonito = (n: string) => (n || "").trim().toLowerCase().split(/\s+/)
  .map((w, i) => (i > 0 && ["de", "da", "das", "do", "dos", "e"].includes(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const primeiro = (n: string) => { const p = (n || "").trim().split(/\s+/)[0] || ""; return p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : ""; };
export function telefoneZapi(bruto: string): string {
  const d = (bruto || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) return d;
  return d.length === 10 || d.length === 11 ? `55${d}` : d;
}
async function zapiTexto(telefone: string, message: string): Promise<{ ok: boolean; erro?: string }> {
  const inst = Deno.env.get("ZAPI_INSTANCE_ID"), tok = Deno.env.get("ZAPI_TOKEN"), cli = Deno.env.get("ZAPI_CLIENT_TOKEN");
  if (!inst || !tok || !cli) return { ok: false, erro: "credenciais da Z-API não configuradas" };
  const phone = telefoneZapi(telefone);
  if (phone.length < 12) return { ok: false, erro: "sem WhatsApp válido" };
  try {
    const r = await fetch(`https://api.z-api.io/instances/${inst}/token/${tok}/send-text`, {
      method: "POST", headers: { "Content-Type": "application/json", "Client-Token": cli }, body: JSON.stringify({ phone, message }),
    });
    return r.ok ? { ok: true } : { ok: false, erro: `Z-API ${r.status}` };
  } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : String(e) }; }
}
// Avisos para o grupo de WhatsApp da equipe "GESTÃO DE CONTRATO" (o id do grupo fica em portal_config.contrato_grupo_whatsapp).
async function avisarGrupo(texto: string): Promise<{ ok: boolean; erro?: string }> {
  const { data } = await db.from("portal_config").select("valor").eq("chave", "contrato_grupo_whatsapp").maybeSingle();
  const grupo = (data?.valor || "").trim();
  if (!grupo) return { ok: false, erro: "grupo não configurado" };
  const inst = Deno.env.get("ZAPI_INSTANCE_ID"), tok = Deno.env.get("ZAPI_TOKEN"), cli = Deno.env.get("ZAPI_CLIENT_TOKEN");
  if (!inst || !tok || !cli) return { ok: false, erro: "credenciais da Z-API não configuradas" };
  try {
    const r = await fetch(`https://api.z-api.io/instances/${inst}/token/${tok}/send-text`, {
      method: "POST", headers: { "Content-Type": "application/json", "Client-Token": cli }, body: JSON.stringify({ phone: grupo, message: texto }),
    });
    if (!r.ok) console.error("aviso ao grupo", r.status, (await r.text()).slice(0, 200));
    return r.ok ? { ok: true } : { ok: false, erro: `Z-API ${r.status}` };
  } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : String(e) }; }
}
const PAGAMENTO_CURTO: Record<string, string> = { avista: "R$ 28.000 à vista", cartao: "12x de R$ 3.084,45 no cartão", boleto: "R$ 8.000 de adesão + 12x de R$ 1.835 no boleto", renovacao: "renovação: 12x de R$ 1.835 no boleto, sem adesão" };

const dataBR = (d?: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
const linhaEmpresa = (e?: string | null) => (e ? `\n🏢 ${e}` : "");

const dataExtenso = (d = new Date()) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Bahia", day: "numeric", month: "long", year: "numeric" }).format(d);

// ---------- Autentique ----------
async function gql(query: string, variables: Reg = {}): Promise<Reg> {
  const tok = Deno.env.get("AUTENTIQUE_TOKEN");
  if (!tok) throw new Error("AUTENTIQUE_TOKEN não cadastrado");
  const r = await fetch("https://api.autentique.com.br/v2/graphql", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` }, body: JSON.stringify({ query, variables }),
  });
  const j = await r.json().catch(() => ({}));
  if (j.errors?.length) throw new Error(`Autentique: ${j.errors.map((e: Reg) => e.message).join("; ")}`);
  return j.data || {};
}
async function criarDocumento(nome: string, pdf: Uint8Array, signers: Reg[], teste: boolean): Promise<Reg> {
  const tok = Deno.env.get("AUTENTIQUE_TOKEN");
  if (!tok) throw new Error("AUTENTIQUE_TOKEN não cadastrado");
  const query = `mutation($document: DocumentInput!, $signers: [SignerInput!]!, $file: Upload!) {
    createDocument(sandbox: ${teste ? "true" : "false"}, document: $document, signers: $signers, file: $file) {
      id name signatures { public_id name email action { name } link { short_link } }
    } }`;
  const fd = new FormData();
  fd.append("operations", JSON.stringify({ query, variables: { document: { name: nome, refusable: true }, signers, file: null } }));
  fd.append("map", JSON.stringify({ file: ["variables.file"] }));
  fd.append("file", new Blob([pdf], { type: "application/pdf" }), "contrato.pdf");
  const r = await fetch("https://api.autentique.com.br/v2/graphql", { method: "POST", headers: { Authorization: `Bearer ${tok}` }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (j.errors?.length || !j.data?.createDocument) throw new Error(`Autentique: ${(j.errors || []).map((e: Reg) => e.message).join("; ") || r.status}`);
  return j.data.createDocument;
}
const consultarDocumento = (id: string) => gql(`query($id: UUID!) { document(id: $id) {
  id files { signed } signatures { public_id name email action { name } link { short_link } signed { created_at } rejected { created_at } } } }`, { id });
// Link de assinatura de quem recebe por e-mail (a Autentique manda o e-mail; o mesmo link vai também pelo WhatsApp).
async function linkDe(publicId: string): Promise<string | null> {
  try { const d = await gql(`mutation { createLinkToSignature(public_id: "${publicId}") { short_link } }`); return d.createLinkToSignature?.short_link || null; }
  catch (e) { console.error("link de assinatura", e); return null; }
}

// ---------- modelo do contrato ----------
// Junta as linhas quebradas do PDF em parágrafos (cada cláusula, item, alínea e linha de assinatura vira um parágrafo).
const INICIO = /^(CLÁUSULA|\d+(\.\d+)*\.\s|[a-j]\)\s|Favorecido:|Banco:|AG:|CC:|CNPJ:|PIX|Salvador, capital|_{5,}|\(CONTRATANTE|ECOSSISTEMA MASTER BUSINESS LTDA$|\(CONTRATADA\)|TESTEMUNHA:|CPF:|De outro lado|Pelo presente|19\.)/;
export function paragrafos(bruto: string): string[] {
  const out: string[] = [];
  for (const l of bruto.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
    if (!out.length || INICIO.test(l)) out.push(l);
    else out[out.length - 1] += " " + l;
  }
  return out;
}
// Do contrato padrão, guarda tudo a partir da CONTRATADA, com marcadores no que muda de um membro para outro.
export function montarModelo(bruto: string): string {
  const ps = paragrafos(bruto.slice(bruto.indexOf("De outro lado")));
  const out: string[] = [];
  for (const p of ps) {
    if (/^5\.1\.\s/.test(p)) out.push("{{CLAUSULA_5_1}}");
    else if (/^6\.1\.\s/.test(p)) out.push("{{PAGAMENTO}}");
    else if (/^6\.[234]\.\s/.test(p)) continue; // fazem parte do bloco de pagamento
    else if (/^Salvador, capital/.test(p)) out.push("Salvador, capital da Bahia, {{DATA}}.");
    else out.push(p);
  }
  return out.join("\n\n");
}

function cabecalho(ps: Participante[], titulo = "CONTRATO DE ADESÃO À COMUNIDADE EMPRESARIAL PRIVADA\nECOSSISTEMA MASTER BUSINESS"): string {
  const bloco = (p: Participante) => [
    `Nome Completo: ${p.nome}`, `Contato: ${p.whatsapp}`, `E-mail: ${p.email}`, `Nacionalidade: ${p.nacionalidade}`,
    `Estado Civil: ${p.estado_civil}`, `Profissão/Ocupação: ${p.profissao}`, `CPF/ME: ${p.documento}`, `RG/Identidade: ${p.rg}`,
    `Órgão Emissor: ${p.orgao_emissor}`, `Endereço: ${p.endereco}${p.cep ? `, CEP ${p.cep}` : ""}`, `Cidade: ${p.cidade}`, `Estado: ${p.estado}`,
  ].join("\n");
  const partes = [titulo, "De um lado PARTICIPANTE / CONTRATANTE:"];
  if (ps.length > 1) ps.forEach((p, i) => { partes.push(`${i + 1}º PARTICIPANTE`); partes.push(bloco(p)); });
  else partes.push(bloco(ps[0]));
  return partes.join("\n\n");
}

const DIAS: Record<string, string> = { "05": "5 (cinco)", "10": "10 (dez)", "15": "15 (quinze)" };
function pagamento(d: Dados): { c51: string; bloco: string } {
  const c63 = "6.3. O pagamento da Taxa de adesão garantirá o ingresso de até 2 (dois) PARTICIPANTES, desde que sejam sócios da mesma empresa ou casal.";
  if (d.pagamento === "avista") return {
    c51: "5.1. A remuneração pelo acesso ao ECOSSISTEMA na modalidade EXCLUSIVE se dará através do pagamento do valor total de R$ 28.000,00 (vinte e oito mil reais), pago à vista.",
    bloco: [
      "6.1. O PARTICIPANTE pagará para a CONTRATADA o valor total de R$ 28.000,00 (vinte e oito mil reais), à vista, via transferência bancária (pix), cartão de crédito ou boleto disponibilizado pela CONTRATADA, quitando de uma só vez a taxa de adesão e o valor residual.",
      "6.2. Por se tratar de pagamento à vista, não haverá parcelas a pagar.",
      c63,
      "6.4. Embora a adesão permita duas cadeiras, o valor deste contrato deverá ser pago individualmente por cada PARTICIPANTE, nos termos desta cláusula.",
    ].join("\n\n"),
  };
  if (d.pagamento === "cartao") return {
    c51: "5.1. A remuneração pelo acesso ao ECOSSISTEMA na modalidade EXCLUSIVE se dará através do pagamento do valor total de R$ 28.000,00 (vinte e oito mil reais), que poderá ser parcelado no cartão de crédito.",
    bloco: [
      "6.1. O PARTICIPANTE pagará para a CONTRATADA o valor total de R$ 28.000,00 (vinte e oito mil reais) em 12 (doze) parcelas de R$ 3.084,45 (três mil e oitenta e quatro reais e quarenta e cinco centavos) no cartão de crédito.",
      "6.2. Os juros cobrados pela operadora do cartão de crédito pelo parcelamento são de responsabilidade do PARTICIPANTE e já estão incluídos no valor das parcelas descrito no item 6.1.",
      c63,
      "6.4. Embora a adesão permita duas cadeiras, o valor deste contrato deverá ser pago individualmente por cada PARTICIPANTE, nos termos desta cláusula.",
    ].join("\n\n"),
  };
  const dia = DIAS[d.dia_boleto || ""] || "";
  return {
    c51: "5.1. A remuneração pelo acesso ao ECOSSISTEMA na modalidade EXCLUSIVE se dará através do pagamento do valor total de R$ 30.020,00 (trinta mil e vinte reais), que serão pagos através de uma taxa de adesão, mais parcelamento.",
    bloco: [
      "6.1. O PARTICIPANTE pagará para a CONTRATADA a título de taxa de adesão o valor de R$ 8.000,00 (oito mil reais), via transferência bancária (pix), cartão de crédito ou boleto disponibilizado pela CONTRATADA.",
      `6.2. O valor residual de R$ 22.020,00 (vinte e dois mil e vinte reais) poderá ser pago em até 12 parcelas iguais e sucessivas no valor de R$ 1.835,00 (um mil oitocentos e trinta e cinco reais), por boleto${dia ? `, com vencimento no dia ${dia} de cada mês` : ""}.`,
      c63,
      "6.4. Embora a adesão permita duas cadeiras, o valor residual de R$ 22.020,00 (vinte e dois mil e vinte reais) deverá ser pago individualmente por cada PARTICIPANTE, nos termos desta cláusula.",
    ].join("\n\n"),
  };
}

// Renovação (item 6.8: quem renova não paga a taxa de adesão): mesma estrutura do contrato, só sem a entrada.
// Fica só a mensalidade: 12x de R$ 1.835,00 no boleto (R$ 22.020,00), no dia escolhido pelo membro.
// Renovação (05/12/2026, Rodrigo): a vigência emenda no contrato que venceu — começa no dia em que o anterior terminou —
// e fica ESCRITA na cláusula 3.2. O portal lê a vigência dali (gatilho contrato_vigencia), não da assinatura.
type Vig = { ini: string; fim: string };
const brData = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
async function vigenciaRenovacao(anteriorId: string): Promise<Vig | null> {
  const { data } = await db.from("contratos").select("vigencia_fim").eq("id", anteriorId).maybeSingle();
  if (!data?.vigencia_fim) return null;
  const ini = String(data.vigencia_fim).slice(0, 10);
  const [a, m, d] = ini.split("-").map(Number);
  const f = new Date(Date.UTC(a + 1, m - 1, d));
  return { ini, fim: f.toISOString().slice(0, 10) };
}
// Datas que a equipe já deixou escritas na 3.2 (talvez editadas à mão): refazer o texto não pode apagar.
function vigenciaDoTexto(t?: string | null): Vig | null {
  const r = String(t || "").match(/vigência de doze meses, de (\d{2})\/(\d{2})\/(\d{4}) a (\d{2})\/(\d{2})\/(\d{4})/);
  return r ? { ini: `${r[3]}-${r[2]}-${r[1]}`, fim: `${r[6]}-${r[5]}-${r[4]}` } : null;
}
async function textoContrato(k: Reg, d: Dados): Promise<string> {
  return k.renovacao_de ? gerarTextoRenovacao(await modelo(), d, vigenciaDoTexto(k.texto) || await vigenciaRenovacao(k.renovacao_de)) : gerarTexto(await modelo(), d, vigenciaDoTexto(k.texto));
}
export function gerarTextoRenovacao(modelo: string, d: Dados, vig?: Vig | null): string {
  const dia = DIAS[d.dia_boleto || ""] || "";
  const c51 = "5.1. A remuneração pelo acesso ao ECOSSISTEMA na modalidade EXCLUSIVE, em renovação, se dará através do pagamento do valor total de R$ 22.020,00 (vinte e dois mil e vinte reais), sem taxa de adesão, nos termos do item 6.8.";
  const bloco = [
    "6.1. Por se tratar de renovação de contrato, o PARTICIPANTE fica desobrigado do pagamento da taxa de adesão, nos termos do item 6.8.",
    `6.2. O valor total de R$ 22.020,00 (vinte e dois mil e vinte reais) poderá ser pago em até 12 parcelas iguais e sucessivas no valor de R$ 1.835,00 (um mil oitocentos e trinta e cinco reais), por boleto, com vencimento no dia ${dia || "____"} de cada mês.`,
    "6.3. A renovação mantém o ingresso de até 2 (dois) PARTICIPANTES, desde que sejam sócios da mesma empresa ou casal.",
    "6.4. Embora a renovação permita duas cadeiras, o valor deste contrato deverá ser pago individualmente por cada PARTICIPANTE, nos termos desta cláusula.",
  ].join("\n\n");
  // Renovação não tem entrada: as cláusulas que falam da taxa de adesão como cobrança saem ou viram a versão de renovação (01/12/2026).
  const corpo = modelo.replace("{{CLAUSULA_5_1}}", c51).replace("{{PAGAMENTO}}", bloco).replace("{{DATA}}", dataExtenso())
    .split("\n\n").map((p) => {
      if (/^5\.2\.\s/.test(p) && /taxa de adesão/i.test(p)) return "5.2. Por se tratar de renovação, não há cobrança de taxa de adesão.";
      if (/^7\.1\.\s/.test(p) && /taxa de adesão/i.test(p)) return "7.1. A inadimplência da primeira parcela em até 5 (cinco) dias após o seu vencimento impedirá a continuidade do membro no Ecossistema.";
      if (/^11\.2\.\s/.test(p) && /taxa de adesão/i.test(p)) return "11.2. A categoria EXCLUSIVE garante ao participante acesso total a todos os eventos, reuniões e encontros da CONTRATADA e, em renovação, é remunerada pelo valor de R$ 22.020,00 (vinte e dois mil e vinte reais), sem taxa de adesão, nos termos do item 6.8.";
      if (/^8\.4\.\s/.test(p)) return p.replace(/devolução da taxa de adesão ou /i, "");
      if (vig && /^3\.2\.\s/.test(p)) return `3.2. Por se tratar de renovação, o presente contrato terá vigência de doze meses, de ${brData(vig.ini)} a ${brData(vig.fim)}, em continuidade ao contrato anterior.`;
      return p;
    }).join("\n\n");
  return `${cabecalho(d.participantes)}\n\n${corpo}`;
}

export function gerarTexto(modelo: string, d: Dados, vig?: Vig | null): string {
  const p = pagamento(d);
  const v = vig || vigenciaNova();
  // Vigência escrita no contrato (05/12/2026): 12 meses a partir da data do contrato, na cláusula 3.2 (fica em vermelho na revisão).
  const corpo = modelo.replace("{{CLAUSULA_5_1}}", p.c51).replace("{{PAGAMENTO}}", p.bloco).replace("{{DATA}}", dataExtenso())
    .split("\n\n").map((x) => /^3\.2\.\s/.test(x) ? `3.2. O presente contrato terá vigência de doze meses, de ${brData(v.ini)} a ${brData(v.fim)}.` : x).join("\n\n");
  return `${cabecalho(d.participantes)}\n\n${corpo}`;
}
// Hoje (horário da Bahia) até o mesmo dia do ano que vem.
function vigenciaNova(): Vig {
  const ini = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  const [a, m, d] = ini.split("-").map(Number);
  return { ini, fim: new Date(Date.UTC(a + 1, m - 1, d)).toISOString().slice(0, 10) };
}

// ---------- PDF ----------
export async function gerarPdf(texto: string, titulo: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(titulo);
  const fonte = await pdf.embedFont(StandardFonts.Helvetica), negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cache = new Map<string, boolean>();
  const limpa = (s: string, f: PDFFont) => [...s.replace(/\t/g, " ")].map((ch) => {
    if (ch === "\n") return ch; // quebra de linha é tratada na hora de montar as linhas
    if (!cache.has(ch)) { try { f.encodeText(ch); cache.set(ch, true); } catch { cache.set(ch, false); } }
    return cache.get(ch) ? ch : ch === "‑" ? "-" : "";
  }).join("");
  const A4: [number, number] = [595.28, 841.89], M = 62, LARG = A4[0] - 2 * M, TAM = 10.5, LH = 14.6;
  let pag = pdf.addPage(A4), y = A4[1] - M;
  const nova = () => { pag = pdf.addPage(A4); y = A4[1] - M; };
  const linhas = (t: string, f: PDFFont, tam: number) => {
    const out: string[] = [];
    for (const bruta of t.split("\n")) {
      let atual = "";
      for (const w of bruta.split(/\s+/).filter(Boolean)) {
        const teste = atual ? `${atual} ${w}` : w;
        if (f.widthOfTextAtSize(teste, tam) > LARG && atual) { out.push(atual); atual = w; } else atual = teste;
      }
      out.push(atual);
    }
    return out;
  };
  const blocos = texto.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  blocos.forEach((b, i) => {
    const titulo = i === 0;
    const forte = titulo || /^CLÁUSULA/.test(b) || /^(\dº PARTICIPANTE|De um lado|De outro lado a CONTRATADA:)/.test(b);
    const f = forte ? negrito : fonte, tam = titulo ? 12.5 : TAM;
    const ls = linhas(limpa(b, f), f, tam);
    if (/^CLÁUSULA/.test(b) && y - LH * (ls.length + 2) < M) nova(); // título de cláusula não fica sozinho no pé da página
    for (const l of ls) {
      if (y < M + LH) nova();
      const w = f.widthOfTextAtSize(l, tam);
      pag.drawText(l, { x: titulo ? (A4[0] - w) / 2 : M, y, size: tam, font: f, color: rgb(0.1, 0.1, 0.1) });
      y -= titulo ? LH * 1.25 : LH;
    }
    y -= titulo ? LH : LH * 0.55;
  });
  const n = pdf.getPageCount();
  pdf.getPages().forEach((p, i) => p.drawText(`${i + 1}/${n}`, { x: A4[0] - M - 20, y: 30, size: 8, font: fonte, color: rgb(0.5, 0.5, 0.5) }));
  return await pdf.save();
}

// ---------- Google Forms (mesma planilha de sempre) ----------
// Pergunta da data do boleto: é obrigatória no Google. Boleto e renovação mandam o dia; à vista e cartão mandam "Não se aplica".
const NAO_SE_APLICA = "Não se aplica (à vista ou cartão)";
type PerguntaGoogle = { titulo: string; entrada: string; obrigatoria: boolean; opcoes: string[] | null };
// Lê o formulário do Google ao vivo (perguntas, obrigatórias e textos das opções) para conferir antes de enviar.
async function perguntasGoogle(): Promise<PerguntaGoogle[] | null> {
  try {
    const html = await (await fetch(GOOGLE_FORM.replace("/formResponse", "/viewform"))).text();
    const ini = html.indexOf("FB_PUBLIC_LOAD_DATA_ = ");
    if (ini < 0) return null;
    const fim = html.indexOf(";</script>", ini);
    const dados = JSON.parse(html.slice(ini + "FB_PUBLIC_LOAD_DATA_ = ".length, fim));
    const out: PerguntaGoogle[] = [];
    for (const q of dados?.[1]?.[1] || []) {
      const campo = q?.[4]?.[0];
      if (!campo) continue;
      out.push({ titulo: String(q[1] || "").trim(), entrada: `entry.${campo[0]}`, obrigatoria: campo[2] === 1,
        opcoes: Array.isArray(campo[1]) ? campo[1].map((o: Reg) => String(o[0])) : null });
    }
    return out;
  } catch { return null; }
}
// Explica exatamente o que está errado entre o que o portal manda e o formulário do Google (null = tudo certo).
function conferirGoogle(perguntas: PerguntaGoogle[], envio: URLSearchParams): string | null {
  for (const q of perguntas) {
    const v = envio.get(q.entrada);
    if (q.obrigatoria && !v) return `No formulário do Google "Dados do Contrato", a pergunta "${q.titulo}" é obrigatória e o portal não tem essa resposta. Peça ao suporte para o portal passar a responder essa pergunta (ou deixe-a como estava).`;
    if (v && q.opcoes && !q.opcoes.includes(v)) return `No formulário do Google "Dados do Contrato", a pergunta "${q.titulo}" não tem a opção "${v}" (o texto da opção foi mudado ou apagado). Volte o texto da opção exatamente assim no Google.`;
  }
  return null;
}
async function espelharGoogle(d: Dados): Promise<{ ok: boolean; erro?: string }> {
  try {
    const perguntas = await perguntasGoogle();
    for (const p of d.participantes) {
      const f = new URLSearchParams({
        emailAddress: p.email, "entry.692920242": p.nome, "entry.1154968108": p.whatsapp, "entry.1278937806": p.email,
        "entry.1838407065": p.estado_civil, "entry.1162731604": p.profissao, "entry.1689548781": [p.rg, p.orgao_emissor].filter(Boolean).join(" - "),
        "entry.851467681": p.documento, "entry.84396485": [p.endereco, `${p.cidade} - ${p.estado}`, p.nacionalidade ? `Nacionalidade: ${p.nacionalidade}` : ""].filter(Boolean).join("\n"),
        "entry.191929612": p.cep, "entry.1607657276": PAGAMENTOS[d.pagamento],
        "entry.50116861": (d.pagamento === "boleto" || d.pagamento === "renovacao") && d.dia_boleto ? `Dia ${d.dia_boleto} de cada mês` : NAO_SE_APLICA,
      });
      if (perguntas) { const problema = conferirGoogle(perguntas, f); if (problema) return { ok: false, erro: problema }; }
      const r = await fetch(GOOGLE_FORM, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: f });
      if (!r.ok) return { ok: false, erro: `O Google recusou os dados (código ${r.status}). Provavelmente o formulário "Dados do Contrato" foi alterado. O contrato não é afetado; o portal tenta de novo a cada 10 minutos.` };
    }
    return { ok: true };
  } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : String(e) }; }
}

// ---------- validação do formulário ----------
const CAMPOS_DOC = ["nome", "whatsapp", "email", "nacionalidade", "estado_civil", "profissao", "rg", "orgao_emissor", "documento", "endereco", "cidade", "estado", "cep"];
const CAMPOS: (keyof Participante)[] = ["nome", "whatsapp", "email", "nacionalidade", "estado_civil", "profissao", "rg", "orgao_emissor", "documento", "endereco", "cidade", "estado", "cep"];
function validar(bruto: Reg, renovacao = false): { dados?: Dados; erro?: string } {
  const ps = Array.isArray(bruto?.participantes) ? bruto.participantes : [];
  if (ps.length < 1 || ps.length > 2) return { erro: "participantes inválidos" };
  const participantes: Participante[] = [];
  for (const p of ps.slice(0, 2)) {
    const x = {} as Participante;
    for (const c of CAMPOS) {
      const v = String(p?.[c] ?? "").trim().slice(0, 300);
      if (!v) return { erro: `preencha todos os campos (${c})` };
      x[c] = v;
    }
    if (!/^\S+@\S+\.\S+$/.test(x.email)) return { erro: "e-mail inválido" };
    if (x.documento.replace(/\D/g, "").length < 11) return { erro: "CPF ou CNPJ inválido" };
    participantes.push(x);
  }
  const pg = String(bruto?.pagamento || "");
  if (!(renovacao ? ["renovacao"] : ["avista", "cartao", "boleto"]).includes(pg)) return { erro: "escolha a forma de pagamento" };
  const dia = String(bruto?.dia_boleto || "");
  const comDia = pg === "boleto" || pg === "renovacao";
  if (comDia && !["05", "10", "15"].includes(dia)) return { erro: "escolha a melhor data do boleto" };
  return { dados: { participantes, pagamento: pg as Dados["pagamento"], ...(comDia ? { dia_boleto: dia } : {}) } };
}

// Conferência dos dados de quem assina (05/12/2026): o mesmo critério do formulário (verde/vermelho).
function cpfOk(c: string) {
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); return ((s * 10) % 11) % 10; };
  return dv(9) === +c[9] && dv(10) === +c[10];
}
function cnpjOk(c: string) {
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (n: number) => { const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < n; i++) s += +c[i] * w[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === +c[12] && dv(13) === +c[13];
}
function erroParticipante(p: Participante): string | null {
  const d = String(p.documento || "").replace(/\D/g, "");
  if (d.length === 11 && !cpfOk(d)) return "CPF inválido (os números não conferem)";
  if (d.length === 14 && !cnpjOk(d)) return "CNPJ inválido (os números não conferem)";
  if (d.length !== 11 && d.length !== 14) return `CPF/CNPJ com ${d.length} números (CPF tem 11, CNPJ 14)`;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(p.email || "").trim())) return "e-mail inválido";
  const f = String(p.whatsapp || "").replace(/\D/g, "").length;
  if (f < 10 || f > 13) return "telefone inválido (com DDD)";
  return null;
}

// ---------- leitura do documento assinado (01/12/2026) ----------
// Lê o PDF assinado (ou o original da Autentique) e tira, com IA: participantes e as datas escritas no contrato.
// O resultado fica guardado em contratos.documento_lido (não lê de novo à toa).
const FERRAMENTA_DOC = {
  name: "contrato_lido",
  description: "Dados do contrato de adesão ao Ecossistema Master Business, tirados do texto do documento.",
  input_schema: {
    type: "object",
    properties: {
      participantes: { type: "array", items: { type: "object", properties: Object.fromEntries(CAMPOS_DOC.map((c) => [c, { type: "string" }])) } },
      data_documento: { type: "string", description: "Data escrita no contrato (local e data, ao final), AAAA-MM-DD. Vazio se não houver." },
      vigencia_inicio: { type: "string", description: "Início da vigência escrito no contrato, AAAA-MM-DD. Vazio se não estiver escrito." },
      vigencia_fim: { type: "string", description: "Fim da vigência escrito no contrato, AAAA-MM-DD. Vazio se não estiver escrito." },
      prazo_meses: { type: "number", description: "Prazo do contrato em meses, se escrito (ex.: 12)." },
      observacao: { type: "string", description: "Algo que chame atenção (ex.: data rasurada, dois documentos). Pode ficar vazio." },
    },
    required: ["participantes", "data_documento"],
  },
};
async function pdfDoContrato(k: Reg): Promise<Uint8Array | null> {
  if (k.assinado_path) {
    const { data } = await db.storage.from("contratos").download(k.assinado_path);
    if (data) return new Uint8Array(await data.arrayBuffer());
  }
  if (k.autentique_id) {
    const { document: d } = await gql("query($id: UUID!) { document(id: $id) { files { original } } }", { id: k.autentique_id });
    if (d?.files?.original) return new Uint8Array(await (await fetch(d.files.original)).arrayBuffer());
  }
  return null;
}
async function lerDocumento(k: Reg, forcar = false): Promise<Reg | null> {
  if (k.documento_lido && !forcar) return k.documento_lido;
  const pdf = await pdfDoContrato(k);
  if (!pdf) return null;
  const { text } = await extractText(await getDocumentProxy(pdf), { mergePages: true });
  const texto = String(text || "").slice(0, 60000);
  if (texto.length < 200) return null;
  const chave = Deno.env.get("ANTHROPIC_API_KEY");
  if (!chave) throw new Error("ANTHROPIC_API_KEY não configurada");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: Deno.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-5", max_tokens: 2000, tools: [FERRAMENTA_DOC], tool_choice: { type: "auto" }, // o modelo atual não aceita ferramenta forçada; o pedido manda usar a ferramenta
      system: "Você lê contratos assinados. Copie os dados exatamente como estão escritos no documento; não invente. Datas no formato AAAA-MM-DD. Ignore as datas do registro de assinaturas eletrônicas (página de log da Autentique): use só as datas escritas no corpo do contrato.",
      messages: [{ role: "user", content: `Responda usando a ferramenta contrato_lido.\n\nTexto do contrato:\n\n${texto}` }],
    }),
  });
  if (!r.ok) throw new Error(`ia_${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json();
  try {
    const u = j?.usage || {};
    await db.from("portal_uso_ia").insert({ funcao: "contratos-leitura", modelo: j?.model || "", entrada: u.input_tokens || 0, saida: u.output_tokens || 0, cache_leitura: 0, cache_escrita: 0 });
  } catch { /* */ }
  const t = (j.content || []).find((c: Reg) => c.type === "tool_use");
  if (!t) return null;
  const lido = { ...t.input, lido_em: new Date().toISOString() };
  await db.from("contratos").update({ documento_lido: lido }).eq("id", k.id);
  return lido;
}
const dataOk = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null;
const somaMeses = (iso: string, n: number) => { const [a, m, d] = iso.split("-").map(Number); const x = new Date(Date.UTC(a, m - 1 + n, d)); return x.toISOString().slice(0, 10); };
async function auditarDatas(aplicar: boolean, limite = 3): Promise<Reg[]> {
  let novas = 0; // leituras novas por chamada (cada PDF pesa; o resto fica para a próxima chamada)
  // Também os trazidos da Autentique ainda sem assinatura do membro (05/12/2026: o Rodrigo pediu para subir assim mesmo).
  const { data: lista } = await db.from("contratos").select("*").in("status", ["assinado", "enviado"]).is("texto", null).not("autentique_id", "is", null);
  const out: Reg[] = [];
  for (const k of lista || []) {
    try {
      if (!k.documento_lido && novas >= limite) { out.push({ id: k.id, resultado: "pendente" }); continue; }
      if (!k.documento_lido) novas++;
      const L = await lerDocumento(k);
      if (!L) { out.push({ id: k.id, resultado: "sem_documento" }); continue; }
      const ini = dataOk(L.vigencia_inicio) || dataOk(L.data_documento);
      if (!ini) { out.push({ id: k.id, resultado: "sem_data_no_documento", obs: L.observacao || null }); continue; }
      const fimDoc = dataOk(L.vigencia_fim);
      const fim = fimDoc && fimDoc > ini ? fimDoc : somaMeses(ini, Number(L.prazo_meses) || 12); // fim igual/antes do início = leitura errada
      if (ini === k.vigencia_inicio && fim === k.vigencia_fim) { out.push({ id: k.id, resultado: "ok", inicio: ini, fim }); continue; }
      if (!aplicar) { out.push({ id: k.id, resultado: "divergente", antes: { inicio: k.vigencia_inicio, fim: k.vigencia_fim }, depois: { inicio: ini, fim }, data_documento: L.data_documento || null, obs: L.observacao || null }); continue; }
      await db.from("contratos").update({
        vigencia_inicio: ini, vigencia_fim: fim,
        documento_lido: { ...L, vigencia_anterior: { inicio: k.vigencia_inicio, fim: k.vigencia_fim }, corrigido_em: new Date().toISOString() },
      }).eq("id", k.id);
      out.push({ id: k.id, resultado: "corrigido", antes: { inicio: k.vigencia_inicio, fim: k.vigencia_fim }, depois: { inicio: ini, fim }, obs: L.observacao || null });
    } catch (e) { out.push({ id: k.id, resultado: "erro", erro: e instanceof Error ? e.message : String(e) }); }
  }
  return out;
}

// ---------- ações ----------
async function modelo(): Promise<string> {
  const { data } = await db.from("portal_config").select("valor").eq("chave", "contrato_modelo").maybeSingle();
  if (!data?.valor) throw new Error("modelo do contrato ainda não cadastrado");
  return data.valor;
}
async function membro(id: string): Promise<Reg | null> {
  const { data } = await db.from("membros").select("id, nome, email, telefone_whatsapp, ativo, empresa, cidade, estado").eq("id", id).maybeSingle();
  return data;
}
const linkFormulario = (token: string) => `${PORTAL}/#contrato/${token}`;

async function enviarConvite(c: Reg): Promise<{ ok: boolean; erro?: string }> {
  const m = await membro(c.membro_id);
  if (!m?.telefone_whatsapp) return { ok: false, erro: "membro sem WhatsApp no cadastro" };
  const p = primeiro(m.nome);
  const msg = c.renovacao_de
    ? `*Renovação do seu contrato · Ecossistema Master Business*${p ? `\n\nOlá, ${p}!` : ""}\n\n` +
      `Para preparar a renovação, confirme seus dados neste link (leva poucos minutos):\n${linkFormulario(c.token)}\n\n` +
      `Com os dados em mãos, nossa equipe prepara o contrato e você recebe o link para assinar. Seu acesso ao portal continua normal.`
    : `*Bem-vindo(a) ao Ecossistema Master Business${p ? `, ${p}` : ""}!* 🎉\n\n` +
    `O próximo passo é o seu contrato. Preencha seus dados neste link (leva poucos minutos):\n${linkFormulario(c.token)}\n\n` +
    `Com os dados em mãos, nossa equipe prepara o contrato e você recebe o link para assinar. Depois das assinaturas, seu acesso ao portal é liberado.`;
  const r = await zapiTexto(m.telefone_whatsapp, msg);
  await db.from("contratos").update(r.ok ? { formulario_enviado_em: new Date().toISOString(), whatsapp_erro: null } : { whatsapp_erro: r.erro }).eq("id", c.id);
  return r;
}

async function equipeAssinantes(): Promise<{ nome: string; acao: string; papel: string; tratamento?: string; whatsapp: string | null; email: string | null }[]> {
  const { data } = await db.from("portal_config").select("valor").eq("chave", "contrato_assinantes").maybeSingle();
  const lista: { nome: string; acao: string; papel: string; tratamento?: string }[] = JSON.parse(data?.valor || "[]");
  const out = [];
  for (const a of lista) {
    const { data: m } = await db.from("membros").select("telefone_whatsapp, email").ilike("nome", a.nome).limit(1).maybeSingle();
    out.push({ ...a, whatsapp: m?.telefone_whatsapp || null, email: (a as Reg).email || m?.email || null });
  }
  return out;
}

async function avisarAssinantes(c: Reg, assinaturas: Assinatura[]): Promise<Assinatura[]> {
  // Contrato trazido da Autentique (05/12/2026): não tem os dados no portal nem o link guardado. Os dados vêm do cadastro
  // do membro e o link de assinatura é pedido à Autentique na hora.
  let d = c.dados as Dados | null;
  if (!d?.participantes?.length) {
    const m = await membro(c.membro_id);
    d = { participantes: [{ nome: m?.nome || "", whatsapp: m?.telefone_whatsapp || "", email: m?.email || "" } as Participante], pagamento: "renovacao" } as Dados;
  }
  for (const a of assinaturas) if (!a.link && !a.assinado_em && a.public_id) a.link = await linkDe(a.public_id);
  const equipe = await equipeAssinantes();
  const nomeMembro = d.participantes.map((p) => p.nome).join(" e ");
  // Segurança: cada link de assinatura só vai para o WhatsApp da própria pessoa. Se dois assinantes do contrato tiverem o
  // mesmo número, nenhum dos dois recebe por WhatsApp (só por e-mail) e a tela do contrato avisa a equipe.
  const fim8 = (f?: string | null) => (f || "").replace(/\D/g, "").slice(-8);
  const fones = [...d.participantes.map((p) => fim8(p.whatsapp)), ...equipe.map((e) => fim8(e.whatsapp))].filter(Boolean);
  const repetido = (f: string) => fones.filter((x) => x === fim8(f)).length > 1;
  for (const a of assinaturas) {
    if (!a.link || a.assinado_em) continue;
    const mesmo = (n?: string | null, e?: string | null) => (!!a.email && !!e && a.email.toLowerCase() === e.toLowerCase()) || (!!a.nome && a.nome === n);
    let part = d.participantes.find((p) => mesmo(p.nome, p.email));
    const eq = equipe.find((e) => mesmo(e.nome, e.email));
    // Sócio de contrato importado (ex.: Sarah no contrato da Danila): acha o cadastro pelo e-mail da assinatura.
    if (!part && !eq && a.email) {
      const { data: outro } = await db.from("membros").select("nome, telefone_whatsapp, email").ilike("email", a.email).limit(1).maybeSingle();
      if (outro?.telefone_whatsapp) part = { nome: outro.nome, whatsapp: outro.telefone_whatsapp, email: outro.email } as Participante;
    }
    const fone = part?.whatsapp || eq?.whatsapp;
    if (!fone) continue;
    if (repetido(fone)) { a.aviso = "Mesmo WhatsApp de outro assinante: o link não foi pelo WhatsApp (só por e-mail)."; continue; }
    // Mensagem de 04/12/2026 (pedido do Rodrigo): chama cada pessoa pelo nome e diz em que papel ela assina.
    // Membro: nome completo (o cadastro não diz Sr./Sra.). Equipe: tratamento cadastrado em contrato_assinantes (Sr./Sra.).
    // Termo aditivo (18/12/2026): mesmas pessoas e mesmo caminho, só muda o nome do documento na mensagem.
    const msg = c.aditivo ? mensagemAditivo(c, a, part, eq, nomeMembro)
      : part
      ? `Olá, ${nomeBonito(part.nome)}!\n\nSeu contrato com o Ecossistema Master Business está pronto. Você assina como *contratante*.\n\n` +
        `Abra o link para assinar (a Autentique pede o seu CPF para confirmar que é você):\n${a.link}\n\n` +
        (c.origem === "formulario" ? "Assim que todos assinarem, você recebe o acesso ao portal." : "Seu acesso ao portal continua normal.")
      : (() => {
        const ola = `Olá, ${eq?.tratamento ? eq.tratamento + " " : ""}${primeiro(eq?.nome || a.nome)}!`;
        return /testemunha/i.test(a.papel)
          ? `${ola}\n\nVocê vai assinar como *testemunha* o contrato de *${nomeMembro}* com o Ecossistema Master Business.\n\nAbra o link para assinar como testemunha:\n${a.link}\n\n(O link também foi para o seu e-mail.)`
          : `${ola}\n\nO contrato de *${nomeMembro}* está pronto. Você assina pelo *Ecossistema Master Business (contratada)*.\n\nAbra o link para assinar:\n${a.link}\n\n(O link também foi para o seu e-mail.)`;
      })();
    const r = await zapiTexto(fone, msg);
    a.avisado = a.avisado || r.ok;
  }
  return assinaturas;
}

async function enviarAutentique(c: Reg, teste: boolean): Promise<Reg> {
  if (!c.texto || !c.dados) throw new Error("contrato ainda sem dados do formulário");
  const d = c.dados as Dados;
  const titulo = `${d.participantes.map((p) => p.nome).join(" & ")} - CONTRATO DE ECOSSISTEMA MASTER BUSINESS${teste ? " (TESTE)" : ""}`;
  const pdf = await gerarPdf(c.texto, titulo);
  const caminho = `${c.membro_id}/${c.id}${teste ? "-teste" : ""}.pdf`;
  await db.storage.from("contratos").upload(caminho, pdf, { contentType: "application/pdf", upsert: true });
  const equipe = await equipeAssinantes();
  // Equipe: assinatura pelo e-mail (a Autentique manda o e-mail) e pelo WhatsApp (o portal manda o link).
  const signer = (nome: string, email: string | null, acao: string) => (email ? { email: email.toLowerCase(), action: acao } : { name: nome, action: acao });
  // Membro (27/11/2026): assina pelo link que o portal manda no WhatsApp, sem depender de e-mail nem de login na Autentique,
  // com trava de CPF: só quem digitar o CPF do contrato consegue assinar (nem alguém da equipe logado na Autentique assina no
  // lugar dele). Documento que não é CPF (CNPJ): continua pelo e-mail, como antes.
  const membroSigner = (p: Participante) => {
    const cpf = (p.documento || "").replace(/\D/g, "");
    return cpf.length === 11 ? { name: p.nome, action: "SIGN", configs: { cpf } } : signer(p.nome, p.email, "SIGN");
  };
  const signers = [
    ...d.participantes.map((p) => membroSigner(p)),
    ...equipe.map((e) => signer(e.nome, e.email, e.acao)),
  ];
  const doc = await criarDocumento(titulo, pdf, signers, teste);
  const pessoas = [...d.participantes.map((p) => ({ nome: p.nome, email: p.email, papel: "Participante" })), ...equipe.map((e) => ({ nome: e.nome, email: e.email, papel: e.papel }))];
  const quem = (s: Reg) => pessoas.find((x) => (s.email && x.email && x.email.toLowerCase() === String(s.email).toLowerCase()) || (s.name && x.nome === s.name));
  let assinaturas: Assinatura[] = [];
  for (const s of (doc.signatures || []).filter((x: Reg) => x.action)) {
    const q = quem(s);
    assinaturas.push({ nome: q?.nome || s.name || s.email, email: s.email || q?.email || null, papel: q?.papel || "Assinante",
      link: s.link?.short_link || await linkDe(s.public_id), public_id: s.public_id, assinado_em: null, recusado_em: null, avisado: false });
  }
  assinaturas = await avisarAssinantes(c, assinaturas);
  const { data } = await db.from("contratos").update({
    status: "enviado", autentique_id: doc.id, autentique_teste: teste, arquivo_path: caminho, assinaturas, enviado_em: new Date().toISOString(), verificado_em: null,
  }).eq("id", c.id).select("*").single();
  return data!;
}

async function verificar(c: Reg): Promise<Reg> {
  if (!c.autentique_id) return c;
  const { document: doc } = await consultarDocumento(c.autentique_id);
  if (!doc) return c;
  const antes: Assinatura[] = c.assinaturas || [];
  const assinaturas: Assinatura[] = (doc.signatures || []).filter((s: Reg) => s.action).map((s: Reg) => {
    const a = antes.find((x) => x.public_id === s.public_id);
    return { nome: a?.nome || s.name || s.email, email: a?.email || s.email || null, papel: a?.papel || "Assinante", link: a?.link || s.link?.short_link || null, public_id: s.public_id,
      assinado_em: s.signed?.created_at || null, recusado_em: s.rejected?.created_at || null, avisado: a?.avisado || false, aviso: a?.aviso || null };
  });
  const tudo = assinaturas.length > 0 && assinaturas.every((a) => a.assinado_em);
  const mud: Reg = { assinaturas, verificado_em: new Date().toISOString() };
  if (tudo && c.status !== "assinado") {
    mud.status = "assinado";
    mud.assinado_em = new Date().toISOString();
    if (doc.files?.signed) {
      try {
        const b = new Uint8Array(await (await fetch(doc.files.signed)).arrayBuffer());
        const caminho = `${c.membro_id}/${c.id}-assinado.pdf`;
        await db.storage.from("contratos").upload(caminho, b, { contentType: "application/pdf", upsert: true });
        mud.assinado_path = caminho;
      } catch (e) { console.error("pdf assinado", e); }
    }
  }
  const { data } = await db.from("contratos").update(mud).eq("id", c.id).select("*").single();
  // Todas as assinaturas: libera o portal (agora é membro) e dispara o que já existe: cartão de membro; o onboarding vem no
  // próximo acesso. Teste não dispara.
  if (tudo && !c.autentique_teste) await db.from("membros").update({ contrato_pendente: false }).eq("id", c.membro_id);
  // Renovação: só avisa a equipe (o membro já tem acesso e já recebeu o cartão).
  if (tudo && c.renovacao_de && c.status !== "assinado" && !c.autentique_teste) {
    const m = await membro(c.membro_id);
    await avisarGrupo(`✅ *RENOVAÇÃO ASSINADA*\n\n👤 *${(c.dados?.participantes || []).map((p: Participante) => p.nome).join(" e ")}*${linhaEmpresa(m?.empresa)}\n` +
      `📅 Nova vigência: ${dataBR(data?.vigencia_inicio)} a ${dataBR(data?.vigencia_fim)}`);
  }
  if (tudo && !c.renovacao_de && !c.boas_vindas_em && !c.autentique_teste) {
    const m = await membro(c.membro_id);
    await avisarGrupo(`✅ *${c.origem === "adesao" ? "NOVA ADESÃO ASSINADA" : "CONTRATO ASSINADO"}*\n\n👤 *${(c.dados?.participantes || []).map((p: Participante) => p.nome).join(" e ")}*${linhaEmpresa(m?.empresa)}\n` +
      `📅 Vigência: ${dataBR(data?.vigencia_inicio)} a ${dataBR(data?.vigencia_fim)}\n\nPortal liberado e cartão de boas-vindas enviado.`);
    const { error } = await db.rpc("contrato_boas_vindas", { p_membro_id: c.membro_id });
    if (!error) await db.from("contratos").update({ boas_vindas_em: new Date().toISOString() }).eq("id", c.id);
    else console.error("boas-vindas", error.message);
  }
  return data || c;
}

async function varredura() {
  const feitos: unknown[] = [];
  const { data: enviados } = await db.from("contratos").select("*").eq("status", "enviado").not("autentique_id", "is", null);
  for (const c of enviados || []) {
    try { const n = await verificar(c); feitos.push({ id: c.id, status: n.status }); } catch (e) { feitos.push({ id: c.id, erro: String(e) }); }
  }
  // Aditivos aguardando assinatura (18/12/2026). Sem a tabela ainda, a consulta só volta vazia.
  const { data: aditivos } = await db.from("contrato_aditivos").select("*").eq("status", "enviado").not("autentique_id", "is", null);
  for (const a of aditivos || []) {
    try { const n = await verificarAditivo(a); feitos.push({ aditivo: a.id, status: n.status }); } catch (e) { feitos.push({ aditivo: a.id, erro: String(e) }); }
  }
  const { data: semGoogle } = await db.from("contratos").select("id, dados, observacoes").not("dados", "is", null).is("google_enviado_em", null).neq("status", "cancelado").limit(5);
  for (const c of semGoogle || []) {
    if (c.observacoes === "TESTE") continue;
    const g = await espelharGoogle(c.dados);
    await db.from("contratos").update(g.ok ? { google_enviado_em: new Date().toISOString(), google_erro: null } : { google_erro: g.erro }).eq("id", c.id);
  }
  return feitos;
}

async function souAdmin(req: Request): Promise<string | null> {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data: u } = await db.auth.getUser(jwt);
  if (!u?.user) return null;
  const { data: m } = await db.from("membros").select("id, is_admin, ativo").eq("auth_user_id", u.user.id).maybeSingle();
  return m?.ativo && m.is_admin ? m.id : null;
}

// ---------- termo aditivo (18/12/2026) ----------
// Aditivo em texto livre ligado a um contrato assinado ou aguardando assinaturas. Fica na tabela contrato_aditivos para não
// mexer no contrato que vale (vigência, renovação, boas-vindas). Assinam as mesmas partes do contrato, pela Autentique.
// Administradores:
//   { acao: "aditivo_sugerir", id, pedido? }          -> texto sugerido (a IA lê o contrato e a cobrança do membro e propõe datas e negociação)
//   { acao: "aditivo_criar", id, alteracoes }         -> cria o aditivo "Em revisão" (id = contrato original)
//   { acao: "aditivo_salvar", aditivo_id, alteracoes, participantes? } -> edita e refaz o texto
//   { acao: "aditivo_enviar", aditivo_id, teste? }    -> PDF + Autentique; cada assinante recebe o link no WhatsApp
//   { acao: "aditivo_reenviar", aditivo_id }          -> reenvia os links de quem ainda não assinou
//   { acao: "aditivo_verificar", aditivo_id }         -> confere as assinaturas agora
//   { acao: "aditivo_cancelar", aditivo_id }          -> cancela (e apaga na Autentique, se já foi)
//   { acao: "aditivo_reabrir", aditivo_id }           -> tira da assinatura (apaga na Autentique) e volta para revisão, para editar, salvar e reenviar
const TITULO_CONTRATO = "Contrato de Adesão à Comunidade Empresarial Privada Ecossistema Master Business";
const limparAlteracoes = (t: unknown) => String(t ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 20000);
const dataDoTextoIso = (t?: string | null): string | null => {
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const r = [...(t || "").matchAll(/(\d{1,2})\s+de\s+([A-Za-zçÇ]+)\s+de\s+(\d{4})/g)].at(-1);
  const m = r ? MESES.indexOf(r[2].toLowerCase()) : -1;
  return r && m >= 0 ? `${r[3]}-${String(m + 1).padStart(2, "0")}-${r[1].padStart(2, "0")}` : null;
};
// Como o aditivo cita o contrato original: data do documento e vigência, quando o portal sabe.
function referenciaOriginal(k: Reg): string {
  const data = dataOk(k.documento_lido?.data_documento) || dataDoTextoIso(k.texto) || null;
  const ini = k.vigencia_inicio ? String(k.vigencia_inicio) : null, fim = k.vigencia_fim ? String(k.vigencia_fim) : null;
  const partes = [data ? `firmado em ${brData(data)}` : k.status === "enviado" && k.enviado_em ? `enviado para assinatura em ${brData(String(k.enviado_em))}` : "",
    ini && fim ? `com vigência de ${brData(ini)} a ${brData(fim)}` : ""].filter(Boolean);
  return partes.length ? `, ${partes.join(", ")}` : "";
}
export function gerarTextoAditivo(modelo: string, numero: number, ps: Participante[], alteracoes: string, ref: string): string {
  const blocos = modelo.split("\n\n");
  const contratada = blocos.find((b) => /^De outro lado/.test(b)) || "De outro lado a CONTRATADA: ECOSSISTEMA MASTER BUSINESS LTDA, doravante denominada simplesmente como CONTRATADA.";
  const iAss = blocos.findIndex((b) => /^Salvador, capital/.test(b));
  const assinaturas = iAss >= 0 ? blocos.slice(iAss).join("\n\n").replace("{{DATA}}", dataExtenso())
    : `Salvador, capital da Bahia, ${dataExtenso()}.\n\n_________________________________________\n\n(CONTRATANTE/PARTICIPANTE)\n\n__________________________________________\n\nECOSSISTEMA MASTER BUSINESS LTDA\n\n(CONTRATADA)`;
  const titulo = `TERMO ADITIVO Nº ${numero} AO CONTRATO DE ADESÃO À COMUNIDADE EMPRESARIAL PRIVADA\nECOSSISTEMA MASTER BUSINESS`;
  return [
    cabecalho(ps, titulo),
    contratada,
    `As partes acima qualificadas, que celebraram entre si o ${TITULO_CONTRATO}${ref}, doravante denominado simplesmente CONTRATO ORIGINAL, resolvem firmar o presente Termo Aditivo nº ${numero}, que se regerá pelas cláusulas a seguir.`,
    "CLÁUSULA PRIMEIRA – DO OBJETO",
    "1.1. O presente Termo Aditivo acrescenta e/ou altera as seguintes disposições do CONTRATO ORIGINAL:",
    limparAlteracoes(alteracoes) || "____",
    "CLÁUSULA SEGUNDA – DA RATIFICAÇÃO",
    `2.1. Permanecem inalteradas e em pleno vigor todas as demais cláusulas e condições do CONTRATO ORIGINAL que não tenham sido expressamente modificadas por este Termo Aditivo, que passa a fazer parte integrante daquele.`,
    "E por estarem de acordo, assinam o presente Termo Aditivo eletronicamente.",
    assinaturas,
  ].join("\n\n");
}
// Partes do aditivo = partes do contrato: dados do portal; contrato antigo (sem dados) -> IA lê o PDF; sem PDF -> cadastro.
// O que faltar fica "____" e o envio é barrado até a equipe completar.
async function participantesDe(k: Reg): Promise<Participante[]> {
  let ps: Participante[] = ((k.dados?.participantes || []) as Participante[]).slice(0, 2);
  if (!ps.length) {
    try {
      const L = await lerDocumento(k);
      ps = (Array.isArray(L?.participantes) ? L!.participantes : []).filter((p: Reg) => p?.nome).slice(0, 2).map((p: Reg) => {
        const x = {} as Participante;
        for (const f of CAMPOS) x[f] = String(p?.[f] ?? "").trim().slice(0, 300);
        return x;
      });
    } catch (e) { console.error("leitura do contrato (aditivo)", e); }
  }
  const m = await membro(k.membro_id);
  if (!ps.length) ps = [{ nome: m?.nome || "" } as Participante];
  return ps.map((p, i) => {
    const x = { ...p } as Participante;
    if (i === 0 && !x.whatsapp && m?.telefone_whatsapp) x.whatsapp = m.telefone_whatsapp;
    if (i === 0 && !x.email && m?.email) x.email = m.email;
    if (i === 0 && !x.cidade && m?.cidade) x.cidade = m.cidade;
    if (i === 0 && !x.estado && m?.estado) x.estado = m.estado;
    for (const f of CAMPOS) if (!String(x[f] ?? "").trim()) x[f] = "____";
    return x;
  });
}
const limparParticipantes = (bruto: unknown): Participante[] => (Array.isArray(bruto) ? bruto : []).slice(0, 2).map((p: Reg) => {
  const x = {} as Participante;
  for (const f of CAMPOS) x[f] = String(p?.[f] ?? "").trim().slice(0, 300) || "____";
  return x;
});

function mensagemAditivo(c: Reg, a: Assinatura, part: Participante | undefined, eq: Reg | undefined, nomeMembro: string): string {
  const doc = `termo aditivo nº ${c.numero}`;
  if (part) return `Olá, ${nomeBonito(part.nome)}!\n\nO ${doc} ao seu contrato com o Ecossistema Master Business está pronto. Você assina como *contratante*.\n\n` +
    `Abra o link para assinar (a Autentique pede o seu CPF para confirmar que é você):\n${a.link}\n\nSeu acesso ao portal continua normal.`;
  const ola = `Olá, ${eq?.tratamento ? eq.tratamento + " " : ""}${primeiro(eq?.nome || a.nome)}!`;
  return /testemunha/i.test(a.papel)
    ? `${ola}\n\nVocê vai assinar como *testemunha* o ${doc} ao contrato de *${nomeMembro}* com o Ecossistema Master Business.\n\nAbra o link para assinar como testemunha:\n${a.link}\n\n(O link também foi para o seu e-mail.)`
    : `${ola}\n\nO ${doc} ao contrato de *${nomeMembro}* está pronto. Você assina pelo *Ecossistema Master Business (contratada)*.\n\nAbra o link para assinar:\n${a.link}\n\n(O link também foi para o seu e-mail.)`;
}

async function enviarAditivo(ad: Reg, teste: boolean): Promise<Reg> {
  const ps = (ad.dados?.participantes || []) as Participante[];
  if (!ad.texto || !ps.length) throw new Error("aditivo sem texto ou sem as partes");
  const titulo = `${ps.map((p) => p.nome).join(" & ")} - TERMO ADITIVO Nº ${ad.numero} AO CONTRATO DE ECOSSISTEMA MASTER BUSINESS${teste ? " (TESTE)" : ""}`;
  const pdf = await gerarPdf(ad.texto, titulo);
  const caminho = `${ad.membro_id}/aditivo-${ad.id}${teste ? "-teste" : ""}.pdf`;
  await db.storage.from("contratos").upload(caminho, pdf, { contentType: "application/pdf", upsert: true });
  const equipe = await equipeAssinantes();
  // Mesmas regras do contrato: membro com CPF assina pelo link do WhatsApp com trava de CPF; equipe pelo e-mail.
  const signer = (nome: string, email: string | null, acao: string) => (email ? { email: email.toLowerCase(), action: acao } : { name: nome, action: acao });
  const membroSigner = (p: Participante) => {
    const cpf = (p.documento || "").replace(/\D/g, "");
    return cpf.length === 11 ? { name: p.nome, action: "SIGN", configs: { cpf } } : signer(p.nome, p.email, "SIGN");
  };
  const signers = [...ps.map(membroSigner), ...equipe.map((e) => signer(e.nome, e.email, e.acao))];
  const doc = await criarDocumento(titulo, pdf, signers, teste);
  const pessoas = [...ps.map((p) => ({ nome: p.nome, email: p.email, papel: "Participante" })), ...equipe.map((e) => ({ nome: e.nome, email: e.email, papel: e.papel }))];
  const quem = (s: Reg) => pessoas.find((x) => (s.email && x.email && x.email.toLowerCase() === String(s.email).toLowerCase()) || (s.name && x.nome === s.name));
  let assinaturas: Assinatura[] = [];
  for (const s of (doc.signatures || []).filter((x: Reg) => x.action)) {
    const q = quem(s);
    assinaturas.push({ nome: q?.nome || s.name || s.email, email: s.email || q?.email || null, papel: q?.papel || "Assinante",
      link: s.link?.short_link || await linkDe(s.public_id), public_id: s.public_id, assinado_em: null, recusado_em: null, avisado: false });
  }
  assinaturas = await avisarAssinantes({ ...ad, aditivo: true }, assinaturas);
  const { data } = await db.from("contrato_aditivos").update({
    status: "enviado", autentique_id: doc.id, autentique_teste: teste, arquivo_path: caminho, assinaturas, enviado_em: new Date().toISOString(), verificado_em: null,
  }).eq("id", ad.id).select("*").single();
  return data!;
}

async function verificarAditivo(ad: Reg): Promise<Reg> {
  if (!ad.autentique_id) return ad;
  const { document: doc } = await consultarDocumento(ad.autentique_id);
  if (!doc) return ad;
  const antes: Assinatura[] = ad.assinaturas || [];
  const assinaturas: Assinatura[] = (doc.signatures || []).filter((s: Reg) => s.action).map((s: Reg) => {
    const a = antes.find((x) => x.public_id === s.public_id);
    return { nome: a?.nome || s.name || s.email, email: a?.email || s.email || null, papel: a?.papel || "Assinante", link: a?.link || s.link?.short_link || null, public_id: s.public_id,
      assinado_em: s.signed?.created_at || null, recusado_em: s.rejected?.created_at || null, avisado: a?.avisado || false, aviso: a?.aviso || null };
  });
  const tudo = assinaturas.length > 0 && assinaturas.every((a) => a.assinado_em);
  const mud: Reg = { assinaturas, verificado_em: new Date().toISOString() };
  if (tudo && ad.status !== "assinado") {
    mud.status = "assinado";
    mud.assinado_em = new Date().toISOString();
    if (doc.files?.signed) {
      try {
        const b = new Uint8Array(await (await fetch(doc.files.signed)).arrayBuffer());
        const caminho = `${ad.membro_id}/aditivo-${ad.id}-assinado.pdf`;
        await db.storage.from("contratos").upload(caminho, b, { contentType: "application/pdf", upsert: true });
        mud.assinado_path = caminho;
      } catch (e) { console.error("pdf assinado (aditivo)", e); }
    }
  }
  const { data } = await db.from("contrato_aditivos").update(mud).eq("id", ad.id).select("*").single();
  if (tudo && ad.status !== "assinado" && !ad.autentique_teste) {
    const m = await membro(ad.membro_id);
    await avisarGrupo(`✅ *TERMO ADITIVO ASSINADO*\n\n👤 *${((ad.dados?.participantes || []) as Participante[]).map((p) => p.nome).join(" e ")}*${linhaEmpresa(m?.empresa)}\n` +
      `📄 Aditivo nº ${ad.numero} ao contrato`);
  }
  return data || ad;
}

// Texto sugerido: a IA lê o contrato (forma de pagamento, vigência) e a cobrança do membro (parcelas, recebido, atraso) e
// propõe as cláusulas do aditivo, com datas e uma negociação. A equipe edita antes de gerar. Sem IA, sai um modelo simples.
const FERRAMENTA_ADITIVO = {
  name: "aditivo_sugerido",
  description: "Devolve o texto sugerido das cláusulas do termo aditivo e um resumo curto da situação para a equipe.",
  input_schema: {
    type: "object",
    properties: {
      clausulas: { type: "string", description: "Só o texto das alterações (itens 1.2, 1.3...), em português formal de contrato, um item por parágrafo, separados por linha em branco." },
      resumo: { type: "string", description: "Uma ou duas frases para a equipe: a situação de pagamento e o que a sugestão propõe." },
    },
    required: ["clausulas", "resumo"],
  },
};
const hojeBahia = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
function sugestaoPadrao(): { clausulas: string; resumo: string } {
  return {
    clausulas: [
      "1.2. As partes acordam que, a partir de ____, as parcelas mensais previstas no CONTRATO ORIGINAL passam a vencer no dia ____ de cada mês.",
      "1.3. O valor em aberto até a data de assinatura deste Termo Aditivo, de R$ ____, será pago em ____ parcela(s) de R$ ____, com vencimento em ____.",
      "1.4. O atraso no pagamento de qualquer parcela renegociada neste Termo Aditivo sujeita o PARTICIPANTE às penalidades previstas no CONTRATO ORIGINAL.",
    ].join("\n\n"),
    resumo: "Modelo em branco: preencha as datas e os valores combinados.",
  };
}
async function sugerirAditivo(k: Reg, pedido: string): Promise<{ clausulas: string; resumo: string; ia: boolean }> {
  const chave = Deno.env.get("ANTHROPIC_API_KEY");
  if (!chave) return { ...sugestaoPadrao(), ia: false };
  const { data: cobs } = await db.from("cobrancas").select("id, tipo, status, primeiro_vencimento, proximo_vencimento, ultimo_pagamento_em, ultimo_valor, dias_atraso, plano, recebido, devido, obs")
    .or(`contrato_id.eq.${k.id},membro_id.eq.${k.membro_id}`).is("encerrada_em", null).limit(5);
  const ids = (cobs || []).map((x: Reg) => x.id);
  const [{ data: parcelas }, { data: receb }, { data: ajustes }] = ids.length ? await Promise.all([
    db.from("cobranca_parcelas").select("cobranca_id, numero, tipo, vencimento, valor").in("cobranca_id", ids).order("vencimento").limit(60),
    db.from("cobranca_recebimentos").select("cobranca_id, data, valor, forma").in("cobranca_id", ids).order("data").limit(60),
    db.from("cobranca_parcela_ajustes").select("cobranca_id, vencimento, status, obs").in("cobranca_id", ids).limit(60),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  const contexto = {
    hoje: hojeBahia(),
    contrato: {
      situacao: k.status === "assinado" ? "assinado" : "aguardando assinaturas",
      data_documento: dataOk(k.documento_lido?.data_documento) || dataDoTextoIso(k.texto),
      vigencia_inicio: k.vigencia_inicio, vigencia_fim: k.vigencia_fim,
      forma_pagamento: k.dados?.pagamento ? PAGAMENTOS[k.dados.pagamento] || k.dados.pagamento : null,
      dia_boleto: k.dados?.dia_boleto || null,
      observacao_do_documento: k.documento_lido?.observacao || null,
    },
    cobrancas: cobs || [], parcelas: parcelas || [], recebimentos: receb || [], ajustes_de_parcela: ajustes || [],
  };
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: Deno.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-5", max_tokens: 1500, tools: [FERRAMENTA_ADITIVO], tool_choice: { type: "auto" },
        system: "Você ajuda a equipe do Ecossistema Master Business a redigir termos aditivos de contrato, em português do Brasil, no estilo formal do contrato (PARTICIPANTE, CONTRATADA, CONTRATO ORIGINAL). " +
          "O texto que você escreve entra logo depois do item \"1.1. O presente Termo Aditivo acrescenta e/ou altera as seguintes disposições do CONTRATO ORIGINAL:\", então comece no item 1.2. " +
          "Não repita a qualificação das partes, a ratificação das demais cláusulas nem as assinaturas: o portal já coloca. " +
          "Proponha datas concretas (a partir de hoje) e uma negociação viável com base nos dados de pagamento: por exemplo, nova data de vencimento das parcelas, parcelamento do valor em atraso ou prorrogação. " +
          "Use só valores que estejam nos dados ou que saiam de conta simples com eles; o que não der para saber, escreva ____ para a equipe completar. Não invente cláusulas de multa novas. " +
          "Se a equipe disser o que quer, siga o pedido dela.",
        messages: [{ role: "user", content: `Responda usando a ferramenta aditivo_sugerido.\n\nPedido da equipe: ${pedido || "(nenhum: sugira uma renegociação de datas e pagamento adequada à situação)"}\n\nDados (JSON):\n${JSON.stringify(contexto)}` }],
      }),
    });
    if (!r.ok) throw new Error(`ia_${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j = await r.json();
    try {
      const u = j?.usage || {};
      await db.from("portal_uso_ia").insert({ funcao: "contratos-aditivo", modelo: j?.model || "", entrada: u.input_tokens || 0, saida: u.output_tokens || 0, cache_leitura: 0, cache_escrita: 0 });
    } catch { /* */ }
    const t = (j.content || []).find((c: Reg) => c.type === "tool_use");
    const clausulas = limparAlteracoes(t?.input?.clausulas);
    if (!clausulas) return { ...sugestaoPadrao(), ia: false };
    return { clausulas, resumo: String(t?.input?.resumo || "").slice(0, 600), ia: true };
  } catch (e) {
    console.error("sugestão do aditivo", e);
    return { ...sugestaoPadrao(), ia: false };
  }
}

async function acaoAditivo(c: Reg, admin: string | null): Promise<Response> {
  if (c.acao === "aditivo_sugerir" || c.acao === "aditivo_criar") {
    const { data: k } = c.id ? await db.from("contratos").select("*").eq("id", c.id).maybeSingle() : { data: null };
    if (!k) return resp(404, { erro: "contrato não encontrado" });
    if (k.status !== "assinado" && k.status !== "enviado") return resp(409, { erro: "o aditivo é feito sobre um contrato assinado ou aguardando assinaturas" });
    if (c.acao === "aditivo_sugerir") return resp(200, { ok: true, ...(await sugerirAditivo(k, String(c.pedido || "").slice(0, 1000))) });
    const alteracoes = limparAlteracoes(c.alteracoes);
    if (!alteracoes) return resp(400, { erro: "Escreva o que o aditivo acrescenta ou altera no contrato." });
    const { data: lista } = await db.from("contrato_aditivos").select("numero, status").eq("contrato_id", k.id);
    const numero = Math.max(0, ...(lista || []).filter((a: Reg) => a.status !== "cancelado").map((a: Reg) => Number(a.numero) || 0)) + 1;
    const participantes = await participantesDe(k);
    const texto = gerarTextoAditivo(await modelo(), numero, participantes, alteracoes, referenciaOriginal(k));
    const { data: n, error } = await db.from("contrato_aditivos").insert({
      contrato_id: k.id, membro_id: k.membro_id, numero, alteracoes, dados: { participantes }, texto, criado_por: admin,
    }).select("id").single();
    if (error || !n) return resp(500, { erro: error?.message || "não foi possível criar o aditivo" });
    return resp(200, { ok: true, id: n.id, numero });
  }
  const { data: ad } = c.aditivo_id ? await db.from("contrato_aditivos").select("*").eq("id", c.aditivo_id).maybeSingle() : { data: null };
  if (!ad) return resp(404, { erro: "aditivo não encontrado" });
  if (c.acao === "aditivo_salvar") {
    if (ad.status !== "revisao") return resp(409, { erro: "só dá para editar um aditivo em revisão" });
    const { data: k } = await db.from("contratos").select("*").eq("id", ad.contrato_id).maybeSingle();
    if (!k) return resp(404, { erro: "contrato original não encontrado" });
    const alteracoes = c.alteracoes === undefined ? ad.alteracoes : limparAlteracoes(c.alteracoes);
    const participantes = Array.isArray(c.participantes) && c.participantes.length ? limparParticipantes(c.participantes) : (ad.dados?.participantes || []);
    const texto = gerarTextoAditivo(await modelo(), ad.numero, participantes, alteracoes, referenciaOriginal(k));
    const { error } = await db.from("contrato_aditivos").update({ alteracoes, dados: { participantes }, texto }).eq("id", ad.id);
    if (error) return resp(500, { erro: error.message });
    return resp(200, { ok: true });
  }
  if (c.acao === "aditivo_enviar") {
    if (ad.status !== "revisao" && !(ad.status === "enviado" && ad.autentique_teste)) return resp(409, { erro: "esse aditivo não está em revisão" });
    if (!limparAlteracoes(ad.alteracoes)) return resp(409, { erro: "Escreva o que o aditivo acrescenta ou altera antes de enviar." });
    const brancos = (ad.texto || "").split("\n").filter((l: string) => l.includes("____") && l.replace(/_/g, "").trim() !== "");
    if (brancos.length) return resp(409, { erro: `Ainda há campos em branco (____) no aditivo, por exemplo: "${brancos[0].trim().slice(0, 80)}". Complete e salve antes de enviar.` });
    const problemas = ((ad.dados?.participantes || []) as Participante[]).map((p) => {
      const e = erroParticipante(p);
      return e ? `${nomeBonito(p.nome || "participante")}: ${e}` : null;
    }).filter(Boolean);
    if (problemas.length) return resp(409, { erro: `Não dá para enviar ainda. ${problemas.join("; ")}. Corrija em Dados das partes e clique em Salvar.` });
    if (ad.status === "enviado" && ad.autentique_teste && ad.autentique_id) { try { await gql(`mutation { deleteDocument(id: "${ad.autentique_id}") }`); } catch { /* */ } }
    try {
      return resp(200, { ok: true, aditivo: await enviarAditivo(ad, !!c.teste) });
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (/validation/i.test(m)) return resp(409, { erro: "A Autentique recusou o documento por dado inválido de algum assinante (CPF, e-mail ou telefone). Confira os dados das partes e da equipe." });
      throw e;
    }
  }
  if (c.acao === "aditivo_reenviar") {
    if (ad.status !== "enviado") return resp(409, { erro: "aditivo não está aguardando assinaturas" });
    const todas: Assinatura[] = ad.assinaturas || [];
    const a = await avisarAssinantes({ ...ad, aditivo: true }, todas.filter((x: Assinatura) => !x.assinado_em));
    await db.from("contrato_aditivos").update({ assinaturas: todas }).eq("id", ad.id);
    return resp(200, { ok: true, avisados: a.filter((x) => x.avisado).length, sem_whatsapp: a.filter((x) => !x.avisado).map((x) => x.nome) });
  }
  if (c.acao === "aditivo_verificar") return resp(200, { ok: true, aditivo: await verificarAditivo(ad) });
  if (c.acao === "aditivo_reabrir") {
    if (ad.status !== "enviado") return resp(409, { erro: "só dá para reabrir um aditivo que está aguardando assinaturas" });
    if (ad.autentique_id) { try { await gql(`mutation { deleteDocument(id: "${ad.autentique_id}") }`); } catch (e) { console.error("apagar na Autentique", e); } }
    const { error } = await db.from("contrato_aditivos").update({ status: "revisao", autentique_id: null, autentique_teste: false, assinaturas: null, arquivo_path: null }).eq("id", ad.id);
    if (error) return resp(500, { erro: error.message });
    return resp(200, { ok: true });
  }
  if (c.acao === "aditivo_cancelar") {
    if (ad.status === "assinado") return resp(409, { erro: "aditivo já assinado" });
    if (ad.autentique_id) { try { await gql(`mutation { deleteDocument(id: "${ad.autentique_id}") }`); } catch (e) { console.error("apagar na Autentique", e); } }
    await db.from("contrato_aditivos").update({ status: "cancelado" }).eq("id", ad.id);
    return resp(200, { ok: true });
  }
  return resp(400, { erro: "pedido inválido" });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp(405, { erro: "método não permitido" });
  let c: Reg = {};
  try { c = await req.json(); } catch { /* vazio */ }

  try {
    // ---- interno (banco) ----
    const interno = req.headers.get("x-portal-interno");
    let porBanco = false;
    if (interno) {
      const { data: ok } = await db.rpc("token_interno_valido", { p_token: interno });
      if (ok !== true) return resp(401, { erro: "código interno inválido" });
      if (c.varredura) return resp(200, { feitos: await varredura() });
      if (c.acao === "importar_modelo" && c.id) {
        const { document: d } = await gql("query($id: UUID!) { document(id: $id) { name files { original } } }", { id: c.id });
        const b = new Uint8Array(await (await fetch(d.files.original)).arrayBuffer());
        const { text } = await extractText(await getDocumentProxy(b), { mergePages: false }); // mantém as quebras de linha
        const m = montarModelo((text as string[]).join("\n"));
        await db.from("portal_config").update({ valor: m, atualizado_em: new Date().toISOString() }).eq("chave", "contrato_modelo");
        return resp(200, { ok: true, paragrafos: m.split("\n\n").length, marcadores: (m.match(/\{\{\w+\}\}/g) || []) });
      }
      if (c.acao === "autentique_texto" && c.id) {
        // Texto do PDF original de um documento da Autentique (só leitura), para trazer um contrato feito por fora para o portal.
        const { document: d } = await gql("query($id: UUID!) { document(id: $id) { name files { original } } }", { id: c.id });
        const b = new Uint8Array(await (await fetch(d.files.original)).arrayBuffer());
        const { text } = await extractText(await getDocumentProxy(b), { mergePages: false });
        return resp(200, { nome: d.name, texto: (text as string[]).join("\n") });
      }
      if (c.acao === "autentique_listar") {
        // Lista os documentos da conta da Autentique (para trazer os contratos dos membros atuais). Só leitura.
        const d = await gql(`query($l: Int!, $p: Int!) { documents(limit: $l, page: $p) { total data {
          id name created_at files { signed } signatures { name email action { name } signed { created_at } rejected { created_at } } } } }`,
          { l: Number(c.limite) || 60, p: Number(c.pagina) || 1 });
        return resp(200, d.documents || {});
      }
      if (c.acao === "importar_assinado" && c.membro_id && c.autentique_id) {
        // Traz um contrato JÁ ASSINADO da Autentique para a aba Contratos: guarda o PDF assinado e a vigência.
        // Não manda mensagem, não mexe no acesso do membro e não reenvia nada ao Google Forms.
        const { data: ja } = await db.from("contratos").select("id").eq("autentique_id", c.autentique_id).maybeSingle();
        if (ja) return resp(200, { ok: true, ja_existia: ja.id });
        const { document: doc } = await gql(`query($id: UUID!) { document(id: $id) { id name created_at files { signed }
          signatures { public_id name email action { name } signed { created_at } rejected { created_at } } } }`, { id: c.autentique_id });
        if (!doc) return resp(404, { erro: "documento não encontrado" });
        // Equipe do Ecossistema (assina pela contratada ou como testemunha); o resto é o membro (e o sócio, se houver).
        const equipe = (n: string) => /mennandro|hugo|rodrigo|c[ií]ntia|sandro|oecossistema/i.test(n || "");
        const assinaturas: Assinatura[] = (doc.signatures || []).filter((s: Reg) => s.action).map((s: Reg) => {
          const testemunha = /WITNESS/i.test(s.action?.name || "");
          const papel = testemunha ? "Testemunha" : equipe(`${s.name || ""} ${s.email || ""}`) ? "Contratada" : "Participante";
          return { nome: s.name || s.email, email: s.email || null, papel, link: null, public_id: s.public_id,
            assinado_em: s.signed?.created_at || null, recusado_em: s.rejected?.created_at || null, avisado: true };
        });
        // Vale como assinado quando o membro (e o sócio) assinou; assinatura faltando da equipe não muda a vigência.
        const partes = assinaturas.filter((a) => a.papel === "Participante");
        const tudo = partes.length > 0 && partes.every((a) => a.assinado_em);
        const datas = partes.map((a) => a.assinado_em).filter(Boolean) as string[];
        const id = crypto.randomUUID();
        let assinado_path: string | null = null;
        if (doc.files?.signed) {
          const b = new Uint8Array(await (await fetch(doc.files.signed)).arrayBuffer());
          assinado_path = `${c.membro_id}/${id}-assinado.pdf`;
          const { error } = await db.storage.from("contratos").upload(assinado_path, b, { contentType: "application/pdf", upsert: true });
          if (error) assinado_path = null;
        }
        const { data: novo, error } = await db.from("contratos").insert({
          id, membro_id: c.membro_id, titulo: doc.name || "Contrato Ecossistema Master Business", origem: "manual", socio: partes.length > 1,
          status: tudo ? "assinado" : "enviado", autentique_id: doc.id, assinaturas, assinado_path,
          enviado_em: doc.created_at, assinado_em: tudo ? datas.sort().at(-1) : null, verificado_em: new Date().toISOString(),
          boas_vindas_em: new Date().toISOString(), google_enviado_em: new Date().toISOString(),
          observacoes: "Importado da Autentique (contrato anterior ao portal)",
        }).select("id, status, vigencia_inicio, vigencia_fim, assinado_path").single();
        if (error) return resp(500, { erro: error.message });
        return resp(200, { ok: true, contrato: novo });
      }
      if (c.acao === "grupos") {
        // Lista os grupos do WhatsApp conectado (só nome e id), para configurar o grupo da equipe.
        const inst = Deno.env.get("ZAPI_INSTANCE_ID"), tok = Deno.env.get("ZAPI_TOKEN"), cli = Deno.env.get("ZAPI_CLIENT_TOKEN");
        const r = await fetch(`https://api.z-api.io/instances/${inst}/token/${tok}/groups?page=1&pageSize=200`, { headers: { "Client-Token": cli! } });
        const j = await r.json().catch(() => []);
        return resp(200, { status: r.status, grupos: (Array.isArray(j) ? j : []).map((g: Reg) => ({ nome: g.name, id: g.phone })).filter((g: Reg) => !c.busca || String(g.nome || "").toLowerCase().includes(String(c.busca).toLowerCase())) });
      }
      if (c.acao === "criar_grupo") {
        // Cria o grupo da equipe pelo WhatsApp do portal com os assinantes da equipe (Mennandro, Rodrigo, Cíntia) e guarda o id.
        const inst = Deno.env.get("ZAPI_INSTANCE_ID"), tok = Deno.env.get("ZAPI_TOKEN"), cli = Deno.env.get("ZAPI_CLIENT_TOKEN");
        const phones = (await equipeAssinantes()).map((e) => telefoneZapi(e.whatsapp || "")).filter((p) => p.length >= 12);
        const r = await fetch(`https://api.z-api.io/instances/${inst}/token/${tok}/create-group`, {
          method: "POST", headers: { "Content-Type": "application/json", "Client-Token": cli! },
          body: JSON.stringify({ autoInvite: true, groupName: String(c.nome || "GESTÃO DE CONTRATO"), phones }),
        });
        const j = await r.json().catch(() => ({}));
        const id = j.phone || j.groupId || null;
        if (id) await db.from("portal_config").upsert({ chave: "contrato_grupo_whatsapp", valor: id, atualizado_em: new Date().toISOString() }, { onConflict: "chave" });
        return resp(200, { status: r.status, criado: !!id, membros: phones.length, link: j.invitationLink || null, erro: id ? null : JSON.stringify(j).slice(0, 300) });
      }
      if (c.acao === "teste_grupo") return resp(200, await avisarGrupo("✅ Teste: o portal está ligado a este grupo e vai avisar aqui sempre que um contrato for gerado ou assinado."));
      porBanco = true; // a equipe também pode acionar as ações de administrador pelo banco (testes)
    }

    // ---- público: formulário pelo link ----
    if (c.acao === "formulario" || c.acao === "responder") {
      if (!/^[0-9a-f-]{36}$/i.test(String(c.token || ""))) return resp(404, { erro: "link inválido" });
      const { data: k } = await db.from("contratos").select("*").eq("token", c.token).maybeSingle();
      if (!k || k.status === "cancelado") return resp(404, { erro: "link inválido ou cancelado" });
      const m = await membro(k.membro_id);
      if (c.acao === "formulario") {
        return resp(200, { nome: m?.nome || "", email: m?.email || "", whatsapp: m?.telefone_whatsapp || "", socio: k.socio, respondido: !!k.formulario_respondido_em, renovacao: !!k.renovacao_de });
      }
      if (k.formulario_respondido_em) return resp(409, { erro: "Este formulário já foi enviado. Se precisar corrigir algo, fale com a equipe." });
      const v = validar(c.dados, !!k.renovacao_de);
      if (!v.dados) return resp(400, { erro: v.erro });
      const texto = await textoContrato(k, v.dados);
      await db.from("contratos").update({
        dados: v.dados, socio: v.dados.participantes.length > 1, texto, status: "revisao", formulario_respondido_em: new Date().toISOString(),
      }).eq("id", k.id);
      // Aviso no grupo da equipe: contrato gerado, pronto para revisar e enviar.
      if (k.observacoes !== "TESTE") {
        const nomes = v.dados.participantes.map((p) => p.nome).join(" e ");
        // Aviso curto para a equipe: quem é e o que fazer; o pagamento fica numa linha no fim (interessa ao financeiro).
        await avisarGrupo(`📄 *${k.renovacao_de ? "RENOVAÇÃO PARA REVISAR" : "NOVO CONTRATO PARA REVISAR"}*\n\n👤 *${nomes}*${v.dados.participantes.length > 1 ? " (com sócio)" : ""}${linhaEmpresa(m?.empresa)}\n\n` +
          `👉 Revisar e enviar para assinatura:\n${PORTAL}/#admin\n\n` +
          `💳 ${PAGAMENTO_CURTO[v.dados.pagamento]}${v.dados.dia_boleto ? `, dia ${v.dados.dia_boleto}` : ""}`);
      }
      // Contrato de teste da equipe (observacoes = "TESTE") não vai para a planilha do Google.
      const g = k.observacoes === "TESTE" ? { ok: true } : await espelharGoogle(v.dados);
      await db.from("contratos").update(g.ok ? { google_enviado_em: new Date().toISOString(), google_erro: null } : { google_erro: g.erro }).eq("id", k.id);
      return resp(200, { ok: true });
    }

    // ---- o próprio membro novo (logado), na tela "Seu contrato está em andamento" ----
    if (c.acao === "meu_contrato" && !porBanco) {
      const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: u } = jwt ? await db.auth.getUser(jwt) : { data: null };
      if (!u?.user) return resp(401, { erro: "não autenticado" });
      const { data: m } = await db.from("membros").select("id, contrato_pendente").eq("auth_user_id", u.user.id).maybeSingle();
      if (!m) return resp(404, { erro: "cadastro não encontrado" });
      if (!m.contrato_pendente) return resp(200, { pendente: false });
      const { data: k } = await db.from("contratos").select("token, status, assinaturas").eq("membro_id", m.id)
        .in("status", ["aguardando_formulario", "revisao", "enviado", "assinado"]).order("criado_em", { ascending: false }).limit(1).maybeSingle();
      const meu = (k?.assinaturas || []).find((a: Assinatura) => a.papel === "Participante" && !a.assinado_em);
      return resp(200, {
        pendente: true, status: k?.status || null, formulario: k?.status === "aguardando_formulario" ? linkFormulario(k.token) : null,
        assinar: k?.status === "enviado" ? meu?.link || null : null,
        assinaturas: k?.assinaturas ? { feitas: k.assinaturas.filter((a: Assinatura) => a.assinado_em).length, total: k.assinaturas.length } : null,
      });
    }

    // ---- administradores ----
    const admin = porBanco ? null : await souAdmin(req);
    if (!admin && !porBanco) return resp(401, { erro: "somente administradores" });

    if (c.acao === "auditar_datas") return resp(200, { ok: true, relatorio: await auditarDatas(!!c.aplicar, Number(c.limite) || 3) });
    if (c.acao === "ler_documento") {
      const { data: kk } = await db.from("contratos").select("*").eq("id", c.id).single();
      if (!kk) return resp(404, { erro: "contrato não encontrado" });
      return resp(200, { ok: true, lido: await lerDocumento(kk, !!c.forcar) });
    }

    // Termo aditivo (18/12/2026): ações próprias, numa tabela à parte.
    if (typeof c.acao === "string" && c.acao.startsWith("aditivo_")) return await acaoAditivo(c, admin);

    if (c.acao === "convidar") {
      const m = c.membro_id ? await membro(c.membro_id) : null;
      if (!m) return resp(404, { erro: "membro não encontrado" });
      const { data: aberto } = await db.from("contratos").select("*").eq("membro_id", m.id).in("status", ["aguardando_formulario", "revisao", "enviado"]).maybeSingle();
      const k = aberto || (await db.from("contratos").insert({ membro_id: m.id, status: "aguardando_formulario", origem: "formulario", criado_por: admin }).select("*").single()).data;
      if (!k) return resp(500, { erro: "não foi possível criar o contrato" });
      if (k.status !== "aguardando_formulario") return resp(409, { erro: "esse membro já tem contrato em andamento" });
      // Enquanto não assinar, ainda não é membro: o portal mostra só a tela do contrato.
      await db.from("membros").update({ contrato_pendente: true }).eq("id", m.id);
      const w = await enviarConvite(k);
      return resp(200, { ok: true, id: k.id, whatsapp: w.ok ? "enviado" : "falhou", erro: w.erro, link: linkFormulario(k.token) });
    }

    if (c.acao === "nova_adesao") {
      // Pode vir de uma linha da lista (id do contrato) ou do botão do topo (membro escolhido): aí a base é o contrato
      // mais recente desse membro; sem contrato nenhum, os dados saem do cadastro e o resto fica "____".
      const membroId = String(c.membro_id || "");
      const { data: k } = c.id ? await db.from("contratos").select("*").eq("id", c.id).maybeSingle()
        : await db.from("contratos").select("*").eq("membro_id", membroId).neq("status", "cancelado").neq("autentique_teste", true)
          .order("vigencia_fim", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
      const alvo = k?.membro_id || membroId;
      if (!alvo) return resp(400, { erro: "escolha o membro" });
      // Novo contrato de ADESÃO (com taxa de adesão) para quem já tem cadastro (05/12/2026, pedido do Rodrigo).
      // Usa os dados do contrato escolhido (ou do PDF assinado, lido pela IA); nasce "Em revisão" com o pagamento
      // padrão (adesão + boleto). A equipe confere os dados, escolhe a forma de pagamento e envia.
      const { data: ja } = await db.from("contratos").select("id").eq("membro_id", alvo)
        .in("status", ["revisao", "enviado", "aguardando_formulario"]).limit(1).maybeSingle();
      if (ja) return resp(409, { erro: "esse membro já tem um contrato em andamento; conclua ou cancele antes" });
      const m = await membro(alvo);
      if (!m) return resp(404, { erro: "membro não encontrado" });
      let participantes: Participante[] = (k?.dados?.participantes || []) as Participante[];
      if (!participantes.length && k) {
        try {
          const L = await lerDocumento(k);
          participantes = (Array.isArray(L?.participantes) ? L!.participantes : []).filter((p: Reg) => p?.nome).slice(0, 2).map((p: Reg) => {
            const x = {} as Participante;
            for (const f of CAMPOS) x[f] = String(p?.[f] ?? "").trim().slice(0, 300);
            return x;
          });
        } catch (e) { console.error("leitura do contrato", e); }
      }
      if (!participantes.length) participantes = [{ nome: m?.nome || "" } as Participante];
      participantes = participantes.map((p, i) => {
        const x = { ...p } as Participante;
        if (i === 0 && !x.whatsapp && m?.telefone_whatsapp) x.whatsapp = m.telefone_whatsapp;
        if (i === 0 && !x.email && m?.email) x.email = m.email;
        if (i === 0 && !x.cidade && m?.cidade) x.cidade = m.cidade;
        if (i === 0 && !x.estado && m?.estado) x.estado = m.estado;
        for (const f of CAMPOS) if (!String(x[f] ?? "").trim()) x[f] = "____";
        return x;
      });
      const d: Dados = { participantes, pagamento: "boleto", ...(k?.dados?.dia_boleto ? { dia_boleto: k.dados.dia_boleto } : {}) };
      const { data: n, error } = await db.from("contratos").insert({
        membro_id: alvo, status: "revisao", origem: "adesao", dados: d, socio: participantes.length > 1,
        texto: gerarTexto(await modelo(), d), formulario_respondido_em: new Date().toISOString(),
        google_enviado_em: new Date().toISOString(), criado_por: admin,
      }).select("id").single();
      if (error || !n) return resp(500, { erro: error?.message || "não foi possível criar o contrato" });
      return resp(200, { ok: true, id: n.id });
    }
    const { data: k } = c.id ? await db.from("contratos").select("*").eq("id", c.id).maybeSingle() : { data: null };
    if (!k) return resp(404, { erro: "contrato não encontrado" });

    if (c.acao === "reenviar_link") {
      if (k.status !== "aguardando_formulario") return resp(409, { erro: "o formulário já foi respondido" });
      const w = await enviarConvite(k);
      return resp(200, { ok: w.ok, erro: w.erro, link: linkFormulario(k.token) });
    }
    if (c.acao === "salvar_dados") {
      // Equipe edita os dados do contrato em revisão (mesmos campos do formulário do membro) e o portal gera o texto de novo.
      if (k.status !== "revisao") return resp(409, { erro: "só dá para editar um contrato em revisão" });
      // Salvar sempre (05/12/2026, pedido do Rodrigo): mesmo incompleto ou com dado errado, grava o que foi digitado
      // para a equipe poder sair, buscar a informação e voltar. O que falta vira "____" no texto e o ENVIO continua barrado.
      const v = validar(c.dados, !!k.renovacao_de);
      let dados = v.dados;
      if (!dados) {
        const ps = (Array.isArray(c.dados?.participantes) ? c.dados.participantes : []).slice(0, 2);
        const participantes: Participante[] = (ps.length ? ps : [{}]).map((p: Reg) => {
          const x = {} as Participante;
          for (const f of CAMPOS) x[f] = String(p?.[f] ?? "").trim().slice(0, 300) || "____";
          return x;
        });
        const pg = String(c.dados?.pagamento || "") || (k.renovacao_de ? "renovacao" : "boleto");
        const dia = String(c.dados?.dia_boleto || "");
        dados = { participantes, pagamento: pg as Dados["pagamento"], ...(dia ? { dia_boleto: dia } : {}) };
      }
      const texto = await textoContrato(k, dados);
      await db.from("contratos").update({ dados, socio: dados.participantes.length > 1, texto }).eq("id", k.id);
      return resp(200, { ok: true, incompleto: v.dados ? null : v.erro });
    }
    if (c.acao === "regerar") {
      if (!k.dados || k.status !== "revisao") return resp(409, { erro: "só dá para refazer um contrato em revisão" });
      const texto = await textoContrato(k, k.dados);
      await db.from("contratos").update({ texto }).eq("id", k.id);
      return resp(200, { ok: true, texto });
    }
    if (c.acao === "enviar") {
      if (k.status !== "revisao" && !(k.status === "enviado" && k.autentique_teste)) return resp(409, { erro: "esse contrato não está em revisão" });
      // Campo em branco = "____" no meio de uma frase (ex.: "R$ ____"). Linha só de traços é linha de assinatura e pode ficar.
      const brancos = (k.texto || "").split("\n").filter((l: string) => l.includes("____") && l.replace(/_/g, "").trim() !== "");
      if (brancos.length) return resp(409, { erro: `Ainda há campos em branco (____) no contrato, por exemplo: "${brancos[0].trim().slice(0, 80)}". Clique em Editar e preencha os valores antes de enviar.` });
      if (k.status === "enviado" && k.autentique_teste && k.autentique_id) { try { await gql(`mutation { deleteDocument(id: "${k.autentique_id}") }`); } catch { /* */ } }
      // Confere antes de mandar (05/12/2026): a Autentique só responde "validation"; aqui o erro diz quem e o quê.
      const problemas = ((k.dados?.participantes || []) as Participante[]).map((p) => {
        const e = erroParticipante(p);
        return e ? `${nomeBonito(p.nome || "participante")}: ${e}` : null;
      }).filter(Boolean);
      if (problemas.length) return resp(409, { erro: `Não dá para enviar ainda. ${problemas.join("; ")}. Corrija em Dados do contrato e clique em Salvar.` });
      try {
        const n = await enviarAutentique(k, !!c.teste);
        return resp(200, { ok: true, contrato: n });
      } catch (e) {
        const m = e instanceof Error ? e.message : String(e);
        if (/validation/i.test(m)) return resp(409, { erro: "A Autentique recusou o documento por dado inválido de algum assinante (CPF, e-mail ou telefone). Confira os dados do membro, do sócio e da equipe." });
        throw e;
      }
    }
    if (c.acao === "reenviar_assinatura") {
      if (k.status !== "enviado") return resp(409, { erro: "contrato não está aguardando assinaturas" });
      const todas: Assinatura[] = k.assinaturas || [];
      const a = await avisarAssinantes(k, todas.filter((x: Assinatura) => !x.assinado_em));
      await db.from("contratos").update({ assinaturas: todas }).eq("id", k.id); // guarda os links pedidos à Autentique
      const semFone = a.filter((x) => !x.avisado).map((x) => x.nome);
      return resp(200, { ok: true, avisados: a.filter((x) => x.avisado).length, sem_whatsapp: semFone });
    }
    if (c.acao === "trocar_tipo") {
      // Na revisão (05/12/2026): Renovação (sem taxa de adesão; vigência emenda no contrato que venceu)
      // ou Novo contrato de adesão (com taxa; vigência a partir da data do contrato). Os dados do membro ficam.
      if (k.status !== "revisao" || !k.dados) return resp(409, { erro: "só dá para trocar o tipo de um contrato em revisão" });
      const tipo = c.tipo === "adesao" ? "adesao" : "renovacao";
      const { data: ult } = await db.from("contratos").select("id").eq("membro_id", k.membro_id).eq("status", "assinado")
        .neq("autentique_teste", true).order("vigencia_fim", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
      if (tipo === "renovacao" && !ult) return resp(409, { erro: "esse membro não tem contrato assinado para renovar" });
      const base = { ...k.dados, participantes: k.dados.participantes } as Dados;
      const dados: Dados = tipo === "renovacao"
        ? { ...base, pagamento: "renovacao" }
        : { ...base, pagamento: base.pagamento === "renovacao" ? "boleto" : base.pagamento };
      const texto = tipo === "renovacao"
        ? gerarTextoRenovacao(await modelo(), dados, await vigenciaRenovacao(ult!.id))
        : gerarTexto(await modelo(), dados);
      const { error } = await db.from("contratos").update({
        dados, texto, origem: tipo, renovacao_de: tipo === "renovacao" ? ult!.id : null, vigencia_inicio: null, vigencia_fim: null,
      }).eq("id", k.id);
      if (error) return resp(500, { erro: error.message });
      return resp(200, { ok: true });
    }
    if (c.acao === "renovar") {
      // Trazido da Autentique sem a assinatura do membro também renova (05/12/2026, pedido do Rodrigo).
      if (k.status !== "assinado" && !(k.status === "enviado" && !k.texto && k.autentique_id)) return resp(409, { erro: "só dá para renovar um contrato assinado" });
      const { data: ja } = await db.from("contratos").select("id, status").eq("renovacao_de", k.id).neq("status", "cancelado").limit(1).maybeSingle();
      // Renovação antiga parada no formulário (de contrato sem dados): troca pela versão lida do documento.
      if (ja && ja.status === "aguardando_formulario" && !k.dados) await db.from("contratos").update({ status: "cancelado" }).eq("id", ja.id);
      else if (ja) return resp(409, { erro: "esse contrato já tem uma renovação" });
      if (!k.dados) {
        // Contrato antigo (trazido da Autentique): a IA lê o PDF assinado e a renovação já nasce "Em revisão",
        // com os dados do documento. A equipe confere, edita o que faltar e envia (01/12/2026).
        try {
          const L = await lerDocumento(k);
          const ps = (Array.isArray(L?.participantes) ? L!.participantes : []).filter((p: Reg) => p?.nome).slice(0, 2);
          if (ps.length) {
            const m = await membro(k.membro_id);
            const participantes: Participante[] = ps.map((p: Reg, i: number) => {
              const x = {} as Participante;
              for (const c of CAMPOS) x[c] = String(p?.[c] ?? "").trim().slice(0, 300);
              if (i === 0 && !x.whatsapp && m?.telefone_whatsapp) x.whatsapp = m.telefone_whatsapp;
              if (i === 0 && !x.email && m?.email) x.email = m.email;
        if (i === 0 && !x.cidade && m?.cidade) x.cidade = m.cidade;
        if (i === 0 && !x.estado && m?.estado) x.estado = m.estado;
              // O que o documento não trouxe fica "____": o portal não deixa enviar antes de a equipe preencher.
              for (const c of CAMPOS) if (!x[c]) x[c] = "____";
              return x;
            });
            const dadosRenov: Dados = { participantes, pagamento: "renovacao" };
            const { data: n, error } = await db.from("contratos").insert({
              membro_id: k.membro_id, status: "revisao", origem: "renovacao", renovacao_de: k.id, dados: dadosRenov, socio: participantes.length > 1 || k.socio,
              texto: gerarTextoRenovacao(await modelo(), dadosRenov, await vigenciaRenovacao(k.id)), formulario_respondido_em: new Date().toISOString(),
              google_enviado_em: new Date().toISOString(), criado_por: admin,
            }).select("id").single();
            if (error || !n) return resp(500, { erro: error?.message || "não foi possível criar a renovação" });
            return resp(200, { ok: true, id: n.id, lido: true });
          }
        } catch (e) { console.error("leitura do contrato", e); }
        // Sem documento legível (05/12/2026): a renovação abre "Em revisão" com o que o cadastro tem; o resto fica "____"
        // em vermelho para a equipe completar. Nada é enviado ao membro.
        const m = await membro(k.membro_id);
        const p0 = { nome: m?.nome || "", whatsapp: m?.telefone_whatsapp || "", email: m?.email || "", cidade: m?.cidade || "", estado: m?.estado || "" } as Reg;
        const participantes: Participante[] = [Object.fromEntries(CAMPOS.map((f) => [f, String(p0[f] || "").trim() || "____"])) as Participante];
        const dadosRenov: Dados = { participantes, pagamento: "renovacao" };
        const { data: n, error } = await db.from("contratos").insert({
          membro_id: k.membro_id, status: "revisao", origem: "renovacao", renovacao_de: k.id, dados: dadosRenov, socio: k.socio,
          texto: gerarTextoRenovacao(await modelo(), dadosRenov, await vigenciaRenovacao(k.id)), formulario_respondido_em: new Date().toISOString(),
          google_enviado_em: new Date().toISOString(), criado_por: admin,
        }).select("id").single();
        if (error || !n) return resp(500, { erro: error?.message || "não foi possível criar a renovação" });
        return resp(200, { ok: true, id: n.id, cadastro: true });
      }
      const dadosRenov: Dados = { participantes: k.dados.participantes, pagamento: "renovacao", ...(k.dados.dia_boleto ? { dia_boleto: k.dados.dia_boleto } : {}) };
      const { data: n, error } = await db.from("contratos").insert({
        membro_id: k.membro_id, status: "revisao", origem: "renovacao", renovacao_de: k.id, dados: dadosRenov, socio: k.socio,
        texto: gerarTextoRenovacao(await modelo(), dadosRenov, await vigenciaRenovacao(k.id)), formulario_respondido_em: new Date().toISOString(),
        google_enviado_em: new Date().toISOString(), criado_por: admin,
      }).select("id").single();
      if (error || !n) return resp(500, { erro: error?.message || "não foi possível criar a renovação" });
      return resp(200, { ok: true, id: n.id });
    }
    if (c.acao === "verificar") return resp(200, { ok: true, contrato: await verificar(k) });
    if (c.acao === "voltar_revisao") {
      // Editar contrato já enviado (05/12/2026, pedido do Rodrigo): volta para "Em revisão" para conferir e mandar de novo.
      // O documento na Autentique é apagado (os links enviados param de funcionar). Contrato trazido da Autentique, que não
      // tem texto no portal, ganha texto pelo modelo, com os dados lidos do PDF (ou do cadastro) e o que faltar em "____".
      if (k.status !== "enviado") return resp(409, { erro: "só contrato aguardando assinaturas volta para revisão" });
      let dados = k.dados as Dados | null;
      let texto = k.texto as string | null;
      if (!texto || !dados?.participantes?.length) {
        const m = await membro(k.membro_id);
        let participantes: Participante[] = [];
        try {
          const L = k.assinado_path ? await lerDocumento(k) : null;
          participantes = (Array.isArray(L?.participantes) ? L!.participantes : []).filter((p: Reg) => p?.nome).slice(0, 2).map((p: Reg) => {
            const x = {} as Participante;
            for (const f of CAMPOS) x[f] = String(p?.[f] ?? "").trim().slice(0, 300);
            return x;
          });
        } catch (e) { console.error("leitura do contrato", e); }
        if (!participantes.length) participantes = [{ nome: m?.nome || "" } as Participante];
        participantes = participantes.map((p, i) => {
          const x = { ...p } as Participante;
          if (i === 0 && !x.whatsapp && m?.telefone_whatsapp) x.whatsapp = m.telefone_whatsapp;
          if (i === 0 && !x.email && m?.email) x.email = m.email;
          if (i === 0 && !x.cidade && m?.cidade) x.cidade = m.cidade;
          if (i === 0 && !x.estado && m?.estado) x.estado = m.estado;
          for (const f of CAMPOS) if (!String(x[f] ?? "").trim()) x[f] = "____";
          return x;
        });
        dados = { participantes, pagamento: k.renovacao_de ? "renovacao" : "boleto" } as Dados;
        const vig = k.vigencia_inicio && k.vigencia_fim ? { ini: String(k.vigencia_inicio), fim: String(k.vigencia_fim) } : null;
        texto = k.renovacao_de ? gerarTextoRenovacao(await modelo(), dados, vig) : gerarTexto(await modelo(), dados, vig);
      }
      if (k.autentique_id) { try { await gql(`mutation { deleteDocument(id: "${k.autentique_id}") }`); } catch (e) { console.error("apagar na Autentique", e); } }
      const { error } = await db.from("contratos").update({
        status: "revisao", dados, texto, socio: (dados?.participantes?.length || 1) > 1, autentique_id: null, assinaturas: null, enviado_em: null,
        formulario_respondido_em: k.formulario_respondido_em || new Date().toISOString(),
        observacoes: [k.observacoes, `Voltou para revisão em ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Bahia" })} (documento anterior apagado da Autentique)`].filter(Boolean).join(" · "),
      }).eq("id", k.id);
      if (error) return resp(500, { erro: error.message });
      return resp(200, { ok: true, id: k.id });
    }
    if (c.acao === "cancelar") {
      if (k.status === "assinado") return resp(409, { erro: "contrato já assinado" });
      if (k.autentique_id) { try { await gql(`mutation { deleteDocument(id: "${k.autentique_id}") }`); } catch (e) { console.error("apagar na Autentique", e); } }
      await db.from("contratos").update({ status: "cancelado" }).eq("id", k.id);
      return resp(200, { ok: true });
    }
    return resp(400, { erro: "pedido inválido" });
  } catch (e) {
    console.error("contratos", e);
    return resp(500, { erro: e instanceof Error ? e.message : String(e) });
  }
});

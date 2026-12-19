// Administração > Contratos: contrato do membro NOVO (fluxo de 23/11/2026).
//   Aguardando formulário -> Em revisão (abre em tela inteira: Editar -> Salvar -> Enviar) -> Aguardando assinaturas
//   (Autentique: membro, Mennandro e testemunhas) -> Assinado (aí o membro recebe as boas-vindas do portal).
// Os dados pessoais e os PDFs só aparecem para administradores (armazenamento privado, link temporário).
import { confirmar } from "./confirmar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLembrar } from "./lembrar";
import { Avatar } from "./Visao";
import { AcaoTopo, Abas, Etiqueta, MaisAcoes } from "./Cabecalho";
import { CAMPOS as CAMPOS_FORM, PAGAMENTOS as PAG_NOVO, PAGAMENTOS_RENOVACAO as PAG_RENOV, Pessoa, VAZIO, pessoaComErro, erroCampo, type P } from "./FormularioContrato";
import { Aviso } from "./Aviso";
import { Aditivos, ROTULO_ADITIVO, type Aditivo } from "./Aditivos";
import { supabase } from "./supabase";
import { ui } from "./ui";

type Status = "aguardando_formulario" | "revisao" | "rascunho" | "enviado" | "assinado" | "cancelado";
type Assinatura = { nome: string; email?: string | null; papel: string; link: string | null; assinado_em: string | null; recusado_em: string | null; avisado: boolean; aviso?: string | null };
export type Contrato = {
  id: string; membro_id: string; status: Status; token: string; texto: string | null; socio: boolean;
  arquivo_path: string | null; assinado_path: string | null; enviado_em: string | null; assinado_em: string | null;
  formulario_enviado_em: string | null; formulario_respondido_em: string | null; whatsapp_erro: string | null;
  vigencia_inicio: string | null; vigencia_fim: string | null; renovacao_de: string | null; origem?: string | null; anotacoes?: string | null;
  documento_lido?: { corrigido_em?: string; data_documento?: string; vigencia_inicio?: string | null; vigencia_fim?: string | null; prazo_meses?: number | string | null; observacao?: string | null; lido_em?: string } | null;
  vigencia_manual?: boolean;
  dados?: { participantes: P[]; pagamento: string; dia_boleto?: string } | null;
  assinaturas: Assinatura[] | null; autentique_id: string | null; autentique_teste: boolean; verificado_em: string | null; criado_em: string; atualizado_em: string;
};
async function abrirPdfAssinado(caminho: string) {
  const { data } = await supabase.storage.from("contratos").createSignedUrl(caminho, 300);
  if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
}
function PdfDoContrato({ caminho }: { caminho: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!caminho) return;
    supabase.storage.from("contratos").createSignedUrl(caminho, 3600).then(({ data }) => setUrl(data?.signedUrl || null));
  }, [caminho]);
  const caixa = { background: "var(--p-card)", border: "1px solid var(--p-line)", borderRadius: 10, padding: 18, color: "var(--p-muted)", fontSize: 14.5 } as const;
  if (!caminho) return <div style={caixa}>Este contrato veio da Autentique sem PDF: ninguém assinou o documento lá. Para ter o texto no portal, cancele este e use <b>Novo contrato › Gerar contrato</b>.</div>;
  if (!url) return <div style={caixa}>Carregando o PDF…</div>;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <iframe title="PDF do contrato" src={url} style={{ width: "100%", height: "78vh", border: "1px solid var(--p-line)", borderRadius: 10, background: "var(--paper)" }} />
      <a href={url} target="_blank" rel="noopener" style={{ fontSize: 13.5, color: "var(--p-accent-text)" }}>Abrir o PDF em outra aba</a>
    </div>
  );
}
type Membro = { id: string; nome: string | null; empresa: string | null; foto_url: string | null; telefone_whatsapp: string | null };

const ROTULO: Record<Status, { t: string; cor: string }> = {
  aguardando_formulario: { t: "Aguardando formulário", cor: "var(--p-muted)" },
  revisao: { t: "Em revisão", cor: "var(--p-warn)" },
  rascunho: { t: "Rascunho", cor: "var(--p-text2)" },
  enviado: { t: "Aguardando assinaturas", cor: "var(--p-warn)" },
  assinado: { t: "Assinado", cor: "var(--p-accent-text)" },
  cancelado: { t: "Cancelado", cor: "var(--p-danger)" },
};
const PORTAL = "https://portal.oecossistemabusiness.com";
const dataBR = (iso: string | null, hora = false) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", ...(hora ? { hour: "2-digit", minute: "2-digit" } : {}) }) : "");

// Vigência: 12 meses contados da assinatura do MEMBRO (o banco grava início/fim quando ele assina). Antes disso, previsão se assinar hoje.
const MESES_VIGENCIA = 12;
const VERDE = "var(--success)";
// Cor do selo de cada situação do contrato (StatusBadge): pendente em amarelo, assinado em verde, o resto neutro.
const COR_ST: Record<string, string> = { revisao: "var(--warning)", enviado: "var(--warning)", aguardando_formulario: "var(--warning)", assinado: "var(--success)", cancelado: "var(--text-secondary)", rascunho: "var(--text-secondary)" };
const diaLocal = (s: string) => { const [a, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(a, m - 1, d); };
const maisMeses = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, d.getDate());
const fmt = (d: Date) => d.toLocaleDateString("pt-BR");
// Data escrita no fim do contrato ("Salvador, 1 de dezembro de 2026"): é ela que vale para a vigência (regra de 05/12/2026).
const MESES_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export function dataDoTexto(t?: string | null): string | null {
  const ms = [...(t || "").matchAll(/(\d{1,2})\s+de\s+([A-Za-zçÇ]+)\s+de\s+(\d{4})/g)];
  const r = ms.at(-1); if (!r) return null;
  const mes = MESES_PT.indexOf(r[2].toLowerCase()); if (mes < 0) return null;
  return `${r[3]}-${String(mes + 1).padStart(2, "0")}-${r[1].padStart(2, "0")}`;
}
// O que muda de um membro para outro ou na renovação: dados do cabeçalho, vigência (3.2), valores e taxa (5.1, 5.2, 6.1–6.4),
// cláusulas que a renovação reescreve (7.1, 8.4, 11.2), devolução (12.5, pedido do Rodrigo 05/12/2026) e a data do fim.
function ehDadosMembro(b: string, i: number, fimCab: number) {
  return i > 0 && (fimCab < 0 || i < fimCab) && /:\s/.test(b) && !/^De um lado/.test(b);
}
function ehTrechoVariavel(b: string, i: number, fimCab: number) {
  return ehDadosMembro(b, i, fimCab) || /^(3\.2|5\.[12]|6\.[1-4]|7\.1|8\.4|11\.2|12\.5)\.\s/.test(b) || /^Salvador, capital/.test(b) || /_{3,}/.test(b) && !/^(_+|\(|TESTEMUNHA|CPF|ECOSSISTEMA MASTER BUSINESS LTDA)/.test(b.trim());
}
export function vigencia(c: Pick<Contrato, "status" | "vigencia_inicio" | "vigencia_fim" | "assinado_em"> & { texto?: string | null }) {
  if (c.status === "cancelado") return null;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const doc = dataDoTexto(c.texto);
  const ini = c.vigencia_inicio ? diaLocal(c.vigencia_inicio) : doc ? diaLocal(doc) : c.assinado_em ? diaLocal(new Date(c.assinado_em).toLocaleDateString("sv-SE")) : null;
  // Vigência tem que ter respaldo no documento (05/12/2026): sem data de início em lugar nenhum, não inventa (antes virava hoje + 12 meses).
  if (!ini && !c.vigencia_fim) return null;
  const previsto = c.status !== "assinado" && !c.assinado_em && !!c.texto; // trazido da Autentique: vale a vigência lida do documento
  const inicio = ini || hoje;
  const fim = c.vigencia_fim ? diaLocal(c.vigencia_fim) : maisMeses(inicio, MESES_VIGENCIA);
  const diasTotal = Math.round((fim.getTime() - hoje.getTime()) / 86400000);
  let meses = (fim.getFullYear() - hoje.getFullYear()) * 12 + fim.getMonth() - hoje.getMonth();
  if (maisMeses(hoje, meses) > fim) meses--;
  const dias = Math.round((fim.getTime() - maisMeses(hoje, Math.max(meses, 0)).getTime()) / 86400000);
  const falta = diasTotal < 0 ? `vencido há ${-diasTotal} dia${diasTotal === -1 ? "" : "s"}`
    : `${meses > 0 ? `${meses} ${meses === 1 ? "mês" : "meses"}${dias ? " e " : ""}` : ""}${dias || !meses ? `${dias} dia${dias === 1 ? "" : "s"}` : ""} (${diasTotal} dias)`;
  const cor = diasTotal < 0 ? "var(--p-danger)" : diasTotal <= 60 ? "var(--p-warn)" : VERDE;
  return { inicio: fmt(inicio), fim: fmt(fim), falta, cor, previsto, dias: diasTotal };
}
// Vigência escrita na cláusula do contrato (19/12/2026). Texto gerado pelo portal: lê a frase da cláusula.
// PDF assinado (sem texto no portal): usa a leitura do PDF guardada (documento_lido), que dá para refazer.
type Clausula = { inicio: string | null; fim: string | null; fonte: string; trecho: string | null; aviso: string | null };
const BR = "(\\d{1,2})/(\\d{1,2})/(\\d{4})";
const isoBR = (d: string, m: string, a: string) => `${a}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
const doze = (iso: string, n = 12) => { const [a, m, d] = iso.split("-").map(Number); const x = new Date(Date.UTC(a, m - 1 + n, 1)); x.setUTCDate(Math.min(d, new Date(Date.UTC(a, m + n, 0)).getUTCDate())); return x.toISOString().slice(0, 10); };
export function lerClausula(c: Contrato): Clausula {
  if (c.texto) {
    const t = c.texto.replace(/\s+/g, " ");
    const m = new RegExp(`vig[êe]ncia[^.]{0,160}?de ${BR} a ${BR}`, "i").exec(t) || new RegExp(`in[íi]cio em ${BR}[^.]{0,60}?t[ée]rmino em ${BR}`, "i").exec(t);
    if (m) {
      const ini = isoBR(m[1], m[2], m[3]), fim = isoBR(m[4], m[5], m[6]);
      return { inicio: ini, fim, fonte: "texto do contrato no portal", trecho: m[0], aviso: fim <= ini ? "A cláusula está inconsistente: o fim é igual ou anterior ao início." : null };
    }
    const f = /[^.]*vig[êe]ncia de [^.]*\.?/i.exec(t) || /[^.]*vig[êe]ncia[^.]*\./i.exec(t);
    return { inicio: null, fim: null, fonte: "texto do contrato no portal", trecho: f ? f[0].trim() : null, aviso: "A cláusula não traz datas escritas (ex.: doze meses contados da assinatura)." };
  }
  const L = c.documento_lido;
  const fonte = `PDF do contrato, lido em ${L?.lido_em ? dataBR(L.lido_em) : "—"}`;
  if (L?.vigencia_inicio) {
    const fim = L.vigencia_fim || doze(L.vigencia_inicio, Number(L.prazo_meses) || 12);
    return { inicio: L.vigencia_inicio, fim, fonte, trecho: L.observacao || null, aviso: fim <= L.vigencia_inicio ? "A cláusula está inconsistente: o fim é igual ou anterior ao início." : null };
  }
  return { inicio: null, fim: null, fonte: L ? fonte : "sem leitura do PDF", trecho: L?.observacao || null, aviso: L ? "A cláusula não traz datas escritas (ex.: doze meses contados da assinatura)." : "O PDF deste contrato ainda não foi lido." };
}
type HistVig = { id: string; inicio_anterior: string | null; fim_anterior: string | null; inicio_novo: string; fim_novo: string; motivo: string; criado_em: string; criado_por: string | null };
function ConferirClausula({ c, onSalvo, onFechar }: { c: Contrato; onSalvo: () => Promise<void>; onFechar: () => void }) {
  const cl = lerClausula(c);
  const [hist, setHist] = useState<HistVig[]>([]);
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState<"" | "sinc" | "ler">("");
  useEffect(() => { supabase.rpc("financeiro_vigencia_historico", { p_contrato: c.id }).then(({ data, error }) => { if (!error && Array.isArray(data)) setHist(data as HistVig[]); }); }, [c.id, c.vigencia_inicio, c.vigencia_fim]);
  const igual = cl.inicio === c.vigencia_inicio && cl.fim === c.vigencia_fim;
  const pode = !!cl.inicio && !!cl.fim && !cl.aviso?.startsWith("A cláusula está inconsistente") && !igual;
  const manual = hist.find((h) => !h.motivo.startsWith("Sincronizada pela cláusula"));
  async function sincronizar() {
    if (!cl.inicio || !cl.fim) return;
    const extra = c.vigencia_manual ? `\n\nAtenção: esta vigência foi ajustada à mão${manual ? ` em ${dataBR(manual.criado_em)} (${manual.motivo})` : ""}. Sincronizar troca o ajuste pela data da cláusula.` : "";
    if (!(await confirmar(`Trocar a vigência de ${dataBR(c.vigencia_inicio)} a ${dataBR(c.vigencia_fim)} para ${dataBR(cl.inicio)} a ${dataBR(cl.fim)}, como na cláusula?${extra}\n\nA mudança fica no histórico. A Visão do ano e o financeiro passam a usar a data nova.`, { ok: "Sincronizar" }))) return;
    setOcupado("sinc"); setMsg("");
    const { data, error } = await supabase.rpc("contrato_sincronizar_vigencia", { p_contrato: c.id, p_inicio: cl.inicio, p_fim: cl.fim, p_fonte: cl.fonte });
    setOcupado("");
    if (error) return setMsg("Esta parte ainda não foi publicada: falta a mudança no banco. Nada foi alterado.");
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) return setMsg(r?.erro || "Não foi possível sincronizar.");
    await onSalvo();
  }
  async function lerDeNovo() {
    setOcupado("ler"); setMsg("");
    const r = await chamar({ acao: "ler_documento", id: c.id, forcar: true });
    setOcupado("");
    if (!r.ok) return setMsg(r.erro || "Não foi possível ler o PDF.");
    await onSalvo();
  }
  const cel = { padding: "6px 8px", borderTop: "1px solid var(--p-line)", fontSize: 13.5 } as const;
  return (
    <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--p-line)", display: "flex", flexDirection: "column", gap: 8, color: "var(--p-text)" }}>
      <div style={{ fontWeight: 600, fontSize: 14 }}>Conferir pela cláusula do contrato</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><th style={{ ...cel, borderTop: 0, textAlign: "left", fontWeight: 500, color: "var(--p-muted)" }} /><th style={{ ...cel, borderTop: 0, textAlign: "left", fontWeight: 500, color: "var(--p-muted)" }}>Início</th><th style={{ ...cel, borderTop: 0, textAlign: "left", fontWeight: 500, color: "var(--p-muted)" }}>Fim</th></tr></thead>
        <tbody>
          <tr><td style={cel}>No portal{c.vigencia_manual ? <div style={{ fontSize: 12, color: "var(--p-warn)" }}>ajustada à mão{manual ? ` em ${dataBR(manual.criado_em)}` : ""}</div> : null}</td><td style={cel}><b>{dataBR(c.vigencia_inicio)}</b></td><td style={cel}><b>{dataBR(c.vigencia_fim)}</b></td></tr>
          <tr><td style={cel}>Na cláusula<div style={{ fontSize: 12, color: "var(--p-muted)" }}>{cl.fonte}</div></td><td style={cel}><b style={{ color: cl.inicio && cl.inicio !== c.vigencia_inicio ? "var(--p-danger)" : undefined }}>{cl.inicio ? dataBR(cl.inicio) : "—"}</b></td><td style={cel}><b style={{ color: cl.fim && cl.fim !== c.vigencia_fim ? "var(--p-danger)" : undefined }}>{cl.fim ? dataBR(cl.fim) : "—"}</b></td></tr>
        </tbody>
      </table>
      {cl.trecho && <div style={{ fontSize: 12.5, color: "var(--p-muted)", fontStyle: "italic" }}>“{cl.trecho.slice(0, 400)}{cl.trecho.length > 400 ? "…" : ""}”</div>}
      <div style={{ fontSize: 13, fontWeight: 600, color: igual ? "var(--p-accent-text)" : cl.inicio ? "var(--p-warn)" : "var(--p-muted)" }}>
        {igual ? "A vigência do portal já é a da cláusula." : cl.aviso || "A vigência do portal está diferente da cláusula."}</div>
      {msg && <div style={{ ...ui.erro, margin: 0 }}>{msg}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
        {!c.texto && (c.assinado_path || c.arquivo_path || c.autentique_id) && <button style={ui.botaoGhost} disabled={!!ocupado} onClick={lerDeNovo}>{ocupado === "ler" ? "Lendo o PDF…" : "Ler o PDF de novo"}</button>}
        <button style={ui.botaoSecundario} disabled={!!ocupado} onClick={onFechar}>Fechar</button>
        {pode && <button style={ui.botao} disabled={!!ocupado} onClick={sincronizar}>{ocupado === "sinc" ? "Sincronizando…" : "Sincronizar com a cláusula"}</button>}
      </div>
      {hist.length > 0 && <div style={{ fontSize: 12, color: "var(--p-muted)" }}>{hist.map((h) => `${dataBR(h.criado_em)}${h.criado_por ? ` · ${h.criado_por}` : ""}: ${dataBR(h.inicio_anterior)}–${dataBR(h.fim_anterior)} → ${dataBR(h.inicio_novo)}–${dataBR(h.fim_novo)} (${h.motivo})`).join(" · ")}</div>}
      <div style={{ fontSize: 12, color: "var(--p-muted)" }}>Nada muda sem você confirmar. "Ler o PDF de novo" só atualiza a leitura da cláusula, não a vigência.</div>
    </div>
  );
}
function Vigencia({ c, grande, onSalvo }: { c: Contrato; grande?: boolean; onSalvo?: () => Promise<void> }) {
  const [conferir, setConferir] = useState(false);
  const v = vigencia(c);
  if (!v) return null;
  const linha = { display: "flex", justifyContent: "space-between", gap: 12 } as const;
  // Membro já assinou: vigência valendo, em destaque (verde; laranja perto de vencer; vermelho vencido).
  if (!grande && !v.previsto) return (
    <div style={{ marginTop: 6, padding: "7px 10px", borderRadius: 10, border: `1.5px solid ${v.cor}`, background: `color-mix(in srgb, ${v.cor} 10%, transparent)`, color: v.cor, fontSize: 12.5, lineHeight: 1.5, fontWeight: 600 }}>
      <div>Início: <b>{v.inicio}</b> · Fim: <b>{v.fim}</b></div>
      <div>Faltam <b>{v.falta}</b></div>
      {c.documento_lido?.corrigido_em && <div style={{ fontWeight: 500, fontSize: 11.5 }}>Datas pelo que está escrito no contrato</div>}
    </div>
  );
  if (!grande) return (
    <div style={{ fontSize: 12, fontWeight: 500, color: "var(--p-muted)", marginTop: 4, lineHeight: 1.45 }}>
      {v.previsto ? "Pelo que está escrito no contrato: " : ""}{v.inicio} → {v.fim}
      <div style={{ color: v.cor, fontWeight: 600 }}>{v.previsto ? "Duração: 12 meses" : `Faltam ${v.falta}`}</div>
    </div>
  );
  return (
    <div style={{ ...ui.cartao, padding: "14px 16px", ...(v.previsto ? {} : { border: `1.5px solid ${v.cor}`, background: `color-mix(in srgb, ${v.cor} 8%, var(--p-card))` }) }}>
      <div style={{ fontWeight: 600, marginBottom: 8, color: v.previsto ? undefined : v.cor }}>Vigência do contrato{v.previsto ? " (previsão)" : ""}</div>
      <div style={{ display: "grid", gap: 4, fontSize: 14 }}>
        <div style={linha}><span style={{ color: "var(--p-muted)" }}>Data inicial</span><b>{v.inicio}</b></div>
        <div style={linha}><span style={{ color: "var(--p-muted)" }}>Data final</span><b>{v.fim}</b></div>
        <div style={linha}><span style={{ color: "var(--p-muted)" }}>{v.previsto ? "Duração" : "Tempo restante"}</span><b style={{ color: v.cor }}>{v.previsto ? "12 meses" : v.falta}</b></div>
      </div>
      {v.previsto && <div style={{ fontSize: 12.5, color: "var(--p-muted)", marginTop: 8 }}>Vale a vigência escrita no contrato (cláusula 3.2). Na renovação, ela emenda no contrato que venceu: começa no dia em que o anterior terminou.</div>}
      {c.vigencia_manual && <div style={{ fontSize: 12.5, color: "var(--p-muted)", marginTop: 8 }}>Vigência ajustada à mão no financeiro.</div>}
      {onSalvo && !conferir && <div style={{ marginTop: 10 }}><button style={ui.botaoSecundario} onClick={() => setConferir(true)}>Conferir pela cláusula do contrato</button></div>}
      {onSalvo && conferir && <ConferirClausula c={c} onSalvo={onSalvo} onFechar={() => setConferir(false)} />}
    </div>
  );
}

async function chamar(corpo: Record<string, unknown>): Promise<{ ok?: boolean; erro?: string; [k: string]: unknown }> {
  const { data, error } = await supabase.functions.invoke("contratos", { body: corpo });
  if (error) {
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.erro) return { erro: j.erro }; } catch { /* */ }
    return { erro: "Não foi possível falar com o servidor." };
  }
  return data;
}

const r0 = (antigo: boolean) => antigo ? "Renovação montada a partir do contrato assinado. Confira, edite o que faltar e envie." : "Renovação gerada. Revise e envie para assinatura.";

export function AdminContratos() {
  const [membros, setMembros] = useState<Membro[]>([]);
  const [contratos, setContratos] = useState<Contrato[]>([]);
  const [filtro, setFiltro] = useLembrar<Status | "todos">("contratos-filtro", "todos");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useLembrar<string | null>("contrato-aberto", null);
  const [novo, setNovo] = useState<string | null>(null); // membro escolhido para receber o formulário
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState("");
  // Aditivo de contrato (18/12/2026): lista dos aditivos e o contrato cujo painel de aditivos está aberto.
  const [aditivos, setAditivos] = useState<Aditivo[]>([]);
  const [aditivoDe, setAditivoDe] = useState<string | null>(null);
  // O que precisa de ação nos contratos (revisar, assinatura parada, recusa...). Vencimento não entra: aparece no próprio contrato.
  const [pendencias, setPendencias] = useState<{ nivel: string; titulo: string; quem?: string; como?: string; detalhe?: string }[]>([]);

  async function carregar() {
    supabase.rpc("painel_resumo").then(({ data }) =>
      setPendencias((((data as { pendencias?: { aba?: string; nivel: string; titulo: string; quem?: string; como?: string; detalhe?: string }[] })?.pendencias) || []).filter((p) => p.aba === "contratos")));
    const [{ data: m }, { data: c }] = await Promise.all([
      supabase.from("membros").select("id,nome,empresa,foto_url,telefone_whatsapp").eq("equipe", false).order("nome"),
      supabase.from("contratos").select("*").neq("autentique_teste", true).order("criado_em", { ascending: false }),
    ]);
    setMembros((m as Membro[]) || []);
    setContratos((c as Contrato[]) || []);
    // Sem a tabela de aditivos (antes da migração), a consulta só volta vazia e a lista segue normal.
    const { data: ad } = await supabase.from("contrato_aditivos").select("*").neq("autentique_teste", true).order("criado_em");
    setAditivos((ad as Aditivo[]) || []);
  }
  useEffect(() => { carregar(); }, []);

  const membro = (id: string) => membros.find((m) => m.id === id);
  // Um membro, uma linha (05/12/2026): os contratos de um mesmo cadastro ficam juntos.
  // Linha do membro = o contrato em andamento (revisão, assinatura, formulário) ou, sem ele, o assinado mais recente.
  // Os assinados mais antigos viram "contratos anteriores" no menu ⋯ da linha.
  const { principais, anteriores, atualDe } = useMemo(() => {
    const ativos = contratos.filter((c) => c.status !== "cancelado");
    const fim = (c: Contrato) => c.vigencia_fim || c.vigencia_inicio || c.criado_em;
    const atualDe: Record<string, Contrato> = {};
    const anteriores: Record<string, Contrato[]> = {};
    const principais: Contrato[] = [];
    const membrosIds = [...new Set(ativos.map((c) => c.membro_id))];
    for (const id of membrosIds) {
      const doMembro = ativos.filter((c) => c.membro_id === id);
      // Trazido da Autentique sem assinatura conta como o contrato que vale (não como "em andamento"), senão a renovação dele duplica a linha.
      const vale = (c: Contrato) => c.status === "assinado" || (c.status === "enviado" && !c.texto);
      const assinados = doMembro.filter(vale).sort((a, b) => fim(b).localeCompare(fim(a)));
      const andamento = doMembro.filter((c) => !vale(c)).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
      // "Atual" só é o contrato que tem vigência com respaldo; importado sem data não vira o "atual" de ninguém.
      const comVig = assinados.find((x) => x.vigencia_fim || x.vigencia_inicio);
      if (comVig) atualDe[id] = comVig;
      anteriores[id] = andamento.length ? assinados : assinados.slice(1);
      principais.push(...(andamento.length ? andamento : assinados.slice(0, 1)));
    }
    return { principais, anteriores, atualDe };
  }, [contratos]);
  const contagem = useMemo(() => {
    const t: Record<string, number> = {};
    principais.forEach((c) => { t[c.status] = (t[c.status] || 0) + 1; });
    return t;
  }, [principais]);
  // Abas contam membros (05/12/2026): cada membro fica numa aba só, a do contrato da linha dele; a soma das abas dá o "Todos".
  const visiveis = (filtro === "todos" ? principais : principais.filter((c) => c.status === filtro))
    .filter((c) => !busca.trim() || `${membro(c.membro_id)?.nome} ${membro(c.membro_id)?.empresa}`.toLowerCase().includes(busca.trim().toLowerCase()));

  async function acao(c: Contrato | null, corpo: Record<string, unknown>, okTexto: string) {
    setOcupado(c?.id || "novo"); setMsg(null);
    const r = await chamar(corpo);
    setOcupado("");
    if (r.erro) setMsg({ tipo: "erro", texto: r.erro });
    else setMsg({ tipo: "ok", texto: okTexto });
    await carregar();
    return r;
  }
  const copiar = (t: string) => { navigator.clipboard?.writeText(t).then(() => setMsg({ tipo: "ok", texto: "Link copiado." })).catch(() => {}); };

  const fecharAviso = useCallback(() => setMsg(null), []);
  const contratoAberto = contratos.find((c) => c.id === aberto) || null;

  return (
    <main style={ui.largo}>
      <style>{CSS_LISTA}</style>
      <Abas itens={[["todos", "Todos", principais.length], ...(["revisao", "enviado", "aguardando_formulario", "assinado"] as const).map((st) => [st, ROTULO[st].t, contagem[st] || 0] as const)]}
        ativa={filtro} onTrocar={(f) => setFiltro(f as Status | "todos")} />
      <div className="ct-barra">
        <label className="ct-busca"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input aria-label="Buscar membro ou empresa" placeholder="Buscar membro ou empresa" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
        <AcaoTopo><button style={ui.botao} onClick={() => { setMsg(null); setNovo(""); }}>Novo contrato</button></AcaoTopo>
      </div>
      {pendencias.length > 0 && (
        <div className="ct-pend">
          <div className="ct-pend-tit">Precisa de você <span>{pendencias.length}</span></div>
          {pendencias.map((p, i) => (
            <div key={i} className="ct-pend-item">
              <span className={`ct-dot ${p.nivel === "erro" ? "st-cancelado" : "st-revisao"}`} aria-hidden="true" />
              <div style={{ minWidth: 0 }}><span style={{ fontWeight: 500 }}>{p.titulo}</span>{p.quem ? <span style={{ color: "var(--p-muted)" }}> · {p.quem}</span> : ""}
                {(p.detalhe || p.como) && <div className="ct-sub" style={{ whiteSpace: "normal" }}>{p.detalhe ? `${p.detalhe} ` : ""}{p.como || ""}</div>}</div>
            </div>
          ))}
        </div>
      )}

      {/* Lista no acabamento novo (02/12/2026): uma tabela de linhas finas, sem cartões soltos; situação com ponto colorido,
          vencimento curto e uma ação principal discreta; o resto no ⋯. */}
      {visiveis.length > 0 && (
        <div className="ct-lista" role="list">
          <div className="ct-cab" aria-hidden="true"><span>Membro</span><span>Situação</span><span>Vigência</span><span /></div>
          {visiveis.map((c) => {
            const m = membro(c.membro_id);
            const ass = (c.assinaturas || []);
            const feitas = ass.filter((a) => a.assinado_em).length;
            const renovacao = contratos.find((x) => x.renovacao_de === c.id && x.status !== "cancelado");
            // Renovação em andamento: a coluna de vigência mostra o contrato que está valendo (o anterior).
            const atual = c.status !== "assinado" ? atualDe[c.membro_id] : undefined;
            const v = c.status === "assinado" ? vigencia(c) : atual ? vigencia(atual) : c.status === "enviado" ? vigencia(c) : null;
            const antigos = anteriores[c.membro_id] || [];
            const ultimoAditivo = aditivos.filter((x) => x.contrato_id === c.id && x.status !== "cancelado").at(-1);
            const renovacaoParada = !!renovacao && renovacao.status === "aguardando_formulario" && !c.texto;
            // Contrato trazido da Autentique ainda sem assinatura do membro também renova (05/12/2026, pedido do Rodrigo).
            // Renovar fica sempre disponível no contrato que vale (05/12/2026, pedido do Rodrigo): não espera faltar 60 dias.
            // Perto de vencer (ou sem vigência), é o botão principal; antes disso aparece ao lado do "Abrir".
            const podeRenovar = (c.status === "assinado" || (c.status === "enviado" && !c.texto)) && (!renovacao || renovacaoParada);
            const renovarAgora = podeRenovar && (!v || v.dias <= 60);
            const situacao = `${ROTULO[c.status].t}${c.status === "enviado" && ass.length ? ` · ${feitas}/${ass.length}` : ""}`;
            const detalhe = c.status === "aguardando_formulario" ? (c.whatsapp_erro ? `WhatsApp não enviado` : c.formulario_enviado_em ? `link enviado em ${dataBR(c.formulario_enviado_em)}` : "link ainda não enviado")
              : c.status === "revisao" ? [dataDoTexto(c.texto) && `contrato de ${dataBR(dataDoTexto(c.texto)!)}`, c.formulario_respondido_em && `preenchido em ${dataBR(c.formulario_respondido_em)}`].filter(Boolean).join(" · ")
              : c.status === "enviado" ? [dataDoTexto(c.texto) && `contrato de ${dataBR(dataDoTexto(c.texto)!)}`, c.enviado_em && `enviado em ${dataBR(c.enviado_em)}`].filter(Boolean).join(" · ")
              : c.status === "assinado" ? (c.documento_lido?.data_documento ? `contrato de ${dataBR(c.documento_lido.data_documento)}` : c.vigencia_inicio ? `contrato de ${dataBR(c.vigencia_inicio)}` : "") : "";
            const tom = !v || v.previsto ? "neutro" : v.dias < 0 ? "vencido" : v.dias <= 60 ? "perto" : "ok";
            const renovar = async () => {
              const antigo = !c.texto;
              if (!antigo && !(await confirmar(`Gerar a renovação do contrato de ${m?.nome}?\n\nNovo contrato com os mesmos dados, sem taxa de adesão (só a mensalidade: 12x de R$ 1.835). Você revisa e envia para assinatura.`, { ok: "Gerar renovação" }))) return;
              const r = await acao(c, { acao: "renovar", id: c.id }, r0(antigo));
              if (r.id && !r.formulario) setAberto(String(r.id));
              else if (r.formulario) setMsg({ tipo: "erro", texto: "Não deu para ler o contrato assinado. A renovação ficou pelo formulário: clique em \"Enviar link\" quando quiser." });
            };
            const principal: [string, () => void] | null =
              renovarAgora ? [ocupado === c.id ? "Lendo o contrato…" : "Revisar e renovar", renovar]
              : c.status === "revisao" ? ["Revisar", () => setAberto(c.id)]
              : c.status === "aguardando_formulario" ? [ocupado === c.id ? "Enviando…" : c.formulario_enviado_em ? "Reenviar link" : "Enviar link", () => acao(c, { acao: "reenviar_link", id: c.id }, `Link enviado para ${m?.nome}.`)]
              : ["Abrir", () => setAberto(c.id)];
            const extras = [
              ...(podeRenovar && !renovarAgora ? [{ t: ocupado === c.id ? "Lendo o contrato…" : "Renovar", f: renovar, desligado: ocupado === c.id }] : []),
              // Aditivo de contrato (18/12/2026, pedido do Mennandro): em contrato assinado ou aguardando assinaturas.
              ...(c.status === "assinado" || c.status === "enviado" ? [{ t: "Aditivo de contrato", f: () => { setMsg(null); setAditivoDe(c.id); } }] : []),
              ...(c.status === "aguardando_formulario" ? [{ t: "Copiar link do formulário", f: () => copiar(`${PORTAL}/#contrato/${c.token}`) }] : []),
              ...(principal?.[0] !== "Abrir" && principal?.[0] !== "Revisar" ? [{ t: "Abrir contrato", f: () => setAberto(c.id) }] : []),
              ...(c.assinado_path ? [{ t: c.status === "assinado" ? "PDF assinado" : "PDF do contrato", f: () => abrirPdfAssinado(c.assinado_path!) }] : []),
              ...antigos.map((a) => ({ t: `Contrato anterior · ${a.vigencia_inicio ? `${dataBR(a.vigencia_inicio)} a ${dataBR(a.vigencia_fim)}` : dataBR(a.criado_em)}`, f: () => a.texto ? setAberto(a.id) : a.assinado_path ? abrirPdfAssinado(a.assinado_path) : undefined })),
              ...(c.status === "enviado" ? [{ t: "Editar (voltar para revisão)", f: async () => {
                const alguem = (c.assinaturas || []).some((x) => x.assinado_em);
                if (!(await confirmar(`Voltar o contrato de ${m?.nome} para revisão?\n\nO documento enviado é apagado da Autentique e os links mandados param de funcionar.${alguem ? " ATENÇÃO: alguém já assinou; essa assinatura será perdida." : ""}\n\nDepois de conferir e editar, clique em Enviar para assinatura de novo.`, { ok: "Voltar para revisão", perigo: alguem }))) return;
                const r = await acao(c, { acao: "voltar_revisao", id: c.id }, "Contrato de volta em revisão. Confira o que está em vermelho, edite e envie de novo.");
                if (!r.erro) setAberto(c.id);
              } }] : []),
              ...(c.status !== "cancelado" && c.status !== "assinado" ? [{ t: "Cancelar contrato", perigo: true, f: async () => { if (await confirmar(`Cancelar o contrato de ${m?.nome}?`, { ok: "Cancelar contrato", cancelar: "Voltar", perigo: true })) acao(c, { acao: "cancelar", id: c.id }, "Contrato cancelado."); } }] : []),
            ];
            return (
              <div key={c.id} role="listitem" className="ct-linha clicavel" onClick={() => setAberto(c.id)}>
                <div className="ct-quem">
                  {m?.foto_url ? <img src={m.foto_url} alt="" /> : <span className="ct-ini">{(m?.nome || "?")[0]}</span>}
                  <div style={{ minWidth: 0 }}>
                    <div className="ct-nome">{m?.nome || "Membro"}{c.socio ? " + sócio" : ""}</div>
                    <div className="ct-sub">{[c.renovacao_de ? "Renovação" : "", c.origem === "adesao" ? "Nova adesão" : "", m?.empresa || ""].filter(Boolean).join(" · ")}</div>
                  </div>
                </div>
                <div className="ct-sit">
                  <div style={{ minWidth: 0 }}><Etiqueta cor={COR_ST[c.status] || "var(--text-secondary)"}>{situacao}</Etiqueta>{detalhe && <div className="ct-sub" style={{ marginTop: 2 }}>{detalhe}</div>}</div>
                </div>
                <div className="ct-vig" title={v ? `Início ${v.inicio} · fim ${v.fim}${c.documento_lido?.corrigido_em ? " · datas pelo que está escrito no contrato" : ""}${c.assinado_em ? ` · assinatura eletrônica em ${dataBR(c.assinado_em)}` : ""}` : undefined}>
                  {v ? <>
                    <div>{atual ? "Atual até " : v.previsto ? "Prevista até " : "Até "}{v.fim}</div>
                    <div className={`ct-falta t-${tom}`}>{v.dias < 0 ? v.falta : `faltam ${v.dias} dias`}</div>
                  </> : <span className="ct-sub">{c.status === "assinado" || (c.status === "enviado" && !c.texto) ? "sem data de vigência no documento" : "—"}</span>}
                  {renovacao && <div className="ct-sub">renovação: {ROTULO[renovacao.status].t.toLowerCase()}</div>}
                  {ultimoAditivo && <div className="ct-sub">aditivo nº {ultimoAditivo.numero}: {ROTULO_ADITIVO[ultimoAditivo.status].t.toLowerCase()}</div>}
                </div>
                <div className="ct-acoes" onClick={(e) => e.stopPropagation()}>
                  {principal && <button className={`ct-btn${renovarAgora || c.status === "revisao" ? " forte" : ""}`} disabled={ocupado === c.id} onClick={principal[1]}>{principal[0]}</button>}
                  <MaisAcoes itens={extras} pequeno />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {!visiveis.length && <div style={ui.aviso}>{contratos.length ? "Nenhum contrato nesta situação." : "Nenhum contrato ainda. Quando um membro novo for cadastrado, o contrato dele aparece aqui."}</div>}

      {novo !== null && (
        <div style={{ position: "fixed", inset: 0, background: "var(--overlay)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, zIndex: 50 }} onClick={() => setNovo(null)}>
          <div style={{ background: "var(--p-card)", borderRadius: 10, padding: "26px 22px", maxWidth: 520, width: "100%" }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h2 style={{ fontSize: 21, fontWeight: 600, margin: "0 0 8px", color: "var(--p-text)" }}>Novo contrato</h2>
            <p style={{ fontSize: 14, color: "var(--p-muted)", margin: "0 0 14px" }}>
              <b>Gerar contrato</b>: o portal monta o contrato com os dados que já tem do membro e abre em revisão para a equipe completar e enviar.{" "}
              <b>Enviar formulário</b>: o membro recebe o link no WhatsApp e preenche os próprios dados.</p>
            <label style={ui.label}>Membro</label>
            <select style={{ ...ui.input, marginBottom: 14 }} value={novo} onChange={(e) => setNovo(e.target.value)}>
              <option value="">Escolha...</option>
              {membros.map((m) => <option key={m.id} value={m.id}>{m.nome}{m.empresa ? ` · ${m.empresa}` : ""}{m.telefone_whatsapp ? "" : " (sem WhatsApp)"}</option>)}
            </select>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button style={{ ...ui.botaoSecundario, flex: "1 1 90px" }} onClick={() => setNovo(null)}>Voltar</button>
              {/* Gerar aqui (05/12/2026): para quem não tem contrato no portal (ex.: Danila). Nasce em revisão, com taxa de adesão. */}
              <button style={{ ...ui.botaoSecundario, flex: "2 1 160px" }} disabled={!novo || ocupado === "novo"} onClick={async () => {
                const r = await acao(null, { acao: "convidar", membro_id: novo }, `Formulário enviado para ${membro(novo)?.nome}.`);
                if (!r.erro) setNovo(null);
              }}>Enviar formulário</button>
              <button className="cta-btn" style={{ ...ui.botao, flex: "2 1 160px" }} disabled={!novo || ocupado === "novo"} onClick={async () => {
                const r = await acao(null, { acao: "nova_adesao", membro_id: novo }, `Contrato de ${membro(novo)?.nome} gerado. Confira o que está em vermelho e envie.`);
                if (!r.erro) { setNovo(null); if (r.id) setAberto(String(r.id)); }
              }}>{ocupado === "novo" ? "Aguarde..." : "Gerar contrato"}</button>
            </div>
          </div>
        </div>
      )}

      {contratoAberto && (
        <TelaContrato c={contratoAberto} nome={membro(contratoAberto.membro_id)?.nome || "Membro"} foto={membro(contratoAberto.membro_id)?.foto_url} empresa={membro(contratoAberto.membro_id)?.empresa} msg={msg} ocupado={ocupado === contratoAberto.id}
          onFechar={() => { setAberto(null); setMsg(null); }} onAcao={acao} onCopiar={copiar} onSalvo={carregar} setMsg={setMsg} />
      )}
      {aditivoDe && (() => {
        const ca = contratos.find((x) => x.id === aditivoDe);
        const ma = ca ? membro(ca.membro_id) : undefined;
        return ca ? <Aditivos contratoId={ca.id} nome={ma?.nome || "Membro"} empresa={ma?.empresa} aditivos={aditivos} onFechar={() => setAditivoDe(null)} onMudou={carregar} /> : null;
      })()}
      {/* Todo aviso (erro ou sucesso) aparece fixo no rodapé, à vista mesmo com a tela rolada. */}
      <Aviso msg={msg} onFechar={fecharAviso} />
    </main>
  );
}

// Tela inteira do contrato: ler, Editar -> Salvar, Enviar para assinatura, acompanhar as assinaturas.
// Dados do contrato em revisão: os mesmos campos do formulário do membro, já preenchidos (na renovação de contrato antigo,
// com o que o portal leu do PDF assinado). "Gerar contrato" refaz o texto com os dados novos.
function DadosContrato({ c, onSalvo, setMsg, onSujo }: { c: Contrato; onSalvo: () => Promise<void>; setMsg: (m: { tipo: "ok" | "erro"; texto: string } | null) => void; onSujo: (sujo: boolean) => void }) {
  const limpa = (p?: Partial<P>): P => { const x = { ...VAZIO }; for (const [k] of CAMPOS_FORM) { const v = String(p?.[k] ?? ""); x[k] = v.replace(/_{3,}/g, "").trim() ? v : ""; } return x; };
  const ps = c.dados?.participantes || [];
  const [p1, setP1] = useState<P>(limpa(ps[0]));
  const [p2, setP2] = useState<P>(limpa(ps[1]));
  const [socio, setSocio] = useState(ps.length > 1);
  const renov = !!c.renovacao_de;
  const [pagamento, setPagamento] = useState(c.dados?.pagamento || (renov ? "renovacao" : ""));
  const [dia, setDia] = useState(c.dados?.dia_boleto || "");
  // Observações da equipe (09/12/2026, pedido do Rodrigo): primeiro campo da edição; só interno, não entra no texto do contrato.
  const [obs, setObs] = useState(c.anotacoes || "");
  // Salvar antes de enviar (05/12/2026, pedido do Rodrigo): avisa a tela quando há mudança não salva nos dados.
  const foto = (a: P, b: P, s: boolean, pg: string, d: string) => JSON.stringify([a, s ? b : null, pg, d]);
  const [inicial] = useState(() => foto(limpa(ps[0]), limpa(ps[1]), ps.length > 1, c.dados?.pagamento || (renov ? "renovacao" : ""), c.dados?.dia_boleto || ""));
  const sujo = foto(p1, p2, socio, pagamento, dia) !== inicial || obs !== (c.anotacoes || "");
  useEffect(() => { onSujo(sujo); }, [sujo, onSujo]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const faltando = [p1, ...(socio ? [p2] : [])].some((p) => pessoaComErro(p)) || ((pagamento === "boleto" || pagamento === "renovacao") && !dia);
  const [aberto, setAberto] = useState(faltando);

  async function gerar() {
    // Salva sempre (05/12/2026): incompleto também. O que falta continua em vermelho e o envio só libera com tudo certo.
    setErro("");
    const pessoas = socio ? [p1, p2] : [p1];
    setSalvando(true);
    if (obs !== (c.anotacoes || "")) {
      const { error } = await supabase.from("contratos").update({ anotacoes: obs.trim() || null }).eq("id", c.id);
      if (error) { setSalvando(false); setErro("Não consegui salvar as observações: " + error.message); return; }
    }
    const r = await chamar({ acao: "salvar_dados", id: c.id, dados: { participantes: pessoas, pagamento, dia_boleto: dia || undefined } });
    setSalvando(false);
    if (r.erro) { setErro(r.erro); return; }
    const pendentes: string[] = [];
    pessoas.forEach((p, i) => CAMPOS_FORM.forEach(([k, rot]) => { if (erroCampo(k, p[k]) !== null) pendentes.push(`${rot}${socio ? ` (${i + 1}º)` : ""}`); }));
    if (!pagamento) pendentes.push("Forma de pagamento");
    if ((pagamento === "boleto" || pagamento === "renovacao") && !dia) pendentes.push("Dia do boleto");
    if (pendentes.length) setMsg({ tipo: "ok", texto: `Salvo. Ainda falta corrigir: ${pendentes.join(", ")}. Dá para sair e voltar depois: o que foi digitado fica guardado.` });
    else { setAberto(false); setMsg({ tipo: "ok", texto: "Salvo. Confira o texto abaixo e envie para assinatura." }); }
    await onSalvo();
  }

  if (!aberto) return (
    <div style={{ ...ui.cartao, padding: "12px 16px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 220px", fontSize: 14 }}><b>Dados do contrato</b> · {(c.dados?.participantes || []).map((p) => p.nome).join(" e ")}{c.dados?.dia_boleto ? ` · boleto dia ${c.dados.dia_boleto}` : ""}
        {c.anotacoes && <div style={{ marginTop: 6, color: "var(--p-text2)", whiteSpace: "pre-wrap" }}><b>Observações:</b> {c.anotacoes}</div>}</div>
      <button style={ui.botaoSecundario} onClick={() => setAberto(true)}>Editar dados</button>
    </div>
  );
  return (
    <div style={{ ...ui.cartao, padding: "18px 16px" }}>
      <div style={{ fontWeight: 600, fontSize: 17, marginBottom: 4 }}>Dados do contrato{renov ? " · renovação" : ""}</div>
      <div style={{ fontSize: 13, color: "var(--p-muted)", marginBottom: 12 }}>
        {renov ? "Preenchido com o que estava no contrato assinado. Confira, complete o que faltar e clique em Salvar." : "Confira e ajuste os dados e clique em Salvar: o texto do contrato é refeito com eles."}
      </div>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>Observações</div>
        <textarea style={{ ...ui.input, minHeight: 80, fontFamily: "inherit", lineHeight: 1.5 }} value={obs} onChange={(e) => setObs(e.target.value)}
          placeholder="Anotações da equipe sobre este contrato (condição especial, combinado com o membro, pendência). Não aparece no texto do contrato." />
      </div>
      <Pessoa p={p1} onChange={setP1} titulo={socio ? "1º participante" : undefined} />
      <label style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 600, cursor: "pointer", margin: "0 0 12px" }}>
        <input type="checkbox" checked={socio} onChange={(e) => setSocio(e.target.checked)} style={{ width: 20, height: 20 }} /> Com sócio(a)
      </label>
      {socio && <Pessoa p={p2} onChange={setP2} titulo="2º participante" />}
      <div style={{ ...ui.cartao, padding: "16px 18px" }}>
        <div style={{ fontWeight: 600, marginBottom: 8 }}>Forma de pagamento</div>
        {(renov ? PAG_RENOV : PAG_NOVO).map(([v, t]) => (
          <label key={v} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", cursor: "pointer" }}>
            <input type="radio" name={`pg-${c.id}`} checked={pagamento === v} onChange={() => setPagamento(v)} style={{ width: 18, height: 18 }} /> {t}
          </label>
        ))}
        {(pagamento === "boleto" || pagamento === "renovacao") && (
          <div style={{ marginTop: 8 }}>
            <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>Dia do boleto</div>
            {["05", "10", "15"].map((d) => (
              <label key={d} style={{ display: "inline-flex", alignItems: "center", gap: 8, marginRight: 18, cursor: "pointer" }}>
                <input type="radio" name={`dia-${c.id}`} checked={dia === d} onChange={() => setDia(d)} style={{ width: 18, height: 18 }} /> Dia {d}
              </label>
            ))}
          </div>
        )}
      </div>
      {erro && <div style={ui.erro}>{erro}</div>}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button className="cta-btn" style={{ ...ui.botao, padding: "11px 20px" }} disabled={salvando} onClick={gerar}>{salvando ? "Salvando..." : "Salvar"}</button>
        {!faltando && <button style={ui.botaoSecundario} onClick={() => setAberto(false)}>Fechar</button>}
      </div>
    </div>
  );
}

export function TelaContrato({ c, nome, foto, empresa, msg, ocupado, onFechar, onAcao, onCopiar, onSalvo, setMsg }: {
  c: Contrato; nome: string; foto?: string | null; empresa?: string | null; msg: { tipo: "ok" | "erro"; texto: string } | null; ocupado: boolean;
  onFechar: () => void; onAcao: (c: Contrato, corpo: Record<string, unknown>, ok: string) => Promise<unknown>;
  onCopiar: (t: string) => void; onSalvo: () => Promise<void>; setMsg: (m: { tipo: "ok" | "erro"; texto: string } | null) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [dadosSujos, setDadosSujos] = useState(false);
  const [texto, setTexto] = useState(c.texto || "");
  const [salvando, setSalvando] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => { // fecha o menu "⋯" ao clicar fora
    if (!menu) return;
    const f = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest(".tc-menu, .tc-mais")) setMenu(false); };
    document.addEventListener("click", f); return () => document.removeEventListener("click", f);
  }, [menu]);
  useEffect(() => { if (!editando) setTexto(c.texto || ""); }, [c.texto, editando]);
  useEffect(() => {
    const b = document.body, antes = b.style.overflow; b.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !editando) onFechar(); };
    window.addEventListener("keydown", esc);
    return () => { b.style.overflow = antes; window.removeEventListener("keydown", esc); };
  }, [editando, onFechar]);

  async function salvar() {
    setSalvando(true);
    const { error } = await supabase.from("contratos").update({ texto }).eq("id", c.id);
    setSalvando(false);
    if (error) { setMsg({ tipo: "erro", texto: "Não foi possível salvar." }); return; }
    setEditando(false); setMsg({ tipo: "ok", texto: "Contrato salvo. Agora é só enviar para assinatura." });
    await onSalvo();
  }
  async function abrirPdf(caminho: string) {
    const { data } = await supabase.storage.from("contratos").createSignedUrl(caminho, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  }
  const blocos = (c.texto || "").split(/\n{2,}/).filter((b) => b.trim());
  const ass = c.assinaturas || [];

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 60, background: "var(--p-bg)", display: "flex", flexDirection: "column" }} role="dialog" aria-modal="true" aria-label={`Contrato de ${nome}`}>
      <style>{CSS_TC}</style>
      {/* Barra de cima (visual novo, 01/12/2026): seta de voltar, foto e nome, situação em etiqueta,
          um único botão principal e o resto das ações no menu "⋯". */}
      <div className="tc-barra">
        <button className="tc-voltar" aria-label="Voltar para a lista de contratos" title="Voltar" onClick={async () => { if (editando && texto !== c.texto && !(await confirmar("Sair sem salvar as alterações?", { ok: "Sair sem salvar", cancelar: "Continuar editando" }))) return; onFechar(); }}>←</button>
        <Avatar src={foto} nome={nome} tam={42} raio="50%" />
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <div className="tc-nome">{nome}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3, flexWrap: "wrap" }}>
            <Etiqueta cor={ROTULO[c.status].cor}>{ROTULO[c.status].t}</Etiqueta>
            {c.renovacao_de && <Etiqueta cor="var(--p-accent-text)">Renovação</Etiqueta>}{c.origem === "adesao" && <Etiqueta cor="var(--p-accent-text)">Nova adesão</Etiqueta>}
            {empresa && <span className="tc-empresa">{empresa}</span>}
          </div>
        </div>
        <div className="tc-acoes">
          {c.status === "revisao" && !editando && (
            <button className="cta-btn" style={{ ...ui.botao, padding: "10px 20px", fontSize: 14.5 }} disabled={ocupado} onClick={async () => {
              if (dadosSujos) { await confirmar("Você mudou os dados do contrato e ainda não salvou.\n\nClique em Salvar (embaixo dos dados) antes de enviar para assinatura.", { ok: "Entendi", so_ok: true }); return; }
              if (await confirmar(`Enviar o contrato de ${nome} para assinatura?\n\nVai para a Autentique e cada assinante (membro, Mennandro e testemunhas) recebe o link no WhatsApp.`, { ok: "Enviar" }))
                onAcao(c, { acao: "enviar", id: c.id }, "Contrato enviado para assinatura.");
            }}>{ocupado ? "Enviando..." : "Enviar para assinatura"}</button>
          )}
          {editando && <>
            <button style={ui.botaoSecundario} onClick={() => { setTexto(c.texto || ""); setEditando(false); }}>Descartar</button>
            <button className="cta-btn" style={{ ...ui.botao, padding: "10px 20px", fontSize: 14.5 }} disabled={salvando} onClick={salvar}>{salvando ? "Salvando..." : "Salvar texto"}</button>
          </>}
          {c.status === "enviado" && (
            <button className="cta-btn" style={{ ...ui.botao, padding: "10px 20px", fontSize: 14.5 }} disabled={ocupado} onClick={() => onAcao(c, { acao: "verificar", id: c.id }, "Assinaturas atualizadas.")}>{ocupado ? "Atualizando..." : "Atualizar assinaturas"}</button>
          )}
          {c.status === "assinado" && c.assinado_path && (
            <button className="cta-btn" style={{ ...ui.botao, padding: "10px 20px", fontSize: 14.5 }} onClick={() => abrirPdf(c.assinado_path!)}>PDF assinado</button>
          )}
          {!editando && (() => {
            const extras: [string, () => void][] = [
              ...(c.status === "revisao" ? [["Editar texto do contrato", () => { setMsg(null); setEditando(true); setMenu(false); }] as [string, () => void]] : []),
              ...(c.status === "enviado" ? [["Editar (voltar para revisão)", async () => {
                setMenu(false);
                const alguem = (c.assinaturas || []).some((x) => x.assinado_em);
                if (!(await confirmar(`Voltar o contrato de ${nome} para revisão?\n\nO documento enviado é apagado da Autentique e os links mandados param de funcionar.${alguem ? " ATENÇÃO: alguém já assinou; essa assinatura será perdida." : ""}\n\nDepois de conferir e editar, clique em Enviar para assinatura de novo.`, { ok: "Voltar para revisão", perigo: alguem }))) return;
                await onAcao(c, { acao: "voltar_revisao", id: c.id }, "Contrato de volta em revisão. Confira o que está em vermelho, edite e envie de novo.");
              }] as [string, () => void]] : []),
              ...(c.status === "enviado" ? [["Reenviar links de assinatura", async () => {
                setMenu(false);
                // Diz o que de fato aconteceu (05/12/2026): quantos receberam e quem ficou sem WhatsApp.
                const r = (await onAcao(c, { acao: "reenviar_assinatura", id: c.id }, "")) as Record<string, unknown>;
                if (r.erro) return;
                const sem = (r.sem_whatsapp as string[] | undefined) || [];
                const n = Number(r.avisados) || 0;
                setMsg({ tipo: n ? "ok" : "erro", texto: (n ? `Link reenviado no WhatsApp para ${n} pessoa${n > 1 ? "s" : ""}.` : "Nenhum link foi enviado pelo WhatsApp.")
                  + (sem.length ? ` Sem WhatsApp no cadastro: ${sem.join(", ")} (o link também vai por e-mail pela Autentique).` : "") });
              }] as [string, () => void]] : []),
              ...(c.autentique_id && (c.status === "enviado" || c.status === "assinado") ? [["Verificar na Autentique ↗", () => { setMenu(false); window.open(`https://painel.autentique.com.br/documentos/${c.autentique_id}`, "_blank", "noopener"); }] as [string, () => void]] : []),
              ...(c.arquivo_path && c.status !== "revisao" ? [["PDF enviado", () => { setMenu(false); abrirPdf(c.arquivo_path!); }] as [string, () => void]] : []),
            ];
            if (!extras.length) return null;
            return (
              <div style={{ position: "relative" }}>
                <button className="tc-mais" aria-label="Mais ações" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
                {menu && (
                  <div className="tc-menu" role="menu">
                    {extras.map(([t, f]) => <button key={t} role="menuitem" onClick={f}>{t}</button>)}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "18px 16px 40px" }}>
        <div style={{ maxWidth: 820, margin: "0 auto" }}>
          {c.status === "revisao" && !editando && c.dados && (c.renovacao_de || c.origem === "adesao") && (
            // Tipo do contrato (05/12/2026): a equipe escolhe aqui; trocar refaz o texto e mantém os dados do membro.
            <div role="radiogroup" aria-label="Tipo do contrato" style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "0 0 12px" }}>
              {([["renovacao", "Renovação", "sem taxa de adesão · vigência emenda no contrato que venceu"],
                 ["adesao", "Novo contrato de adesão", "com taxa de adesão · vigência a partir da data do contrato"]] as const).map(([k, t, d]) => {
                const ativo = (k === "renovacao") === !!c.renovacao_de;
                return (
                  <button key={k} role="radio" aria-checked={ativo} disabled={ocupado}
                    onClick={async () => { if (ativo) return; if (await confirmar(`Trocar para "${t}"?\n\nO texto do contrato é refeito (${d}). Os dados do membro continuam.`, { ok: "Trocar" })) onAcao(c, { acao: "trocar_tipo", id: c.id, tipo: k }, `Contrato trocado para ${t}.`); }}
                    style={{ flex: "1 1 240px", textAlign: "left", padding: "10px 12px", borderRadius: 8, cursor: ativo ? "default" : "pointer", font: "inherit", color: "var(--p-text)",
                      border: `1.5px solid ${ativo ? "var(--p-accent)" : "var(--p-line2)"}`, background: ativo ? "color-mix(in srgb, var(--p-accent) 10%, transparent)" : "transparent" }}>
                    <div style={{ fontWeight: 600, fontSize: 14.5 }}>{ativo ? "✓ " : ""}{t}</div>
                    <div style={{ fontSize: 12.5, color: "var(--p-muted)", marginTop: 2 }}>{d}</div>
                  </button>
                );
              })}
            </div>
          )}
          {c.status !== "aguardando_formulario" && <Vigencia c={c} grande onSalvo={onSalvo} />}
          {ass.length > 0 && (
            <div style={{ ...ui.cartao, padding: "14px 16px" }}>
              <div style={{ fontWeight: 600, marginBottom: 8 }}>Assinaturas</div>
              {ass.map((a, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderTop: i ? "1px solid var(--p-line)" : "none", flexWrap: "wrap" }}>
                  <div style={{ flex: "1 1 200px" }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{a.nome}</div>
                    <div style={{ fontSize: 12, color: "var(--p-muted)" }}>{a.papel}</div>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: a.assinado_em ? "var(--p-accent-text)" : a.recusado_em ? "var(--p-danger)" : "var(--p-warn)" }}>
                    {a.assinado_em ? `✓ Assinou em ${dataBR(a.assinado_em, true)}` : a.recusado_em ? "Recusou" : a.aviso ? `Aguardando · ${a.aviso}` : a.avisado ? "Aguardando · link enviado (WhatsApp e e-mail)" : a.email ? "Aguardando · link enviado por e-mail" : "Aguardando · sem WhatsApp, copie o link"}
                  </div>
                  {!a.assinado_em && a.link && <button style={ui.botaoSecundario} onClick={() => onCopiar(a.link!)}>Copiar link</button>}
                </div>
              ))}
              {c.verificado_em && <div style={{ fontSize: 12, color: "var(--p-muted)", marginTop: 6 }}>Conferido na Autentique em {dataBR(c.verificado_em, true)}. O portal confere sozinho a cada 10 minutos.</div>}
            </div>
          )}
          {c.status === "revisao" && !editando && c.dados && <DadosContrato key={`${c.id}-${c.atualizado_em}`} c={c} onSalvo={onSalvo} setMsg={setMsg} onSujo={setDadosSujos} />}
          {c.status === "revisao" && !editando && (
            <div className="tc-guia">
              <b>{c.renovacao_de ? "Renovação, sem taxa de adesão." : c.origem === "adesao" ? "Novo contrato de adesão, com taxa." : "Contrato em revisão."}</b>{" "}
              Confira os dados acima e o texto abaixo; o que está <b style={{ color: "var(--danger)" }}>em vermelho</b> muda de um membro para outro, inclusive as datas da vigência (cláusula 3.2).
              Para mudar uma cláusula, use <b>⋯ › Editar texto do contrato</b>. O envio só libera quando não houver nenhum <b style={{ color: "var(--danger)" }}>____</b>.
            </div>
          )}
          {editando ? (
            // Edição parágrafo a parágrafo (05/12/2026): o que muda de um membro para outro continua em vermelho enquanto edita.
            <div style={{ background: "var(--paper)", color: "var(--paper-text)", borderRadius: 10, boxShadow: "var(--p-shadow)", border: "1px solid var(--p-line)", padding: "clamp(14px, 4vw, 40px)" }}>
              {(() => {
                const partes = texto.split(/\n{2,}/);
                const fimCab = partes.findIndex((x) => /^De outro lado/.test(x));
                return partes.map((b, i) => {
                  const vermelho = ehTrechoVariavel(b, i, fimCab);
                  return (
                    <textarea key={i} value={b} spellCheck aria-label={`Parágrafo ${i + 1}`}
                      onChange={(e) => { const n = [...partes]; n[i] = e.target.value; setTexto(n.join("\n\n")); }}
                      rows={Math.max(1, b.split("\n").length + Math.floor(b.length / 95))}
                      style={{ display: "block", width: "100%", boxSizing: "border-box", font: "inherit", fontSize: 14.5, lineHeight: 1.6, margin: "0 0 8px", resize: "vertical", outline: "none",
                        padding: "6px 10px", borderRadius: 6, fieldSizing: "content",
                        ...(vermelho ? { color: "var(--danger)", background: "color-mix(in srgb, var(--danger) 12%, transparent)", border: "1px solid color-mix(in srgb, var(--danger) 40%, transparent)", borderLeft: "3px solid var(--danger)", fontWeight: 600 }
                          : { color: "var(--paper-text)", background: "transparent", border: "1px solid transparent" }) } as React.CSSProperties} />
                  );
                });
              })()}
            </div>
          ) : !c.texto ? (
            // Contrato trazido da Autentique (sem texto no portal): mostra o PDF aqui mesmo.
            <PdfDoContrato caminho={c.assinado_path} />
          ) : (
            <article style={{ background: "var(--paper)", color: "var(--paper-text)", borderRadius: 10, boxShadow: "var(--p-shadow)", border: "1px solid var(--p-line)", padding: "clamp(20px, 5vw, 56px)", fontSize: 14.5, lineHeight: 1.65 }}>
              {(() => {
                const fimCabecalho = blocos.findIndex((x) => /^De outro lado/.test(x));
                return blocos.map((b, i) => {
                  const titulo = i === 0, forte = titulo || /^CLÁUSULA/.test(b) || /^(\dº PARTICIPANTE|De um lado|De outro lado a CONTRATADA:)/.test(b);
                  // O que muda de um membro para outro (dados do membro, valores e data) fica em vermelho para a revisão.
                  const dadosMembro = ehDadosMembro(b, i, fimCabecalho);
                  const revisar = ehTrechoVariavel(b, i, fimCabecalho);
                  const estilo = { margin: titulo ? "0 0 18px" : "0 0 10px", whiteSpace: "pre-wrap" as const, fontWeight: forte ? 700 : 400, textAlign: (titulo ? "center" : "left") as "center" | "left", fontSize: titulo ? 16.5 : undefined, marginTop: /^CLÁUSULA/.test(b) ? 18 : undefined };
                  if (!revisar) return <p key={i} style={estilo}>{b}</p>;
                  return (
                    <p key={i} style={{ ...estilo, color: "var(--danger)", background: "color-mix(in srgb, var(--danger) 12%, transparent)", borderLeft: "3px solid var(--danger)", borderRadius: 6, padding: "6px 10px" }}>
                      {dadosMembro ? b.split("\n").map((l, j) => {
                        const k = l.indexOf(": ");
                        return <span key={j}>{j > 0 && "\n"}{k > 0 ? <><span style={{ color: "var(--paper-text)" }}>{l.slice(0, k + 2)}</span><b>{l.slice(k + 2)}</b></> : l}</span>;
                      }) : /^3\.2\.\s/.test(b)
                        // Vigência (05/12/2026): as datas em negrito, para a equipe conferir e editar.
                        ? b.split(/(\d{2}\/\d{2}\/\d{4})/).map((t, j) => j % 2 ? <b key={j} style={{ background: "color-mix(in srgb, var(--danger) 22%, transparent)", padding: "0 3px", borderRadius: 3 }}>{t}</b> : t)
                        : b}
                    </p>
                  );
                });
              })()}
            </article>
          )}
        </div>
      </div>
    </div>
  );
}

const CSS_LISTA = `
.ct-barra{display:flex;gap:8px;align-items:center;margin:0 0 12px;flex-wrap:wrap}
.ct-busca{flex:1 1 260px;display:flex;align-items:center;gap:8px;height:var(--control-md);box-sizing:border-box;padding:0 12px;border-radius:var(--radius-sm);border:1px solid var(--border-strong);background:var(--surface-raised);color:var(--text-secondary)}
.ct-busca:focus-within{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb, var(--accent) 30%, transparent)}
.ct-busca input{flex:1;border:0;outline:0;background:transparent;color:var(--text-primary);font:inherit;font-size:14px}
.ct-busca input:focus{box-shadow:none !important}
.ct-pend{border:1px solid var(--p-line);border-radius:10px;background:var(--p-card);padding:6px 14px;margin:0 0 12px}
.ct-pend-tit{font-size:12px;font-weight:500;color:var(--p-faint);padding:6px 0 4px}
.ct-pend-tit span{margin-left:4px;color:var(--p-muted)}
.ct-pend-item{display:flex;gap:10px;align-items:flex-start;padding:7px 0;border-top:1px solid var(--p-line);font-size:13px}
.ct-lista{background:var(--surface-card);border:1px solid var(--border);border-radius:var(--radius-md);overflow:visible}
.ct-cab,.ct-linha{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1.15fr) minmax(0,.95fr) 240px;gap:16px;align-items:center;padding:0 20px}
.ct-cab{height:40px;font-size:12px;line-height:16px;font-weight:500;color:var(--text-secondary);border-bottom:1px solid var(--border)}
.ct-linha{min-height:var(--row-height);padding-top:8px;padding-bottom:8px;border-bottom:1px solid var(--border);font-size:14px;color:var(--text-primary);transition:background .12s}
.ct-linha:last-child{border-bottom:0}
.ct-linha.clicavel{cursor:pointer} .ct-linha:hover{background:var(--surface-raised)}
.ct-quem{display:flex;align-items:center;gap:10px;min-width:0}
.ct-quem img,.ct-ini{width:28px;height:28px;border-radius:50%;object-fit:cover;flex:none}
.ct-ini{display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--p-text) 8%,transparent);color:var(--p-text2);font-size:12px;font-weight:600}
.ct-nome{font-size:15px;line-height:22px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:8px}
.ct-sub{font-size:13px;line-height:20px;color:var(--text-secondary);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ct-tag{font-size:11px;font-weight:500;color:var(--p-muted);border:1px solid var(--p-line2);border-radius:5px;padding:0 6px;line-height:17px}
.ct-sit{display:flex;align-items:flex-start;gap:9px;min-width:0}
.ct-dot{width:8px;height:8px;border-radius:50%;margin-top:5px;flex:none;box-shadow:0 0 0 3px color-mix(in srgb,currentColor 14%,transparent)}
.st-revisao{color:var(--warning);background:var(--warning)} .st-enviado{color:var(--accent-text);background:var(--accent-text)} .st-aguardando_formulario{color:var(--p-faint);background:var(--p-faint)}
.st-assinado{color:var(--success);background:var(--success)} .st-cancelado{color:var(--p-danger);background:var(--p-danger)} .st-rascunho{color:var(--p-faint);background:var(--p-faint)}
.ct-vig{font-size:13px;font-variant-numeric:tabular-nums;min-width:0}
.ct-falta{font-size:12px;margin-top:1px} .t-vencido{color:var(--p-danger)} .t-perto{color:var(--warning)} .t-ok,.t-neutro{color:var(--p-muted)}
.ct-acoes{display:flex;align-items:center;gap:6px;justify-content:flex-end}
.ct-btn{height:var(--control-sm);box-sizing:border-box;padding:0 12px;border-radius:var(--radius-sm);border:1px solid var(--border-strong);background:transparent;color:var(--text-primary);font:inherit;font-size:13px;font-weight:500;cursor:pointer;white-space:nowrap}
.ct-btn:hover{border-color:var(--text-secondary);filter:none}
.ct-btn.forte{}
@media (max-width:860px){.ct-cab{display:none}.ct-linha{grid-template-columns:1fr auto;row-gap:6px;padding:12px 16px}.ct-sit{grid-column:1 / -1}.ct-vig{display:none}.ct-acoes{grid-column:2;grid-row:1}}
`;
const CSS_TC = `
.tc-barra{display:flex;align-items:center;gap:14px;padding:14px clamp(14px,3vw,32px);border-bottom:1px solid var(--p-line);background:var(--p-card);box-shadow:none;flex-wrap:wrap}
.tc-voltar{width:40px;height:40px;border-radius:50%;border:1px solid var(--p-line2);background:var(--p-card);color:var(--p-text);font-size:19px;cursor:pointer;flex:none;display:flex;align-items:center;justify-content:center}
.tc-voltar:hover,.tc-mais:hover{background:var(--p-card2)}
.tc-nome{font-size:19px;font-weight:600;letter-spacing:-.015em;color:var(--p-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-empresa{font-size:13px;color:var(--p-muted)}
.tc-acoes{display:flex;align-items:center;gap:10px;margin-left:auto}
.tc-mais{width:40px;height:40px;border-radius:50%;border:1px solid var(--p-line2);background:var(--p-card);color:var(--p-text);font-size:20px;line-height:1;cursor:pointer}
.tc-menu{position:absolute;right:0;top:46px;min-width:240px;background:var(--p-card);border:1px solid var(--p-line);border-radius:10px;box-shadow:var(--p-shadow);padding:6px;z-index:5;display:flex;flex-direction:column}
.tc-menu button{background:none;border:0;text-align:left;padding:10px 12px;border-radius:10px;font:inherit;font-size:14px;color:var(--p-text);cursor:pointer}
.tc-menu button:hover{background:var(--p-card2)}
.tc-guia{font-size:14px;line-height:1.55;color:var(--text-primary);background:var(--surface-card);border:1px solid var(--border);border-radius:var(--radius-md);padding:12px 16px;margin:0 0 14px}
@media (max-width:640px){.tc-acoes{margin-left:0;width:100%}.tc-acoes .cta-btn{flex:1}}
`;

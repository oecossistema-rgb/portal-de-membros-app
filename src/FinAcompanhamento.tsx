// Financeiro · Acompanhamento (alinhado com Rodrigo em 15/12/2026). O portal não cria cobrança: a Greenn e o banco cobram.
// Aqui fica o combinado de cada membro (parcelas), o que foi pago (Greenn, que entra sozinha, e Pix, transferência, dinheiro e outras formas, lançados à mão) e a visão do mês.
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { Abas, AcaoTopo, Etiqueta, MaisAcoes } from "./Cabecalho";
import { confirmar } from "./confirmar";
import { AgentePainel, AgenteResumo } from "./FinAgente";
import { GRUPO_LINK, linksDoMembro, type GrupoLink, type LinkGreenn } from "./greennLinks";
import { AlterarValor, HistoricoValor, SugestaoAditivo, carregarValorContrato, type AditivoV, type ValorContrato } from "./AlterarValor";
import { JanelaAnular, carregarAnulacoes, desfazerAnulacao, textoMotivo, type Anulacao } from "./Anular";
import { conciliar, type SemParcela } from "./conciliacao";

type StP = "paga" | "parcial" | "vencida" | "a_vencer" | "paga_equipe" | "isenta" | "cancelada";
type Parcela = { pago_ref?: string | null; id: string; numero: number; tipo: "adesao" | "mensalidade" | "patrocinio" | "permuta" | "servico" | "evento" | "outro"; extra?: boolean; vencimento: string; valor: number; alocado: number; status: StP; pago_em: string | null; obs: string | null; ajuste?: string | null; ajuste_obs?: string | null };
type Pag = { data: string; valor: number; forma: string; ref: string; manual: boolean; liquido?: number | null; vencimento?: string | null };
type Sit = "em_dia" | "a_vencer" | "vencido" | "inadimplente" | "conferir" | "quitado" | "sem_plano" | "encerrada";
type Plano = { valor_adesao?: number; adesao_parcelas?: number; valor_mensalidade?: number; numero_mensalidades?: number; dia_vencimento?: number; valor_total?: number; observacao?: string; forma_pagamento?: string;
  condicao_especial?: { existe?: boolean; nome?: string; clausula?: string; valor_adesao?: number; valor_mensalidade?: number; numero_mensalidades?: number; valor_avista?: number } | null } | null;
type Cob = { id: string; membro_id: string; nome: string; empresa: string | null; origem: string; contrato_id: string | null; plano: Plano; plano_conferido_em: string | null;
  encerrada_em: string | null; obs: string | null; situacao: Sit; dias_atraso: number; proximo: string | null; total_plano: number; pago: number; em_atraso: number;
  mes_valor: number; mes_pago: number; parcelas: Parcela[]; pagamentos: Pag[]; sem_parcela?: SemParcela[]; greenn_aberto?: Aberto[]; contrato?: { id?: string; status: string; vigencia_inicio: string | null; vigencia_fim?: string | null; assinado_em: string | null; plano: Plano; vigencia_manual?: boolean } | null; condicao?: "padrao" | "especial" | null };
type Aberto = { tipo: "recusado" | "aguardando"; metodo: string | null; oferta: string | null; desde: string; ultima: string; tentativas: number };
type Pend = { sem_membro: { id: number; oferta: string | null; valor: number; pago_em: string; metodo: string | null }[]; sem_dados: { id: string; nome: string; abertas: number }[];
  ligadas_manual: { id: number; oferta: string | null; valor: number; pago_em: string; membro: string | null; nao_membro: boolean }[] };
type Dados = { mes: string; hoje: string; dias_inadimplente: number; resumo: { a_receber: number; recebido: number; em_atraso: number; em_atraso_conferir: number; recebido_liquido?: number; recebido_sem_liquido?: number; membros?: number; ultima_sincronizacao?: string | null; previsao: { mes: string; valor: number }[] }; cobrancas: Cob[] };

const brl = (v: number | null | undefined) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (iso: string) => { const [a, m] = iso.split("-").map(Number); const t = MESES[m - 1]; return `${t[0].toUpperCase()}${t.slice(1)} de ${a}`; };
const somaMes = (iso: string, n: number) => { const [a, m] = iso.split("-").map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return d.toISOString().slice(0, 10); };
const METODO: Record<string, string> = { pix: "Pix", boleto: "boleto", credit_card: "cartão", cartao: "cartão" };
const num = (t: string) => Number((t || "").replace(/\./g, "").replace(",", ".")) || 0;
const textoAberto = (a: Aberto) => a.tipo === "recusado"
  ? `cartão recusado${a.tentativas > 1 ? ` (${a.tentativas} tentativas, última ${dt(a.ultima)})` : ` em ${dt(a.ultima)}`}`
  : `${METODO[a.metodo || ""] || "cobrança"} gerado e não pago desde ${dt(a.desde)}`;
type Kpi = "receber" | "recebido" | "falta" | "atraso";
// Valor que ficou para a empresa: na Greenn, o seller_balance; lançado à mão, o valor menos a taxa informada.
const liq = (p: Pag): number | null => p.manual ? Number(p.liquido ?? p.valor) : p.liquido == null ? null : Number(p.liquido);
const totalContrato = (p: Plano) => !p ? 0 : Number(p.valor_total) || (Number(p.valor_adesao || 0) + Number(p.valor_mensalidade || 0) * Number(p.numero_mensalidades || 0));
const TIPO: Record<string, string> = { adesao: "Adesão", mensalidade: "Mensalidade", patrocinio: "Patrocínio", permuta: "Permuta", servico: "Serviço", evento: "Evento", outro: "Outro" };
// Quanto ainda falta receber de um acompanhamento: parcelas em aberto (sem as pagas, isentas e canceladas).
// Falta receber no mês: uma só regra para o cartão e para a lista. Parcelas que vencem no mês, sem as marcadas pela equipe
// (paga, isenta, cancelada), menos o que já foi pago de cada uma. Pagamento de outro mês não abate a parcela deste mês.
const faltaNoMes = (p: Parcela, mes: string) => p.vencimento >= mes && p.vencimento < somaMes(mes, 1) && !p.ajuste ? Math.max(0, Number(p.valor) - Number(p.alocado)) : 0;
const faltaReceber = (c: { parcelas: Parcela[] }) => c.parcelas.reduce((t, p) => ["paga", "paga_equipe", "isenta", "cancelada"].includes(p.status) ? t : t + Math.max(0, Number(p.valor) - Number(p.alocado)), 0);
// Uma só conta para todos os números do painel do membro (19/12/2026): pago + em atraso + a vencer = parcelas.
// "Paga (confirmada pela equipe)" conta como paga pelo valor da parcela, mesmo sem valor recebido registrado.
// Parcelas "deste contrato" = todas, menos as que vencem antes do fim do contrato anterior do membro (quando há um);
// numa renovação antecipada, o corte é 45 dias antes da vigência nova (mesma regra dos pagamentos da Greenn).
// As anteriores ao corte são de contrato antigo e as manuais (patrocínio, permuta…) são cobranças avulsas: nenhuma das duas entra no valor do contrato.
export type Resumo = { total: number; pago: number; equipe: number; atraso: number; nAtraso: number; desde: string | null; aVencer: number; proximo: string | null;
  doContrato: Parcela[]; somaContrato: number; anteriores: number; avulsas: number; foraSoma: number; sobra: number;
  isento: number; nIsento: number; cancelado: number; nCancelado: number };
const quitado = (p: Parcela) => p.status === "paga_equipe" ? Number(p.valor) : Math.min(Number(p.valor), Number(p.alocado || 0));
// 19/12/2026 (caso Matheus Santos): sem contrato anterior, nenhuma parcela fica de fora, mesmo vencendo meses antes da vigência.
export function corteContrato(vig?: string | null, fimAnterior?: string | null) {
  if (!vig || !fimAnterior) return null;
  const d = new Date(`${vig.slice(0, 10)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 45);
  const j = d.toISOString().slice(0, 10), f = fimAnterior.slice(0, 10);
  return f < j ? f : j;
}
export function resumir(c: { parcelas: Parcela[]; pago: number }, hoje: string, lim?: string | null): Resumo {
  const fora = (p: Parcela) => p.status === "isenta" || p.status === "cancelada";
  const r: Resumo = { total: 0, pago: 0, equipe: 0, atraso: 0, nAtraso: 0, desde: null, aVencer: 0, proximo: null, doContrato: [], somaContrato: 0, anteriores: 0, avulsas: 0, foraSoma: 0, sobra: 0, isento: 0, nIsento: 0, cancelado: 0, nCancelado: 0 };
  let dinheiro = 0;
  for (const p of c.parcelas) {
    const v = Number(p.valor);
    if (!p.ajuste || (p.extra && p.ajuste === "paga")) dinheiro += Number(p.alocado || 0);
    // 19/12/2026 (caso Matheus Santos): parcela isenta ou cancelada continua no valor do contrato (é desconto na cobrança,
    // não muda o combinado); só sai de pago, em atraso e a vencer.
    if (!p.extra && !(lim && p.vencimento < lim)) { r.doContrato.push(p); r.somaContrato += v; }
    if (fora(p)) { r.foraSoma += v; if (p.status === "isenta") { r.isento += v; r.nIsento++; } else { r.cancelado += v; r.nCancelado++; } continue; }
    r.total += v;
    const q = quitado(p); r.pago += q;
    if (p.status === "paga_equipe") r.equipe += v;
    const falta = v - q;
    if (falta > 0.009 && p.status !== "paga" && p.status !== "paga_equipe") {
      if (p.vencimento < hoje) { r.atraso += falta; r.nAtraso++; if (!r.desde || p.vencimento < r.desde) r.desde = p.vencimento; }
      else { r.aVencer += falta; if (!r.proximo || p.vencimento < r.proximo) r.proximo = p.vencimento; }
    }
    if (p.extra) r.avulsas += v;
    else if (lim && p.vencimento < lim) r.anteriores += v;
  }
  r.sobra = Math.max(0, Math.round((Number(c.pago || 0) - dinheiro) * 100) / 100);
  return r;
}
// Revisão geral (19/12/2026): os cartões do topo, a lista de cada cartão e a linha de cada membro saem desta conta,
// feita sobre as mesmas parcelas e pagamentos do painel do membro. Assim, qualquer mudança (Greenn, lançamento à mão,
// parcela editada, isenção, valor alterado) muda tudo junto. Recebido conta também os acompanhamentos encerrados
// (o dinheiro entrou), menos os anulados. A receber, falta e atraso contam só os ativos.
type TotMes = { aReceber: number; falta: number; atraso: number; aberto: number; recebido: number; liquido: number; semLiquido: number; previsao: { mes: string; valor: number }[] };
const FORA_MES = ["isenta", "cancelada"];
function totaisMes(cobs: Cob[], mes: string, hoje: string, anulados: Set<string>): TotMes {
  const fim = somaMes(mes, 1);
  const noMes = (iso: string) => iso >= mes && iso < fim;
  const t: TotMes = { aReceber: 0, falta: 0, atraso: 0, aberto: 0, recebido: 0, liquido: 0, semLiquido: 0, previsao: [] };
  const ativos = cobs.filter((c) => !c.encerrada_em);
  for (const c of ativos) {
    for (const p of c.parcelas) {
      if (noMes(p.vencimento) && !FORA_MES.includes(p.ajuste || "")) t.aReceber += Number(p.valor);
      t.falta += faltaNoMes(p, mes);
    }
    t.atraso += resumir(c, hoje).atraso;
    t.aberto += faltaReceber(c);
  }
  for (const c of cobs) {
    if (anulados.has(c.id)) continue;
    for (const g of c.pagamentos) {
      if (!noMes(g.data)) continue;
      t.recebido += Number(g.valor);
      const l = liq(g); if (l == null) t.semLiquido++; else t.liquido += l;
    }
  }
  for (let i = 1; i <= 3; i++) {
    const m = somaMes(hoje.slice(0, 8) + "01", i);
    const v = ativos.reduce((s2, c) => s2 + c.parcelas.reduce((u, p) => u + faltaNoMes(p, m), 0), 0);
    if (v > 0.009) t.previsao.push({ mes: m, valor: v });
  }
  return t;
}
// Linha do membro na lista: mesmas contas do painel dele.
function linhaMembro(c: Cob, mes: string, hoje: string) {
  const r = resumir(c, hoje), fim = somaMes(mes, 1);
  const doMes = c.parcelas.filter((p) => p.vencimento >= mes && p.vencimento < fim && !FORA_MES.includes(p.ajuste || ""));
  const valorMes = doMes.reduce((t, p) => t + Number(p.valor), 0);
  const pagoMes = doMes.reduce((t, p) => t + quitado(p), 0);
  return { r, valorMes, pagoMes };
}
const hojeBA = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Bahia" })).toISOString().slice(0, 10);

export const SIT: Record<Sit, { t: string; cor: string; ajuda: string }> = {
  em_dia: { t: "Em dia", cor: "var(--success)", ajuda: "Nenhuma parcela vencida." },
  a_vencer: { t: "Vence em breve", cor: "var(--warning)", ajuda: "A próxima parcela vence nos próximos dias." },
  vencido: { t: "Vencido", cor: "var(--danger)", ajuda: "Há parcela vencida sem pagamento." },
  inadimplente: { t: "Inadimplente", cor: "var(--danger)", ajuda: "Parcela vencida há mais dias que o limite das regras." },
  conferir: { t: "A conferir", cor: "var(--accent-text)", ajuda: "Parece haver parcela em aberto, mas o combinado ainda não foi conferido pela equipe (pode ter sido pago fora da Greenn, por Pix, transferência ou dinheiro)." },
  quitado: { t: "Quitado", cor: "var(--success)", ajuda: "Todas as parcelas pagas." },
  sem_plano: { t: "Sem parcelas", cor: "var(--text-secondary)", ajuda: "Ainda não tem parcelas cadastradas." },
  encerrada: { t: "Encerrado", cor: "var(--text-secondary)", ajuda: "Acompanhamento encerrado." },
};
const ST_P: Record<StP, { t: string; cor: string }> = {
  paga: { t: "Paga", cor: "var(--success)" }, paga_equipe: { t: "Paga (confirmada pela equipe)", cor: "var(--success)" }, isenta: { t: "Isenta", cor: "var(--text-secondary)" }, cancelada: { t: "Cancelada", cor: "var(--text-secondary)" }, parcial: { t: "Parcial", cor: "var(--warning)" }, vencida: { t: "Vencida", cor: "var(--danger)" }, a_vencer: { t: "A vencer", cor: "var(--text-secondary)" },
};
const FORMAS: [string, string][] = [["pix", "Pix"], ["transferencia", "Transferência"], ["dinheiro", "Dinheiro"], ["boleto", "Boleto (banco)"], ["cartao", "Cartão (fora da Greenn)"], ["permuta", "Permuta"], ["outro", "Outra forma"]];
const nomeForma = (f: string) => FORMAS.find(([k]) => k === f)?.[1] || f;

const CSS = `
.fa-mes{display:flex;align-items:center;gap:8px;margin:0 0 16px}
.fa-mes b{font-size:16px;font-weight:600;min-width:170px;text-align:center}
.fa-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-bottom:16px}
.fa-sec-tit{font-size:13px;font-weight:600;color:var(--text-primary);margin:2px 0 -4px}.fa-sec-tit span{font-weight:400;color:var(--text-secondary)}
.fa-kpis-c{margin-bottom:0;gap:12px}.fa-kpis-c .fa-kpi{padding:12px 16px}.fa-kpis-c .fa-kpi small{margin-bottom:4px}.fa-kpis-c .fa-kpi b{font-size:20px;line-height:28px}.fa-kpis-c .fa-kpi{min-width:0}.fa-kpis-c .fa-kpi span{margin-top:2px}
.fa-neg{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:2px 0}.fa-neg-t{font-size:13px;font-weight:600;color:var(--text-primary);margin-right:4px}.fa-neg-t small{font-weight:400;color:var(--text-secondary);font-size:13px}
.fa-pill{display:inline-flex;align-items:center;background:var(--accent);color:var(--text-on-accent);border-radius:var(--radius-pill);padding:3px 12px;font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap}
.fa-ok{margin-left:8px;font-size:12px;font-weight:500;color:var(--accent-text)}
.fa-cab{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:2px 0 -4px}.fa-cab .fa-sec-tit{margin:0}
.fa-seg{display:inline-flex;padding:2px;gap:2px;border:1px solid var(--border);border-radius:var(--radius-pill);background:var(--bg-page);margin-left:auto}
.fa-seg button{border:0;background:transparent;color:var(--text-secondary);font:inherit;font-size:12px;font-weight:500;padding:3px 12px;border-radius:var(--radius-pill);cursor:pointer}
.fa-seg button.on{background:var(--accent);color:var(--text-on-accent)}.fa-seg button:disabled{cursor:default}
.fa-outro{display:block;font-size:12px;color:var(--accent-text);margin-top:2px;font-variant-numeric:tabular-nums}
.fa-clic{cursor:pointer;transition:border-color .15s}.fa-clic:hover,.fa-clic:focus-visible{border-color:var(--accent, var(--primary))}
.fa-kpi{background:var(--surface-card);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--card-pad, 20px)}
.fa-kpi small{display:block;font-size:12px;line-height:16px;font-weight:500;color:var(--text-secondary);margin-bottom:8px}
.fa-kpi b{font-size:26px;line-height:32px;font-weight:600;font-variant-numeric:tabular-nums}
.fa-kpi span{display:block;font-size:12px;color:var(--text-secondary);margin-top:4px}
.fa-prev{display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:var(--text-secondary);margin:0 0 16px}
.fa-prev b{color:var(--text-primary);font-weight:600;font-variant-numeric:tabular-nums}
.fa-rec{align-items:flex-end}.fa-rec label{display:flex;flex-direction:column;gap:4px}.fa-rec small{font-size:12px;color:var(--text-secondary)}.fa-rec-liq{display:flex;align-items:center;min-height:var(--control-md);font-weight:600;font-variant-numeric:tabular-nums}
.fa-filtros{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 12px}
.fa-card{background:var(--surface-card);border:1px solid var(--border);border-radius:var(--radius-md);padding:20px;margin-bottom:16px}
.fa-tab{width:100%;border-collapse:collapse;font-size:14px}
.fa-tab th{text-align:left;font-weight:500;font-size:12px;color:var(--text-secondary);padding:10px 12px;border-bottom:1px solid var(--border);white-space:nowrap}
.fa-tab td{padding:8px 12px;border-top:1px solid var(--border);vertical-align:middle}
.fa-tab tbody tr:first-child td{border-top:0}
.fa-tab .dir{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.fa-nota{font-size:13px;color:var(--text-secondary);line-height:20px;margin:0}
.fa-num{font-variant-numeric:tabular-nums}
.fa-atraso{color:var(--danger);font-weight:600}
.fa-linha{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.fa-linha select,.fa-linha input{min-height:var(--control-sm);height:var(--control-sm);font-size:13px;padding:0 10px;width:auto}
@media (max-width:900px){.fa-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.fa-sec{display:none}}
@media (max-width:600px){.fa-kpi{padding:14px}.fa-kpi b{font-size:18px;line-height:24px}.fa-card{padding:14px}.fa-tab th,.fa-tab td{padding:8px 6px}}
`;

export default function FinAcompanhamento() {
  const [mes, setMes] = useState(() => hojeBA().slice(0, 8) + "01");
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [podeEditar, setPodeEditar] = useState(false);
  const [aba, setAba] = useState<"todos" | "atraso" | "em_dia" | "quitado" | "encerrados" | "anulados" | "vinculo" | "contrato" | "agente">("todos");
  // Anulados (18/12/2026): saem de todas as listas e totais; ficam na aba Anulados, com o motivo, e dá para desfazer.
  const [anul, setAnul] = useState<Anulacao[]>([]);
  const [pend, setPend] = useState<Pend | null>(null);
  const [kpi, setKpi] = useState<Kpi | null>(null);
  const [sitF, setSitF] = useState<Sit | "">("");
  const [busca, setBusca] = useState("");
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [adicionando, setAdicionando] = useState(false);

  async function carregar(m = mes) {
    const { data, error } = await supabase.rpc("financeiro_acompanhamento", { p_mes: m });
    if (error) return setErro("Não foi possível carregar o acompanhamento.");
    // 19/12/2026: conciliação pela parcela do mês (ver conciliacao.ts). O total em atraso do topo segue a mesma conta.
    const dd = data as Dados;
    const cobrancas = dd.cobrancas.map((c) => conciliar(c, dd.hoje, dd.dias_inadimplente));
    const em_atraso = cobrancas.filter((c) => !c.encerrada_em).reduce((t, c) => t + c.em_atraso, 0);
    setErro(""); setD({ ...dd, cobrancas, resumo: { ...dd.resumo, em_atraso } });
    carregarAnulacoes().then((r) => setAnul(r.lista.filter((a) => a.tipo === "acompanhamento")));
    supabase.rpc("financeiro_pendencias").then(({ data: p }) => setPend(p && !(p as { erro?: string }).erro ? (p as Pend) : null));
  }
  useEffect(() => { carregar(mes); }, [mes]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { supabase.rpc("financeiro_pode_editar").then(({ data }) => setPodeEditar(data === true)); }, []);

  if (erro) return <div style={ui.erro}>{erro}</div>;
  if (!d) return <div style={ui.aviso}>Carregando…</div>;
  const aberto = abertoId ? d.cobrancas.find((c) => c.id === abertoId) : null;
  const anulacaoDe = (id: string) => anul.find((a) => a.cobranca_id === id) || null;
  if (aberto) return <Detalhe c={aberto} anulacao={anulacaoDe(aberto.id)} podeEditar={podeEditar} hoje={d.hoje} onVoltar={() => setAbertoId(null)} onMudou={() => carregar()} />;
  if (kpi) return <KpiLista d={d} kpi={kpi} mes={mes} anulados={new Set(anul.map((a) => a.cobranca_id).filter(Boolean) as string[])} onVoltar={() => setKpi(null)} onAbrir={(id) => setAbertoId(id)} />;
  if (adicionando) return <Adicionar ja={d.cobrancas.filter((c) => !c.encerrada_em).map((c) => c.membro_id)} onVoltar={() => setAdicionando(false)} onCriado={async (id) => { setAdicionando(false); await carregar(); setAbertoId(id); }} />;

  const ativos = d.cobrancas.filter((c) => !c.encerrada_em);
  const grupo = (c: Cob) => anulacaoDe(c.id) ? "anulados" : c.encerrada_em ? "encerrados" : c.situacao === "vencido" || c.situacao === "inadimplente" ? "atraso" : c.situacao === "quitado" ? "quitado" : "em_dia";
  const cont = (g: string) => d.cobrancas.filter((c) => grupo(c) === g).length;
  const vis = d.cobrancas.filter((c) => (aba === "todos" ? !c.encerrada_em : grupo(c) === aba) && (!sitF || c.situacao === sitF) && (!busca.trim() || `${c.nome} ${c.empresa || ""}`.toLowerCase().includes(busca.trim().toLowerCase())))
    .sort((a, b) => b.em_atraso - a.em_atraso || (a.proximo || "9").localeCompare(b.proximo || "9"));
  const anulados = new Set(anul.map((a) => a.cobranca_id).filter(Boolean) as string[]);
  const tot = totaisMes(d.cobrancas, mes, d.hoje, anulados);
  const falta = tot.falta;

  return (
    <div>
      <style>{CSS}</style>
      {podeEditar && <AcaoTopo><button style={ui.botaoSecundario} onClick={() => setAdicionando(true)}>Adicionar acompanhamento</button></AcaoTopo>}
      {aba !== "agente" && <AgenteResumo onAbrir={() => setAba("agente")} />}
      <div className="fa-mes">
        <button style={ui.botaoLinha} onClick={() => setMes(somaMes(mes, -1))} aria-label="Mês anterior">‹</button>
        <b>{nomeMes(mes)}</b>
        <button style={ui.botaoLinha} onClick={() => setMes(somaMes(mes, 1))} aria-label="Próximo mês">›</button>
        {mes.slice(0, 7) !== d.hoje.slice(0, 7) && <button style={ui.botaoGhost} onClick={() => setMes(d.hoje.slice(0, 8) + "01")}>Mês atual</button>}
      </div>
      <div className="fa-kpis">
        <div className="fa-kpi fa-clic" role="button" tabIndex={0} title="Ver o que compõe este número" onClick={() => setKpi("receber")} onKeyDown={(e) => { if (e.key === "Enter") setKpi("receber"); }}><small>A receber no mês</small><b>{brl(tot.aReceber)}</b><span>parcelas que vencem em {MESES[Number(mes.slice(5, 7)) - 1]}</span><span>total em aberto (todos os meses): {brl(tot.aberto)}</span></div>
        <div className="fa-kpi fa-clic" role="button" tabIndex={0} title="Ver o que compõe este número" onClick={() => setKpi("recebido")} onKeyDown={(e) => { if (e.key === "Enter") setKpi("recebido"); }}><small>Recebido no mês</small><b style={{ color: "var(--chart-success, var(--success))" }}>{brl(tot.recebido)}</b><span>líquido {brl(tot.liquido)}{tot.semLiquido ? "*" : ""} (descontadas as taxas)</span><span>todo dinheiro que entrou, de qualquer parcela</span></div>
        <div className="fa-kpi fa-clic" role="button" tabIndex={0} title="Ver o que compõe este número" onClick={() => setKpi("falta")} onKeyDown={(e) => { if (e.key === "Enter") setKpi("falta"); }}><small>Falta receber no mês</small><b>{brl(falta)}</b><span>{tot.aReceber ? `${Math.round(((tot.aReceber - falta) / tot.aReceber) * 100)}% das parcelas do mês pagas` : "—"}</span></div>
        <div className="fa-kpi fa-clic" role="button" tabIndex={0} title="Ver o que compõe este número" onClick={() => setKpi("atraso")} onKeyDown={(e) => { if (e.key === "Enter") setKpi("atraso"); }}><small>Em atraso (até hoje)</small><b style={{ color: tot.atraso ? "var(--danger)" : undefined }}>{brl(tot.atraso)}</b>
          <span>parcelas vencidas sem pagamento</span></div>
      </div>
      <p className="fa-nota" style={{ margin: "0 0 8px" }}>Pagamentos da Greenn atualizados em {d.resumo.ultima_sincronizacao ? new Date(d.resumo.ultima_sincronizacao).toLocaleString("pt-BR", { timeZone: "America/Bahia", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—"} · {d.resumo.membros ?? ativos.length} membro(s) acompanhados</p>
      {tot.previsao.length > 0 && <div className="fa-prev">Falta receber nos próximos meses: {tot.previsao.map((p) => <span key={p.mes}><span style={{ textTransform: "capitalize" }}>{MESES[Number(p.mes.slice(5, 7)) - 1]}</span> <b>{brl(p.valor)}</b></span>)}</div>}
      <Abas itens={[["agente", "Agente"], ["todos", "Ativos", ativos.length], ["atraso", "Em atraso", cont("atraso")], ["em_dia", "Em dia", cont("em_dia")], ["quitado", "Quitados", cont("quitado")], ["encerrados", "Encerrados", cont("encerrados")], ...(cont("anulados") ? [["anulados", "Anulados", cont("anulados")] as const] : []), ["vinculo", "Sem vínculo", pend ? pend.sem_membro.length + pend.sem_dados.length : 0], ["contrato", "Combinado x Greenn", undefined]] as const} ativa={aba} onTrocar={setAba} />
      {aba === "agente" ? <AgentePainel podeEditar={podeEditar} onAbrirMembro={(mid) => { const c = d.cobrancas.find((x) => x.membro_id === mid && !x.encerrada_em) || d.cobrancas.find((x) => x.membro_id === mid); if (c) setAbertoId(c.id); else window.location.hash = "#admin/contratos"; }} />
        : aba === "contrato" ? <ContratoGreenn onAbrir={(mid) => { const c = d.cobrancas.find((x) => x.membro_id === mid); if (c) setAbertoId(c.id); }} /> : aba === "vinculo" ? <Vinculos pend={pend} podeEditar={podeEditar} onMudou={() => carregar()} /> : <>
      <div className="fa-filtros"><input style={{ ...ui.input, width: "auto", flex: "1 1 240px", maxWidth: 360, minHeight: "var(--control-sm)", height: "var(--control-sm)", fontSize: 13 }} placeholder="Buscar membro ou empresa" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select style={{ ...ui.input, width: "auto", minHeight: "var(--control-sm)", height: "var(--control-sm)", fontSize: 13 }} value={sitF} onChange={(e) => setSitF(e.target.value as Sit | "")} aria-label="Situação">
          <option value="">Todas as situações</option>{(["em_dia", "a_vencer", "vencido", "inadimplente", "quitado", "sem_plano", "encerrada"] as Sit[]).map((k) => <option key={k} value={k}>{SIT[k].t}</option>)}
        </select></div>
      <div className="dl" style={{ ["--dl-cols" as string]: "minmax(0,1fr) 170px 170px 120px 130px 130px" }}>
        <div className="dl-cab"><span>Membro</span><span>Situação</span><span>Este mês</span><span>Próximo</span><span style={{ textAlign: "right" }}>A vencer</span><span style={{ textAlign: "right" }}>Em atraso</span></div>
        {!vis.length ? <div className="dl-vazio">Nenhum membro aqui.</div> : vis.map((c) => { const lm = linhaMembro(c, mes, d.hoje); return (
          <div key={c.id} className="dl-l clicavel" role="button" tabIndex={0} onClick={() => setAbertoId(c.id)} onKeyDown={(e) => { if (e.key === "Enter") setAbertoId(c.id); }}>
            <div className="dl-c1"><div className="dl-nome">{c.nome}</div>{anulacaoDe(c.id) && <div className="dl-meta">Anulado: {textoMotivo(anulacaoDe(c.id) as Anulacao)}</div>}<div className="dl-meta">{c.origem === "existente" ? "plano do contrato · " : ""}{c.empresa || "—"} · pago {brl(lm.r.pago)} de {brl(lm.r.total)} · falta {brl(lm.r.atraso + lm.r.aVencer)}</div>
              {!!c.greenn_aberto?.length && <div className="dl-meta" style={{ color: "var(--warning-text, var(--warning))" }}>Greenn: {textoAberto(c.greenn_aberto[0])}</div>}</div>
            <span className="dl-st"><Etiqueta cor={SIT[c.situacao].cor}>{SIT[c.situacao].t}{c.dias_atraso > 0 && (c.situacao === "vencido" || c.situacao === "inadimplente") ? ` · ${c.dias_atraso}d` : ""}</Etiqueta></span>
            <span className="dl-txt dl-sec fa-num">{lm.valorMes ? `${brl(lm.pagoMes)} de ${brl(lm.valorMes)}` : "nada no mês"}</span>
            <span className="dl-txt dl-sec">{dt(c.proximo)}</span>
            <span className="dl-txt dl-sec dl-dir fa-num">{lm.r.aVencer ? brl(lm.r.aVencer) : "—"}</span>
            <span className={`dl-txt dl-sec dl-dir${lm.r.atraso ? " fa-atraso" : ""}`}>{lm.r.atraso ? brl(lm.r.atraso) : "—"}</span>
          </div>); })}
      </div>
      </>}
      <p className="fa-nota">Os pagamentos chegam de dois jeitos. Os da Greenn entram sozinhos, todo dia às 6h, e quitam a parcela do mês quando o valor bate. Os feitos por Pix, transferência, dinheiro ou outra forma são lançados à mão em "Registrar pagamento", dentro do membro, e quitam a parcela escolhida. Nada daqui é enviado ao membro.</p>
    </div>
  );
}

function Detalhe({ c, anulacao, podeEditar, hoje, onVoltar, onMudou }: { c: Cob; anulacao: Anulacao | null; podeEditar: boolean; hoje: string; onVoltar: () => void; onMudou: () => Promise<void> }) {
  const [editando, setEditando] = useState(false);
  const [anulando, setAnulando] = useState(false);
  async function desfazer_anulacao() {
    if (!anulacao || !(await confirmar(`Desfazer a anulação do acompanhamento de ${c.nome}? Ele volta para as listas e os totais.`, { ok: "Desfazer anulação" }))) return;
    const e = await desfazerAnulacao(anulacao.id);
    if (e) return setMsg(e);
    await onMudou();
  }
  // Alterar o valor do contrato (18/12/2026): pelo aditivo (valor lido do texto) ou à mão. Ver AlterarValor.tsx.
  const [vc, setVc] = useState<ValorContrato | null>(null);
  const [alterando, setAlterando] = useState<{ aditivo: AditivoV | null } | null>(null);
  useEffect(() => { let vivo = true; carregarValorContrato(c).then((r) => vivo && setVc(r)).catch(() => {}); return () => { vivo = false; }; }, [c]);
  // 19/12/2026: o painel mostra o contrato que o acompanhamento segue (o mesmo de onde vem o valor), não o último do membro.
  const [kSeguido, setKSeguido] = useState<Cob["contrato"] | undefined>(undefined);
  const [recarregarK, setRecarregarK] = useState(0);
  useEffect(() => {
    let vivo = true;
    // Sem contrato ligado ao acompanhamento: o mesmo que o banco usa para o valor (assinado primeiro, vigência mais recente).
    const q = supabase.from("contratos").select("*").neq("status", "cancelado");
    const sel = c.contrato_id ? q.eq("id", c.contrato_id) : q.eq("membro_id", c.membro_id);
    sel.limit(30).then(({ data }) => {
      if (!vivo || !data?.length) return;
      const d = (data as Record<string, unknown>[]).sort((a, b) => Number(b.status === "assinado") - Number(a.status === "assinado") || String(b.vigencia_inicio || "").localeCompare(String(a.vigencia_inicio || "")))[0];
      const pp = d.plano_pagamento as Record<string, unknown> | null;
      setKSeguido({ id: d.id as string, status: d.status as string, vigencia_inicio: d.vigencia_inicio as string | null, vigencia_fim: d.vigencia_fim as string | null, assinado_em: d.assinado_em as string | null,
        plano: pp && !("sem_leitura" in pp) ? (pp as Plano) : null, vigencia_manual: d.vigencia_manual === true });
    });
    return () => { vivo = false; };
  }, [c.contrato_id, c.membro_id, recarregarK]);
  const k = kSeguido ?? c.contrato ?? null;
  // Fim do contrato anterior do membro (o mais recente que começou antes deste): as parcelas antes dele são do contrato antigo.
  const [fimAnterior, setFimAnterior] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true; setFimAnterior(null);
    if (!k?.vigencia_inicio) return;
    supabase.from("contratos").select("vigencia_fim").eq("membro_id", c.membro_id).neq("status", "cancelado").lt("vigencia_inicio", k.vigencia_inicio).not("vigencia_fim", "is", null)
      .order("vigencia_fim", { ascending: false }).limit(1).then(({ data }) => { if (vivo) setFimAnterior((data?.[0]?.vigencia_fim as string | undefined) || null); });
    return () => { vivo = false; };
  }, [c.membro_id, k?.vigencia_inicio]);
  const corte = corteContrato(k?.vigencia_inicio, fimAnterior);
  const rs = useMemo(() => resumir(c, hoje, corte), [c, hoje, corte]);
  const [igualando, setIgualando] = useState(false);
  async function igualarAoTotalDasParcelas() {
    if (!vc) return;
    if (!(await confirmar(`Usar ${brl(rs.somaContrato)} como valor do contrato de ${c.nome}?\n\nHoje o valor do contrato está em ${brl(vc.valor_atual)}. As parcelas não mudam; a alteração fica no histórico e vale também na Visão do ano.`, { ok: "Usar " + brl(rs.somaContrato) }))) return;
    setIgualando(true); setMsg("");
    const { data, error } = await supabase.rpc("financeiro_alterar_valor", { p_cobranca: c.id, p_valor_novo: Math.round(rs.somaContrato * 100) / 100, p_motivo: "Valor do contrato igualado à soma das parcelas", p_vale_a_partir: null, p_aditivo: null,
      p_parcelas: c.parcelas.filter((p) => !p.extra).map((p) => ({ tipo: p.tipo === "mensalidade" ? "mensalidade" : "adesao", vencimento: p.vencimento, valor: Number(p.valor), obs: p.obs || "" })) });
    setIgualando(false);
    const r = data as { ok?: boolean; erro?: string } | null;
    if (error || !r?.ok) return setMsg(r?.erro || "Não foi possível atualizar o valor do contrato.");
    await onMudou();
  }
  const [recebendo, setRecebendo] = useState<{ valor: string; data: string; forma: string; obs: string; comTaxa: boolean; taxa: string; venc: string } | null>(null);
  const formRec = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (recebendo) formRec.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [recebendo === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const [msg, setMsg] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function receber() {
    if (!recebendo) return;
    const v = num(recebendo.valor);
    if (!(v > 0)) return setMsg("Informe o valor recebido.");
    const tx = recebendo.comTaxa ? num(recebendo.taxa) : 0;
    if (recebendo.comTaxa && !(tx > 0 && tx < v)) return setMsg("Informe a taxa (menor que o valor).");
    setSalvando(true); setMsg("");
    const base = { p_cobranca: c.id, p_data: recebendo.data, p_valor: v, p_forma: recebendo.forma, p_obs: recebendo.obs || null, p_taxa: tx };
    let { data, error } = await supabase.rpc("financeiro_receber", { ...base, p_vencimento: recebendo.venc || null });
    if (error) {
      // Banco ainda sem a parcela escolhida e sem "Dinheiro" (entra na publicação): grava do jeito antigo, com a parcela e a forma na observação.
      const parc = recebendo.venc ? `parcela de ${dt(recebendo.venc)}` : "";
      const dinheiro = recebendo.forma === "dinheiro";
      const obs = [dinheiro ? "Dinheiro" : "", parc, recebendo.obs].filter(Boolean).join(" · ") || null;
      ({ data, error } = await supabase.rpc("financeiro_receber", { ...base, p_forma: dinheiro ? "outro" : recebendo.forma, p_obs: obs }));
    }
    setSalvando(false);
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) return setMsg(r?.erro || "Não foi possível registrar.");
    setRecebendo(null); await onMudou();
  }
  async function desfazer(p: Pag) {
    if (!(await confirmar(`Desfazer o recebimento de ${brl(p.valor)} de ${dt(p.data)}?`, { ok: "Desfazer", perigo: true }))) return;
    await supabase.rpc("financeiro_desfazer_recebimento", { p_id: p.ref.replace(/^rec:/, "") });
    await onMudou();
  }
  async function encerrar(sim: boolean) {
    if (sim && !(await confirmar(`Encerrar o acompanhamento de ${c.nome}? Ele sai dos totais do mês. Dá para reabrir depois.`, { ok: "Encerrar" }))) return;
    await supabase.rpc("financeiro_encerrar", { p_cobranca: c.id, p_encerrar: sim });
    await onMudou();
  }
  const aberto = (p: Parcela) => Math.max(0, p.valor - p.alocado);
  // Enviar link de pagamento (18/12/2026): abre uma janela com a mensagem padrão, que a equipe pode editar,
  // mandar como teste para um número da equipe e, depois de aprovar, enviar ao membro pelo WhatsApp do portal (Z-API).
  const [link, setLink] = useState<{ ids: string[]; url: string; texto: string; fone: string; copiado?: boolean; opcoes?: LinkGreenn[]; colar?: boolean;
    teste: string; testeMsg?: { ok: boolean; texto: string }; enviando?: "teste" | "membro"; enviado?: boolean; erro?: string } | null>(null);
  const vencidas = c.parcelas.filter((x) => !["paga", "paga_equipe", "isenta", "cancelada"].includes(x.status) && x.vencimento < hoje && aberto(x) > 0);
  function montarTexto(ps: Parcela[], url: string) {
    const nome = (c.nome || "").trim().split(/\s+/)[0];
    const total = ps.reduce((t, x) => t + aberto(x), 0);
    const quais = ps.length === 1 ? `da parcela de ${(TIPO[ps[0].tipo] || ps[0].tipo).toLowerCase()} com vencimento em ${dt(ps[0].vencimento)}`
      : `das parcelas com vencimento em ${ps.map((x) => dt(x.vencimento)).join(", ")}`;
    return `Olá, ${nome}! Tudo bem? Segue o link para pagamento ${quais} do Ecossistema Master Business, no valor de ${brl(total)}:\n${url || "[cole o link aqui]"}\n\nQualquer dúvida, estamos à disposição.`;
  }
  async function abrirLink(p: Parcela) {
    setRecebendo(null);
    const ps = p.vencimento < hoje && vencidas.length > 1 ? vencidas : [p];
    setLink({ ids: ps.map((x) => x.id), url: "", texto: montarTexto(ps, ""), fone: "", teste: "" });
    const { data } = await supabase.from("membros").select("telefone_whatsapp").eq("id", c.membro_id).maybeSingle();
    const fone = ((data as { telefone_whatsapp?: string } | null)?.telefone_whatsapp || "").replace(/\D/g, "");
    setLink((l) => l && { ...l, fone });
    carregarLinks(ps);
    // O teste vai, por padrão, para o WhatsApp de quem está usando o portal (pode trocar o número na janela).
    const { data: u } = await supabase.auth.getUser();
    if (u?.user) {
      const { data: eu } = await supabase.from("membros").select("telefone_whatsapp").eq("auth_user_id", u.user.id).maybeSingle();
      const meu = ((eu as { telefone_whatsapp?: string } | null)?.telefone_whatsapp || "").replace(/\D/g, "");
      if (meu) setLink((l) => l && !l.teste ? { ...l, teste: meu } : l);
    }
  }
  async function chamarWhats(corpo: Record<string, unknown>): Promise<{ ok?: boolean; erro?: string; resultado?: { ok: boolean; erro?: string }[] }> {
    const { data, error } = await supabase.functions.invoke("whatsapp", { body: corpo });
    if (error) {
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.erro) return { erro: j.erro }; } catch { /* */ }
      return { erro: "Não foi possível falar com o servidor." };
    }
    return data || {};
  }
  async function enviarTeste() {
    if (!link) return;
    setLink({ ...link, enviando: "teste", testeMsg: undefined, erro: undefined });
    const r = await chamarWhats({ acao: "teste_equipe", texto: link.texto, numero: link.teste });
    const ok = !r.erro && r.ok !== false;
    const erro = r.erro || r.resultado?.find((x) => !x.ok)?.erro;
    setLink((l) => l && { ...l, enviando: undefined, testeMsg: ok ? { ok: true, texto: "Teste enviado. Confira no WhatsApp antes de aprovar." } : { ok: false, texto: `O teste não foi enviado: ${erro || "erro desconhecido"}.` } });
  }
  async function enviarMembro() {
    if (!link) return;
    if (!(await confirmar(`Enviar esta mensagem agora para ${c.nome} pelo WhatsApp do portal?`, { ok: "Enviar" }))) return;
    setLink({ ...link, enviando: "membro", erro: undefined });
    const r = await chamarWhats({ acao: "responder", membro_id: c.membro_id, texto: link.texto });
    setLink((l) => l && (r.erro ? { ...l, enviando: undefined, erro: `A mensagem não foi enviada: ${r.erro}.` } : { ...l, enviando: undefined, enviado: true }));
  }
  // Links que já existem na Greenn (18/12/2026): todos os links do membro (o que ele comprou e as ofertas com o nome dele
  // ou da empresa), separados em assinaturas e pagamentos avulsos, mais outras ofertas com o valor em aberto.
  async function carregarLinks(ps: Parcela[]) {
    const total = ps.reduce((t, x) => t + aberto(x), 0);
    const opcoes = await linksDoMembro({ id: c.membro_id, nome: c.nome, empresa: c.empresa }, total).catch(() => [] as LinkGreenn[]);
    const melhor = opcoes.find((o) => o.do_membro && o.mesmo_valor) || opcoes.find((o) => o.mesmo_valor);
    setLink((l) => l && { ...l, opcoes, colar: !melhor, url: melhor?.url || "", texto: montarTexto(ps, melhor?.url || "") });
  }
  const parcelasLink = link ? c.parcelas.filter((x) => link.ids.includes(x.id)) : [];
  async function mudarStatus(p: Parcela, st: string) {
    if (st === "excluir") {
      if (!(await confirmar(`Excluir a cobrança manual de ${brl(p.valor)} (${TIPO[p.tipo] || p.tipo}, ${dt(p.vencimento)})?`, { ok: "Excluir", perigo: true }))) return;
      await supabase.rpc("financeiro_extra_excluir", { p_id: p.id }); await onMudou(); return;
    }
    const nome = { paga_equipe: "Paga (confirmada pela equipe)", isenta: "Isenta", cancelada: "Cancelada", automatico: "automático (pagamentos recebidos)" }[st] || st;
    const txt = st === "automatico" ? `Voltar a parcela ${p.numero} (${dt(p.vencimento)}) para o cálculo automático?`
      : `Marcar a parcela ${p.numero} (${dt(p.vencimento)}, ${brl(p.valor)}) como ${nome}?${st === "paga_equipe" ? " Ela fica paga sem registrar valor recebido." : " Ela deixa de contar no total, no a receber e no atraso."}`;
    if (!(await confirmar(txt, { ok: "Confirmar", perigo: st === "cancelada" }))) return;
    const { data } = await supabase.rpc("financeiro_status_parcela", { p_parcela: p.id, p_status: st, p_obs: null });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) return setMsg(r?.erro || "Não foi possível alterar.");
    await onMudou();
  }
  const liqParcela = useMemo(() => {
    // Com a conciliação pelo mês, cada parcela sabe de qual pagamento veio: a taxa é a desse pagamento.
    if (c.parcelas.some((p) => p.pago_ref)) {
      const out: Record<string, number | null> = {};
      for (const p of c.parcelas) {
        const g = p.pago_ref ? c.pagamentos.find((x) => x.ref === p.pago_ref) : null;
        const l = g ? liq(g) : null;
        out[p.id] = !p.alocado ? 0 : g && l != null ? Math.round(Number(p.alocado) * (l / Number(g.valor)) * 100) / 100 : null;
      }
      return out;
    }
    const pags = [...c.pagamentos].filter((p) => !p.ref.startsWith("extra:")).sort((a, b) => a.data.localeCompare(b.data) || a.ref.localeCompare(b.ref)).map((p) => { const l = liq(p); return { resto: Number(p.valor), taxa: l == null ? null : l / Number(p.valor) }; });
    const out: Record<string, number | null> = {}; let i = 0;
    for (const p of [...c.parcelas].filter((x) => !x.extra).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numero - b.numero)) {
      let falta = Number(p.alocado), liq: number | null = 0;
      while (falta > 0.009 && i < pags.length) {
        const u = Math.min(falta, pags[i].resto);
        liq = liq == null || pags[i].taxa == null ? null : liq + u * (pags[i].taxa as number);
        falta -= u; pags[i].resto -= u; if (pags[i].resto <= 0.009) i++;
      }
      out[p.id] = p.alocado > 0 ? liq : 0;
    }
    return out;
  }, [c.pagamentos, c.parcelas]);
  if (alterando && vc) return <div><style>{CSS}</style><AlterarValor c={c} vc={vc} hoje={hoje} aditivo={alterando.aditivo} inicio={corte} onVoltar={() => setAlterando(null)} onSalvo={async () => { setAlterando(null); await onMudou(); }} /></div>;
  if (editando) return <EditorPlano c={c} valorContrato={vc?.valor_atual ?? null} corte={corte} onVoltar={() => setEditando(false)} onSalvo={async () => { setEditando(false); await onMudou(); }} />;
  return (
    <div>
      <style>{CSS}</style>
      <div className="fa-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ minWidth: 0, flex: "1 1 300px" }}>
            <h2 style={{ margin: 0, fontSize: 20, lineHeight: "28px", fontWeight: 600 }}>{c.nome}</h2>
            {c.empresa && <div className="fa-nota">{c.empresa}</div>}
            <div style={{ marginTop: 6 }}><Etiqueta cor={SIT[c.situacao].cor}>{SIT[c.situacao].t}{c.dias_atraso > 0 && c.situacao !== "conferir" ? ` · ${c.dias_atraso} dia(s)` : ""}</Etiqueta></div>
          </div>
          <div className="fa-linha">
            {podeEditar && !c.encerrada_em && <button style={ui.botaoSecundario} onClick={() => setEditando(true)}>Editar informações</button>}
            <button style={ui.botaoSecundario} onClick={onVoltar}>Voltar</button>
            {podeEditar && <MaisAcoes itens={anulacao ? [{ t: "Desfazer anulação", f: desfazer_anulacao }] : [...(c.encerrada_em || !vc ? [] : [{ t: "Alterar valor do contrato", f: () => setAlterando({ aditivo: null }) }]), c.encerrada_em ? { t: "Reabrir acompanhamento", f: () => encerrar(false) } : { t: "Encerrar acompanhamento", f: () => encerrar(true), perigo: true }, { t: "Anular acompanhamento", f: () => setAnulando(true), perigo: true }]} />}
          </div>
        </div>
        {anulacao && <div style={{ ...ui.aviso, textAlign: "left", margin: 0 }}><b style={{ color: "var(--p-text)" }}>Acompanhamento anulado em {dt(anulacao.criado_em)}.</b> Motivo: {textoMotivo(anulacao)}. Ele não conta em nenhum total do financeiro.
          {podeEditar && <> <button style={{ ...ui.botaoLinha, marginLeft: 8 }} onClick={desfazer_anulacao}>Desfazer anulação</button></>}</div>}
        {msg && !recebendo && !link && <div style={{ ...ui.erro, margin: 0 }}>{msg}</div>}
        {anulando && <JanelaAnular tipo="acompanhamento" id={c.id} titulo={`Anular o acompanhamento de ${c.nome}?`}
          texto="Use para duplicado, acompanhamento que não faz sentido ou membro que desistiu. Ele sai de todos os totais do financeiro, inclusive da Visão do ano. As parcelas e os pagamentos continuam guardados."
          onFechar={() => setAnulando(false)} onFeito={async () => { setAnulando(false); await onMudou(); }} />}
        <BlocoContrato c={c} k={k} rs={rs} vc={vc} podeEditar={podeEditar && !c.encerrada_em} onVigencia={async () => { setRecarregarK((n) => n + 1); await onMudou(); }} />
        {vc && rs.doContrato.length > 0 && Math.abs(rs.somaContrato - vc.valor_atual) > 0.5 && !c.encerrada_em && (
          <div style={{ ...ui.aviso, textAlign: "left", margin: 0, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", borderColor: "var(--warning)" }}>
            <span style={{ flex: "1 1 320px", color: "var(--p-text)" }}>As parcelas deste contrato somam <b>{brl(rs.somaContrato)}</b> e o valor do contrato está em <b>{vc.valor_atual ? brl(vc.valor_atual) : "branco"}</b>{vc.valor_atual ? ` (diferença de ${brl(Math.abs(rs.somaContrato - vc.valor_atual))})` : ""}. Os dois precisam bater para os totais do financeiro e da Visão do ano ficarem iguais.</span>
            {podeEditar && <span className="fa-linha">
              <button style={ui.botaoSecundario} disabled={igualando} onClick={igualarAoTotalDasParcelas}>{igualando ? "Salvando…" : `Usar ${brl(rs.somaContrato)} no contrato`}</button>
              <button style={ui.botaoGhost} onClick={() => setAlterando({ aditivo: null })}>Ajustar as parcelas</button>
            </span>}
          </div>)}
        {!c.encerrada_em && <SugestaoAditivo vc={vc} podeEditar={podeEditar} onUsar={(a) => setAlterando({ aditivo: a })} />}
        {c.origem === "existente" && <p className="fa-nota">Este membro não paga pela Greenn: as parcelas seguem o contrato. Pagamentos por Pix, transferência, dinheiro ou outra forma, lance em "Registrar pagamento".</p>}
        <div className="fa-sec-tit">Pagamentos</div>
        <div className="fa-kpis fa-kpis-c">
          <div className="fa-kpi"><small>Pago</small><b>{brl(rs.pago)}</b>{rs.equipe > 0 ? <span>{brl(rs.equipe)} confirmado pela equipe</span> : (() => { const l = c.pagamentos.map(liq); return l.every((x) => x != null) && l.length ? <span>líquido {brl(l.reduce((t: number, x) => t + (x as number), 0))}</span> : null; })()}</div>
          <div className="fa-kpi"><small>Em atraso</small><b style={{ color: rs.atraso ? "var(--danger)" : undefined }}>{brl(rs.atraso)}</b>{rs.desde && <span>{rs.nAtraso} {rs.nAtraso === 1 ? "parcela" : "parcelas"} · desde {dt(rs.desde)}</span>}</div>
          <div className="fa-kpi"><small>A vencer</small><b>{brl(rs.aVencer)}</b><span>{rs.proximo ? `próximo vencimento ${dt(rs.proximo)}` : "nada a vencer"}</span></div>
          <div className="fa-kpi"><small>Isento</small><b style={{ color: rs.foraSoma ? "var(--text-secondary)" : undefined }}>{brl(rs.isento)}</b><span>{rs.nIsento ? `${rs.nIsento} ${rs.nIsento === 1 ? "parcela" : "parcelas"} que não ${rs.nIsento === 1 ? "será cobrada" : "serão cobradas"}` : "nenhuma parcela isenta"}</span>{rs.nCancelado > 0 && <span>cancelado {brl(rs.cancelado)} ({rs.nCancelado} {rs.nCancelado === 1 ? "parcela" : "parcelas"})</span>}</div>
        </div>
        {(() => {
          // A conta inteira: para onde foi cada real das parcelas (19/12/2026).
          const tudo = rs.total + rs.foraSoma;
          const bateContrato = vc && rs.anteriores < 0.01 && rs.avulsas < 0.01 && Math.abs(tudo - vc.valor_atual) < 0.5;
          const partes = [`pago ${brl(rs.pago)}`, `em atraso ${brl(rs.atraso)}`, `a vencer ${brl(rs.aVencer)}`, ...(rs.isento > 0.009 ? [`isento ${brl(rs.isento)}`] : []), ...(rs.cancelado > 0.009 ? [`cancelado ${brl(rs.cancelado)}`] : [])];
          return <p className="fa-nota">{bateContrato ? "Valor do contrato" : "Parcelas"} {brl(tudo)} = {partes.join(" + ")}.
            {[rs.anteriores > 0.009 ? `Inclui ${brl(rs.anteriores)} de contrato anterior` : "", rs.avulsas > 0.009 ? `${rs.anteriores > 0.009 ? "e" : "Inclui"} ${brl(rs.avulsas)} de cobranças manuais` : ""].filter(Boolean).join(" ")}{rs.anteriores > 0.009 || rs.avulsas > 0.009 ? "." : ""}
            {!c.sem_parcela?.length && rs.sobra > 0.009 ? ` Recebido a mais, sem parcela: ${brl(rs.sobra)}.` : ""}</p>;
        })()}
        {!!c.sem_parcela?.length && <div style={{ ...ui.aviso, textAlign: "left", margin: 0, borderColor: "var(--warning)" }}>
          <b style={{ color: "var(--p-text)" }}>{c.sem_parcela.length === 1 ? "1 pagamento sem parcela" : `${c.sem_parcela.length} pagamentos sem parcela`}:</b> {c.sem_parcela.map((x) => `${dt(x.data)} ${brl(x.valor)}`).join(" · ")}.
          {" "}Não casou com nenhuma parcela em aberto do mês com valor compatível (pode ser a parcela do mês marcada como paga pela equipe). Fica fora da conta até você decidir.</div>}
      </div>

      <HistoricoValor vc={vc} />

      <ObsEManual c={c} podeEditar={podeEditar} hoje={hoje} onMudou={onMudou} />

      <div className="fa-card">
        <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 600 }}>Parcelas</h3>
        {!c.parcelas.length ? <p className="fa-nota">Nenhuma parcela ainda. Use "Editar informações" para montar.</p> : (
          <div style={{ overflowX: "auto" }}><table className="fa-tab">
            <thead><tr><th>#</th><th>Tipo</th><th>Vencimento</th><th className="dir">Valor</th><th className="dir fa-sec">Pago</th><th className="dir fa-sec" title="O que ficou para a empresa, descontada a taxa (da Greenn ou do banco)">Recebido líquido</th><th>Situação</th><th /></tr></thead>
            <tbody>{c.parcelas.map((p) => (
              <tr key={p.id}>
                <td className="fa-num">{p.extra ? "+" : p.numero}</td>
                <td>{TIPO[p.tipo] || p.tipo}{p.extra && <span className="fa-nota"> · manual</span>}{p.obs && <div className="fa-nota">{p.obs}</div>}</td>
                <td className={p.status === "vencida" || (p.status === "parcial" && p.vencimento < hoje) ? "fa-atraso" : ""}>{dt(p.vencimento)}</td>
                <td className="dir">{brl(p.valor)}</td>
                <td className="dir fa-sec">{p.alocado ? brl(p.alocado) : "—"}{p.pago_em && <div className="fa-nota">em {dt(p.pago_em)}</div>}</td>
                <td className="dir fa-sec">{!p.alocado || p.extra ? "—" : liqParcela[p.id] == null ? <span className="fa-nota">aguardando</span> : brl(liqParcela[p.id])}{p.alocado > 0 && liqParcela[p.id] != null && p.alocado - (liqParcela[p.id] as number) > 0.009 && <div className="fa-nota">taxa {brl(p.alocado - (liqParcela[p.id] as number))}</div>}</td>
                <td><Etiqueta cor={(ST_P[p.status] || ST_P.a_vencer).cor}>{(ST_P[p.status] || ST_P.a_vencer).t}</Etiqueta>{p.ajuste && <div className="fa-nota" style={{ fontSize: 12 }}>definida pela equipe</div>}</td>
                <td className="dir">{podeEditar && !c.encerrada_em && (
                  <select style={{ ...ui.input, width: "auto", minHeight: "var(--control-sm)", height: "var(--control-sm)", fontSize: 13, padding: "0 8px" }} value="" aria-label={`Alterar situação da parcela ${p.numero}`}
                    onChange={(e) => { const v = e.target.value; e.target.value = "";
                      if (v === "link") { abrirLink(p); return; }
                      if (v === "receber") { setLink(null); setMsg(""); setRecebendo({ valor: aberto(p).toFixed(2).replace(".", ","), data: hoje, forma: "pix", obs: "", comTaxa: false, taxa: "", venc: p.vencimento }); }
                      else if (v) mudarStatus(p, v); }}>
                    <option value="">Alterar situação…</option>
                    {!["paga", "paga_equipe", "isenta", "cancelada"].includes(p.status) && aberto(p) > 0 && <option value="link">Enviar link de pagamento</option>}
                    {!p.extra && !p.ajuste && p.status !== "paga" && <option value="receber">Registrar pagamento (Pix, transferência, dinheiro...)</option>}
                    {p.ajuste !== "paga_equipe" && <option value="paga_equipe">Paga (confirmada pela equipe)</option>}
                    {p.ajuste !== "isenta" && <option value="isenta">Isenta</option>}
                    {p.ajuste !== "cancelada" && <option value="cancelada">Cancelada</option>}
                    {!!p.ajuste && <option value="automatico">{p.extra ? "Voltar para em aberto" : "Voltar ao automático"}</option>}
                    {p.extra && <option value="excluir">Excluir cobrança manual</option>}
                  </select>)}</td>
              </tr>))}</tbody>
          </table></div>)}
        {link && (
          <div role="presentation" style={{ position: "fixed", inset: 0, background: "var(--overlay)", backdropFilter: "blur(3px)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "4vh 16px", zIndex: 60, overflowY: "auto" }}>
          <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Enviar link de pagamento para ${c.nome}`}
            style={{ background: "var(--p-card)", borderRadius: 10, padding: "22px 20px", maxWidth: 620, width: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <b style={{ fontSize: 16 }}>Enviar link de pagamento · {brl(parcelasLink.reduce((t, x) => t + aberto(x), 0))}</b>
                <span className="fa-nota">{c.nome}{c.empresa ? ` · ${c.empresa}` : ""} · {parcelasLink.length === 1 ? `parcela de ${dt(parcelasLink[0].vencimento)}` : `${parcelasLink.length} parcelas vencidas: ${parcelasLink.map((x) => dt(x.vencimento)).join(", ")}`}</span>
              </div>
              <button style={ui.botaoGhost} aria-label="Fechar" disabled={!!link.enviando} onClick={() => setLink(null)}>✕</button>
            </div>
            {link.enviado ? <>
              <p style={{ margin: "8px 0" }}>Mensagem enviada para {c.nome} pelo WhatsApp do portal. Ela também aparece na conversa do membro em Administração › WhatsApp.</p>
              <div className="fa-linha"><button style={ui.botao} onClick={() => setLink(null)}>Fechar</button></div>
            </> : <>
            {vencidas.length > 1 && <div className="fa-linha">
              <button style={ui.botaoGhost} onClick={() => { const ps = link.ids.length > 1 ? [parcelasLink[0]] : vencidas; setLink({ ...link, ids: ps.map((x) => x.id), opcoes: undefined, texto: montarTexto(ps, link.url), copiado: false, testeMsg: undefined }); carregarLinks(ps); }}>
                {link.ids.length > 1 ? "Só a primeira parcela" : `Todas as vencidas (${brl(vencidas.reduce((t, x) => t + aberto(x), 0))})`}</button></div>}
            {link.opcoes === undefined ? <span className="fa-nota">Buscando o link na Greenn…</span> : <>
              {!link.opcoes.some((o) => o.mesmo_valor) && <span className="fa-nota" style={{ color: "var(--warning-text, var(--warning))" }}>Não há oferta na Greenn com o valor de {brl(parcelasLink.reduce((t, x) => t + aberto(x), 0))}. Escolha um link do membro ou cole outro link.</span>}
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><small>Link de pagamento · {(() => { const n = link.opcoes.filter((o) => o.do_membro).length; return n ? `${n} ${n === 1 ? "link" : "links"} da Greenn ligados a ${c.nome.split(/\s+/)[0]}` : `nenhum link da Greenn ligado a ${c.nome.split(/\s+/)[0]}`; })()}</small>
              <select style={ui.input} aria-label="Link de pagamento" value={link.colar ? "" : link.url}
                onChange={(e) => { const u = e.target.value; setLink({ ...link, colar: !u, url: u, texto: montarTexto(parcelasLink, u), copiado: false, testeMsg: undefined }); }}>
                {(["avulso", "assinatura", "mesmo_valor"] as GrupoLink[]).map((g) => { const os = link.opcoes!.filter((o) => o.grupo === g); return os.length ? (
                  <optgroup key={g} label={GRUPO_LINK[g]}>{os.map((o) => <option key={o.url} value={o.url}>{o.rotulo}{o.mesmo_valor && o.do_membro ? " · valor em aberto" : ""}</option>)}</optgroup>) : null; })}
                <option value="">Outro link (colar)</option>
              </select></label>
              {link.colar && <input style={ui.input} placeholder="Cole aqui o link de pagamento" value={link.url} aria-label="Outro link"
                onChange={(e) => setLink({ ...link, url: e.target.value, texto: montarTexto(parcelasLink, e.target.value.trim()), copiado: false, testeMsg: undefined })} />}
            </>}
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><small>Mensagem (pode editar)</small>
            <textarea style={{ ...ui.input, minHeight: 150, fontFamily: "inherit" }} value={link.texto} aria-label="Mensagem" onChange={(e) => setLink({ ...link, texto: e.target.value, copiado: false, testeMsg: undefined })} /></label>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: 12, borderRadius: 8, background: "var(--p-card2)" }}>
              <small><b>Envio de teste</b> · a mensagem vai só para este número, nunca para o membro</small>
              <div className="fa-linha">
                <input style={{ ...ui.input, flex: 1, minWidth: 160 }} inputMode="tel" placeholder="WhatsApp do teste (com DDD)" aria-label="WhatsApp do teste" value={link.teste}
                  onChange={(e) => setLink({ ...link, teste: e.target.value, testeMsg: undefined })} />
                <button style={ui.botaoSecundario} disabled={!!link.enviando || !link.url.trim() || !link.texto.trim() || link.teste.replace(/\D/g, "").length < 10} onClick={enviarTeste}>
                  {link.enviando === "teste" ? "Enviando teste…" : "Enviar teste"}</button>
              </div>
              {link.testeMsg && <span className="fa-nota" style={{ color: link.testeMsg.ok ? "var(--success)" : "var(--danger)" }}>{link.testeMsg.texto}</span>}
            </div>
            {link.erro && <span className="fa-nota" style={{ color: "var(--danger)" }}>{link.erro}</span>}
            <div className="fa-linha" style={{ justifyContent: "flex-end" }}>
              <button style={ui.botaoGhost} disabled={!!link.enviando} onClick={() => setLink(null)}>Cancelar</button>
              <button style={ui.botaoSecundario} disabled={!link.url.trim()} onClick={() => { navigator.clipboard?.writeText(link.texto).then(() => setLink((l) => l && { ...l, copiado: true }), () => {}); }}>{link.copiado ? "Copiado" : "Copiar mensagem"}</button>
              <button style={ui.botao} disabled={!!link.enviando || !link.url.trim() || !link.texto.trim() || !link.fone} title={!link.fone ? "Membro sem WhatsApp cadastrado" : undefined} onClick={enviarMembro}>
                {link.enviando === "membro" ? "Enviando…" : "Aprovar e enviar ao membro"}</button>
            </div>
            <p className="fa-nota" style={{ margin: 0 }}>Sai pelo WhatsApp do portal com o seu nome no início, como nas conversas.{!link.fone && " Este membro está sem WhatsApp cadastrado: use Copiar mensagem."}</p>
            </>}
          </div>
          </div>)}
      </div>

      {!!c.greenn_aberto?.length && (
        <div className="fa-card">
          <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 600 }}>Em aberto na Greenn</h3>
          <table className="fa-tab"><thead><tr><th>O que aconteceu</th><th className="fa-sec">Oferta</th></tr></thead>
            <tbody>{c.greenn_aberto.map((a, i) => <tr key={i}><td>{textoAberto(a)}</td><td className="fa-sec fa-nota">{a.oferta || "—"}</td></tr>)}</tbody></table>
          <p className="fa-nota" style={{ marginTop: 8 }}>Cobranças da Greenn depois do último pagamento (últimos 60 dias). Só leitura: nada é enviado ao membro daqui.</p>
        </div>)}

      <div className="fa-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", margin: "0 0 10px" }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Pagamentos recebidos</h3>
          {podeEditar && !c.encerrada_em && !recebendo && <button style={ui.botaoSecundario} onClick={() => { const pp = c.parcelas.filter((x) => !x.extra && !x.ajuste && x.status !== "paga").sort((a, b) => a.vencimento.localeCompare(b.vencimento))[0]; setMsg(""); setRecebendo({ valor: pp ? aberto(pp).toFixed(2).replace(".", ",") : "", data: hoje, forma: "pix", obs: "", comTaxa: false, taxa: "", venc: pp?.vencimento || "" }); }}>Registrar pagamento</button>}
        </div>
        {recebendo && (
          <div ref={formRec} style={{ margin: "0 0 14px", padding: 14, border: "1px solid var(--border)", borderRadius: 10, display: "flex", flexDirection: "column", gap: 8 }}>
            <b style={{ fontSize: 14 }}>Registrar pagamento recebido</b>
            <div className="fa-linha fa-rec">
              <label><small>Data</small><input type="date" style={{ ...ui.input, width: "auto" }} value={recebendo.data} onChange={(e) => setRecebendo({ ...recebendo, data: e.target.value })} /></label>
              <label><small>Valor (R$)</small><input style={{ ...ui.input, width: 120 }} inputMode="decimal" value={recebendo.valor} onChange={(e) => setRecebendo({ ...recebendo, valor: e.target.value })} /></label>
              <label><small>Taxa</small><select style={{ ...ui.input, width: "auto" }} value={recebendo.comTaxa ? "sim" : "nao"} onChange={(e) => setRecebendo({ ...recebendo, comTaxa: e.target.value === "sim", taxa: e.target.value === "sim" ? recebendo.taxa : "" })}><option value="nao">Sem taxa</option><option value="sim">Com taxa</option></select></label>
              {recebendo.comTaxa && <label><small>Valor da taxa (R$)</small><input style={{ ...ui.input, width: 110 }} inputMode="decimal" value={recebendo.taxa} onChange={(e) => setRecebendo({ ...recebendo, taxa: e.target.value })} /></label>}
              <label><small>Líquido</small><span className="fa-rec-liq">{brl(Math.max(0, num(recebendo.valor) - (recebendo.comTaxa ? num(recebendo.taxa) : 0)))}</span></label>
              <label style={{ flex: "1 1 200px" }}><small>Quita a parcela</small><select style={ui.input} value={recebendo.venc} onChange={(e) => { const pp = c.parcelas.find((x) => x.vencimento === e.target.value); setRecebendo({ ...recebendo, venc: e.target.value, valor: pp ? aberto(pp).toFixed(2).replace(".", ",") : recebendo.valor }); }}><option value="">A mais antiga em aberto</option>{c.parcelas.filter((x) => !x.extra && !x.ajuste && (x.status !== "paga" || x.vencimento === recebendo.venc)).map((x) => <option key={x.id} value={x.vencimento}>{TIPO[x.tipo] || x.tipo} {x.numero} · {dt(x.vencimento)} · {brl(aberto(x))} em aberto</option>)}</select></label>
              <label style={{ flex: "1 1 160px" }}><small>Observação</small><input style={ui.input} value={recebendo.obs} placeholder="opcional" onChange={(e) => setRecebendo({ ...recebendo, obs: e.target.value })} /></label>
              <label><small>Forma</small><select style={{ ...ui.input, width: "auto" }} value={recebendo.forma} onChange={(e) => setRecebendo({ ...recebendo, forma: e.target.value })}>{FORMAS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
              <button style={ui.botao} disabled={salvando} onClick={receber}>{salvando ? "Salvando…" : "Registrar"}</button>
              <button style={ui.botaoGhost} onClick={() => setRecebendo(null)}>Cancelar</button>
            </div>
            {msg && <div style={ui.erro}>{msg}</div>}
            <p className="fa-nota">Para pagamentos fora da Greenn. O valor quita a parcela escolhida; se passar dela, o resto vai para a mais antiga em aberto. Pagamentos da Greenn entram sozinhos e nunca mexem em parcela marcada pela equipe.</p>
          </div>)}
        {!c.pagamentos.length ? <p className="fa-nota">Nenhum pagamento recebido ainda, nem pela Greenn nem lançado à mão.</p> : (
          <table className="fa-tab"><thead><tr><th>Data</th><th className="dir">Valor</th><th className="dir">Taxa</th><th className="dir">Líquido</th><th>Origem</th><th /></tr></thead>
            <tbody>{c.pagamentos.map((p) => (
              <tr key={p.ref}><td>{dt(p.data)}</td><td className="dir">{brl(p.valor)}</td>
                <td className="dir">{p.manual && Number(p.valor) - (liq(p) as number) < 0.009 ? "—" : liq(p) == null ? <span className="fa-nota">—</span> : brl(p.valor - (liq(p) as number))}</td>
                <td className="dir">{liq(p) == null ? <span className="fa-nota">aguardando</span> : brl(liq(p))}</td>
                <td>{p.manual ? <>{`Lançado à mão · ${nomeForma(p.forma)}`}{p.vencimento && <div className="fa-nota">parcela de {dt(p.vencimento)}</div>}</> : `Greenn${p.forma.split("·").slice(1).map((x) => ` · ${METODO[x.trim()] || TIPO[x.trim()] || x.trim()}`).join("")}`}
                  {c.sem_parcela?.some((x) => x.ref === p.ref) && <> <Etiqueta cor="var(--warning)">sem parcela</Etiqueta></>}</td>
                <td className="dir">{podeEditar && p.manual && <button style={ui.botaoGhost} onClick={() => desfazer(p)}>Desfazer</button>}</td></tr>))}</tbody></table>)}
      </div>
    </div>
  );
}

type Linha = { tipo: "adesao" | "mensalidade"; vencimento: string; valor: string; obs: string };
function gerar(g: { adesao: string; adesaoN: string; adesaoIni: string; mens: string; mensN: string; mensIni: string }): Linha[] {
  const num = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;
  const out: Linha[] = [];
  const add = (ini: string, k: number) => { const [a, m, dd] = ini.split("-").map(Number); const d = new Date(Date.UTC(a, m - 1 + k, 1)); const ult = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(dd, ult)); return d.toISOString().slice(0, 10); };
  const an = Math.max(0, Math.round(num(g.adesaoN))), mn = Math.max(0, Math.round(num(g.mensN)));
  if (num(g.adesao) > 0 && an > 0 && g.adesaoIni) for (let i = 0; i < an; i++) out.push({ tipo: "adesao", vencimento: add(g.adesaoIni, i), valor: (Math.round((num(g.adesao) / an) * 100) / 100).toFixed(2).replace(".", ","), obs: an > 1 ? `Adesão ${i + 1}/${an}` : "" });
  if (num(g.mens) > 0 && mn > 0 && g.mensIni) for (let i = 0; i < mn; i++) out.push({ tipo: "mensalidade", vencimento: add(g.mensIni, i), valor: num(g.mens).toFixed(2).replace(".", ","), obs: "" });
  return out;
}

function EditorPlano({ c, valorContrato, corte, onVoltar, onSalvo }: { c: Cob; valorContrato: number | null; corte?: string | null; onVoltar: () => void; onSalvo: () => Promise<void> }) {
  const p = c.plano || {};
  const ades = c.parcelas.filter((x) => !x.extra && x.tipo === "adesao"), mens = c.parcelas.filter((x) => !x.extra && x.tipo === "mensalidade");
  const fmt = (n?: number) => (n ? String(n).replace(".", ",") : "");
  const [g, setG] = useState({
    adesao: fmt(ades.length ? ades.reduce((t, x) => t + Number(x.valor), 0) : p.valor_adesao), adesaoN: String(ades.length || p.adesao_parcelas || (p.valor_adesao ? 1 : 0) || ""), adesaoIni: ades[0]?.vencimento || "",
    mens: fmt(mens[0]?.valor || p.valor_mensalidade), mensN: String(mens.length || p.numero_mensalidades || ""), mensIni: mens[0]?.vencimento || "",
  });
  const AVISTA = "Pagamento único à vista";
  const base = c.parcelas.filter((x) => !x.extra);
  const [modo, setModo] = useState<"parcelado" | "avista">(base.length === 1 && (base[0].obs || "").startsWith(AVISTA) ? "avista" : "parcelado");
  const [av, setAv] = useState(() => ({
    valor: fmt(base.length === 1 && (base[0].obs || "").startsWith(AVISTA) ? Number(base[0].valor) : Number(p.condicao_especial?.valor_avista || 0) || totalContrato(p) || undefined),
    venc: base.length === 1 ? base[0].vencimento : ades[0]?.vencimento || "",
  }));
  const [linhas, setLinhas] = useState<Linha[]>(() => c.parcelas.filter((x) => !x.extra).map((x) => ({ tipo: x.tipo as "adesao" | "mensalidade", vencimento: x.vencimento, valor: Number(x.valor).toFixed(2).replace(".", ","), obs: x.obs || "" })));
  const [obs, setObs] = useState(c.obs || "");
  const [msg, setMsg] = useState("");
  const [salvando, setSalvando] = useState(false);
  const total = useMemo(() => linhas.reduce((t, l) => t + (Number(l.valor.replace(/\./g, "").replace(",", ".")) || 0), 0), [linhas]);
  // 19/12/2026: editar as parcelas também atualiza o valor do contrato, para os dois nunca ficarem diferentes.
  // Conta só as parcelas deste contrato (as de contrato anterior ficam fora); isentas e canceladas contam, como no painel.
  const lim = corte || null;
  const deFora = linhas.filter((l) => lim && l.vencimento < lim);
  const somaContrato = useMemo(() => Math.round(linhas.reduce((t, l) => (lim && l.vencimento < lim) ? t : t + (Number(l.valor.replace(/\./g, "").replace(",", ".")) || 0), 0) * 100) / 100, [linhas, lim]);
  const muda_valor = valorContrato != null && linhas.length > 0 && Math.abs(somaContrato - valorContrato) > 0.5;
  // 19/12/2026 (caso Janaina): valor do contrato = adesão + mensalidades. Sem nenhuma linha de adesão, procura pagamento da Greenn
  // que não tem o valor de nenhuma parcela (ex.: a adesão de R$ 8.000 paga em 19/08) e oferece incluir como adesão.
  const valorLinha = (l: Linha) => Number(l.valor.replace(/\./g, "").replace(",", ".")) || 0;
  const somaAdesao = linhas.filter((l) => l.tipo === "adesao" && !(lim && l.vencimento < lim)).reduce((t, l) => t + valorLinha(l), 0);
  const mensLinhas = linhas.filter((l) => l.tipo !== "adesao" && !(lim && l.vencimento < lim));
  const somaMens = mensLinhas.reduce((t, l) => t + valorLinha(l), 0);
  const candidatasAdesao = somaAdesao > 0 ? [] : c.pagamentos.filter((g) => !g.manual && !g.ref.startsWith("extra:") && !(lim && g.data < lim)
    && !linhas.some((l) => Math.abs(valorLinha(l) - Number(g.valor)) <= Math.max(1, valorLinha(l) * 0.05)));
  const [atualizarValor, setAtualizarValor] = useState(true);
  async function salvar() {
    if (!linhas.length) return setMsg("Monte pelo menos uma parcela.");
    if (linhas.some((l) => !l.vencimento || !(Number(l.valor.replace(/\./g, "").replace(",", ".")) >= 0))) return setMsg("Confira data e valor de todas as parcelas.");
    setSalvando(true); setMsg("");
    const parcelas = linhas.map((l) => ({ tipo: l.tipo, vencimento: l.vencimento, valor: Number(l.valor.replace(/\./g, "").replace(",", ".")), obs: l.obs }));
    if (muda_valor && atualizarValor) {
      const { data, error } = await supabase.rpc("financeiro_alterar_valor", { p_cobranca: c.id, p_valor_novo: somaContrato, p_motivo: "Parcelas editadas em Editar informações", p_vale_a_partir: null, p_aditivo: null, p_parcelas: parcelas });
      const r = data as { ok?: boolean; erro?: string } | null;
      if (error || !r?.ok) { setSalvando(false); return setMsg(r?.erro || "Não foi possível salvar."); }
      if (obs.trim() !== (c.obs || "").trim()) await supabase.rpc("financeiro_obs", { p_cobranca: c.id, p_obs: obs });
      setSalvando(false);
      return onSalvo();
    }
    const { data } = await supabase.rpc("financeiro_salvar_plano", { p_cobranca: c.id, p_conferido: true, p_obs: obs || null, p_parcelas: parcelas });
    setSalvando(false);
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) return setMsg(r?.erro || "Não foi possível salvar.");
    await onSalvo();
  }
  const muda = (i: number, x: Partial<Linha>) => setLinhas(linhas.map((l, j) => (j === i ? { ...l, ...x } : l)));
  const inp = { ...ui.input, minHeight: "var(--control-sm)", height: "var(--control-sm)", fontSize: 13, padding: "0 10px" };
  return (
    <div>
      <style>{CSS}</style>
      <div className="fa-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Parcelas de {c.nome}</h2>
          <button style={ui.botaoSecundario} onClick={onVoltar}>Voltar</button>
        </div>
        {p.observacao && <div style={{ ...ui.aviso, margin: 0 }}><b>Lido do contrato:</b> {p.observacao}</div>}
        <div>
          <div className="fa-linha">
            <b style={{ fontSize: 14 }}>1. Gerar as parcelas</b>
            <div className="fa-seg" style={{ marginLeft: 8 }} role="group" aria-label="Forma de pagamento">
              <button className={modo === "parcelado" ? "on" : ""} onClick={() => setModo("parcelado")}>Parcelado</button>
              <button className={modo === "avista" ? "on" : ""} onClick={() => setModo("avista")}>À vista (pagamento único)</button>
            </div>
          </div>
          {modo === "avista" ? (<>
          <div className="fa-linha" style={{ marginTop: 8 }}>
            <span className="fa-nota" style={{ minWidth: 90 }}>Valor total</span>
            <input style={{ ...inp, width: 120 }} placeholder="Valor à vista" inputMode="decimal" value={av.valor} onChange={(e) => setAv({ ...av, valor: e.target.value })} />
            <span className="fa-nota">Vencimento</span><input type="date" style={{ ...inp, width: "auto" }} value={av.venc} onChange={(e) => setAv({ ...av, venc: e.target.value })} />
            <button style={ui.botaoSecundario} onClick={async () => {
              const v = Number(av.valor.replace(/\./g, "").replace(",", ".")) || 0;
              if (!(v > 0) || !av.venc) return setMsg("Informe o valor à vista e o vencimento.");
              if (linhas.length && !(await confirmar("Gerar de novo troca as parcelas da lista abaixo por um pagamento único. Continuar?", { ok: "Gerar" }))) return;
              setMsg(""); setLinhas([{ tipo: "adesao", vencimento: av.venc, valor: v.toFixed(2).replace(".", ","), obs: AVISTA }]);
            }}>Gerar pagamento único</button>
          </div>
          <p className="fa-nota" style={{ marginTop: 6 }}>Quando o membro paga o contrato inteiro de uma vez, à vista. Vira uma parcela só, com o valor total.{p.condicao_especial?.valor_avista ? ` O contrato prevê ${brl(Number(p.condicao_especial.valor_avista))} à vista.` : ""}</p>
          </>) : (<>
          <div className="fa-linha" style={{ marginTop: 8 }}>
            <span className="fa-nota" style={{ minWidth: 90 }}>Adesão</span>
            <input style={{ ...inp, width: 120 }} placeholder="Valor total" inputMode="decimal" value={g.adesao} onChange={(e) => setG({ ...g, adesao: e.target.value })} />
            <input style={{ ...inp, width: 70 }} placeholder="Vezes" inputMode="numeric" value={g.adesaoN} onChange={(e) => setG({ ...g, adesaoN: e.target.value })} />
            <span className="fa-nota">1º vencimento</span><input type="date" style={{ ...inp, width: "auto" }} value={g.adesaoIni} onChange={(e) => setG({ ...g, adesaoIni: e.target.value })} />
          </div>
          <div className="fa-linha" style={{ marginTop: 8 }}>
            <span className="fa-nota" style={{ minWidth: 90 }}>Mensalidade</span>
            <input style={{ ...inp, width: 120 }} placeholder="Valor" inputMode="decimal" value={g.mens} onChange={(e) => setG({ ...g, mens: e.target.value })} />
            <input style={{ ...inp, width: 70 }} placeholder="Qtde" inputMode="numeric" value={g.mensN} onChange={(e) => setG({ ...g, mensN: e.target.value })} />
            <span className="fa-nota">1º vencimento</span><input type="date" style={{ ...inp, width: "auto" }} value={g.mensIni} onChange={(e) => setG({ ...g, mensIni: e.target.value })} />
            <button style={ui.botaoSecundario} onClick={async () => { if (linhas.length && !(await confirmar("Gerar de novo troca as parcelas da lista abaixo. Continuar?", { ok: "Gerar" }))) return; setLinhas(gerar(g)); }}>Gerar parcelas</button>
          </div>
          <p className="fa-nota" style={{ marginTop: 6 }}>Ex.: adesão em 3x a partir de novembro e mensalidade só a partir de janeiro: cada uma com o seu 1º vencimento.</p>
          </>)}
        </div>
        <div>
          <b style={{ fontSize: 14 }}>2. Ajustar o que for diferente</b>
          <div style={{ overflowX: "auto", marginTop: 8 }}><table className="fa-tab">
            <thead><tr><th>#</th><th>Tipo</th><th>Vencimento</th><th>Valor (R$)</th><th>Observação</th><th /></tr></thead>
            <tbody>{linhas.map((l, i) => (
              <tr key={i}><td className="fa-num">{i + 1}</td>
                <td><select style={{ ...inp, width: "auto" }} value={l.tipo} onChange={(e) => muda(i, { tipo: e.target.value as Linha["tipo"] })}><option value="adesao">Adesão</option><option value="mensalidade">Mensalidade</option></select></td>
                <td><input type="date" style={{ ...inp, width: "auto" }} value={l.vencimento} onChange={(e) => muda(i, { vencimento: e.target.value })} /></td>
                <td><input style={{ ...inp, width: 110 }} inputMode="decimal" value={l.valor} onChange={(e) => muda(i, { valor: e.target.value })} /></td>
                <td><input style={{ ...inp, minWidth: 160 }} value={l.obs} onChange={(e) => muda(i, { obs: e.target.value })} placeholder="Ex.: permuta" /></td>
                <td><button style={ui.botaoGhost} onClick={() => setLinhas(linhas.filter((_, j) => j !== i))} aria-label="Tirar parcela">×</button></td></tr>))}</tbody>
          </table></div>
          <div className="fa-linha" style={{ marginTop: 8, justifyContent: "space-between" }}>
            <button style={ui.botaoLinha} onClick={() => setLinhas([...linhas, { tipo: "mensalidade", vencimento: linhas[linhas.length - 1]?.vencimento || "", valor: "", obs: "" }])}>+ Parcela</button>
            <span className="fa-nota">adesão {brl(somaAdesao)} + {mensLinhas.length} mensalidade(s) {brl(somaMens)} = <b style={{ color: "var(--text-primary)" }}>{brl(total)}</b></span>
          </div>
          {candidatasAdesao.length > 0 && <div style={{ ...ui.aviso, textAlign: "left", margin: "10px 0 0", borderColor: "var(--warning)", display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ color: "var(--p-text)" }}>Não há parcela de adesão. Na Greenn {candidatasAdesao.length === 1 ? "há um pagamento" : "há pagamentos"} sem o valor de nenhuma parcela, que pode ser a adesão:</span>
            {candidatasAdesao.map((g) => (
              <div key={g.ref} className="fa-linha" style={{ justifyContent: "space-between" }}>
                <span className="fa-num">{dt(g.data)} · <b>{brl(g.valor)}</b></span>
                <button style={ui.botaoSecundario} onClick={() => setLinhas([...linhas, { tipo: "adesao" as const, vencimento: g.data, valor: Number(g.valor).toFixed(2).replace(".", ","), obs: "Adesão paga na Greenn" }].sort((a, b) => a.vencimento.localeCompare(b.vencimento)))}>Incluir como adesão</button>
              </div>))}
          </div>}
        </div>
        <label style={ui.label}>Observação (opcional)<textarea style={{ ...ui.input, marginTop: 6, minHeight: 60, padding: "10px 12px" }} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: R$ 10.000 em permuta de brindes; mensalidade começa em janeiro." /></label>
        {muda_valor && <label style={{ ...ui.aviso, textAlign: "left", margin: 0, display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer", borderColor: "var(--warning)" }}>
          <input type="checkbox" checked={atualizarValor} onChange={(e) => setAtualizarValor(e.target.checked)} style={{ marginTop: 3 }} />
          <span style={{ color: "var(--p-text)" }}>Atualizar também o valor do contrato de {brl(valorContrato)} para <b>{brl(somaContrato)}</b>, a soma da adesão ({brl(somaAdesao)}) e das mensalidades ({brl(somaMens)}).{deFora.length > 0 && ` Ficam fora ${deFora.length} parcela(s) antes de ${dt(lim)}, do contrato anterior.`} Fica no histórico de alterações e vale na Visão do ano.
            {!atualizarValor && <span className="fa-nota" style={{ display: "block", marginTop: 4 }}>Sem isso, o painel vai mostrar que parcelas e valor do contrato não batem.</span>}</span>
        </label>}
        {msg && <div style={ui.erro}>{msg}</div>}
        <div className="fa-linha" style={{ justifyContent: "flex-end" }}>
          <button style={ui.botaoSecundario} onClick={onVoltar} disabled={salvando}>Cancelar</button>
          <button style={ui.botao} onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : muda_valor && atualizarValor ? "Salvar parcelas e valor" : "Salvar parcelas"}</button>
        </div>
        <p className="fa-nota">Os pagamentos já recebidos não mudam: eles se redistribuem sozinhos pelas parcelas novas, pela regra da conciliação. Depois de ajustado à mão, a sincronização da Greenn não remonta mais as parcelas deste membro.</p>
      </div>
    </div>
  );
}

function Adicionar({ ja, onVoltar, onCriado }: { ja: string[]; onVoltar: () => void; onCriado: (id: string) => void }) {
  const [membros, setMembros] = useState<{ id: string; nome: string; empresa: string | null }[]>([]);
  const [sel, setSel] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { supabase.from("membros").select("id,nome,empresa").eq("ativo", true).eq("equipe", false).order("nome").then(({ data }) => setMembros(((data as { id: string; nome: string; empresa: string | null }[]) || []).filter((m) => !ja.includes(m.id)))); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function criar() {
    if (!sel) return setMsg("Escolha o membro.");
    const { data } = await supabase.rpc("financeiro_adicionar", { p_membro: sel });
    const r = data as { ok?: boolean; erro?: string; id?: string } | null;
    if (!r?.ok || !r.id) return setMsg(r?.erro || "Não foi possível adicionar.");
    onCriado(r.id);
  }
  return (
    <div className="fa-card" style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 640 }}>
      <style>{CSS}</style>
      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Adicionar acompanhamento</h2>
      <p className="fa-nota">Para membros que pagam por Pix, transferência, dinheiro ou outra forma fora da Greenn, ou que têm contrato anterior ao portal. Depois de adicionar, monte as parcelas.</p>
      <select style={ui.input} value={sel} onChange={(e) => setSel(e.target.value)}><option value="">Escolha o membro…</option>{membros.map((m) => <option key={m.id} value={m.id}>{m.nome}{m.empresa ? ` · ${m.empresa}` : ""}</option>)}</select>
      {msg && <div style={ui.erro}>{msg}</div>}
      <div className="fa-linha" style={{ justifyContent: "flex-end" }}><button style={ui.botaoSecundario} onClick={onVoltar}>Cancelar</button><button style={ui.botao} onClick={criar}>Adicionar</button></div>
    </div>
  );
}

function Vinculos({ pend, podeEditar, onMudou }: { pend: Pend | null; podeEditar: boolean; onMudou: () => Promise<void> }) {
  const [membros, setMembros] = useState<{ id: string; nome: string }[]>([]);
  const [sel, setSel] = useState<Record<number, string>>({});
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { if (podeEditar) supabase.from("membros").select("id,nome").eq("ativo", true).eq("equipe", false).order("nome").then(({ data }) => setMembros((data as { id: string; nome: string }[]) || [])); }, [podeEditar]);
  async function ligar(id: number, membro: string | null, naoMembro = false) {
    if (!membro && !naoMembro && !(await confirmar("Desfazer a escolha feita para este pagamento? Ele volta a ser ligado automaticamente.", { ok: "Desfazer" }))) return;
    setOcupado(id); setMsg("");
    const { data } = await supabase.rpc("financeiro_ligar_venda", { p_venda: id, p_membro: membro, p_nao_membro: naoMembro });
    setOcupado(null);
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) return setMsg(r?.erro || "Não foi possível salvar.");
    await onMudou();
  }
  if (!pend) return <div style={ui.aviso}>Carregando…</div>;
  return (
    <div>
      {msg && <div style={{ ...ui.erro, marginBottom: 12 }}>{msg}</div>}
      <div className="fa-card">
        <h3 style={{ margin: "0 0 4px", fontSize: 15, fontWeight: 600 }}>Pagamentos do Master Business sem membro</h3>
        <p className="fa-nota" style={{ marginBottom: 10 }}>Pagos na Greenn, mas o comprador não bate com nenhum membro do portal (outro e-mail, sócio ou cônjuge pagando). Ligue ao membro certo ou marque que não é membro.</p>
        {!pend.sem_membro.length ? <p className="fa-nota">Nenhum. Todos os pagamentos estão ligados.</p> : (
          <div style={{ overflowX: "auto" }}><table className="fa-tab"><thead><tr><th>Pago em</th><th>Oferta</th><th className="dir">Valor</th>{podeEditar && <th>Ligar a</th>}</tr></thead>
            <tbody>{pend.sem_membro.map((v) => (
              <tr key={v.id}><td>{dt(v.pago_em)}</td><td>{v.oferta || "—"}<div className="fa-nota">{METODO[v.metodo || ""] || v.metodo || ""}</div></td><td className="dir">{brl(v.valor)}</td>
                {podeEditar && <td><div className="fa-linha">
                  <select style={{ ...ui.input, width: "auto", minWidth: 220, flex: "1 1 220px" }} value={sel[v.id] || ""} onChange={(e) => setSel({ ...sel, [v.id]: e.target.value })} aria-label="Membro"><option value="">Escolha o membro…</option>{membros.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select>
                  <button style={ui.botaoLinha} disabled={!sel[v.id] || ocupado === v.id} onClick={() => ligar(v.id, sel[v.id])}>Ligar</button>
                  <button style={ui.botaoGhost} disabled={ocupado === v.id} onClick={() => ligar(v.id, null, true)}>Não é membro</button>
                </div></td>}</tr>))}</tbody></table></div>)}
      </div>
      <div className="fa-card">
        <h3 style={{ margin: "0 0 4px", fontSize: 15, fontWeight: 600 }}>Membros ativos sem nenhum dado</h3>
        <p className="fa-nota" style={{ marginBottom: 10 }}>Nenhum pagamento na Greenn e nenhuma parcela no portal. Se pagam por Pix, transferência, dinheiro ou permuta, use "Adicionar acompanhamento". Se o pagamento está no nome de outra pessoa, ligue-o acima.</p>
        {!pend.sem_dados.length ? <p className="fa-nota">Nenhum.</p> : (
          <div className="fa-prev" style={{ gap: "6px 16px" }}>{pend.sem_dados.map((m) => <span key={m.id} style={{ color: "var(--text-primary)" }}>{m.nome}{m.abertas > 0 && <span className="fa-nota"> · cobrança da Greenn nunca paga</span>}</span>)}</div>)}
      </div>
      {!!pend.ligadas_manual.length && (
        <div className="fa-card">
          <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 600 }}>Escolhas feitas pela equipe</h3>
          <table className="fa-tab"><thead><tr><th>Pago em</th><th>Oferta</th><th className="dir">Valor</th><th>Ligado a</th><th /></tr></thead>
            <tbody>{pend.ligadas_manual.map((v) => (
              <tr key={v.id}><td>{dt(v.pago_em)}</td><td>{v.oferta || "—"}</td><td className="dir">{brl(v.valor)}</td><td>{v.nao_membro ? "Não é membro" : v.membro || "—"}</td>
                <td className="dir">{podeEditar && <button style={ui.botaoGhost} disabled={ocupado === v.id} onClick={() => ligar(v.id, null)}>Desfazer</button>}</td></tr>))}</tbody></table>
        </div>)}
    </div>
  );
}

function KpiLista({ d, kpi, mes, anulados, onVoltar, onAbrir }: { d: Dados; kpi: Kpi; mes: string; anulados: Set<string>; onVoltar: () => void; onAbrir: (id: string) => void }) {
  const [st, setSt] = useState<StP | "">("");
  const fim = somaMes(mes, 1);
  const noMes = (iso: string) => iso >= mes && iso < fim;
  const nomeM = MESES[Number(mes.slice(5, 7)) - 1];
  const ativos = d.cobrancas.filter((c) => !c.encerrada_em);
  const titulo = { receber: `A receber em ${nomeM}`, recebido: `Recebido em ${nomeM}`, falta: `Falta receber em ${nomeM}`, atraso: "Em atraso até hoje" }[kpi];
  const ajuda = { receber: "Todas as parcelas que vencem no mês, pagas ou não.", recebido: "Todos os pagamentos que entraram no mês, da Greenn e lançados à mão (Pix, transferência, dinheiro...), de qualquer parcela: também os de meses anteriores e os adiantados. Por isso não é a conta de A receber menos Falta receber.", falta: "Parcelas que vencem no mês e ainda não foram pagas por completo. Parcela marcada pela equipe (paga, isenta ou cancelada) não entra.", atraso: "Parcelas vencidas antes de hoje que não foram pagas por completo, de qualquer mês." }[kpi];
  type L = { cid: string; nome: string; data: string; valor: number; pago: number; status: StP | null; info: string };
  const linhas: L[] = kpi === "recebido"
    ? d.cobrancas.filter((c) => !anulados.has(c.id)).flatMap((c) => c.pagamentos.filter((p) => noMes(p.data)).map((p) => ({ cid: c.id, nome: c.nome, data: p.data, valor: p.valor, pago: p.valor, status: null,
        info: p.manual ? `Lançado à mão · ${nomeForma(p.forma)}` : `Greenn${p.forma.includes("·") ? ` · ${METODO[p.forma.split("·")[1].trim()] || p.forma.split("·")[1].trim()}` : ""}` })))
    : ativos.flatMap((c) => c.parcelas.filter((p) => (kpi === "receber" ? !["isenta", "cancelada"].includes(p.ajuste || "") : !p.ajuste) && (kpi === "atraso" ? p.vencimento < d.hoje && p.valor - p.alocado > 0.009
        : noMes(p.vencimento) && (kpi === "receber" || p.valor - p.alocado > 0.009))).map((p) => ({ cid: c.id, nome: c.nome, data: p.vencimento, valor: kpi === "receber" ? p.valor : p.valor - p.alocado, pago: p.alocado, status: p.status,
        info: p.extra ? `${TIPO[p.tipo] || p.tipo} · manual` : `${TIPO[p.tipo] || p.tipo} ${p.numero}` })));
  const vis = linhas.filter((l) => !st || l.status === st).sort((a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome));
  const cont = (k: StP) => linhas.filter((l) => l.status === k).length;
  const total = vis.reduce((t, l) => t + l.valor, 0);
  return (
    <div>
      <style>{CSS}</style>
      <div className="fa-card" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div><h2 style={{ margin: 0, fontSize: 20, lineHeight: "28px", fontWeight: 600 }}>{titulo}</h2><p className="fa-nota">{ajuda}</p>
          <div style={{ fontSize: 24, fontWeight: 600, marginTop: 8 }} className="fa-num">{brl(total)} <span className="fa-nota" style={{ fontWeight: 400 }}>· {vis.length} {kpi === "recebido" ? "pagamento(s)" : "parcela(s)"}</span></div></div>
        <button style={ui.botaoSecundario} onClick={onVoltar}>Voltar</button>
      </div>
      {kpi !== "recebido" && <Abas itens={[["", "Todas", linhas.length], ["paga", "Pagas", cont("paga")], ["parcial", "Parciais", cont("parcial")], ["vencida", "Vencidas", cont("vencida")], ["a_vencer", "A vencer", cont("a_vencer")]] as const} ativa={st} onTrocar={setSt} />}
      <div className="dl" style={{ ["--dl-cols" as string]: "minmax(0,1fr) 130px 150px 150px 130px" }}>
        <div className="dl-cab"><span>Membro</span><span>{kpi === "recebido" ? "Data" : "Vencimento"}</span><span style={{ textAlign: "right" }}>{kpi === "receber" ? "Valor" : kpi === "recebido" ? "Recebido" : "Falta"}</span><span style={{ textAlign: "right" }}>{kpi === "recebido" ? "" : "Já pago"}</span><span>{kpi === "recebido" ? "" : "Situação"}</span></div>
        {!vis.length ? <div className="dl-vazio">Nada aqui.</div> : vis.map((l, i) => (
          <div key={l.cid + l.data + i} className="dl-l clicavel" role="button" tabIndex={0} onClick={() => onAbrir(l.cid)} onKeyDown={(e) => { if (e.key === "Enter") onAbrir(l.cid); }}>
            <div className="dl-c1"><div className="dl-nome">{l.nome}</div><div className="dl-meta">{l.info}</div></div>
            <span className={`dl-txt${l.status === "vencida" || (kpi === "atraso") ? " fa-atraso" : ""}`}>{dt(l.data)}</span>
            <span className="dl-txt dl-dir fa-num">{brl(l.valor)}</span>
            <span className="dl-txt dl-sec dl-dir fa-num">{kpi === "recebido" ? "" : l.pago ? brl(l.pago) : "—"}</span>
            <span className="dl-st">{l.status && <Etiqueta cor={ST_P[l.status].cor}>{ST_P[l.status].t}</Etiqueta>}</span>
          </div>))}
      </div>
    </div>
  );
}


type Div = { membro_id: string; nome: string; contrato_status: string | null; vigencia_inicio: string | null; contrato: Plano; greenn_oferta: string | null; greenn_mensalidade: number | null;
  greenn_parcelas: number | null; greenn_pago: number | null; greenn_primeiro: string | null; greenn_ultimo: string | null; manual: number; acompanhamento: string | null; divergencias: string[] };
function ContratoGreenn({ onAbrir }: { onAbrir: (membroId: string) => void }) {
  const [r, setR] = useState<{ lidos: number; a_ler: number; membros: Div[] } | null>(null);
  const [so, setSo] = useState<"div" | "ok" | "todos">("div");
  useEffect(() => { supabase.rpc("financeiro_divergencias").then(({ data }) => setR(data as { lidos: number; a_ler: number; membros: Div[] })); }, []);
  if (!r) return <div style={ui.aviso}>Carregando…</div>;
  const vis = r.membros.filter((m) => so === "todos" || (so === "div" ? m.divergencias.length > 0 : m.divergencias.length === 0));
  const plano = (p: Plano) => !p ? "—" : [p.valor_adesao ? `adesão ${brl(p.valor_adesao)}` : "", p.valor_mensalidade ? `${p.numero_mensalidades || "?"}x ${brl(p.valor_mensalidade)}` : "", p.valor_total ? `total ${brl(p.valor_total)}` : ""].filter(Boolean).join(" · ") || "—";
  return (
    <div>
      <p className="fa-nota" style={{ marginBottom: 10 }}>Compara o combinado no contrato de cada membro com o que existe na Greenn. Só leitura: nada muda nem é enviado.
        {r.a_ler > 0 ? ` ${r.a_ler} contrato(s) ainda sendo lido(s).` : ""}</p>
      <Abas itens={[["div", "Com divergência", r.membros.filter((m) => m.divergencias.length).length], ["ok", "Batendo", r.membros.filter((m) => !m.divergencias.length).length], ["todos", "Todos", r.membros.length]] as const} ativa={so} onTrocar={setSo} />
      <div className="dl" style={{ ["--dl-cols" as string]: "minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)" }}>
        <div className="dl-cab"><span>Membro e divergências</span><span>Combinado</span><span>Greenn</span></div>
        {!vis.length ? <div className="dl-vazio">Nada aqui.</div> : vis.map((m) => (
          <div key={m.membro_id} className={`dl-l${m.acompanhamento ? " clicavel" : ""}`} role={m.acompanhamento ? "button" : undefined} tabIndex={m.acompanhamento ? 0 : undefined} onClick={() => m.acompanhamento && onAbrir(m.membro_id)}>
            <div className="dl-c1"><div className="dl-nome">{m.nome}</div>
              {m.divergencias.length ? m.divergencias.map((t) => <div key={t} className="dl-meta" style={{ color: "var(--danger)" }}>• {t}</div>) : <div className="dl-meta" style={{ color: "var(--success)" }}>Contrato e Greenn batem</div>}</div>
            <span className="dl-txt">{m.contrato_status ? <>{plano(m.contrato)}<div className="fa-nota">{m.contrato_status}{m.vigencia_inicio ? ` · início ${dt(m.vigencia_inicio)}` : ""}{m.contrato?.forma_pagamento ? ` · ${m.contrato.forma_pagamento}` : ""}</div></> : "Sem contrato"}</span>
            <span className="dl-txt">{m.greenn_pago ? <>{m.greenn_mensalidade ? `${m.greenn_parcelas}x ${brl(m.greenn_mensalidade)}` : "pagamentos avulsos"}<div className="fa-nota">pago {brl(m.greenn_pago)} · {dt(m.greenn_primeiro)} a {dt(m.greenn_ultimo)}</div></> : m.manual ? `Lançado à mão: ${brl(m.manual)}` : "Nada na Greenn"}</span>
          </div>))}
      </div>
    </div>
  );
}

const dtc = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : "—");
type Contrato = NonNullable<Cob["contrato"]>;
const mais12 = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); const x = new Date(Date.UTC(y + 1, m - 1, 1)); const ult = new Date(Date.UTC(y + 1, m, 0)).getUTCDate(); x.setUTCDate(Math.min(d, ult)); return x.toISOString().slice(0, 10); };
// Editar a vigência do contrato à mão (19/12/2026). Fica no histórico e o banco deixa de recalcular pela cláusula.
function EditarVigencia({ k, rs, onFechar, onSalvo }: { k: Contrato & { id: string }; rs: Resumo; onFechar: () => void; onSalvo: () => Promise<void> }) {
  const prim = [...rs.doContrato].sort((a, b) => a.vencimento.localeCompare(b.vencimento))[0]?.vencimento || null;
  const [ini, setIni] = useState(k.vigencia_inicio || prim || "");
  const [fim, setFim] = useState(k.vigencia_fim || (k.vigencia_inicio ? mais12(k.vigencia_inicio) : ""));
  const [motivo, setMotivo] = useState("");
  const [msg, setMsg] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (!ini || !fim || fim <= ini) return setMsg("Confira as datas: o fim precisa ser depois do início.");
    if (motivo.trim().length < 3) return setMsg("Informe o motivo.");
    if (!(await confirmar(`Mudar a vigência para ${dt(ini)} a ${dt(fim)}?\n\nA Visão do ano passa a contar o contrato em ${ini.slice(0, 4)}. A mudança fica no histórico.`, { ok: "Mudar vigência" }))) return;
    setSalvando(true); setMsg("");
    const { data, error } = await supabase.rpc("financeiro_alterar_vigencia", { p_contrato: k.id, p_inicio: ini, p_fim: fim, p_motivo: motivo.trim() });
    setSalvando(false);
    if (error) return setMsg("Esta parte ainda não foi publicada: falta a mudança no banco. Nada foi alterado.");
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) return setMsg(r?.erro || "Não foi possível salvar.");
    await onSalvo();
  }
  const inp = { ...ui.input, minHeight: "var(--control-sm)", height: "var(--control-sm)", fontSize: 13, padding: "0 10px", width: "auto" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 8, background: "var(--p-card2)" }}>
      <b style={{ fontSize: 14 }}>Editar a vigência do contrato</b>
      <div className="fa-linha" style={{ alignItems: "flex-end" }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><small className="fa-nota">Início</small><input type="date" style={inp} value={ini} onChange={(e) => { setIni(e.target.value); if (e.target.value) setFim(mais12(e.target.value)); }} /></label>
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><small className="fa-nota">Fim</small><input type="date" style={inp} value={fim} onChange={(e) => setFim(e.target.value)} /></label>
        <label style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 220px" }}><small className="fa-nota">Motivo</small><input style={{ ...inp, width: "100%" }} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: renovação começou em maio, pelas parcelas" /></label>
      </div>
      {prim && prim !== ini && <div className="fa-linha"><button style={ui.botaoLinha} onClick={() => { setIni(prim); setFim(mais12(prim)); }}>Usar a 1ª parcela: {dt(prim)} a {dt(mais12(prim))}</button></div>}
      {msg && <div style={{ ...ui.erro, margin: 0 }}>{msg}</div>}
      <div className="fa-linha" style={{ justifyContent: "flex-end" }}>
        <button style={ui.botaoGhost} onClick={onFechar} disabled={salvando}>Cancelar</button>
        <button style={ui.botao} onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar vigência"}</button>
      </div>
      <p className="fa-nota">Ao mudar o início, o fim vai para 12 meses depois; dá para ajustar. O texto do contrato não muda.</p>
    </div>
  );
}
type HistVig = { id: string; inicio_anterior: string | null; fim_anterior: string | null; inicio_novo: string; fim_novo: string; motivo: string; criado_em: string; criado_por: string | null };
function HistoricoVigencia({ contratoId, versao }: { contratoId: string; versao: string }) {
  const [h, setH] = useState<HistVig[]>([]);
  useEffect(() => { let vivo = true; supabase.rpc("financeiro_vigencia_historico", { p_contrato: contratoId }).then(({ data, error }) => { if (vivo && !error && Array.isArray(data)) setH(data as HistVig[]); }); return () => { vivo = false; }; }, [contratoId, versao]);
  if (!h.length) return null;
  return <p className="fa-nota">{h.map((x) => `Vigência alterada em ${dt(x.criado_em)}${x.criado_por ? ` por ${x.criado_por}` : ""}: de ${dt(x.inicio_anterior)}–${dt(x.fim_anterior)} para ${dt(x.inicio_novo)}–${dt(x.fim_novo)} (${x.motivo})`).join(" · ")}</p>;
}

function BlocoContrato({ c, k, rs, vc, podeEditar, onVigencia }: { c: Cob; k: Cob["contrato"] | null; rs: Resumo; vc?: ValorContrato | null; podeEditar: boolean; onVigencia: () => Promise<void> }) {
  const [editVig, setEditVig] = useState(false);
  // 19/12/2026: uma só fonte. O valor do contrato é o do financeiro (alteração > condição negociada > total lido), o mesmo da Visão do ano.
  // Adesão e mensalidades saem das parcelas deste contrato (o que está sendo cobrado). O que a IA leu do contrato aparece só como referência, quando difere.
  const pc = k?.plano || null; const esp = pc?.condicao_especial?.existe ? pc.condicao_especial : null;
  const lido = esp ? { adesao: Number(esp.valor_adesao || 0), mens: Number(esp.valor_mensalidade || 0), n: Number(esp.numero_mensalidades || 0), total: 0 }
    : { adesao: Number(pc?.valor_adesao || 0), mens: Number(pc?.valor_mensalidade || 0), n: Number(pc?.numero_mensalidades || 0), total: totalContrato(pc) };
  if (esp) lido.total = lido.adesao + lido.mens * lido.n;
  const valor = vc ? vc.valor_atual : lido.total;
  const h = vc?.historico[0];
  const ps = rs.doContrato;
  const ades = ps.filter((p) => p.tipo === "adesao"), mens = ps.filter((p) => p.tipo !== "adesao");
  const adesao = ps.length ? ades.reduce((t, p) => t + Number(p.valor), 0) : lido.adesao;
  // Mensalidade: o valor que mais se repete; as diferentes aparecem embaixo (ex.: 1 de R$ 10.000 em permuta).
  const freq = new Map<number, number>(); mens.forEach((p) => freq.set(Number(p.valor), (freq.get(Number(p.valor)) || 0) + 1));
  const comum = [...freq.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
  const outras = mens.filter((p) => Number(p.valor) !== comum);
  const nMens = ps.length ? (comum != null ? freq.get(comum) || 0 : 0) : lido.n; const vMens = ps.length ? comum || 0 : lido.mens;
  const difereDoLido = pc && lido.total > 0 && (Math.abs(lido.total - valor) > 0.5 || (ps.length > 0 && (Math.abs(lido.adesao - adesao) > 0.5 || lido.n !== nMens || Math.abs(lido.mens - vMens) > 0.5)));
  const meses = k?.vigencia_fim ? Math.max(0, Math.round((new Date(k.vigencia_fim).getTime() - Date.now()) / (30.44 * 864e5))) : null;
  return (<>
    <div className="fa-sec-tit">Contrato <span>{k ? [k.status === "assinado" ? `assinado ${dtc(k.assinado_em)}` : k.status === "revisao" ? "em revisão, sem assinatura" : k.status, esp?.clausula ? `cláusula ${esp.clausula}` : ""].filter(Boolean).join(" · ") : "sem contrato"}</span></div>
    <div className="fa-kpis fa-kpis-c">
      <div className="fa-kpi"><small>Valor do contrato</small><b>{valor ? brl(valor) : "—"}</b>{h && <span>alterado em {dtc(h.criado_em)} · era {brl(h.valor_anterior)}</span>}</div>
      <div className="fa-kpi"><small>Adesão{ades.length > 1 ? ` · ${ades.length}x` : ""}</small><b>{adesao ? brl(adesao) : "—"}</b></div>
      <div className="fa-kpi"><small>Mensalidade{nMens ? ` · ${nMens}x` : ""}</small><b>{vMens ? brl(vMens) : "—"}</b>{outras.length > 0 && <span>{outras.map((p) => `1 de ${brl(p.valor)}${p.obs ? ` (${p.obs.split(/[,.;]/)[0].trim().toLowerCase()})` : ""}`).join(" · ")}</span>}</div>
      <div className="fa-kpi"><small style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>Vigência{podeEditar && k?.id && !editVig && <button style={{ ...ui.botaoLinha, fontSize: 12, padding: 0, minHeight: 0, height: "auto" }} onClick={() => setEditVig(true)}>Editar</button>}</small>
        <b style={{ whiteSpace: "nowrap" }}>{k?.vigencia_inicio ? `${dtc(k.vigencia_inicio)} → ${dtc(k.vigencia_fim)}` : "—"}</b>{meses != null && <span>faltam {meses} {meses === 1 ? "mês" : "meses"}{k?.vigencia_manual ? " · ajustada à mão" : ""}</span>}</div>
    </div>
    {editVig && k?.id && <EditarVigencia k={k as Contrato & { id: string }} rs={rs} onFechar={() => setEditVig(false)} onSalvo={async () => { setEditVig(false); await onVigencia(); }} />}
    {k?.id && <HistoricoVigencia contratoId={k.id} versao={`${k.vigencia_inicio}|${k.vigencia_fim}`} />}
    {difereDoLido && <p className="fa-nota">Escrito no contrato{esp?.clausula ? ` (cláusula ${esp.clausula})` : ""}: {[lido.adesao ? `adesão ${brl(lido.adesao)}` : "", lido.mens ? `${lido.n}x ${brl(lido.mens)}` : ""].filter(Boolean).join(" + ")}{lido.adesao || lido.mens ? " = " : ""}{brl(lido.total)}. {c.parcelas.length ? "O painel segue as parcelas e o valor do financeiro." : ""}</p>}
  </>);
}

// Observação do membro + cobrança manual (patrocínio, permuta, serviço, evento, outro). A sincronização da Greenn não mexe nelas.
function ObsEManual({ c, podeEditar, hoje, onMudou }: { c: Cob; podeEditar: boolean; hoje: string; onMudou: () => Promise<void> }) {
  const [obs, setObs] = useState(c.obs || "");
  const [salvoObs, setSalvoObs] = useState(false);
  const [nova, setNova] = useState<{ tipo: string; valor: string; venc: string; desc: string } | null>(null);
  const [msg, setMsg] = useState("");
  async function salvarObs() {
    if ((c.obs || "") === obs) return;
    await supabase.rpc("financeiro_obs", { p_cobranca: c.id, p_obs: obs });
    setSalvoObs(true); setTimeout(() => setSalvoObs(false), 2000); await onMudou();
  }
  async function salvarNova() {
    if (!nova) return;
    const v = Number(nova.valor.replace(/\./g, "").replace(",", "."));
    if (!(v >= 0) || !nova.valor.trim()) return setMsg("Informe o valor.");
    if (!nova.venc) return setMsg("Informe o vencimento.");
    const { data } = await supabase.rpc("financeiro_extra_salvar", { p_cobranca: c.id, p_tipo: nova.tipo, p_vencimento: nova.venc, p_valor: v, p_obs: nova.desc || null });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) return setMsg(r?.erro || "Não foi possível salvar.");
    setNova(null); setMsg(""); await onMudou();
  }
  const ctl: React.CSSProperties = { ...ui.input, width: "auto", minHeight: "var(--control-sm)", height: "var(--control-sm)", fontSize: 13 };
  return (
    <div className="fa-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 360px", minWidth: 0 }}>
          <div className="fa-sec-tit" style={{ margin: "0 0 6px" }}>Observação {salvoObs && <span>· salva</span>}</div>
          <textarea style={{ ...ui.input, minHeight: 44, padding: "8px 12px", fontSize: 14, resize: "vertical" }} value={obs} disabled={!podeEditar}
            placeholder={podeEditar ? "Anotações sobre o financeiro deste membro" : ""} onChange={(e) => setObs(e.target.value)} onBlur={salvarObs} />
        </div>
      </div>
      {podeEditar && !c.encerrada_em && !nova && <div><button style={ui.botaoSecundario} onClick={() => { setMsg(""); setNova({ tipo: "patrocinio", valor: "", venc: hoje, desc: "" }); }}>+ Cobrança manual</button></div>}
      {nova && (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="fa-sec-tit" style={{ margin: 0 }}>Cobrança manual</div>
          <div className="fa-linha">
            <select style={ctl} value={nova.tipo} onChange={(e) => setNova({ ...nova, tipo: e.target.value })} aria-label="Tipo">
              {["patrocinio", "permuta", "servico", "evento", "outro"].map((t) => <option key={t} value={t}>{TIPO[t]}</option>)}
            </select>
            <input style={{ ...ctl, width: 130 }} inputMode="decimal" placeholder="Valor (R$)" value={nova.valor} onChange={(e) => setNova({ ...nova, valor: e.target.value })} aria-label="Valor" />
            <input type="date" style={ctl} value={nova.venc} onChange={(e) => setNova({ ...nova, venc: e.target.value })} aria-label="Vencimento" />
            <input style={{ ...ctl, flex: "1 1 220px" }} placeholder="Descrição (opcional)" value={nova.desc} onChange={(e) => setNova({ ...nova, desc: e.target.value })} />
            <button style={ui.botao} onClick={salvarNova}>Adicionar</button>
            <button style={ui.botaoGhost} onClick={() => setNova(null)}>Cancelar</button>
          </div>
          {msg && <div style={ui.erro}>{msg}</div>}
        </div>)}
    </div>
  );
}

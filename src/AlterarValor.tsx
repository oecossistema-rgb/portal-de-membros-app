// Financeiro · Alterar o valor do contrato (18/12/2026).
// Depois da assinatura o valor combinado pode mudar (erro ou aditivo). Duas entradas:
//  - pelo aditivo: o valor novo é lido do texto do aditivo e já vem preenchido; nada muda sozinho, a equipe confere e confirma;
//  - à mão: novo valor, motivo e a partir de quando vale.
// Só as parcelas em aberto (sem pagamento, isenção ou cancelamento) a partir da data mudam; as pagas ficam como estão.
// Cada alteração fica no histórico (contrato_valor_alteracoes). O contrato original não é reescrito.
import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { Etiqueta } from "./Cabecalho";
import { confirmar } from "./confirmar";

type StP = "paga" | "parcial" | "vencida" | "a_vencer" | "paga_equipe" | "isenta" | "cancelada";
type ParcelaV = { id: string; numero: number; tipo: string; extra?: boolean; vencimento: string; valor: number; alocado: number; status: StP; obs: string | null };
type PlanoV = { valor_total?: number; valor_adesao?: number; valor_mensalidade?: number; numero_mensalidades?: number;
  condicao_especial?: { existe?: boolean; valor_adesao?: number; valor_mensalidade?: number; numero_mensalidades?: number } | null } | null;
export type CobV = { id: string; membro_id: string; nome: string; parcelas: ParcelaV[]; contrato?: { plano: PlanoV } | null };
export type AditivoV = { id: string; numero: number; status: "revisao" | "enviado" | "assinado" | "cancelado"; alteracoes: string; assinado_em: string | null; criado_em: string; usado?: boolean };
export type Historico = { id: string; origem: "aditivo" | "manual"; aditivo_numero: number | null; valor_anterior: number | null; valor_novo: number; motivo: string; vale_a_partir: string | null; criado_em: string; criado_por: string | null };
export type ValorContrato = { valor_atual: number; historico: Historico[]; aditivos: AditivoV[]; semBanco?: boolean };

const brl = (v: number | null | undefined) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const num = (t: string) => Number((t || "").replace(/\./g, "").replace(",", ".")) || 0;
const fmt = (v: number) => v.toFixed(2).replace(".", ",");
const FIXA: StP[] = ["paga", "paga_equipe", "isenta", "cancelada"];
const FORA: StP[] = ["isenta", "cancelada"];
const TIPO: Record<string, string> = { adesao: "Adesão", mensalidade: "Mensalidade" };
const ST_ADITIVO: Record<AditivoV["status"], string> = { revisao: "em revisão, ainda não enviado", enviado: "aguardando assinaturas", assinado: "assinado", cancelado: "cancelado" };
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

// Total do contrato lido pela IA (o mesmo que o bloco "Combinado" mostra).
export function totalCombinado(p: PlanoV): number {
  if (!p) return 0;
  const e = p.condicao_especial?.existe ? p.condicao_especial : null;
  if (e) return Number(e.valor_adesao || 0) + Number(e.valor_mensalidade || 0) * Number(e.numero_mensalidades || 0);
  return Number(p.valor_total) || (Number(p.valor_adesao || 0) + Number(p.valor_mensalidade || 0) * Number(p.numero_mensalidades || 0));
}

// Lê do texto do aditivo o valor novo (e, se houver, pagamento único e a data). Ex.: "passa de R$ 60.000,00 (...) para R$ 12.000,00".
export function lerAditivo(texto: string): { valor: number; anterior: number | null; unica: boolean; vencimento: string | null } | null {
  const t = (texto || "").replace(/\s+/g, " ");
  const v = "R\\$ ?([\\d.]+(?:,\\d{2})?)";
  let anterior: number | null = null, valor = 0;
  // Só o valor total do contrato: "a mensalidade passa de ... para ..." não é o total e fica de fora.
  const doTotal = (i: number) => { const antes = t.slice(Math.max(0, i - 160), i); return /valor total|do contrato|contrato original/i.test(antes) || !/mensalidade|parcela|adesão/i.test(antes); };
  const m1 = new RegExp(`passa(?:ndo|rá)? de ${v}.{0,120}? para ${v}`, "i").exec(t);
  if (m1 && doTotal(m1.index)) { anterior = num(m1[1]); valor = num(m1[2]); }
  else {
    const m2 = t.match(new RegExp(`(?:valor total|valor do contrato)[^.]{0,120}?(?:para|de|será|é) ${v}`, "i"));
    if (m2) valor = num(m2[1]);
  }
  if (!(valor > 0)) return null;
  const unica = /(à vista|a vista|parcela única|pagamento único)/i.test(t);
  let vencimento: string | null = null;
  const d1 = t.match(new RegExp(`até (?:o dia )?(\\d{1,2})º? de (${MESES.join("|")}) de (\\d{4})`, "i"));
  const d2 = t.match(/até (?:o dia )?(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
  if (d1) vencimento = `${d1[3]}-${String(MESES.indexOf(d1[2].toLowerCase()) + 1).padStart(2, "0")}-${d1[1].padStart(2, "0")}`;
  else if (d2) vencimento = `${d2[3]}-${d2[2].padStart(2, "0")}-${d2[1].padStart(2, "0")}`;
  return { valor, anterior, unica, vencimento };
}

// Histórico e aditivos. Antes da mudança no banco ser publicada, lê os aditivos direto e calcula o valor pelo contrato.
export async function carregarValorContrato(c: CobV): Promise<ValorContrato> {
  const { data, error } = await supabase.rpc("financeiro_valor_contrato", { p_cobranca: c.id });
  const r = data as (ValorContrato & { erro?: string }) | null;
  if (!error && r && !r.erro) return { valor_atual: Number(r.valor_atual ?? totalCombinado(c.contrato?.plano || null)), historico: r.historico || [], aditivos: r.aditivos || [] };
  const { data: ads } = await supabase.from("contrato_aditivos").select("id, numero, status, alteracoes, assinado_em, criado_em").eq("membro_id", c.membro_id).neq("status", "cancelado").order("criado_em", { ascending: false });
  return { valor_atual: totalCombinado(c.contrato?.plano || null), historico: [], aditivos: (ads as AditivoV[]) || [], semBanco: true };
}

// Aditivo mais recente que muda o valor e ainda não foi usado no financeiro.
export function aditivoComValor(vc: ValorContrato | null) {
  if (!vc) return null;
  for (const a of vc.aditivos) {
    if (a.usado) continue;
    const l = lerAditivo(a.alteracoes);
    if (l && Math.abs(l.valor - vc.valor_atual) > 0.009) return { a, l };
  }
  return null;
}

type Nova = { tipo: string; vencimento: string; valor: string; obs: string; antes?: ParcelaV; fixa: boolean };

export function AlterarValor({ c, vc, hoje, aditivo, inicio, onVoltar, onSalvo }: { c: CobV; vc: ValorContrato; hoje: string; aditivo: AditivoV | null; inicio?: string | null; onVoltar: () => void; onSalvo: () => Promise<void> }) {
  const lido = aditivo ? lerAditivo(aditivo.alteracoes) : null;
  // 19/12/2026: parcelas de contrato anterior (antes de "inicio", 45 dias antes da vigência) ficam como estão e não entram no valor, como no painel.
  const antigas = useMemo(() => c.parcelas.filter((p) => !p.extra && !!inicio && p.vencimento < inicio), [c.parcelas, inicio]);
  const parcelas = useMemo(() => c.parcelas.filter((p) => !p.extra && !(inicio && p.vencimento < inicio)).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numero - b.numero), [c.parcelas, inicio]);
  const primeiraAberta = parcelas.find((p) => !FIXA.includes(p.status))?.vencimento || hoje;
  const [valor, setValor] = useState(lido ? fmt(lido.valor) : "");
  const [motivo, setMotivo] = useState(aditivo ? `Aditivo nº ${aditivo.numero}` : "");
  const [aPartir, setAPartir] = useState(primeiraAberta);
  const [modo, setModo] = useState<"dividir" | "unica">(lido?.unica ? "unica" : "dividir");
  const [vencUnica, setVencUnica] = useState(lido?.vencimento || (primeiraAberta < hoje ? hoje : primeiraAberta));
  const [linhas, setLinhas] = useState<Nova[] | null>(null);
  const [msg, setMsg] = useState("");
  const [salvando, setSalvando] = useState(false);

  const fixas = parcelas.filter((p) => FIXA.includes(p.status) || p.vencimento < aPartir);
  const abertas = parcelas.filter((p) => !fixas.includes(p));
  const somaFixas = fixas.filter((p) => !FORA.includes(p.status)).reduce((t, p) => t + Number(p.valor), 0);
  const novo = num(valor);
  const restante = Math.round((novo - somaFixas) * 100) / 100;

  // Cálculo padrão: o que falta (novo valor menos as parcelas que ficam) dividido por igual nas parcelas em aberto
  // a partir da data; ou tudo numa parcela única. A equipe pode ajustar cada valor antes de confirmar.
  function calcular(): Nova[] {
    const fica: Nova[] = fixas.map((p) => ({ tipo: p.tipo, vencimento: p.vencimento, valor: fmt(Number(p.valor)), obs: p.obs || "", antes: p, fixa: true }));
    if (restante <= 0.009) return fica;
    if (modo === "unica" || !abertas.length) {
      return [...fica, { tipo: abertas[0]?.tipo || "adesao", vencimento: modo === "unica" ? vencUnica : aPartir, valor: fmt(restante), obs: modo === "unica" ? "Pagamento único (valor alterado)" : "Diferença do valor alterado", fixa: false }];
    }
    const cada = Math.floor((restante / abertas.length) * 100) / 100;
    return [...fica, ...abertas.map((p, i) => ({ tipo: p.tipo, vencimento: p.vencimento, valor: fmt(i === abertas.length - 1 ? Math.round((restante - cada * (abertas.length - 1)) * 100) / 100 : cada), obs: p.obs || "", antes: p, fixa: false }))];
  }
  useEffect(() => { setLinhas(novo > 0 || valor.trim() === "0" ? calcular() : null); }, [valor, aPartir, modo, vencUnica]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalNovo = (linhas || []).reduce((t, l) => t + num(l.valor), 0) - fixas.filter((p) => FORA.includes(p.status)).reduce((t, p) => t + Number(p.valor), 0);
  const tiradas = linhas ? abertas.filter((p) => !linhas.some((l) => l.antes?.id === p.id)) : [];
  const muda = (i: number, x: Partial<Nova>) => linhas && setLinhas(linhas.map((l, j) => (j === i ? { ...l, ...x } : l)));

  async function salvar() {
    if (!linhas) return setMsg("Informe o novo valor.");
    if (restante < -0.009) return setMsg(`O novo valor é menor do que as parcelas que ficam como estão (${brl(somaFixas)}). Mude a data "vale a partir de" ou o valor.`);
    if (!motivo.trim()) return setMsg("Informe o motivo da alteração.");
    if (linhas.some((l) => !l.vencimento || !(num(l.valor) >= 0))) return setMsg("Confira data e valor de todas as parcelas.");
    const parcial = linhas.find((l) => l.antes && !l.fixa && l.antes.alocado > 0 && num(l.valor) < l.antes.alocado - 0.009);
    if (parcial?.antes) return setMsg(`A parcela de ${dt(parcial.antes.vencimento)} já recebeu ${brl(parcial.antes.alocado)}: o valor dela não pode ficar menor que isso.`);
    if (Math.abs(totalNovo - novo) > 0.01 && !(await confirmar(`As parcelas somam ${brl(totalNovo)}, diferente do novo valor (${brl(novo)}). Salvar assim mesmo?`, { ok: "Salvar" }))) return;
    if (!(await confirmar(`Alterar o valor do contrato de ${c.nome} de ${brl(vc.valor_atual)} para ${brl(novo)}? As parcelas pagas não mudam.`, { ok: "Alterar valor" }))) return;
    setSalvando(true); setMsg("");
    const { data, error } = await supabase.rpc("financeiro_alterar_valor", { p_cobranca: c.id, p_valor_novo: novo, p_motivo: motivo.trim(), p_vale_a_partir: aPartir,
      p_aditivo: aditivo?.id || null, p_parcelas: [...antigas.map((p) => ({ tipo: p.tipo === "mensalidade" ? "mensalidade" : "adesao", vencimento: p.vencimento, valor: Number(p.valor), obs: p.obs || "" })), ...linhas.map((l) => ({ tipo: l.tipo === "mensalidade" ? "mensalidade" : "adesao", vencimento: l.vencimento, valor: num(l.valor), obs: l.obs }))] });
    setSalvando(false);
    if (error) return setMsg(vc.semBanco ? "Esta parte ainda não foi publicada: falta a mudança no banco. Nada foi alterado." : "Não foi possível salvar.");
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) return setMsg(r?.erro || "Não foi possível salvar.");
    await onSalvo();
  }

  const inp = { ...ui.input, minHeight: "var(--control-sm)", height: "var(--control-sm)", fontSize: 13, padding: "0 10px" };
  return (
    <div className="fa-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Alterar o valor do contrato · {c.nome}</h2>
        <button style={ui.botaoSecundario} onClick={onVoltar} disabled={salvando}>Voltar</button>
      </div>
      {aditivo && lido && <div style={{ ...ui.aviso, margin: 0 }}>
        <b>Lido do aditivo nº {aditivo.numero}</b> ({ST_ADITIVO[aditivo.status]}): {lido.anterior ? `de ${brl(lido.anterior)} ` : ""}para <b>{brl(lido.valor)}</b>{lido.unica ? `, pagamento único${lido.vencimento ? ` até ${dt(lido.vencimento)}` : ""}` : ""}. Confira antes de confirmar.
        {aditivo.status !== "assinado" && <div style={{ marginTop: 4 }}>Este aditivo ainda não foi assinado.</div>}</div>}
      <div className="fa-linha" style={{ alignItems: "flex-end" }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><small className="fa-nota">Valor atual</small><span style={{ minHeight: "var(--control-sm)", display: "flex", alignItems: "center", fontWeight: 600 }}>{brl(vc.valor_atual)}</span></label>
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><small className="fa-nota">Novo valor total (R$)</small><input style={{ ...inp, width: 140 }} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} autoFocus={!lido} /></label>
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><small className="fa-nota">Vale a partir de</small><input type="date" style={{ ...inp, width: "auto" }} value={aPartir} onChange={(e) => setAPartir(e.target.value)} /></label>
        <label style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 240px" }}><small className="fa-nota">Motivo</small><input style={inp} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: erro no valor; aditivo nº 1" /></label>
      </div>
      <div className="fa-linha">
        <span className="fa-nota">Parcelas em aberto:</span>
        <div className="fa-seg" style={{ marginLeft: 0 }}>
          <button className={modo === "dividir" ? "on" : ""} onClick={() => setModo("dividir")}>Dividir nas parcelas em aberto</button>
          <button className={modo === "unica" ? "on" : ""} onClick={() => setModo("unica")}>Parcela única</button>
        </div>
        {modo === "unica" && <><span className="fa-nota">vencimento</span><input type="date" style={{ ...inp, width: "auto" }} value={vencUnica} onChange={(e) => setVencUnica(e.target.value)} /></>}
      </div>
      <p className="fa-nota" style={{ margin: 0 }}>
        {antigas.length > 0 && <>As {antigas.length} parcela(s) de contrato anterior ({brl(antigas.reduce((t, p) => t + Number(p.valor), 0))}) não entram no valor e não mudam. </>}
        Ficam como estão: parcelas pagas, isentas, canceladas e as que vencem antes de {dt(aPartir)} ({brl(somaFixas)}).
        {" "}{modo === "dividir" ? `O restante (${brl(Math.max(0, restante))}) é dividido por igual nas ${abertas.length || "novas"} parcela(s) em aberto, mantendo as datas.` : `O restante (${brl(Math.max(0, restante))}) vira uma parcela única em ${dt(vencUnica)}.`} Você pode ajustar cada valor abaixo.
      </p>
      {restante < -0.009 && <div style={ui.erro}>O novo valor é menor do que as parcelas que ficam como estão ({brl(somaFixas)}).</div>}
      {linhas && <div style={{ overflowX: "auto" }}><table className="fa-tab">
        <thead><tr><th>Tipo</th><th>Vencimento</th><th className="dir">Antes</th><th>Depois (R$)</th><th /></tr></thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i}>
              <td>{TIPO[l.tipo] || l.tipo}{l.obs && <div className="fa-nota">{l.obs}</div>}</td>
              <td>{l.fixa ? dt(l.vencimento) : <input type="date" style={{ ...inp, width: "auto" }} value={l.vencimento} onChange={(e) => muda(i, { vencimento: e.target.value })} />}</td>
              <td className="dir">{l.antes ? <>{brl(l.antes.valor)}<div className="fa-nota">{dt(l.antes.vencimento)}</div></> : <span className="fa-nota">nova</span>}</td>
              <td>{l.fixa ? <span className="fa-num">{brl(num(l.valor))}</span> : <input style={{ ...inp, width: 120 }} inputMode="decimal" value={l.valor} onChange={(e) => muda(i, { valor: e.target.value })} />}</td>
              <td>{l.fixa ? <Etiqueta cor="var(--text-secondary)">{l.antes && FIXA.includes(l.antes.status) ? ({ paga: "paga", paga_equipe: "paga", isenta: "isenta", cancelada: "cancelada" } as Record<string, string>)[l.antes.status] : "fica igual"}</Etiqueta> : <Etiqueta cor="var(--accent-text)">muda</Etiqueta>}</td>
            </tr>))}
          {tiradas.map((p) => <tr key={p.id} style={{ opacity: 0.6 }}><td>{TIPO[p.tipo] || p.tipo}</td><td>{dt(p.vencimento)}</td><td className="dir">{brl(p.valor)}</td><td><s className="fa-num">{brl(p.valor)}</s></td><td><Etiqueta cor="var(--text-secondary)">sai</Etiqueta></td></tr>)}
        </tbody>
      </table></div>}
      {linhas && <div className="fa-nota" style={{ textAlign: "right" }}>Total das parcelas: <b style={{ color: Math.abs(totalNovo - novo) > 0.01 ? "var(--danger)" : "var(--text-primary)" }}>{brl(totalNovo)}</b> · novo valor {brl(novo)}</div>}
      {msg && <div style={ui.erro}>{msg}</div>}
      <div className="fa-linha" style={{ justifyContent: "flex-end" }}>
        <button style={ui.botaoSecundario} onClick={onVoltar} disabled={salvando}>Cancelar</button>
        <button style={ui.botao} onClick={salvar} disabled={salvando || !linhas || restante < -0.009}>{salvando ? "Salvando…" : "Confirmar alteração"}</button>
      </div>
      <p className="fa-nota" style={{ margin: 0 }}>O contrato original não é alterado: o financeiro passa a usar o novo valor e a alteração fica no histórico do membro. Nada é enviado ao membro.</p>
    </div>
  );
}

// Sugestão no membro: há aditivo que muda o valor e ainda não foi levado ao financeiro.
export function SugestaoAditivo({ vc, podeEditar, onUsar }: { vc: ValorContrato | null; podeEditar: boolean; onUsar: (a: AditivoV) => void }) {
  const s = aditivoComValor(vc);
  if (!s) return null;
  return (
    <div style={{ ...ui.aviso, margin: 0, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ flex: "1 1 320px" }}>O aditivo nº {s.a.numero} ({ST_ADITIVO[s.a.status]}) muda o valor do contrato de {brl(vc!.valor_atual)} para <b>{brl(s.l.valor)}</b>{s.l.unica ? `, pagamento único${s.l.vencimento ? ` até ${dt(s.l.vencimento)}` : ""}` : ""}.</span>
      {podeEditar && <button style={ui.botaoSecundario} onClick={() => onUsar(s.a)}>Atualizar valor pelo aditivo</button>}
    </div>
  );
}

export function HistoricoValor({ vc }: { vc: ValorContrato | null }) {
  if (!vc?.historico.length) return null;
  return (
    <div className="fa-card">
      <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 600 }}>Alterações de valor do contrato</h3>
      <table className="fa-tab"><thead><tr><th>Data</th><th className="dir">De</th><th className="dir">Para</th><th>Origem</th><th className="fa-sec">Motivo</th></tr></thead>
        <tbody>{vc.historico.map((h) => (
          <tr key={h.id}><td>{dt(h.criado_em)}{h.criado_por && <div className="fa-nota">{h.criado_por}</div>}</td><td className="dir">{h.valor_anterior == null ? "—" : brl(h.valor_anterior)}</td><td className="dir">{brl(h.valor_novo)}</td>
            <td>{h.origem === "aditivo" ? `Aditivo nº ${h.aditivo_numero ?? "?"}` : "Manual"}{h.vale_a_partir && <div className="fa-nota">vale a partir de {dt(h.vale_a_partir)}</div>}</td><td className="fa-sec fa-nota">{h.motivo}</td></tr>))}</tbody></table>
    </div>
  );
}

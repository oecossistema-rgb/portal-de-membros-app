// Cashback das indicações (Fase 2 · Etapa 9 — 29/11/2026), conforme o Regulamento Oficial do Programa de Indicação e Cashback.
// Membro: MeuCashback (saldo de adesão e de renovação, histórico) — só aparece depois de liberado.
// Equipe (Financeiro/Diretoria): AdminCashback — saldos, pagamentos da Greenn a conferir, lançar abatimento, regras.
import { useEffect, useMemo, useState } from "react";
import { useLembrar } from "./lembrar";
import { Abas, MaisAcoes } from "./Cabecalho";
import { supabase } from "./supabase";
import { ui } from "./ui";

const brl = (v: number) => (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dia = (iso?: string | null) => iso ? new Date(iso).toLocaleDateString("pt-BR") : "—";

type Meu = { liberado: boolean; adesao_gerado: number; adesao_aguardando: number; adesao_usado: number; renovacao_gerado: number; renovacao_usado: number;
  historico: { quando: string; tipo: "adesao" | "renovacao"; valor: number; indicado: string | null; indicacao_id?: string | null }[] };
// Potencial por indicação (regulamento 2026, itens 6, 7 e 8; plano individual): 10% de R$ 8.000 + 5% de 12 × R$ 1.835.
export const POTENCIAL_ADESAO = 800;
export const POTENCIAL_RENOVACAO = 1101;
export const POTENCIAL_POR_INDICACAO = POTENCIAL_ADESAO + POTENCIAL_RENOVACAO;
export { brl };
type Saldo = { id: string; nome: string; foto_url: string | null; adesao_disponivel: number; renovacao_acumulado: number; exemplo: boolean };
type Pag = { id: string; status: string; valor: number; oferta: string | null; produto: string | null; cliente: string | null; pago_em: string | null;
  membro_id: string | null; ligacao: string | null; tipo: "adesao" | "mensalidade" | "outro" | "conferir"; tipo_origem: string; exemplo: boolean };

export const REGRAS_RESUMO = [
  "Indique pelo botão “Indicar alguém” do portal (ou pelo Concierge / sócios) antes do primeiro contato da pessoa com o Ecossistema.",
  "A indicação vale por 12 meses a partir do registro. Se duas pessoas indicarem a mesma, vale a primeira registrada.",
  "Adesão: você recebe 10% da taxa de adesão paga pelo indicado, como crédito na sua próxima parcela. O que sobrar fica guardado para as seguintes.",
  "Mensalidades: você acumula 5% de cada mensalidade paga pelo indicado, para usar como desconto nas 12 parcelas da sua renovação.",
  "O crédito não vira dinheiro, não é transferível e o crédito de renovação vence se você não renovar.",
];

export function MeuCashback({ emAndamento = 0, onDados }: { emAndamento?: number; onDados?: (d: Meu) => void }) {
  const [d, setD] = useState<Meu | null>(null);
  useEffect(() => { supabase.rpc("meu_cashback").then(({ data }) => { setD((data as Meu) || null); if (data) onDados?.(data as Meu); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d || !d.liberado) return null;
  const adesao = d.adesao_gerado - d.adesao_usado;
  const renov = d.renovacao_gerado - d.renovacao_usado;
  const realizado = d.adesao_gerado + d.renovacao_gerado;
  const potencial = emAndamento * POTENCIAL_POR_INDICACAO;
  return (
    <section className="in-card">
      <h2>Seu cashback</h2>
      {/* Potencial × realizado (05/12/2026, pedido do Rodrigo): cada indicação em andamento soma o potencial; quando o indicado paga, vira realizado. */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, margin: "8px 0 12px" }}>
        <div style={{ border: "1px dashed var(--p-line2)", borderRadius: 10, padding: 14 }}>
          <div style={{ fontSize: 12.5, color: "var(--p-muted)" }}>Em potencial</div>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{brl(potencial)}</div>
          <div style={{ fontSize: 12, color: "var(--p-muted)" }}>{emAndamento} indicaç{emAndamento === 1 ? "ão" : "ões"} em andamento · {brl(POTENCIAL_POR_INDICACAO)} cada</div>
        </div>
        <div style={{ background: "var(--p-accent-bg)", borderRadius: 10, padding: 14 }}>
          <div style={{ fontSize: 12.5, color: "var(--p-accent-text)" }}>Realizado</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: "var(--p-accent-text)" }}>{brl(realizado)}</div>
          <div style={{ fontSize: 12, color: "var(--p-accent-text)" }}>de quem virou membro e pagou</div>
        </div>
      </div>
      <p className="in-sub">Do realizado: o crédito da adesão abate as próximas parcelas; o das mensalidades vale na sua renovação.</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div style={{ background: "var(--p-hover)", borderRadius: 10, padding: 14 }}>
          <div style={{ fontSize: 12.5, color: "var(--p-muted)" }}>Para abater nas próximas parcelas</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: "var(--p-accent-text)" }}>{brl(adesao)}</div>
          {d.adesao_aguardando > 0 && <div style={{ fontSize: 12, color: "var(--p-muted)" }}>+ {brl(d.adesao_aguardando)} quando a adesão do indicado estiver quitada</div>}
        </div>
        <div style={{ background: "var(--p-hover)", borderRadius: 10, padding: 14 }}>
          <div style={{ fontSize: 12.5, color: "var(--p-muted)" }}>Para a sua renovação</div>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{brl(renov)}</div>
          {renov > 0 && <div style={{ fontSize: 12, color: "var(--p-muted)" }}>≈ {brl(renov / 12)} de desconto por parcela no próximo ciclo</div>}
        </div>
      </div>
      {d.historico.length > 0 && <div style={{ marginTop: 12 }}>
        {d.historico.slice(0, 8).map((h, i) => <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, padding: "6px 0", borderTop: "1px solid var(--p-line)" }}>
          <span>{dia(h.quando)} · {h.tipo === "adesao" ? "Adesão" : "Mensalidade"}{h.indicado ? ` de ${h.indicado}` : ""}</span><b>{brl(h.valor)}</b>
        </div>)}
      </div>}
    </section>
  );
}

const TIPO: Record<Pag["tipo"], string> = { adesao: "Adesão", mensalidade: "Mensalidade", outro: "Outro produto", conferir: "A conferir" };

export function AdminCashback() {
  const [aba, setAba] = useLembrar<"saldos" | "pagamentos" | "regras">("cashback-aba", "saldos");
  const [saldos, setSaldos] = useState<Saldo[]>([]);
  const [pags, setPags] = useState<Pag[]>([]);
  const [membros, setMembros] = useState<{ id: string; nome: string }[]>([]);
  const [cfg, setCfg] = useState<Record<string, number | boolean> | null>(null);
  const [filtro, setFiltro] = useState<"conferir" | "sem_membro" | "todos">("conferir");
  const [abater, setAbater] = useState<{ s: Saldo; tipo: "adesao" | "renovacao"; valor: string; ref: string } | null>(null);
  const [msg, setMsg] = useState(""); const [ok, setOk] = useState("");
  const [confirma, setConfirma] = useState(false);

  async function carregar() {
    const [s, p, m, c] = await Promise.all([
      supabase.rpc("cashback_saldos"),
      supabase.from("pagamentos_greenn").select("id,status,valor,oferta,produto,cliente,pago_em,membro_id,ligacao,tipo,tipo_origem,exemplo").order("pago_em", { ascending: false, nullsFirst: false }).limit(500),
      supabase.from("membros").select("id,nome").eq("ativo", true).order("nome"),
      supabase.from("portal_config").select("valor").eq("chave", "cashback").maybeSingle(),
    ]);
    setSaldos((s.data as Saldo[]) || []); setPags((p.data as Pag[]) || []); setMembros((m.data as { id: string; nome: string }[]) || []);
    try { setCfg(JSON.parse(String((c.data as { valor: string } | null)?.valor || "{}"))); } catch { setCfg({}); }
  }
  useEffect(() => { carregar(); }, []);
  const nome = useMemo(() => Object.fromEntries(membros.map((m) => [m.id, m.nome])), [membros]);
  const pagos = pags.filter((p) => p.status === "paid");
  const vis = pagos.filter((p) => filtro === "todos" || (filtro === "conferir" ? p.tipo === "conferir" : !p.membro_id));

  async function mudarTipo(p: Pag, tipo: Pag["tipo"]) {
    await supabase.from("pagamentos_greenn").update({ tipo, tipo_origem: "manual" }).eq("id", p.id);
    carregar();
  }
  async function ligar(p: Pag, membro: string) {
    await supabase.rpc("ligar_pagamento", { p_id: p.id, p_membro: membro || null });
    carregar();
  }
  async function lancar() {
    if (!abater) return;
    setMsg("");
    const valor = Number(abater.valor.replace(/\./g, "").replace(",", "."));
    const { data } = await supabase.rpc("lancar_abatimento", { p_membro: abater.s.id, p_tipo: abater.tipo, p_valor: valor, p_referencia: abater.ref });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) { setMsg(r?.erro || "Não foi possível lançar."); return; }
    setAbater(null); setOk("Abatimento lançado e registrado."); carregar();
  }
  async function liberar() {
    const novo = { ...(cfg || {}), liberado: true };
    const { error } = await supabase.from("portal_config").update({ valor: JSON.stringify(novo), atualizado_em: new Date().toISOString() }).eq("chave", "cashback");
    if (!error) setCfg(novo);
    setConfirma(false);
  }

  return (
    <div className="in" style={{ marginTop: 18 }}>
      <section className="in-card">
        <div style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <div>
            <h2>Cashback</h2>
            <p className="in-sub" style={{ margin: 0 }}>
              Pagamentos chegam sozinhos da Greenn. O portal liga cada um ao membro e gera o crédito de quem indicou: 10% da adesão e 5% de cada mensalidade.
              {cfg?.liberado ? " O saldo já aparece para os membros." : " O saldo ainda não aparece para os membros."}
            </p>
          </div>
          {!cfg?.liberado && (confirma
            ? <span style={{ display: "flex", gap: 8 }}><button style={ui.botao} onClick={liberar}>Confirmar: mostrar saldo aos membros</button><button style={ui.botaoSecundario} onClick={() => setConfirma(false)}>Cancelar</button></span>
            : <button style={ui.botaoSecundario} onClick={() => setConfirma(true)}>Mostrar saldo aos membros</button>)}
        </div>
        <div style={{ marginTop: 14 }}><Abas itens={[["saldos", "Saldos", saldos.length], ["pagamentos", "Pagamentos da Greenn", pagos.length], ["regras", "Regras"]] as const} ativa={aba} onTrocar={setAba} /></div>
      </section>
      {ok && <div style={{ ...ui.ok, marginTop: 10 }}>{ok}</div>}

      {aba === "saldos" && <section className="in-lista" style={{ marginTop: 12 }}>
        {saldos.length === 0 && <div className="in-vazio">Ainda não há crédito. Ele nasce quando um indicado pelo portal paga a adesão ou uma mensalidade.</div>}
        {saldos.map((s) => <div key={s.id} className="in-item" style={{ flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 220px" }}><strong>{s.nome}</strong>{s.exemplo && <span className="in-ex">Exemplo</span>}</div>
          <div style={{ fontSize: 13.5, minWidth: 180 }}>Abater nas parcelas: <b>{brl(s.adesao_disponivel)}</b><br />Para a renovação: <b>{brl(s.renovacao_acumulado)}</b></div>
          {!s.exemplo && <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button style={ui.botaoLinha} disabled={s.adesao_disponivel <= 0} onClick={() => setAbater({ s, tipo: "adesao", valor: String(s.adesao_disponivel).replace(".", ","), ref: "" })}>Lançar na parcela</button>
            <MaisAcoes pequeno itens={[{ t: "Lançar na renovação", desligado: s.renovacao_acumulado <= 0, f: () => setAbater({ s, tipo: "renovacao", valor: String(s.renovacao_acumulado).replace(".", ","), ref: "Renovação " }) }]} />
          </span>}
        </div>)}
      </section>}

      {aba === "pagamentos" && <div style={{ marginTop: 12 }}>
        <p className="in-sub">O tipo é definido sozinho pelo nome da oferta e pelo valor. Mude quando estiver errado; o crédito é refeito na hora. Só pagamentos de quem veio por indicação geram crédito.</p>
        <div className="in-chips" style={{ marginTop: 0 }}>
          <button className={`in-chip${filtro === "conferir" ? " on" : ""}`} onClick={() => setFiltro("conferir")}>A conferir ({pagos.filter((p) => p.tipo === "conferir").length})</button>
          <button className={`in-chip${filtro === "sem_membro" ? " on" : ""}`} onClick={() => setFiltro("sem_membro")}>Sem membro ligado ({pagos.filter((p) => !p.membro_id).length})</button>
          <button className={`in-chip${filtro === "todos" ? " on" : ""}`} onClick={() => setFiltro("todos")}>Todos ({pagos.length})</button>
        </div>
        <section className="in-lista">
        {vis.map((p) => <div key={p.id} className="in-item" style={{ flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ flex: "1 1 260px", minWidth: 0 }}>
            <strong>{brl(p.valor)}</strong> · <span style={{ fontSize: 13.5 }}>{p.cliente || "—"}</span>{p.exemplo && <span className="in-ex">Exemplo</span>}
            <div style={{ fontSize: 12.5, color: "var(--p-muted)" }}>{dia(p.pago_em)} · {p.oferta || p.produto || "sem oferta"}{p.membro_id ? ` · ligado a ${nome[p.membro_id] || "membro"} (${p.ligacao})` : ""}</div>
          </div>
          {!p.exemplo && <>
            <select style={{ ...ui.input, width: "auto", minHeight: "var(--control-sm)", height: "var(--control-sm)", padding: "0 10px", fontSize: 13 }} value={p.tipo} onChange={(e) => mudarTipo(p, e.target.value as Pag["tipo"])}>
              {(Object.keys(TIPO) as Pag["tipo"][]).map((t) => <option key={t} value={t}>{TIPO[t]}</option>)}
            </select>
            <select style={{ ...ui.input, width: 200, minHeight: "var(--control-sm)", height: "var(--control-sm)", padding: "0 10px", fontSize: 13 }} value={p.membro_id || ""} onChange={(e) => ligar(p, e.target.value)}>
              <option value="">Ligar a um membro…</option>{membros.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
          </>}
        </div>)}
        {!vis.length && <div className="in-vazio">Nada neste filtro.</div>}
        </section>
      </div>}

      {aba === "regras" && <section className="in-card" style={{ marginTop: 12 }}>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14.5, lineHeight: 1.6 }}>{REGRAS_RESUMO.map((r) => <li key={r}>{r}</li>)}</ul>
        <p className="in-sub" style={{ marginTop: 12 }}>Valores usados hoje: adesão {brl(Number(cfg?.adesao_individual || 8000))}, mensalidade {brl(Number(cfg?.mensalidade_individual || 1835))} (sócios {brl(Number(cfg?.mensalidade_socios || 3000))}), {String(cfg?.pct_adesao ?? 10)}% sobre a adesão e {String(cfg?.pct_mensalidade ?? 5)}% sobre as mensalidades, validade de {String(cfg?.validade_meses ?? 12)} meses.</p>
      </section>}

      {abater && <div className="in-modal" onClick={() => setAbater(null)}>
        <div className="in-form" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
          <h2 style={{ margin: 0, fontSize: 21 }}>Lançar abatimento</h2>
          <p className="in-sub" style={{ marginTop: 6 }}>{abater.s.nome} · {abater.tipo === "adesao" ? "crédito de adesão (próxima parcela)" : "crédito de renovação (12 parcelas do próximo ciclo)"}. Use depois de gerar o boleto com o desconto.</p>
          <label>Valor (R$)</label>
          <input style={ui.input} inputMode="decimal" value={abater.valor} onChange={(e) => setAbater({ ...abater, valor: e.target.value })} />
          <label>Referência</label>
          <input style={ui.input} value={abater.ref} placeholder="Ex.: Parcela de dezembro/2026" onChange={(e) => setAbater({ ...abater, ref: e.target.value })} />
          {msg && <div style={{ ...ui.erro, marginTop: 12 }}>{msg}</div>}
          <div className="in-acoes" style={{ justifyContent: "flex-end", marginTop: 16 }}>
            <button style={ui.botaoSecundario} onClick={() => setAbater(null)}>Cancelar</button>
            <button style={ui.botao} onClick={lancar}>Lançar</button>
          </div>
        </div>
      </div>}
    </div>
  );
}

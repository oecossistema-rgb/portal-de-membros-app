// Financeiro · Visão do ano (18/12/2026). Só lê o que o portal já tem a partir dos contratos:
// 1) contratos fechados no ano (valor do contrato lido do PDF, ou o valor alterado no financeiro);
// 2) faturamento = pagamentos que entraram no ano nos acompanhamentos ligados a contrato;
// 3) previsto = parcelas do sistema que vencem no ano (sem isentas e canceladas; sem acompanhamentos encerrados).
import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { Etiqueta, MaisAcoes } from "./Cabecalho";
import { confirmar } from "./confirmar";
import { JanelaAnular, carregarAnulacoes, desfazerAnulacao, textoMotivo, type Anulacao } from "./Anular";
import { conciliar } from "./conciliacao";

type PlanoK = { valor_total?: number; valor_adesao?: number; valor_mensalidade?: number; numero_mensalidades?: number; sem_leitura?: boolean;
  condicao_especial?: { existe?: boolean; valor_adesao?: number; valor_avista?: number; valor_mensalidade?: number; numero_mensalidades?: number } | null } | null;
type Contrato = { id: string; membro_id: string; status: string; origem: string | null; renovacao_de: string | null; assinado_em: string | null; vigencia_inicio: string | null; vigencia_fim: string | null; criado_em: string; plano_pagamento: PlanoK };
type Parcela = { id: string; vencimento: string; valor: number; alocado: number; status: string; extra?: boolean };
type Pag = { data: string; valor: number; ref: string; manual: boolean; liquido?: number | null };
type Cob = { id: string; membro_id: string; contrato_id: string | null; encerrada_em: string | null; contrato: unknown; parcelas: Parcela[]; pagamentos: Pag[] };

const brl = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const diaBA = (iso: string) => iso.length === 10 ? iso : new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Bahia" });
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const n = (v: unknown) => Number(v) || 0;
const FORA = ["isenta", "cancelada"];
const QUITADA = ["paga", "paga_equipe", "isenta", "cancelada"];

// Valor do contrato com a mesma regra do financeiro (private.cobranca_valor_combinado): o valor alterado no financeiro;
// senão, a condição especial do contrato (quando existe); senão, o total lido do contrato.
// Para o contrato que o acompanhamento segue, usa direto o valor atual do financeiro (financeiro_valor_contrato).
function valorContrato(k: Contrato, alterado?: number) {
  if (alterado != null) return alterado;
  const p = k.plano_pagamento;
  if (!p || p.sem_leitura) return 0;
  const ce = p.condicao_especial;
  const especial = ce?.existe ? n(ce.valor_adesao) + n(ce.valor_mensalidade) * n(ce.numero_mensalidades) : 0;
  return especial || n(p.valor_total) || Math.max(n(p.valor_adesao) + n(p.valor_mensalidade) * n(p.numero_mensalidades), n(ce?.valor_adesao) + n(ce?.valor_avista));
}

const CSS = `
.fy-ano{display:flex;align-items:center;gap:8px;margin:0 0 16px;flex-wrap:wrap}
.fy-ano b{font-size:16px;font-weight:600;min-width:70px;text-align:center}
.fy-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-bottom:16px}
@media (max-width:820px){.fy-kpis{grid-template-columns:1fr}}
.fy-kpi{background:var(--surface-card);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--card-pad, 20px)}
.fy-kpi small{display:block;font-size:12px;line-height:16px;font-weight:500;color:var(--text-secondary);margin-bottom:8px}
.fy-kpi b{font-size:26px;line-height:32px;font-weight:600;font-variant-numeric:tabular-nums}
.fy-kpi span{display:block;font-size:12px;color:var(--text-secondary);margin-top:4px}
.fy-nota{font-size:13px;color:var(--text-secondary);line-height:20px;margin:0}
.fy-lista{background:var(--surface-card);border:1px solid var(--border);border-radius:var(--radius-md);margin-bottom:16px;overflow-x:auto}
.fy-lista h3{margin:0;padding:14px 20px 4px;font-size:15px;font-weight:600}
.fy-tab{width:100%;border-collapse:collapse;font-size:14px;color:var(--text-primary)}
.fy-tab th{text-align:left;font-weight:500;font-size:12px;color:var(--text-secondary);padding:10px 20px;border-bottom:1px solid var(--border);white-space:nowrap}
.fy-tab td{padding:10px 20px;border-top:1px solid var(--border);vertical-align:middle}
.fy-tab tbody tr:first-child td{border-top:0}
.fy-tab .dir{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.fy-tab tfoot td{font-weight:600;border-top:1px solid var(--border-strong, var(--border))}
@media (max-width:767px){.fy-tab .fy-sec{display:none}}
`;

export default function FinAno() {
  const hoje = diaBA(new Date().toISOString());
  const [ano, setAno] = useState(Number(hoje.slice(0, 4)));
  const [d, setD] = useState<{ cobs: Cob[]; contratos: Contrato[]; alterado: Record<string, number>; nomes: Record<string, { nome: string; empresa: string | null }>; anul: Anulacao[] } | null>(null);
  const [erro, setErro] = useState("");
  const [podeEditar, setPodeEditar] = useState(false);
  const [anulando, setAnulando] = useState<Contrato | null>(null);
  const [aviso, setAviso] = useState("");
  const [versao, setVersao] = useState(0);
  useEffect(() => { supabase.rpc("financeiro_pode_editar").then(({ data }) => setPodeEditar(data === true)); }, []);

  useEffect(() => {
    (async () => {
      const [a, k, v] = await Promise.all([
        supabase.rpc("financeiro_acompanhamento", { p_mes: hoje.slice(0, 8) + "01" }),
        supabase.from("contratos").select("id,membro_id,status,origem,renovacao_de,assinado_em,vigencia_inicio,vigencia_fim,criado_em,plano_pagamento,autentique_teste").neq("status", "cancelado"),
        supabase.from("contrato_valor_alteracoes").select("contrato_id,valor_novo,criado_em").order("criado_em", { ascending: true }),
      ]);
      if (a.error || k.error) return setErro("Não foi possível carregar a visão do ano.");
      const contratos = ((k.data as (Contrato & { autentique_teste: boolean | null })[]) || []).filter((x) => x.autentique_teste !== true);
      const alterado: Record<string, number> = {};
      for (const x of (v.data as { contrato_id: string | null; valor_novo: number }[]) || []) if (x.contrato_id) alterado[x.contrato_id] = n(x.valor_novo);
      // Valor atual no financeiro de cada acompanhamento, ligado ao contrato que ele segue (mesma escolha do banco).
      const ad = a.data as { cobrancas: Cob[]; hoje: string; dias_inadimplente: number };
      // 19/12/2026: mesma conciliação pela parcela do mês do painel do membro (conciliacao.ts).
      const cobs = ((ad.cobrancas) || []).map((c) => conciliar(c as unknown as Parameters<typeof conciliar>[0], ad.hoje, ad.dias_inadimplente) as unknown as Cob);
      const ordem = (x: Contrato, c: Cob) => [x.id === c.contrato_id ? 0 : 1, x.status === "assinado" ? 0 : 1, -(Date.parse(x.vigencia_inicio || "1900-01-01"))];
      await Promise.all(cobs.map(async (c) => {
        const cands = contratos.filter((x) => x.membro_id === c.membro_id && !x.plano_pagamento?.sem_leitura)
          .sort((x, y) => { const a1 = ordem(x, c), b1 = ordem(y, c); return a1[0] - b1[0] || a1[1] - b1[1] || a1[2] - b1[2]; });
        if (!cands.length) return;
        const { data: vc } = await supabase.rpc("financeiro_valor_contrato", { p_cobranca: c.id });
        const v = (vc as { valor_atual?: number | null } | null)?.valor_atual;
        if (v != null) alterado[cands[0].id] = n(v);
      }));
      const ids = [...new Set(contratos.map((x) => x.membro_id))];
      const { data: ms } = ids.length ? await supabase.from("membros").select("id,nome,empresa").in("id", ids) : { data: [] };
      const nomes = Object.fromEntries(((ms as { id: string; nome: string; empresa: string | null }[]) || []).map((x) => [x.id, { nome: x.nome, empresa: x.empresa }]));
      const { lista: anul } = await carregarAnulacoes();
      setD({ cobs, contratos, alterado, nomes, anul });
    })();
  }, [versao]); // eslint-disable-line react-hooks/exhaustive-deps

  const r = useMemo(() => {
    if (!d) return null;
    const y = String(ano);
    const mes = (iso: string) => Number(iso.slice(5, 7)) - 1;
    const meses = MESES.map(() => ({ fechado: 0, recebido: 0, previsto: 0, isento: 0 }));
    // Anulados no financeiro (duplicado, não faz sentido, membro desistiu): saem de tudo.
    const kAnulado = new Set(d.anul.filter((a) => a.tipo === "contrato").map((a) => a.contrato_id));
    const cAnulado = new Set(d.anul.filter((a) => a.tipo === "acompanhamento").map((a) => a.cobranca_id));
    const contratos = d.contratos.filter((k) => !kAnulado.has(k.id));
    // 1) Contratos fechados no ano: conta pelo início da vigência escrito no contrato (cláusula de vigência), não pela assinatura
    // Contrato trocado por uma renovação assinada antes do fim da vigência: vale só a renovação (é o que o financeiro segue).
    const substituto = (k: Contrato) => contratos.find((r) => r.renovacao_de === k.id && r.status === "assinado" && r.vigencia_inicio && k.vigencia_fim && r.vigencia_inicio < k.vigencia_fim);
    const substituidos = contratos.filter((k) => k.status === "assinado" && k.vigencia_inicio?.startsWith(y) && substituto(k))
      .map((k) => ({ k, por: substituto(k) as Contrato }));
    const fechados = contratos.filter((k) => k.status === "assinado" && k.vigencia_inicio?.startsWith(y) && !substituto(k))
      .map((k) => ({ k, data: k.vigencia_inicio as string, valor: valorContrato(k, d.alterado[k.id]) }))
      .sort((a, b) => a.data.localeCompare(b.data));
    fechados.forEach((f) => { meses[mes(f.data)].fechado += f.valor; });
    const pendentes = contratos.filter((k) => ["enviado", "revisao"].includes(k.status) && k.vigencia_inicio?.startsWith(y));
    const semVigencia = contratos.filter((k) => k.status === "assinado" && !k.vigencia_inicio).length;
    // Acompanhamentos que vêm de contrato (o membro tem contrato no portal)
    const comContrato = d.cobs.filter((c) => (c.contrato_id || c.contrato) && !cAnulado.has(c.id));
    // 2) Faturamento: o que entrou no ano (Greenn + lançados à mão: Pix, transferência, dinheiro...), sem vendas avulsas (extras)
    let recebido = 0, liquido = 0, pags = 0;
    for (const c of comContrato) for (const p of c.pagamentos) {
      if (p.ref.startsWith("extra:") || !p.data.startsWith(y)) continue;
      recebido += n(p.valor); liquido += p.liquido != null ? n(p.liquido) : p.manual ? n(p.valor) : 0; pags++; // líquido: mesma regra do "Recebido no mês"
      meses[mes(p.data)].recebido += n(p.valor);
    }
    // Revisão geral (19/12/2026): o que entrou no ano fora dos contratos (patrocínios, vendas avulsas, membro sem contrato no portal).
    // Faturamento dos contratos + fora dos contratos = soma do "Recebido no mês" de cada mês no financeiro.
    let foraContrato = 0;
    for (const c of d.cobs) {
      if (cAnulado.has(c.id)) continue;
      const temK = !!(c.contrato_id || c.contrato);
      for (const p of c.pagamentos) if (p.data.startsWith(y) && (p.ref.startsWith("extra:") || !temK)) foraContrato += n(p.valor);
    }
    // 3) Previsto pelas parcelas que vencem no ano
    // 4) Isento (19/12/2026): parcelas que vencem no ano e foram marcadas como isentas (ex.: depois de um cancelamento). Não são cobradas.
    let previsto = 0, aberto = 0, nPar = 0, isento = 0, nIsento = 0;
    for (const c of comContrato) {
      if (c.encerrada_em) continue;
      for (const p of c.parcelas) {
        if (!p.extra && p.vencimento.startsWith(y) && p.status === "isenta") { isento += n(p.valor); nIsento++; meses[mes(p.vencimento)].isento += n(p.valor); }
        if (p.extra || !p.vencimento.startsWith(y) || FORA.includes(p.status)) continue;
        previsto += n(p.valor); nPar++;
        if (!QUITADA.includes(p.status)) aberto += Math.max(0, n(p.valor) - n(p.alocado));
        meses[mes(p.vencimento)].previsto += n(p.valor);
      }
    }
    const anulados = d.anul.map((a) => ({ a, k: d.contratos.find((k) => k.id === a.contrato_id) }))
      .filter((x) => x.a.tipo === "contrato" ? (x.k?.vigencia_inicio || x.a.criado_em).startsWith(y) : true);
    return { anulados, fechados, total: fechados.reduce((t, f) => t + f.valor, 0), renov: fechados.filter((f) => f.k.origem === "renovacao" || f.k.renovacao_de).length,
      pendentes, pendTotal: pendentes.reduce((t, k) => t + valorContrato(k, d.alterado[k.id]), 0),
      semVigencia, substituidos, recebido, liquido, pags, foraContrato, previsto, aberto, nPar, meses, isento, nIsento };
  }, [d, ano]);

  if (erro) return <div style={ui.erro}>{erro}</div>;
  if (!d || !r) return <div style={ui.aviso}>Carregando…</div>;
  const anoAtual = Number(hoje.slice(0, 4));
  const passou = ano < anoAtual, futuro = ano > anoAtual;
  // Parcelas do financeiro do mesmo membro que vencem na vigência do contrato (oferecidas para cancelar junto).
  const parcelasDo = (k: Contrato) => d.cobs.filter((c) => c.membro_id === k.membro_id && !c.encerrada_em)
    .flatMap((c) => c.parcelas.filter((p) => !p.extra && (!k.vigencia_inicio || p.vencimento >= k.vigencia_inicio) && (!k.vigencia_fim || p.vencimento < k.vigencia_fim)))
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const acoes = (k: Contrato) => podeEditar ? <MaisAcoes pequeno itens={[{ t: "Anular contrato", perigo: true, f: () => { setAviso(""); setAnulando(k); } }]} /> : null;
  async function desfazer(a: Anulacao) {
    const nome = d?.nomes[a.membro_id || ""]?.nome || "este membro";
    if (!(await confirmar(`Desfazer a anulação de ${nome}?\n\nVolta a contar nos totais${a.tipo === "contrato" && (a.estado_antes?.ajustes?.length || 0) > 0 ? " e as parcelas canceladas junto voltam a valer" : ""}.`, { ok: "Desfazer anulação" }))) return;
    const e = await desfazerAnulacao(a.id);
    if (e) return setAviso(e);
    setVersao((v) => v + 1);
  }

  return (
    <div>
      <style>{CSS}</style>
      <div className="fy-ano">
        <button style={ui.botaoLinha} onClick={() => setAno(ano - 1)} aria-label="Ano anterior">‹</button>
        <b>{ano}</b>
        <button style={ui.botaoLinha} onClick={() => setAno(ano + 1)} aria-label="Próximo ano">›</button>
        {ano !== anoAtual && <button style={ui.botaoGhost} onClick={() => setAno(anoAtual)}>Ano atual</button>}
      </div>
      <div className="fy-kpis">
        <div className="fy-kpi"><small>Contratos fechados em {ano}</small><b>{brl(r.total)}</b>
          <span>{r.fechados.length} contrato(s) assinado(s){r.renov ? `, ${r.renov} renovação(ões)` : ""}</span>
          <span>pela vigência escrita no contrato</span>
          {r.pendentes.length > 0 && <span>mais {r.pendentes.length} aguardando assinatura: {brl(r.pendTotal)}</span>}
          {r.substituidos.map((x) => <span key={x.k.id}>{d.nomes[x.k.membro_id]?.nome?.split(" ")[0]}: contrato de {dt(x.k.vigencia_inicio)} trocado pela renovação de {dt(x.por.vigencia_inicio)}, conta só a renovação</span>)}
          {r.semVigencia > 0 && <span>{r.semVigencia} assinado(s) sem vigência no contrato não entram</span>}</div>
        <div className="fy-kpi"><small>Faturamento {futuro ? "recebido até agora" : passou ? "recebido" : "recebido até hoje"} em {ano}</small><b style={{ color: "var(--chart-success, var(--success))" }}>{brl(r.recebido)}</b>
          <span>{r.pags} pagamento(s) · líquido {brl(r.liquido)} (descontadas as taxas)</span>{r.foraContrato > 0.009 && <span>fora dos contratos (patrocínios, avulsos): mais {brl(r.foraContrato)}</span>}</div>
        <div className="fy-kpi"><small>Recebimento previsto em {ano}</small><b>{brl(r.previsto)}</b>
          <span>{r.nPar} parcela(s) que vencem no ano</span><span>ainda a receber: {brl(r.aberto)}</span>{r.nIsento > 0 && <span>isento: {brl(r.isento)} em {r.nIsento} parcela(s), fora do previsto</span>}</div>
      </div>
      <section className="fy-lista">
        <h3>Mês a mês em {ano}</h3>
        <table className="fy-tab">
          <thead><tr><th>Mês</th><th className="dir">Contratos fechados</th><th className="dir">Faturamento</th><th className="dir">Previsto nas parcelas</th>{r.nIsento > 0 && <th className="dir">Isento</th>}</tr></thead>
          <tbody>{r.meses.map((m, i) => (
            <tr key={i}><td>{MESES[i]}</td><td className="dir">{m.fechado ? brl(m.fechado) : "—"}</td><td className="dir">{m.recebido ? brl(m.recebido) : "—"}</td><td className="dir">{m.previsto ? brl(m.previsto) : "—"}</td>{r.nIsento > 0 && <td className="dir">{m.isento ? brl(m.isento) : "—"}</td>}</tr>))}</tbody>
          <tfoot><tr><td>Total</td><td className="dir">{brl(r.total)}</td><td className="dir">{brl(r.recebido)}</td><td className="dir">{brl(r.previsto)}</td>{r.nIsento > 0 && <td className="dir">{brl(r.isento)}</td>}</tr></tfoot>
        </table>
      </section>
      <section className="fy-lista">
        <h3>Contratos fechados em {ano}</h3>
        {!r.fechados.length ? <p className="fy-nota" style={{ padding: "8px 20px 16px" }}>Nenhum contrato assinado neste ano ainda.</p> : (
          <table className="fy-tab">
            <thead><tr><th>Membro</th><th>Vigência</th><th className="fy-sec">Tipo</th><th className="dir">Valor</th><th aria-label="Ações"></th></tr></thead>
            <tbody>{r.fechados.map((f) => (
              <tr key={f.k.id}><td><b>{d.nomes[f.k.membro_id]?.nome || "—"}</b>{d.nomes[f.k.membro_id]?.empresa && <div className="fy-nota">{d.nomes[f.k.membro_id]?.empresa}</div>}</td>
                <td>{dt(f.k.vigencia_inicio)} a {dt(f.k.vigencia_fim)}</td>
                <td className="fy-sec">{f.k.origem === "renovacao" || f.k.renovacao_de ? <Etiqueta cor="var(--accent-text)">Renovação</Etiqueta> : "Novo"}{d.alterado[f.k.id] != null && <div className="fy-nota">valor do financeiro</div>}</td>
                <td className="dir">{f.valor ? brl(f.valor) : "sem valor lido"}</td><td className="dir">{acoes(f.k)}</td></tr>))}</tbody>
          </table>)}
      </section>
      {r.pendentes.length > 0 && <section className="fy-lista">
        <h3>Aguardando assinatura em {ano}</h3>
        <table className="fy-tab">
          <thead><tr><th>Membro</th><th>Vigência</th><th className="fy-sec">Situação</th><th className="dir">Valor</th><th aria-label="Ações"></th></tr></thead>
          <tbody>{r.pendentes.map((k) => (
            <tr key={k.id}><td><b>{d.nomes[k.membro_id]?.nome || "—"}</b>{d.nomes[k.membro_id]?.empresa && <div className="fy-nota">{d.nomes[k.membro_id]?.empresa}</div>}</td>
              <td>{dt(k.vigencia_inicio)} a {dt(k.vigencia_fim)}</td>
              <td className="fy-sec">{k.status === "revisao" ? "Em revisão" : "Enviado, sem assinatura"}{k.origem === "renovacao" || k.renovacao_de ? " · renovação" : ""}</td>
              <td className="dir">{valorContrato(k, d.alterado[k.id]) ? brl(valorContrato(k, d.alterado[k.id])) : "sem valor lido"}</td><td className="dir">{acoes(k)}</td></tr>))}</tbody>
        </table>
      </section>}
      {r.anulados.length > 0 && <section className="fy-lista">
        <h3>Anulados</h3>
        <table className="fy-tab">
          <thead><tr><th>Membro</th><th>O que</th><th className="fy-sec">Motivo</th><th aria-label="Ações"></th></tr></thead>
          <tbody>{r.anulados.map(({ a, k }) => (
            <tr key={a.id}><td><b>{d.nomes[a.membro_id || ""]?.nome || "—"}</b></td>
              <td>{a.tipo === "contrato" ? `Contrato ${k ? `${dt(k.vigencia_inicio)} a ${dt(k.vigencia_fim)}` : ""}` : "Acompanhamento inteiro"}<div className="fy-nota">anulado em {dt(a.criado_em)}</div></td>
              <td className="fy-sec">{textoMotivo(a)}</td>
              <td className="dir">{podeEditar && <button style={ui.botaoLinha} onClick={() => desfazer(a)}>Desfazer</button>}</td></tr>))}</tbody>
        </table>
      </section>}
      {aviso && <div style={{ ...ui.erro, marginBottom: 16 }}>{aviso}</div>}
      {anulando && <JanelaAnular tipo="contrato" id={anulando.id} parcelas={parcelasDo(anulando)}
        titulo={`Anular o contrato de ${d.nomes[anulando.membro_id]?.nome || "este membro"}?`}
        texto={`Contrato com vigência de ${dt(anulando.vigencia_inicio)} a ${dt(anulando.vigencia_fim)}. Use para contrato duplicado, que não faz sentido ou de membro que desistiu. Ele sai da Visão do ano. O contrato continua guardado em Gestão de membros.`}
        onFechar={() => setAnulando(null)} onFeito={() => { setAnulando(null); setVersao((v) => v + 1); }} />}
      <p className="fy-nota">Tudo sai dos contratos do portal. Contratos fechados: contratos assinados cuja vigência escrita no contrato começa no ano, com o mesmo valor que aparece no financeiro de cada membro (inclui alterações feitas no financeiro e acordos especiais do contrato). Faturamento: pagamentos que entraram no ano, da Greenn e os marcados pela equipe, só de membros com contrato. Previsto: parcelas que vencem no ano nos acompanhamentos ativos, sem as isentas e canceladas. Membros com contrato e sem acompanhamento no financeiro não entram no faturamento nem no previsto. Anulados não contam em nada.</p>
    </div>
  );
}

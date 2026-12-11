// Financeiro do portal (08/12/2026), etapa básica: cobranças por contrato (assinatura recorrente da Greenn),
// ofertas de assinatura e regras. Envio automático ao membro nasce desligado.
import { useEffect, useState } from "react";
import { useLembrar } from "./lembrar";
import { Abas, Etiqueta } from "./Cabecalho";
import { MensagensFinanceiro, useResumoMensagens } from "./FinanceiroMensagens";
import { supabase } from "./supabase";
import { ui } from "./ui";

const brl = (v: number | null) => v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dia = (iso?: string | null) => iso ? new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString("pt-BR") : "—";

type Status = "aguardando_envio" | "aguardando_pagamento" | "em_dia" | "a_vencer" | "vencido" | "inadimplente" | "conferir" | "encerrada";
type Cobranca = { id: string; membro_id: string; contrato_id: string | null; tipo: string; origem: string; status: Status; proximo_vencimento: string | null;
  ultimo_pagamento_em: string | null; ultimo_valor: number | null; dias_atraso: number; link_enviado_em: string | null; nome?: string; empresa?: string | null;
  recebido: number | null; devido: number | null;
  plano: { valor_adesao?: number; valor_mensalidade?: number; numero_mensalidades?: number; forma_pagamento?: string; observacao?: string } | null };
type Oferta = { id: string; nome: string; tipo: "adesao_mensalidade" | "mensalidade"; valor_mensal: number | null; link_greenn: string; ativo: boolean };
type Regras = { envio_automatico: boolean; dias_inadimplente: number; lembrete_dias_antes: number };

export const SITUACAO: Record<Status, { nome: string; cor: string; ajuda: string }> = {
  em_dia: { nome: "Em dia", cor: "var(--p-accent-text)", ajuda: "Pagou o mês e o próximo vencimento ainda está longe." },
  a_vencer: { nome: "A vencer", cor: "var(--warning)", ajuda: "Vence nos próximos dias." },
  vencido: { nome: "Vencido", cor: "var(--danger)", ajuda: "Passou do vencimento e ainda não chegou o pagamento." },
  inadimplente: { nome: "Inadimplente", cor: "var(--p-danger)", ajuda: "Atraso igual ou maior que o limite das regras." },
  aguardando_envio: { nome: "Aguardando link", cor: "var(--p-muted)", ajuda: "Contrato assinado; o link da assinatura ainda não foi enviado." },
  aguardando_pagamento: { nome: "1º pagamento pendente", cor: "var(--p-muted)", ajuda: "Link enviado; o primeiro pagamento ainda não chegou." },
  conferir: { nome: "Conferir", cor: "var(--accent-text)", ajuda: "Contrato antigo: o plano foi lido do contrato e comparado com o que a Greenn recebeu, mas parte dos pagamentos vai por PIX ou boleto direto ao banco, fora da Greenn. Não é atraso confirmado." },
  encerrada: { nome: "Encerrada", cor: "var(--p-faint)", ajuda: "Contrato fora da vigência." },
};
const ORDEM: Status[] = ["inadimplente", "vencido", "a_vencer", "conferir", "aguardando_envio", "aguardando_pagamento", "em_dia", "encerrada"];

const CSS = `
.fi-kpis{display:grid;grid-template-columns:repeat(var(--mc-cols),minmax(0,1fr));gap:var(--space-4);margin-bottom:var(--space-4)}
.fi-kpi{background:var(--surface-card);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--card-pad);cursor:pointer;text-align:left;font-family:inherit;color:var(--text-primary);transition:border-color .15s}
.fi-kpi:hover{border-color:var(--border-strong);filter:none}
.fi-kpi.on{border-color:var(--accent)}
.fi-kpi small{display:block;font-size:12px;line-height:16px;font-weight:500;color:var(--text-secondary);margin-bottom:8px}
.fi-kpi b{font-size:32px;line-height:36px;font-weight:600;font-variant-numeric:tabular-nums}
/* Tabelas no padrão DataList: um card, cabeçalho 12px/500, linhas de 56px com divisória e hover. */
.fi-lista{background:var(--surface-card);border:1px solid var(--border);border-radius:var(--radius-md);margin-bottom:var(--space-4);overflow-x:auto}
.fi-lista > .fi-nota{padding:16px 20px}
.fi-tab{width:100%;border-collapse:collapse;font-size:14px;color:var(--text-primary)}
.fi-tab th{text-align:left;font-weight:500;font-size:12px;line-height:16px;color:var(--text-secondary);padding:12px 20px;border-bottom:1px solid var(--border);white-space:nowrap}
.fi-tab td{padding:8px 20px;height:var(--row-height);box-sizing:border-box;border-top:1px solid var(--border);vertical-align:middle}
.fi-tab tbody tr:first-child td{border-top:0}
.fi-tab tbody tr:hover td{background:var(--surface-raised)}
.fi-tab td b{font-size:15px;font-weight:600}
.fi-tab .dir{text-align:right;font-variant-numeric:tabular-nums}
.fi-nota{font-size:13px;color:var(--text-secondary);line-height:20px;margin:0}
@media (max-width:767px){.fi-tab .fi-sec{display:none}}
.fi-linha{display:grid;grid-template-columns:1.4fr 1fr .8fr 2fr auto;gap:10px;align-items:end}
@media (max-width:820px){.fi-linha{grid-template-columns:1fr}}
`;

export function AdminFinanceiro() {
  const [parte, setParte] = useLembrar<"cobrancas" | "mensagens" | "ofertas" | "regras">("fin-parte", "cobrancas");
  const [resumo, recarregarResumo] = useResumoMensagens();
  return (
    <div>
      <style>{CSS}</style>
      <Abas itens={[["cobrancas", "Cobranças"], ["mensagens", "Mensagens", resumo?.pendentes ?? 0], ["ofertas", "Ofertas da Greenn"], ["regras", "Regras e envios"]] as const} ativa={parte} onTrocar={setParte} />
      {parte === "cobrancas" && <Cobrancas />}
      {parte === "mensagens" && <MensagensFinanceiro resumo={resumo} onMudou={recarregarResumo} />}
      {parte === "ofertas" && <Ofertas />}
      {parte === "regras" && <RegrasEnvio />}
    </div>
  );
}

function Cobrancas() {
  const [lista, setLista] = useState<Cobranca[] | null>(null);
  const [filtro, setFiltro] = useState<Status | "todas">("todas");
  useEffect(() => {
    (async () => {
      const { data: c } = await supabase.from("cobrancas").select("*").order("proximo_vencimento", { ascending: true, nullsFirst: false });
      const ids = [...new Set(((c as Cobranca[]) || []).map((x) => x.membro_id))];
      const { data: ms } = ids.length ? await supabase.from("membros").select("id,nome,empresa").in("id", ids) : { data: [] };
      const m = Object.fromEntries(((ms as { id: string; nome: string; empresa: string | null }[]) || []).map((x) => [x.id, x]));
      setLista(((c as Cobranca[]) || []).map((x) => ({ ...x, nome: m[x.membro_id]?.nome, empresa: m[x.membro_id]?.empresa })));
    })();
  }, []);
  if (!lista) return <div style={ui.aviso}>Carregando…</div>;
  const conta = (s: Status) => lista.filter((x) => x.status === s).length;
  const vis = lista.filter((x) => filtro === "todas" || x.status === filtro)
    .sort((a, b) => ORDEM.indexOf(a.status) - ORDEM.indexOf(b.status) || (a.proximo_vencimento || "9").localeCompare(b.proximo_vencimento || "9"));
  return (
    <>
      <div className="fi-kpis">
        <button className={"fi-kpi" + (filtro === "todas" ? " on" : "")} onClick={() => setFiltro("todas")}><small>Todas as cobranças</small><b>{lista.length}</b></button>
        {ORDEM.filter((s) => conta(s) > 0 || ["em_dia", "a_vencer", "vencido", "inadimplente"].includes(s)).map((s) => (
          <button key={s} className={"fi-kpi" + (filtro === s ? " on" : "")} onClick={() => setFiltro(s)} title={SITUACAO[s].ajuda}>
            <small>{SITUACAO[s].nome}</small><b style={{ color: SITUACAO[s].cor }}>{conta(s)}</b>
          </button>))}
      </div>
      {filtro !== "todas" && <p className="fi-nota" style={{ marginBottom: 12 }}>{SITUACAO[filtro].ajuda}</p>}
      <section className="fi-lista">
        {vis.length === 0 ? <p className="fi-nota">Nenhuma cobrança nesta situação.</p> : (
          <table className="fi-tab">
            <thead><tr><th>Membro</th><th>Situação</th><th className="fi-sec">Plano do contrato</th><th className="dir fi-sec">Recebido na Greenn</th><th className="dir fi-sec">Próximo vencimento</th></tr></thead>
            <tbody>{vis.map((x) => (
              <tr key={x.id}>
                <td><b>{x.nome || "—"}</b>{x.empresa && <div className="fi-nota">{x.empresa}</div>}<div className="fi-nota">{x.tipo === "adesao_mensalidade" ? "Adesão + mensalidade" : "Mensalidade"}{x.origem === "existente" ? " · contrato anterior ao financeiro" : ""}</div></td>
                <td><Etiqueta cor={SITUACAO[x.status].cor}>{SITUACAO[x.status].nome}</Etiqueta>{x.dias_atraso > 0 && x.status !== "conferir" && <div className="fi-nota">{x.dias_atraso} dia(s) de atraso</div>}</td>
                <td className="fi-sec">{x.plano?.valor_mensalidade ? <>
                  {x.plano.valor_adesao ? <div>Adesão {brl(x.plano.valor_adesao)}</div> : null}
                  <div>{x.plano.numero_mensalidades || 12}x {brl(x.plano.valor_mensalidade)}</div>
                  {x.plano.forma_pagamento && <div className="fi-nota">{x.plano.forma_pagamento.slice(0, 70)}</div>}</> : <span className="fi-nota">{x.plano?.forma_pagamento ? x.plano.forma_pagamento.slice(0, 70) : "Plano não lido"}</span>}</td>
                <td className="dir fi-sec">{brl(x.recebido)}{x.devido != null && <div className="fi-nota">devido até hoje {brl(x.devido)}</div>}<div className="fi-nota">último em {dia(x.ultimo_pagamento_em)}</div></td>
                <td className="dir fi-sec">{dia(x.proximo_vencimento)}</td>
              </tr>))}</tbody>
          </table>)}
      </section>
      <p className="fi-nota">O plano de cada contrato é lido do PDF assinado; o recebido vem da Greenn (sincronizada todo dia às 6h). A situação é recalculada a cada pagamento e todo dia às 6h10. Contratos assinados a partir de agora entram sozinhos aqui.</p>
    </>
  );
}

function Ofertas() {
  const [lista, setLista] = useState<Oferta[]>([]);
  const [f, setF] = useState({ nome: "", tipo: "mensalidade" as Oferta["tipo"], valor: "", link: "" });
  const [erro, setErro] = useState("");
  const carregar = () => supabase.from("cobranca_ofertas").select("*").order("criado_em").then(({ data }) => setLista((data as Oferta[]) || []));
  useEffect(() => { carregar(); }, []);
  async function salvar() {
    setErro("");
    if (f.nome.trim().length < 3) return setErro("Dê um nome à oferta.");
    if (!/^https:\/\//.test(f.link.trim())) return setErro("Cole o link da oferta da Greenn (começa com https://).");
    const { error } = await supabase.from("cobranca_ofertas").insert({ nome: f.nome.trim(), tipo: f.tipo, valor_mensal: Number(f.valor.replace(",", ".")) || null, link_greenn: f.link.trim() });
    if (error) return setErro("Não consegui salvar: " + error.message);
    setF({ nome: "", tipo: "mensalidade", valor: "", link: "" }); carregar();
  }
  async function alternar(o: Oferta) { await supabase.from("cobranca_ofertas").update({ ativo: !o.ativo }).eq("id", o.id); carregar(); }
  return (
    <>
      <section style={ui.cartao}>
        <p className="fi-nota" style={{ marginBottom: 14 }}>Cadastre uma vez cada oferta de assinatura que existe na Greenn. Quando um contrato for assinado, o portal escolhe a oferta certa (adesão + mensalidade no contrato novo, só mensalidade na renovação).</p>
        <div className="fi-linha">
          <label><span style={ui.label}>Nome</span><input style={ui.input} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Ex.: Master Business individual" /></label>
          <label><span style={ui.label}>Tipo</span><select style={ui.input} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as Oferta["tipo"] })}><option value="adesao_mensalidade">Adesão + mensalidade</option><option value="mensalidade">Só mensalidade (renovação)</option></select></label>
          <label><span style={ui.label}>Mensalidade (R$)</span><input style={ui.input} value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} inputMode="decimal" /></label>
          <label><span style={ui.label}>Link da oferta na Greenn</span><input style={ui.input} value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://…" /></label>
          <button style={ui.botao} onClick={salvar}>Salvar</button>
        </div>
        {erro && <div style={{ ...ui.erro, marginTop: 12, marginBottom: 0 }}>{erro}</div>}
      </section>
      <section className="fi-lista">
        {lista.length === 0 ? <p className="fi-nota">Nenhuma oferta cadastrada ainda.</p> : (
          <table className="fi-tab"><thead><tr><th>Oferta</th><th className="fi-sec">Tipo</th><th>Situação</th><th className="dir fi-sec">Mensalidade</th><th></th></tr></thead>
            <tbody>{lista.map((o) => (
              <tr key={o.id}><td><b>{o.nome}</b><div className="fi-nota" style={{ wordBreak: "break-all" }}>{o.link_greenn}</div></td>
                <td className="fi-sec">{o.tipo === "adesao_mensalidade" ? "Adesão + mensalidade" : "Só mensalidade"}</td>
                <td><Etiqueta cor={o.ativo ? "var(--success)" : "var(--text-secondary)"}>{o.ativo ? "Ativa" : "Desativada"}</Etiqueta></td>
                <td className="dir fi-sec">{brl(o.valor_mensal)}</td>
                <td className="dir"><button style={ui.botaoLinha} onClick={() => alternar(o)}>{o.ativo ? "Desativar" : "Ativar"}</button></td></tr>))}</tbody></table>)}
      </section>
    </>
  );
}

function RegrasEnvio() {
  const [r, setR] = useState<Regras | null>(null);
  const [salvo, setSalvo] = useState(false);
  useEffect(() => { supabase.from("portal_config").select("valor").eq("chave", "cobranca").maybeSingle().then(({ data }) => setR(data ? (typeof data.valor === "string" ? JSON.parse(data.valor) : data.valor) : null)); }, []);
  if (!r) return <div style={ui.aviso}>Carregando…</div>;
  async function salvar() {
    await supabase.from("portal_config").update({ valor: JSON.stringify({ ...r, envio_automatico: false }), atualizado_em: new Date().toISOString() }).eq("chave", "cobranca");
    setSalvo(true); setTimeout(() => setSalvo(false), 2500);
  }
  return (
    <section style={ui.cartao}>
      <div style={{ ...ui.aviso, textAlign: "left", marginBottom: 16 }}>
        <b style={{ color: "var(--p-text)" }}>Envio automático ao membro: desligado.</b> O link da assinatura e os lembretes (antes de vencer e no atraso) vão pelo WhatsApp do portal só depois que as mensagens forem aprovadas. Cada envio vai aparecer aqui, e a equipe recebe um resumo diário no grupo GESTÃO DE CONTRATO.
      </div>
      <div className="fi-linha" style={{ gridTemplateColumns: "1fr 1fr auto" }}>
        <label><span style={ui.label}>Vira inadimplente após (dias de atraso)</span><input style={ui.input} type="number" min={1} value={r.dias_inadimplente} onChange={(e) => setR({ ...r, dias_inadimplente: Number(e.target.value) || 15 })} /></label>
        <label><span style={ui.label}>Lembrete antes do vencimento (dias)</span><input style={ui.input} type="number" min={0} value={r.lembrete_dias_antes} onChange={(e) => setR({ ...r, lembrete_dias_antes: Number(e.target.value) || 0 })} /></label>
        <button style={ui.botao} onClick={salvar}>Salvar regras</button>
      </div>
      {salvo && <div style={{ ...ui.ok, marginTop: 12, marginBottom: 0 }}>Regras salvas. A situação das cobranças é recalculada na próxima rotina.</div>}
    </section>
  );
}

// Mensagens do financeiro (11/12/2026, ordem dos sócios): cobranças por WhatsApp com APROVAÇÃO OBRIGATÓRIA.
// Cada mensagem nasce "pendente de aprovação", uma por membro e por cobrança, com o texto final já montado.
// Só quem tem Financeiro/editar aprova, edita ou rejeita; a regra fica no banco (funções fin_msg_*), não só aqui.
// Depois de aprovada, entra na fila do WhatsApp do portal (função financeiro-mensagens), uma por vez, com intervalo.
import { useCallback, useEffect, useState } from "react";
import { Abas, Etiqueta, MaisAcoes } from "./Cabecalho";
import { confirmar, avisar } from "./confirmar";
import { useLembrar } from "./lembrar";
import { supabase } from "./supabase";
import { ui } from "./ui";

type Gatilho = "antes_vencimento" | "no_vencimento" | "depois_vencimento" | "pagamento_confirmado" | "link_pagamento";
type Modelo = { chave: string; nome: string; gatilho: Gatilho; dias: number; texto: string; ativo: boolean; ordem: number };
type StatusMsg = "pendente" | "aprovada" | "enviando" | "enviada" | "falhou" | "rejeitada" | "cancelada";
type Msg = { id: number; modelo_chave: string; cobranca_id: string; membro_id: string; referencia: string; valida_ate: string; telefone: string | null;
  texto: string; status: StatusMsg; motivo: string | null; criada_em: string; criada_por: string; editada_em: string | null; editada_por: string | null;
  aprovada_em: string | null; aprovada_por: string | null; rejeitada_em: string | null; rejeitada_por: string | null; enviando_em: string | null;
  enviada_em: string | null; falha_vista_em: string | null; nome?: string };
type Alvo = { cobranca_id: string; membro_id: string; nome: string; empresa: string | null; telefone: string | null; situacao: string; valor: number | null;
  vencimento: string | null; dias_atraso: number; link: string | null; referencia: string | null; valida_ate: string | null; regra_bate: boolean;
  fora_motivo: string | null; texto: string; mensagem_status: StatusMsg | null };
export type ResumoMsg = { pode_editar: boolean; pendentes: number; na_fila: number };

const dia = (iso?: string | null) => iso ? new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString("pt-BR") : "—";
const hora = (iso?: string | null) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const brl = (v: number | null) => v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const SITUACAO_MSG: Record<StatusMsg, { nome: string; cor: string }> = {
  pendente: { nome: "Aguardando aprovação", cor: "var(--warning)" },
  aprovada: { nome: "Aprovada, na fila", cor: "var(--p-accent-text)" },
  enviando: { nome: "Enviando", cor: "var(--p-accent-text)" },
  enviada: { nome: "Enviada", cor: "var(--success)" },
  falhou: { nome: "Falhou", cor: "var(--danger)" },
  rejeitada: { nome: "Rejeitada", cor: "var(--text-secondary)" },
  cancelada: { nome: "Cancelada", cor: "var(--text-secondary)" },
};

// Mesmas variáveis e mesmo formato da função do banco (private.fin_msg_preencher), para a prévia na tela.
function preencher(texto: string, a: Pick<Alvo, "nome" | "valor" | "vencimento" | "dias_atraso" | "link">) {
  const p = (a.nome || "").trim().split(/\s+/)[0] || "";
  const nome = p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : "";
  const valor = a.valor == null ? "" : "R$ " + Number(a.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return texto.replaceAll("{nome}", nome).replaceAll("{valor}", valor).replaceAll("{vencimento}", a.vencimento ? dia(a.vencimento) : "")
    .replaceAll("{dias_atraso}", String(a.dias_atraso || 0)).replaceAll("{link}", a.link || "");
}

function regra(m: Pick<Modelo, "gatilho" | "dias">) {
  switch (m.gatilho) {
    case "antes_vencimento": return `De ${Math.max(1, m.dias)} dia(s) antes até a véspera do vencimento`;
    case "no_vencimento": return "No dia do vencimento";
    case "depois_vencimento": return `A partir de ${Math.max(1, m.dias)} dia(s) de atraso (uma vez por vencimento)`;
    case "pagamento_confirmado": return `Até ${m.dias} dia(s) depois de o pagamento chegar`;
    case "link_pagamento": return "Contrato assinado e link da assinatura ainda não enviado";
  }
}

const CSS = `
.fm-texto{white-space:pre-wrap;font-size:13.5px;line-height:20px;color:var(--text-primary);max-width:520px}
.fm-previa{white-space:pre-wrap;background:var(--surface-raised);border:1px solid var(--border);border-radius:var(--radius-md);padding:12px 14px;font-size:14px;line-height:21px;color:var(--text-primary);min-height:60px}
.fm-barra{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.fm-barra-acoes{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fm-acoes{display:flex;gap:6px;justify-content:flex-end;align-items:center}
.fm-grade{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:16px}
@media (max-width:900px){.fm-grade{grid-template-columns:1fr}}
.fm-check{width:18px;height:18px;accent-color:var(--p-accent)}
`;

// Contador de pendentes (aba "Mensagens" do Financeiro).
export function useResumoMensagens(): [ResumoMsg | null, () => void] {
  const [r, setR] = useState<ResumoMsg | null>(null);
  const carregar = useCallback(() => { supabase.rpc("fin_msg_resumo").then(({ data }) => setR((data as ResumoMsg) || null), () => setR(null)); }, []);
  useEffect(() => { carregar(); }, [carregar]);
  return [r, carregar];
}

export function MensagensFinanceiro({ resumo, onMudou }: { resumo: ResumoMsg | null; onMudou: () => void }) {
  const [parte, setParte] = useLembrar<"aprovar" | "modelos" | "historico">("fin-msg-parte", "aprovar");
  const pode = !!resumo?.pode_editar;
  return (
    <div>
      <style>{CSS}</style>
      <div style={{ ...ui.aviso, textAlign: "left", marginBottom: 16, fontSize: 13.5 }}>
        <b style={{ color: "var(--p-text)" }}>Nenhuma mensagem do financeiro sai sem aprovação.</b> O portal prepara as mensagens todo dia às 6h20 (só dos modelos ativos);
        cada uma fica aqui esperando alguém da equipe aprovar. Aprovadas saem pelo WhatsApp do portal, uma por vez, das 8h às 20h. Cobranças em "Conferir" e encerradas nunca recebem mensagem.
      </div>
      <Abas itens={[["aprovar", "Para aprovar", resumo?.pendentes ?? 0], ["modelos", "Modelos"], ["historico", "Histórico"]] as const} ativa={parte} onTrocar={setParte} />
      {parte === "aprovar" && <ParaAprovar pode={pode} naFila={resumo?.na_fila ?? 0} onMudou={onMudou} />}
      {parte === "modelos" && <Modelos pode={pode} />}
      {parte === "historico" && <Historico pode={pode} onMudou={onMudou} />}
    </div>
  );
}

async function comNomes(ms: Msg[]): Promise<Msg[]> {
  const ids = [...new Set(ms.map((x) => x.membro_id))];
  const { data } = ids.length ? await supabase.from("membros").select("id,nome").in("id", ids) : { data: [] };
  const n = Object.fromEntries(((data as { id: string; nome: string }[]) || []).map((x) => [x.id, x.nome]));
  return ms.map((x) => ({ ...x, nome: n[x.membro_id] }));
}

function useModelos() {
  const [ms, setMs] = useState<Modelo[] | null>(null);
  const carregar = useCallback(() => { supabase.from("fin_msg_modelos").select("*").order("ordem").then(({ data }) => setMs((data as Modelo[]) || [])); }, []);
  useEffect(() => { carregar(); }, [carregar]);
  return [ms, carregar] as const;
}

/* ---------------- Para aprovar ---------------- */
function ParaAprovar({ pode, naFila, onMudou }: { pode: boolean; naFila: number; onMudou: () => void }) {
  const [lista, setLista] = useState<Msg[] | null>(null);
  const [modelos] = useModelos();
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [editando, setEditando] = useState<{ id: number; texto: string } | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; t: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia" }).format(new Date());

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("fin_msgs").select("*").eq("status", "pendente").gte("valida_ate", hoje).order("criada_em");
    setLista(await comNomes((data as Msg[]) || []));
    setMarcados(new Set());
  }, [hoje]);
  useEffect(() => { carregar(); }, [carregar]);

  const nomeModelo = (k: string) => modelos?.find((m) => m.chave === k)?.nome || k;
  const mostrar = (ok: boolean, t: string) => { setAviso({ ok, t }); setTimeout(() => setAviso(null), 4000); };
  const depois = async () => { await carregar(); onMudou(); };

  async function aprovar(ids: number[]) {
    if (!ids.length) return;
    const q = ids.length === 1 ? "esta mensagem" : `estas ${ids.length} mensagens`;
    if (!(await confirmar(`Aprovar ${q}?\n\nElas entram na fila e saem pelo WhatsApp do portal, uma por vez, com intervalo entre os envios (das 8h às 20h). Antes de sair, o portal confere de novo a cobrança: se o membro pagou ou a situação mudou, a mensagem é cancelada.`, { ok: "Aprovar" }))) return;
    setOcupado(true);
    const { data, error } = await supabase.rpc("fin_msg_aprovar", { p_ids: ids });
    setOcupado(false);
    if (error) return mostrar(false, "Não consegui aprovar: " + error.message);
    mostrar(true, `${data} mensagem(ns) aprovada(s). Elas já estão na fila de envio.`);
    depois();
  }
  async function rejeitar(ids: number[]) {
    if (!ids.length) return;
    const q = ids.length === 1 ? "esta mensagem" : `estas ${ids.length} mensagens`;
    if (!(await confirmar(`Rejeitar ${q}?\n\nRejeitada não é enviada e não volta a ser gerada para o mesmo vencimento.`, { ok: "Rejeitar", perigo: true }))) return;
    const { data, error } = await supabase.rpc("fin_msg_rejeitar", { p_ids: ids, p_motivo: null });
    if (error) return mostrar(false, "Não consegui rejeitar: " + error.message);
    mostrar(true, `${data} mensagem(ns) rejeitada(s).`);
    depois();
  }
  async function salvarTexto() {
    if (!editando) return;
    if (!editando.texto.trim()) return mostrar(false, "O texto não pode ficar vazio.");
    const { data, error } = await supabase.rpc("fin_msg_editar", { p_id: editando.id, p_texto: editando.texto });
    if (error || !data) return mostrar(false, "Não consegui salvar o texto" + (error ? ": " + error.message : " (a mensagem não está mais pendente)."));
    setEditando(null); mostrar(true, "Texto salvo. Confira e aprove."); carregar();
  }
  async function gerarAgora() {
    if (!(await confirmar("Gerar agora as mensagens de hoje?\n\nO portal prepara as mensagens dos modelos ativos para quem a regra pegar hoje. Nada é enviado: elas aparecem aqui para aprovação.", { ok: "Gerar agora" }))) return;
    const { data, error } = await supabase.rpc("fin_msg_gerar_agora");
    if (error) return mostrar(false, "Não consegui gerar: " + error.message);
    if (!data) await avisar("Nenhuma mensagem nova.\n\nOu nenhum modelo está ativo, ou ninguém se encaixa nas regras hoje, ou as mensagens de hoje já foram geradas.");
    else mostrar(true, `${data} mensagem(ns) nova(s) para aprovar.`);
    depois();
  }

  if (!lista) return <div style={ui.aviso}>Carregando…</div>;
  const todos = lista.length > 0 && marcados.size === lista.length;
  const alternar = (id: number) => { const s = new Set(marcados); if (s.has(id)) s.delete(id); else s.add(id); setMarcados(s); };
  return (
    <>
      <div className="fm-barra">
        <p className="fi-nota">{lista.length} aguardando aprovação · {naFila} aprovada(s) na fila de envio{!pode && " · você pode ver, mas só quem tem Financeiro com edição aprova"}</p>
        {pode && (
          <div className="fm-barra-acoes">
            <button style={{ ...ui.botao, opacity: marcados.size ? 1 : 0.5 }} disabled={!marcados.size || ocupado} onClick={() => aprovar([...marcados])}>
              Aprovar selecionadas{marcados.size ? ` (${marcados.size})` : ""}</button>
            <MaisAcoes itens={[
              { t: "Gerar agora", f: gerarAgora },
              { t: `Rejeitar selecionadas${marcados.size ? ` (${marcados.size})` : ""}`, f: () => rejeitar([...marcados]), perigo: true, desligado: !marcados.size },
            ]} />
          </div>)}
      </div>
      {aviso && <div style={aviso.ok ? ui.ok : ui.erro}>{aviso.t}</div>}
      <section className="fi-lista">
        {lista.length === 0 ? <p className="fi-nota">Nenhuma mensagem aguardando aprovação. Quando um modelo estiver ativo, as mensagens do dia aparecem aqui às 6h20.</p> : (
          <table className="fi-tab">
            <thead><tr>
              {pode && <th style={{ width: 36 }}><input className="fm-check" type="checkbox" aria-label="Selecionar todas" checked={todos} onChange={() => setMarcados(todos ? new Set() : new Set(lista.map((x) => x.id)))} /></th>}
              <th>Membro</th><th>Mensagem</th><th className="fi-sec">Sai até</th>{pode && <th></th>}</tr></thead>
            <tbody>{lista.map((x) => (
              <tr key={x.id}>
                {pode && <td><input className="fm-check" type="checkbox" aria-label={`Selecionar ${x.nome || "membro"}`} checked={marcados.has(x.id)} onChange={() => alternar(x.id)} /></td>}
                <td><b>{x.nome || "—"}</b><div className="fi-nota">{nomeModelo(x.modelo_chave)}</div><div className="fi-nota">{x.telefone || "sem WhatsApp"}</div></td>
                <td>
                  {editando?.id === x.id ? (
                    <div style={{ display: "grid", gap: 8, maxWidth: 520 }}>
                      <textarea style={{ ...ui.input, minHeight: 140, padding: "10px 12px", lineHeight: 1.5, resize: "vertical" }} value={editando.texto} onChange={(e) => setEditando({ ...editando, texto: e.target.value })} />
                      <div className="fm-acoes" style={{ justifyContent: "flex-start" }}>
                        <button style={ui.botaoLinha} onClick={salvarTexto}>Salvar texto</button>
                        <button style={{ ...ui.botaoGhost, minHeight: "var(--control-sm)", fontSize: 13 }} onClick={() => setEditando(null)}>Cancelar</button>
                      </div>
                    </div>
                  ) : <div className="fm-texto">{x.texto}</div>}
                  {x.editada_em && editando?.id !== x.id && <div className="fi-nota">Editada por {x.editada_por || "equipe"} em {hora(x.editada_em)}</div>}
                </td>
                <td className="fi-sec">{dia(x.valida_ate)}</td>
                {pode && (
                  <td><div className="fm-acoes">
                    <button style={ui.botaoLinha} disabled={ocupado} onClick={() => aprovar([x.id])}>Aprovar</button>
                    <MaisAcoes pequeno itens={[
                      { t: "Editar texto", f: () => setEditando({ id: x.id, texto: x.texto }) },
                      { t: "Rejeitar", f: () => rejeitar([x.id]), perigo: true },
                    ]} />
                  </div></td>)}
              </tr>))}</tbody>
          </table>)}
      </section>
      <p className="fi-nota">"Sai até" é o dia combinado: se a mensagem não sair até lá (ou se o membro pagar, a cobrança for encerrada ou passar para Conferir), ela é cancelada e não é enviada.</p>
    </>
  );
}

/* ---------------- Modelos ---------------- */
function Modelos({ pode }: { pode: boolean }) {
  const [modelos, recarregar] = useModelos();
  const [aberto, setAberto] = useLembrar<string | null>("fin-msg-modelo", null);
  if (!modelos) return <div style={ui.aviso}>Carregando…</div>;
  const m = modelos.find((x) => x.chave === aberto);
  if (m) return <EditorModelo key={m.chave} m={m} pode={pode} onVoltar={() => { setAberto(null); recarregar(); }} onSalvo={recarregar} />;
  return (
    <section className="fi-lista">
      <table className="fi-tab">
        <thead><tr><th>Modelo</th><th className="fi-sec">Quando vale</th><th>Situação</th><th></th></tr></thead>
        <tbody>{modelos.map((x) => (
          <tr key={x.chave}>
            <td><b>{x.nome}</b><div className="fi-nota">{x.texto.trim() ? x.texto.slice(0, 90) + (x.texto.length > 90 ? "…" : "") : "Sem texto ainda"}</div></td>
            <td className="fi-sec">{regra(x)}</td>
            <td><Etiqueta cor={x.ativo ? "var(--success)" : "var(--text-secondary)"}>{x.ativo ? "Ativo" : "Desligado"}</Etiqueta></td>
            <td className="dir"><button style={ui.botaoLinha} onClick={() => setAberto(x.chave)}>{pode ? "Abrir" : "Ver"}</button></td>
          </tr>))}</tbody>
      </table>
    </section>
  );
}

function EditorModelo({ m, pode, onVoltar, onSalvo }: { m: Modelo; pode: boolean; onVoltar: () => void; onSalvo: () => void }) {
  const [texto, setTexto] = useState(m.texto);
  const [dias, setDias] = useState(m.dias);
  const [ativo, setAtivo] = useState(m.ativo);
  const [alvos, setAlvos] = useState<Alvo[] | null>(null);
  const [previaDe, setPreviaDe] = useState<string>("");
  const [aviso, setAviso] = useState<{ ok: boolean; t: string } | null>(null);
  const mudou = texto !== m.texto || dias !== m.dias;
  const carregarAlvos = useCallback(() => {
    supabase.rpc("fin_msg_alvos", { p_chave: m.chave }).then(({ data }) => setAlvos((data as Alvo[]) || []), () => setAlvos([]));
  }, [m.chave]);
  useEffect(() => { carregarAlvos(); }, [carregarAlvos]);
  const mostrar = (ok: boolean, t: string) => { setAviso({ ok, t }); setTimeout(() => setAviso(null), 4000); };

  async function salvar() {
    const { error } = await supabase.from("fin_msg_modelos").update({ texto, dias, atualizado_em: new Date().toISOString() }).eq("chave", m.chave);
    if (error) return mostrar(false, "Não consegui salvar: " + error.message);
    mostrar(true, "Modelo salvo."); onSalvo(); carregarAlvos();
  }
  async function alternarAtivo() {
    if (!ativo) {
      if (!texto.trim()) return mostrar(false, "Escreva o texto antes de ativar.");
      if (mudou) return mostrar(false, "Salve o texto e a regra antes de ativar.");
      if (!(await confirmar(`Ativar "${m.nome}"?\n\nA partir de agora, todo dia às 6h20 o portal prepara as mensagens deste modelo para quem a regra pegar. Nada é enviado sem aprovação: cada mensagem aparece em "Para aprovar".`, { ok: "Ativar" }))) return;
    } else if (!(await confirmar(`Desligar "${m.nome}"?\n\nO portal para de preparar mensagens deste modelo. As já aprovadas que ainda não saíram são canceladas na hora do envio.`, { ok: "Desligar", perigo: true }))) return;
    const { error } = await supabase.from("fin_msg_modelos").update({ ativo: !ativo, atualizado_em: new Date().toISOString() }).eq("chave", m.chave);
    if (error) return mostrar(false, "Não consegui mudar: " + error.message);
    setAtivo(!ativo); onSalvo();
  }

  const comDias = m.gatilho !== "no_vencimento" && m.gatilho !== "link_pagamento";
  const lista = (alvos || []).filter((a) => a.regra_bate || a.situacao === "conferir");
  const recebem = lista.filter((a) => a.regra_bate && !a.fora_motivo);
  const exemplo = (alvos || []).find((a) => a.cobranca_id === previaDe) || recebem[0] || (alvos || [])[0];
  return (
    <>
      <div className="fm-barra">
        <button style={ui.botaoGhost} onClick={onVoltar}>← Modelos</button>
        {pode && <div className="fm-barra-acoes">
          <button style={ui.botaoSecundario} onClick={alternarAtivo}>{ativo ? "Desligar" : "Ativar"}</button>
          <button style={{ ...ui.botao, opacity: mudou ? 1 : 0.5 }} disabled={!mudou} onClick={salvar}>Salvar modelo</button>
        </div>}
      </div>
      {aviso && <div style={aviso.ok ? ui.ok : ui.erro}>{aviso.t}</div>}
      <div className="fm-grade">
        <section style={ui.cartao}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
            <b style={{ fontSize: 17, fontWeight: 600 }}>{m.nome}</b>
            <Etiqueta cor={ativo ? "var(--success)" : "var(--text-secondary)"}>{ativo ? "Ativo" : "Desligado"}</Etiqueta>
          </div>
          <label style={{ display: "block", marginBottom: 12 }}><span style={ui.label}>Texto da mensagem</span>
            <textarea style={{ ...ui.input, minHeight: 180, padding: "10px 12px", lineHeight: 1.5, resize: "vertical" }} value={texto} readOnly={!pode}
              onChange={(e) => setTexto(e.target.value)} placeholder={"Olá, {nome}! Sua mensalidade de {valor} vence em {vencimento}.\n\nSe já pagou, desconsidere."} /></label>
          <p className="fi-nota" style={{ marginBottom: 14 }}>Variáveis: {"{nome}"} (primeiro nome) · {"{valor}"} · {"{vencimento}"} · {"{dias_atraso}"} · {"{link}"} (link da oferta da Greenn)</p>
          <div style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
            {comDias && <label style={{ width: 180 }}><span style={ui.label}>{m.gatilho === "antes_vencimento" ? "Dias antes do vencimento" : m.gatilho === "depois_vencimento" ? "Dias de atraso" : "Dias depois do pagamento"}</span>
              <input style={ui.input} type="number" min={m.gatilho === "pagamento_confirmado" ? 0 : 1} max={60} value={dias} readOnly={!pode}
                onChange={(e) => setDias(Math.max(0, Math.min(60, Number(e.target.value) || 0)))} /></label>}
            <p className="fi-nota" style={{ paddingBottom: 10 }}>Quando vale: {regra({ gatilho: m.gatilho, dias })}</p>
          </div>
        </section>
        <section style={ui.cartao}>
          <label style={{ display: "block", marginBottom: 10 }}><span style={ui.label}>Prévia com um membro</span>
            <select style={ui.input} value={exemplo?.cobranca_id || ""} onChange={(e) => setPreviaDe(e.target.value)}>
              {(alvos || []).map((a) => <option key={a.cobranca_id} value={a.cobranca_id}>{a.nome}{a.empresa ? ` · ${a.empresa}` : ""}</option>)}
            </select></label>
          <div className="fm-previa">{!texto.trim() ? <span className="fi-nota">Escreva o texto para ver a prévia.</span> : exemplo ? preencher(texto, exemplo) : <span className="fi-nota">Nenhuma cobrança para a prévia.</span>}</div>
          <p className="fi-nota" style={{ marginTop: 8 }}>A prévia não envia nada.</p>
        </section>
      </div>
      <h3 style={{ fontSize: 15, fontWeight: 600, margin: "8px 0 10px" }}>Quem receberia hoje ({recebem.length})</h3>
      <section className="fi-lista">
        {!alvos ? <p className="fi-nota">Carregando…</p> : lista.length === 0 ? <p className="fi-nota">Ninguém se encaixa nesta regra hoje.</p> : (
          <table className="fi-tab">
            <thead><tr><th>Membro</th><th className="dir">Valor</th><th className="dir fi-sec">Vencimento</th><th className="dir fi-sec">Dias de atraso</th><th>Recebe?</th></tr></thead>
            <tbody>{lista.map((a) => (
              <tr key={a.cobranca_id}>
                <td><b>{a.nome}</b>{a.empresa && <div className="fi-nota">{a.empresa}</div>}</td>
                <td className="dir">{brl(a.valor)}</td>
                <td className="dir fi-sec">{dia(a.vencimento)}</td>
                <td className="dir fi-sec">{a.situacao === "conferir" ? "—" : a.dias_atraso}</td>
                <td>{a.situacao === "conferir"
                  ? <Etiqueta cor="var(--accent-text)">Em conferir: não recebe</Etiqueta>
                  : a.fora_motivo ? <Etiqueta cor="var(--text-secondary)">{a.fora_motivo}</Etiqueta>
                  : a.mensagem_status ? <Etiqueta cor={SITUACAO_MSG[a.mensagem_status].cor}>Já gerada: {SITUACAO_MSG[a.mensagem_status].nome.toLowerCase()}</Etiqueta>
                  : <Etiqueta cor="var(--success)">{ativo ? "Recebe (após aprovação)" : "Receberia (modelo desligado)"}</Etiqueta>}</td>
              </tr>))}</tbody>
          </table>)}
      </section>
      <p className="fi-nota">Cobranças encerradas ficam fora da lista. Cobranças em "Conferir" aparecem aqui só para mostrar que não recebem mensagem.</p>
    </>
  );
}

/* ---------------- Histórico ---------------- */
function Historico({ pode, onMudou }: { pode: boolean; onMudou: () => void }) {
  const [lista, setLista] = useState<Msg[] | null>(null);
  const [modelos] = useModelos();
  const [filtro, setFiltro] = useState<"todas" | "enviada" | "falhou" | "outras">("todas");
  const carregar = useCallback(async () => {
    const { data } = await supabase.from("fin_msgs").select("*").neq("status", "pendente").order("criada_em", { ascending: false }).limit(300);
    setLista(await comNomes((data as Msg[]) || []));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  if (!lista) return <div style={ui.aviso}>Carregando…</div>;
  const nomeModelo = (k: string) => modelos?.find((m) => m.chave === k)?.nome || k;
  const quando = (x: Msg) => x.enviada_em || x.enviando_em || x.rejeitada_em || x.aprovada_em || x.criada_em;
  const vis = lista.filter((x) => filtro === "todas" || (filtro === "outras" ? !["enviada", "falhou"].includes(x.status) : x.status === filtro))
    .sort((a, b) => quando(b).localeCompare(quando(a)));
  const conta = (s: StatusMsg) => lista.filter((x) => x.status === s).length;
  async function ciente(x: Msg) {
    await supabase.rpc("fin_msg_falha_vista", { p_id: x.id });
    carregar(); onMudou();
  }
  return (
    <>
      <Abas itens={[["todas", "Todas", lista.length], ["enviada", "Enviadas", conta("enviada")], ["falhou", "Falhas", conta("falhou")], ["outras", "Fila, rejeitadas e canceladas", lista.length - conta("enviada") - conta("falhou")]] as const} ativa={filtro} onTrocar={setFiltro} />
      <section className="fi-lista">
        {vis.length === 0 ? <p className="fi-nota">Nada por aqui ainda.</p> : (
          <table className="fi-tab">
            <thead><tr><th>Quando</th><th>Membro</th><th>Situação</th><th className="fi-sec">Aprovada por</th><th></th></tr></thead>
            <tbody>{vis.map((x) => (
              <tr key={x.id}>
                <td style={{ whiteSpace: "nowrap" }}>{hora(quando(x))}</td>
                <td><b>{x.nome || "—"}</b><div className="fi-nota">{nomeModelo(x.modelo_chave)} · {x.telefone || "sem WhatsApp"}</div>
                  <details><summary className="fi-nota" style={{ cursor: "pointer" }}>Ver texto</summary><div className="fm-texto" style={{ marginTop: 6 }}>{x.texto}</div></details></td>
                <td><Etiqueta cor={SITUACAO_MSG[x.status].cor}>{SITUACAO_MSG[x.status].nome}</Etiqueta>{x.motivo && <div className="fi-nota">{x.motivo}</div>}
                  {x.status === "rejeitada" && <div className="fi-nota">por {x.rejeitada_por || "equipe"}</div>}</td>
                <td className="fi-sec">{x.aprovada_por ? <>{x.aprovada_por}<div className="fi-nota">{hora(x.aprovada_em)}</div></> : "—"}</td>
                <td className="dir">{pode && x.status === "falhou" && !x.falha_vista_em && <button style={ui.botaoLinha} onClick={() => ciente(x)}>Ciente</button>}</td>
              </tr>))}</tbody>
          </table>)}
      </section>
      <p className="fi-nota">Cada envio e cada falha também aparecem no quadro de acontecimentos. Falha fica como alerta até alguém marcar "Ciente".</p>
    </>
  );
}

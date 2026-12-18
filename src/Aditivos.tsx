// Contratos > ⋯ > Aditivo de contrato (18/12/2026): termo aditivo em texto livre, ligado a um contrato assinado ou
// aguardando assinaturas. A caixa de texto já abre com um texto sugerido (a IA do portal lê o contrato e a cobrança do
// membro e propõe datas e negociação); a equipe edita, gera, confere o termo e envia para as mesmas partes do contrato.
// Em revisão -> Aguardando assinaturas (Autentique) -> Assinado. Os aditivos ficam na tabela contrato_aditivos.
import { useEffect, useState } from "react";
import { confirmar } from "./confirmar";
import { Etiqueta } from "./Cabecalho";
import { CAMPOS as CAMPOS_FORM, Pessoa, VAZIO, pessoaComErro, type P } from "./FormularioContrato";
import { supabase } from "./supabase";
import { ui } from "./ui";

type Assinatura = { nome: string; papel: string; assinado_em: string | null; recusado_em: string | null; avisado: boolean; aviso?: string | null };
export type Aditivo = {
  id: string; contrato_id: string; membro_id: string; numero: number; status: "revisao" | "enviado" | "assinado" | "cancelado";
  alteracoes: string; dados: { participantes: P[] } | null; texto: string | null; autentique_teste: boolean;
  assinaturas: Assinatura[] | null; arquivo_path: string | null; assinado_path: string | null;
  enviado_em: string | null; assinado_em: string | null; criado_em: string;
};
type Msg = { tipo: "ok" | "erro"; texto: string } | null;

export const ROTULO_ADITIVO: Record<Aditivo["status"], { t: string; cor: string }> = {
  revisao: { t: "Em revisão", cor: "var(--warning)" },
  enviado: { t: "Aguardando assinaturas", cor: "var(--warning)" },
  assinado: { t: "Assinado", cor: "var(--success)" },
  cancelado: { t: "Cancelado", cor: "var(--text-secondary)" },
};
const dataBR = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "");

async function chamar(corpo: Record<string, unknown>): Promise<{ ok?: boolean; erro?: string; [k: string]: unknown }> {
  const { data, error } = await supabase.functions.invoke("contratos", { body: corpo });
  if (error) {
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.erro) return { erro: j.erro }; } catch { /* */ }
    return { erro: "Não foi possível falar com o servidor." };
  }
  return data;
}
async function abrirPdf(caminho: string) {
  const { data } = await supabase.storage.from("contratos").createSignedUrl(caminho, 300);
  if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
}

export function Aditivos({ contratoId, nome, empresa, aditivos, onFechar, onMudou }: {
  contratoId: string; nome: string; empresa?: string | null; aditivos: Aditivo[]; onFechar: () => void; onMudou: () => Promise<void>;
}) {
  const doContrato = aditivos.filter((a) => a.contrato_id === contratoId).sort((a, b) => a.numero - b.numero || a.criado_em.localeCompare(b.criado_em));
  const emRevisao = doContrato.find((a) => a.status === "revisao");
  // Abre direto no que interessa: o aditivo em revisão, ou o novo quando ainda não há nenhum.
  const [tela, setTela] = useState<string>(() => emRevisao?.id || (doContrato.length ? "lista" : "novo"));
  const [msg, setMsg] = useState<Msg>(null);
  const atual = doContrato.find((a) => a.id === tela) || null;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc);
  }, [onFechar]);

  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--overlay)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "4vh 16px", zIndex: 50, overflowY: "auto" }} onClick={onFechar}>
      <div style={{ background: "var(--p-card)", borderRadius: 10, padding: "22px 20px", maxWidth: 780, width: "100%", boxSizing: "border-box" }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Aditivos do contrato de ${nome}`}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 14 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ fontSize: 20, fontWeight: 600, margin: 0, color: "var(--p-text)" }}>Aditivo de contrato</h2>
            <div style={{ fontSize: 13.5, color: "var(--p-muted)", marginTop: 2 }}>{[nome, empresa].filter(Boolean).join(" · ")}</div>
          </div>
          {tela !== "lista" && doContrato.length > 0 && <button style={ui.botaoSecundario} onClick={() => { setMsg(null); setTela("lista"); }}>Todos os aditivos</button>}
          <button style={ui.botaoSecundario} onClick={onFechar}>Fechar</button>
        </div>
        {msg && <div style={msg.tipo === "erro" ? ui.erro : ui.ok} role="status">{msg.texto}</div>}

        {tela === "lista" && (
          <div style={{ display: "grid", gap: 8 }}>
            {doContrato.map((a) => (
              <div key={a.id} style={{ ...ui.cartao, padding: "12px 14px", marginBottom: 0, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>Aditivo nº {a.numero}</div>
                  <div style={{ fontSize: 13, color: "var(--p-muted)" }}>
                    {a.status === "assinado" ? `assinado em ${dataBR(a.assinado_em)}` : a.status === "enviado" ? `enviado em ${dataBR(a.enviado_em)} · ${(a.assinaturas || []).filter((x) => x.assinado_em).length}/${(a.assinaturas || []).length} assinaturas` : `criado em ${dataBR(a.criado_em)}`}
                  </div>
                </div>
                <Etiqueta cor={ROTULO_ADITIVO[a.status].cor}>{ROTULO_ADITIVO[a.status].t}</Etiqueta>
                {a.status !== "cancelado" && <button style={ui.botaoSecundario} onClick={() => { setMsg(null); setTela(a.id); }}>Abrir</button>}
              </div>
            ))}
            <div><button className="cta-btn" style={{ ...ui.botao, marginTop: 6 }} onClick={() => { setMsg(null); setTela("novo"); }}>Novo aditivo</button></div>
          </div>
        )}

        {tela === "novo" && <NovoAditivo contratoId={contratoId} setMsg={setMsg} onCriado={async (id) => { await onMudou(); setTela(id); }} />}
        {atual && <TelaAditivo key={`${atual.id}-${atual.status}`} a={atual} setMsg={setMsg} onMudou={onMudou} onCancelado={() => setTela("lista")} />}
      </div>
    </div>
  );
}

// Novo aditivo: a caixa abre com o texto sugerido. "Pedido" (opcional) orienta a sugestão: ex. "mudar o vencimento para dia 15".
function NovoAditivo({ contratoId, setMsg, onCriado }: { contratoId: string; setMsg: (m: Msg) => void; onCriado: (id: string) => Promise<void> }) {
  const [texto, setTexto] = useState("");
  const [pedido, setPedido] = useState("");
  const [resumo, setResumo] = useState("");
  const [sugerindo, setSugerindo] = useState(true);
  const [criando, setCriando] = useState(false);
  const [mexeu, setMexeu] = useState(false);

  async function sugerir(p: string) {
    setSugerindo(true); setMsg(null);
    const r = await chamar({ acao: "aditivo_sugerir", id: contratoId, pedido: p });
    setSugerindo(false);
    if (r.erro) { setMsg({ tipo: "erro", texto: `Não consegui preparar a sugestão: ${r.erro}` }); return; }
    setTexto(String(r.clausulas || "")); setMexeu(false);
    setResumo(r.ia ? String(r.resumo || "") : "Não deu para gerar a sugestão automática agora: veio um modelo para você completar.");
  }
  useEffect(() => { sugerir(""); }, [contratoId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function gerar() {
    setCriando(true); setMsg(null);
    const r = await chamar({ acao: "aditivo_criar", id: contratoId, alteracoes: texto });
    setCriando(false);
    if (r.erro) { setMsg({ tipo: "erro", texto: r.erro }); return; }
    setMsg({ tipo: "ok", texto: `Aditivo nº ${r.numero} salvo. Confira o termo abaixo e, quando estiver certo, envie para assinatura.` });
    await onCriado(String(r.id));
  }

  return (
    <div>
      <p style={{ fontSize: 14, color: "var(--p-muted)", margin: "0 0 12px" }}>
        Escreva o que o aditivo acrescenta ou altera. O portal monta o termo com as partes do contrato, a referência ao contrato original
        e a cláusula de que o resto continua valendo. Clique em <b>Salvar</b> para guardar o aditivo. Nada vai para o membro antes de você conferir e clicar em <b>Enviar para assinatura</b>.</p>
      <label style={ui.label} htmlFor="ad-pedido">O que você quer negociar (opcional)</label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <input id="ad-pedido" style={{ ...ui.input, flex: "1 1 260px", marginBottom: 0 }} value={pedido} onChange={(e) => setPedido(e.target.value)}
          placeholder="Ex.: passar o vencimento para dia 15 e parcelar o atraso em 3x" onKeyDown={(e) => { if (e.key === "Enter" && !sugerindo) sugerir(pedido); }} />
        <button style={ui.botaoSecundario} disabled={sugerindo} onClick={async () => {
          if (mexeu && !(await confirmar("Trocar o texto que você editou por uma nova sugestão?", { ok: "Trocar" }))) return;
          sugerir(pedido);
        }}>{sugerindo ? "Preparando…" : "Sugerir texto"}</button>
      </div>
      {resumo && !sugerindo && <div style={{ ...ui.cartao, padding: "10px 14px", fontSize: 13.5, color: "var(--p-text2)" }}><b>Sugestão:</b> {resumo}</div>}
      <label style={ui.label} htmlFor="ad-texto">Texto do aditivo</label>
      <textarea id="ad-texto" style={{ ...ui.input, minHeight: 240, fontFamily: "inherit", lineHeight: 1.55 }} value={sugerindo ? "Preparando o texto sugerido com as datas e a negociação…" : texto}
        disabled={sugerindo} onChange={(e) => { setTexto(e.target.value); setMexeu(true); }} />
      <div style={{ fontSize: 12.5, color: "var(--p-muted)", margin: "4px 0 14px" }}>Onde estiver ____, complete antes de enviar. Datas e valores são sugestões: confira com o que foi combinado.</div>
      <button className="cta-btn" style={ui.botao} disabled={sugerindo || criando || !texto.trim()} onClick={gerar}>{criando ? "Salvando…" : "Salvar"}</button>
    </div>
  );
}

function TelaAditivo({ a, setMsg, onMudou, onCancelado }: { a: Aditivo; setMsg: (m: Msg) => void; onMudou: () => Promise<void>; onCancelado: () => void }) {
  const limpa = (p?: Partial<P>): P => { const x = { ...VAZIO }; for (const [k] of CAMPOS_FORM) { const v = String(p?.[k] ?? ""); x[k] = v.replace(/_{3,}/g, "").trim() ? v : ""; } return x; };
  const ps = a.dados?.participantes || [];
  const [alteracoes, setAlteracoes] = useState(a.alteracoes);
  const [p1, setP1] = useState<P>(limpa(ps[0]));
  const [p2, setP2] = useState<P>(limpa(ps[1]));
  const [socio, setSocio] = useState(ps.length > 1);
  const foto = (t: string, x: P, y: P, s: boolean) => JSON.stringify([t, x, s ? y : null]);
  const [inicial] = useState(() => foto(a.alteracoes, limpa(ps[0]), limpa(ps[1]), ps.length > 1));
  const sujo = foto(alteracoes, p1, p2, socio) !== inicial;
  const faltaDado = [p1, ...(socio ? [p2] : [])].some((p) => pessoaComErro(p));
  const [partesAbertas, setPartesAbertas] = useState(faltaDado);
  const [ocupado, setOcupado] = useState("");
  const revisao = a.status === "revisao";
  const brancos = (a.texto || "").includes("____");

  async function fazer(acao: string, corpo: Record<string, unknown>, ok: string) {
    setOcupado(acao); setMsg(null);
    const r = await chamar({ acao, aditivo_id: a.id, ...corpo });
    setOcupado("");
    setMsg(r.erro ? { tipo: "erro", texto: r.erro } : { tipo: "ok", texto: ok });
    await onMudou();
    return r;
  }

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 600, fontSize: 17 }}>Termo aditivo nº {a.numero}</div>
        <Etiqueta cor={ROTULO_ADITIVO[a.status].cor}>{ROTULO_ADITIVO[a.status].t}</Etiqueta>
        {a.autentique_teste && <Etiqueta cor="var(--text-secondary)">Teste</Etiqueta>}
      </div>

      {revisao && (
        <>
          <label style={ui.label} htmlFor={`ad-alt-${a.id}`}>O que o aditivo acrescenta ou altera</label>
          <textarea id={`ad-alt-${a.id}`} style={{ ...ui.input, minHeight: 200, fontFamily: "inherit", lineHeight: 1.55 }} value={alteracoes} onChange={(e) => setAlteracoes(e.target.value)} />
          {!partesAbertas ? (
            <div style={{ ...ui.cartao, padding: "12px 14px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 220px", fontSize: 14 }}><b>Partes</b> · {[p1, ...(socio ? [p2] : [])].map((p) => p.nome || "sem nome").join(" e ")}</div>
              <button style={ui.botaoSecundario} onClick={() => setPartesAbertas(true)}>Editar dados das partes</button>
            </div>
          ) : (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>Dados das partes</div>
              <div style={{ fontSize: 13, color: "var(--p-muted)", marginBottom: 10 }}>Vêm do contrato original. Complete o que estiver em vermelho: a Autentique precisa do CPF e do contato de quem assina.</div>
              <Pessoa p={p1} onChange={setP1} titulo={socio ? "1º participante" : undefined} />
              <label style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 600, cursor: "pointer", margin: "0 0 12px" }}>
                <input type="checkbox" checked={socio} onChange={(e) => setSocio(e.target.checked)} style={{ width: 20, height: 20 }} /> Com sócio(a)
              </label>
              {socio && <Pessoa p={p2} onChange={setP2} titulo="2º participante" />}
            </div>
          )}
          <div style={{ position: "sticky", bottom: -1, zIndex: 2, background: "var(--p-card, var(--surface-1))", padding: "10px 0", borderTop: "1px solid var(--p-line)", display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
            <button className={sujo ? "cta-btn" : undefined} style={sujo ? ui.botao : ui.botaoSecundario} disabled={!!ocupado || !sujo} title={sujo ? undefined : "Nada novo para salvar"} onClick={async () => {
              const r = await fazer("aditivo_salvar", { alteracoes, participantes: socio ? [p1, p2] : [p1] }, "Salvo. Confira o termo abaixo.");
              if (!r.erro && !faltaDado) setPartesAbertas(false);
            }}>{ocupado === "aditivo_salvar" ? "Salvando…" : sujo ? "Salvar" : "Salvo"}</button>
            <button className={!sujo && !brancos ? "cta-btn" : undefined} style={!sujo && !brancos ? ui.botao : ui.botaoSecundario} disabled={!!ocupado || sujo || brancos} title={sujo ? "Salve antes de enviar" : brancos ? "Complete os campos em branco (____)" : undefined} onClick={async () => {
              const nomes = [p1, ...(socio ? [p2] : [])].map((p) => p.nome).filter(Boolean).join(" e ");
              if (!(await confirmar(`Enviar o termo aditivo nº ${a.numero} para assinatura?\n\nO documento vai para a Autentique e cada assinante recebe o link no WhatsApp: ${nomes || "o participante"} e a equipe (contratada e testemunhas), como no contrato.`, { ok: "Enviar para assinatura" }))) return;
              await fazer("aditivo_enviar", {}, "Aditivo enviado para assinatura.");
            }}>{ocupado === "aditivo_enviar" ? "Enviando…" : a.enviado_em ? "Reenviar para assinatura" : "Enviar para assinatura"}</button>
            <button style={ui.botaoPerigo} disabled={!!ocupado} onClick={async () => {
              if (!(await confirmar(`Cancelar o termo aditivo nº ${a.numero}?`, { ok: "Cancelar aditivo", cancelar: "Voltar", perigo: true }))) return;
              const r = await fazer("aditivo_cancelar", {}, "Aditivo cancelado.");
              if (!r.erro) onCancelado();
            }}>Cancelar aditivo</button>
          </div>
          {sujo && <div style={{ fontSize: 13, color: "var(--p-warn)", margin: "-8px 0 12px" }}>Há mudanças não salvas: o termo abaixo ainda é o da última versão salva.</div>}
          {!sujo && brancos && <div style={{ fontSize: 13, color: "var(--p-danger)", margin: "-8px 0 12px" }}>Ainda há campos em branco (____) no termo. Complete o texto ou os dados das partes e salve.</div>}
        </>
      )}

      {a.status === "enviado" && (
        <div style={{ ...ui.cartao, padding: "12px 14px" }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Assinaturas</div>
          {(a.assinaturas || []).map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 8, fontSize: 14, padding: "4px 0", flexWrap: "wrap" }}>
              <span style={{ flex: "1 1 200px" }}>{s.nome} <span style={{ color: "var(--p-muted)" }}>· {s.papel}</span></span>
              <span style={{ color: s.assinado_em ? "var(--success)" : s.recusado_em ? "var(--p-danger)" : "var(--p-muted)" }}>
                {s.assinado_em ? `assinou em ${dataBR(s.assinado_em)}` : s.recusado_em ? "recusou" : s.aviso ? s.aviso : s.avisado ? "link enviado" : "aguardando"}</span>
            </div>
          ))}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
            <button style={ui.botaoSecundario} disabled={!!ocupado} onClick={async () => {
              const assinou = (a.assinaturas || []).some((s) => s.assinado_em);
              if (!(await confirmar(`Editar o termo aditivo nº ${a.numero}?\n\nO documento sai da Autentique e os links enviados param de funcionar.${assinou ? " Quem já assinou vai precisar assinar de novo." : ""} Depois de editar, clique em Salvar e em Reenviar para assinatura.`, { ok: "Editar aditivo", cancelar: "Voltar" }))) return;
              await fazer("aditivo_reabrir", {}, "Aditivo de volta para edição. Ajuste o texto, salve e reenvie para assinatura.");
            }}>{ocupado === "aditivo_reabrir" ? "Abrindo…" : "Editar e reenviar"}</button>
            <button style={ui.botaoSecundario} disabled={!!ocupado} onClick={() => fazer("aditivo_verificar", {}, "Assinaturas conferidas na Autentique.")}>{ocupado === "aditivo_verificar" ? "Conferindo…" : "Verificar assinaturas"}</button>
            <button style={ui.botaoSecundario} disabled={!!ocupado} onClick={async () => {
              if (!(await confirmar("Reenviar pelo WhatsApp o link de quem ainda não assinou?", { ok: "Reenviar links" }))) return;
              fazer("aditivo_reenviar", {}, "Links reenviados.");
            }}>Reenviar links</button>
            {a.arquivo_path && <button style={ui.botaoSecundario} onClick={() => abrirPdf(a.arquivo_path!)}>PDF enviado</button>}
            <button style={ui.botaoPerigo} disabled={!!ocupado} onClick={async () => {
              if (!(await confirmar(`Cancelar o termo aditivo nº ${a.numero}?\n\nO documento é apagado da Autentique e os links enviados param de funcionar.`, { ok: "Cancelar aditivo", cancelar: "Voltar", perigo: true }))) return;
              const r = await fazer("aditivo_cancelar", {}, "Aditivo cancelado.");
              if (!r.erro) onCancelado();
            }}>Cancelar aditivo</button>
          </div>
        </div>
      )}
      {a.status === "assinado" && a.assinado_path && (
        <button className="cta-btn" style={{ ...ui.botao, marginBottom: 14 }} onClick={() => abrirPdf(a.assinado_path!)}>PDF assinado</button>
      )}

      <div style={{ fontWeight: 600, margin: "4px 0 6px" }}>Termo aditivo{revisao ? " (como vai para assinatura)" : ""}</div>
      <div style={{ background: "var(--paper, var(--p-card2))", border: "1px solid var(--p-line)", borderRadius: 10, padding: "16px 18px", whiteSpace: "pre-wrap", fontSize: 14, lineHeight: 1.6, maxHeight: "55vh", overflowY: "auto", color: "var(--p-text)" }}>
        {a.texto || "—"}
      </div>
    </div>
  );
}

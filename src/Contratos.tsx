// Administração > Contratos: contrato do membro NOVO (fluxo de 23/11/2026).
//   Aguardando formulário -> Em revisão (abre em tela inteira: Editar -> Salvar -> Enviar) -> Aguardando assinaturas
//   (Autentique: membro, Mennandro e testemunhas) -> Assinado (aí o membro recebe as boas-vindas do portal).
// Os dados pessoais e os PDFs só aparecem para administradores (armazenamento privado, link temporário).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar } from "./Visao";
import { Etiqueta } from "./Cabecalho";
import { CAMPOS as CAMPOS_FORM, PAGAMENTOS as PAG_NOVO, PAGAMENTOS_RENOVACAO as PAG_RENOV, Pessoa, VAZIO, type P } from "./FormularioContrato";
import { Aviso } from "./Aviso";
import { supabase } from "./supabase";
import { ui } from "./ui";

type Status = "aguardando_formulario" | "revisao" | "rascunho" | "enviado" | "assinado" | "cancelado";
type Assinatura = { nome: string; email?: string | null; papel: string; link: string | null; assinado_em: string | null; recusado_em: string | null; avisado: boolean; aviso?: string | null };
export type Contrato = {
  id: string; membro_id: string; status: Status; token: string; texto: string | null; socio: boolean;
  arquivo_path: string | null; assinado_path: string | null; enviado_em: string | null; assinado_em: string | null;
  formulario_enviado_em: string | null; formulario_respondido_em: string | null; whatsapp_erro: string | null;
  vigencia_inicio: string | null; vigencia_fim: string | null; renovacao_de: string | null;
  documento_lido?: { corrigido_em?: string; data_documento?: string } | null;
  dados?: { participantes: P[]; pagamento: string; dia_boleto?: string } | null;
  assinaturas: Assinatura[] | null; autentique_id: string | null; autentique_teste: boolean; verificado_em: string | null; criado_em: string; atualizado_em: string;
};
async function abrirPdfAssinado(caminho: string) {
  const { data } = await supabase.storage.from("contratos").createSignedUrl(caminho, 300);
  if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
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
const VERDE = "#1f9d55";
const diaLocal = (s: string) => { const [a, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(a, m - 1, d); };
const maisMeses = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, d.getDate());
const fmt = (d: Date) => d.toLocaleDateString("pt-BR");
export function vigencia(c: Pick<Contrato, "status" | "vigencia_inicio" | "vigencia_fim" | "assinado_em">) {
  if (c.status === "cancelado") return null;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const ini = c.vigencia_inicio ? diaLocal(c.vigencia_inicio) : c.assinado_em ? diaLocal(new Date(c.assinado_em).toLocaleDateString("sv-SE")) : null;
  const previsto = !ini;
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
function Vigencia({ c, grande }: { c: Contrato; grande?: boolean }) {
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
      {v.previsto ? "Previsto (se o membro assinar hoje): " : ""}{v.inicio} → {v.fim}
      <div style={{ color: v.cor, fontWeight: 650 }}>{v.previsto ? "Duração: 12 meses" : `Faltam ${v.falta}`}</div>
    </div>
  );
  return (
    <div style={{ ...ui.cartao, padding: "14px 16px", ...(v.previsto ? {} : { border: `1.5px solid ${v.cor}`, background: `color-mix(in srgb, ${v.cor} 8%, var(--p-card))` }) }}>
      <div style={{ fontWeight: 700, marginBottom: 8, color: v.previsto ? undefined : v.cor }}>Vigência do contrato{v.previsto ? " (previsão)" : ""}</div>
      <div style={{ display: "grid", gap: 4, fontSize: 14 }}>
        <div style={linha}><span style={{ color: "var(--p-muted)" }}>Data inicial</span><b>{v.inicio}</b></div>
        <div style={linha}><span style={{ color: "var(--p-muted)" }}>Data final</span><b>{v.fim}</b></div>
        <div style={linha}><span style={{ color: "var(--p-muted)" }}>{v.previsto ? "Duração" : "Tempo restante"}</span><b style={{ color: v.cor }}>{v.previsto ? "12 meses" : v.falta}</b></div>
      </div>
      {v.previsto && <div style={{ fontSize: 12.5, color: "var(--p-muted)", marginTop: 8 }}>A vigência começa no dia em que o membro assina (com sócio, quando os dois assinarem). As datas ficam fixas nesse momento.</div>}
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
  const [filtro, setFiltro] = useState<Status | "todos">("todos");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState<string | null>(null); // membro escolhido para receber o formulário
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState("");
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
  }
  useEffect(() => { carregar(); }, []);

  const membro = (id: string) => membros.find((m) => m.id === id);
  const contagem = useMemo(() => {
    const t: Record<string, number> = {};
    contratos.forEach((c) => { t[c.status] = (t[c.status] || 0) + 1; });
    return t;
  }, [contratos]);
  const visiveis = contratos.filter((c) => (filtro === "todos" ? c.status !== "cancelado" : c.status === filtro)
    && (!busca.trim() || `${membro(c.membro_id)?.nome} ${membro(c.membro_id)?.empresa}`.toLowerCase().includes(busca.trim().toLowerCase())));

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
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginBottom: 14 }}>
        {(["aguardando_formulario", "revisao", "enviado", "assinado"] as const).map((s) => (
          <button key={s} onClick={() => setFiltro(filtro === s ? "todos" : s)}
            style={{ ...ui.cartao, marginBottom: 0, padding: "14px 16px", textAlign: "left", cursor: "pointer", outline: filtro === s ? "2px solid var(--p-accent)" : "none" }}>
            <div style={{ fontSize: 26, fontWeight: 750, color: ROTULO[s].cor }}>{contagem[s] || 0}</div>
            <div style={{ fontSize: 13, color: "var(--p-muted)" }}>{ROTULO[s].t}</div>
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <input style={{ ...ui.input, flex: "1 1 260px" }} placeholder="Buscar membro ou empresa" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button className="cta-btn" style={ui.botao} onClick={() => { setMsg(null); setNovo(""); }}>+ Enviar formulário do contrato</button>
      </div>
      {pendencias.length > 0 && (
        <div style={{ ...ui.cartao, padding: "14px 16px", borderColor: "color-mix(in srgb, var(--p-accent) 35%, transparent)" }}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 8 }}>Precisa de você ({pendencias.length})</div>
          {pendencias.map((p, i) => (
            <div key={i} style={{ fontSize: 13.5, padding: "6px 0", borderTop: i ? "1px solid var(--p-line)" : "none" }}>
              <strong style={{ color: p.nivel === "erro" ? "var(--p-danger)" : "var(--p-text)" }}>{p.titulo}</strong>{p.quem ? ` · ${p.quem}` : ""}
              {p.detalhe && <div style={{ fontSize: 13, marginTop: 2 }}>{p.detalhe}</div>}
              {p.como && <div style={{ color: "var(--p-muted)", fontSize: 12.5 }}>{p.como}</div>}
            </div>
          ))}
        </div>
      )}

      {visiveis.map((c) => {
        const m = membro(c.membro_id);
        const ass = (c.assinaturas || []);
        const feitas = ass.filter((a) => a.assinado_em).length;
        const renovacao = contratos.find((x) => x.renovacao_de === c.id && x.status !== "cancelado");
        const v = c.status === "assinado" ? vigencia(c) : null;
        // Renovação de contrato antigo parada no formulário: dá para gerar de novo, já pelo documento (01/12/2026).
        const renovacaoParada = !!renovacao && renovacao.status === "aguardando_formulario" && !c.texto;
        const podeRenovar = !!v && !v.previsto && v.dias <= 60 && (!renovacao || renovacaoParada); // vencido ou faltando 60 dias ou menos
        return (
          <div key={c.id} style={{ ...ui.cartao, padding: "12px 16px", display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", cursor: c.texto ? "pointer" : "default" }}
            onClick={() => c.texto && setAberto(c.id)}>
            {m?.foto_url ? <img src={m.foto_url} alt="" style={{ width: 40, height: 40, borderRadius: 12, objectFit: "cover" }} />
              : <div style={{ width: 40, height: 40, borderRadius: 12, background: "var(--p-accent-bg)", color: "var(--p-accent-text)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 }}>{(m?.nome || "?")[0]}</div>}
            <div style={{ flex: "1 1 220px", minWidth: 0 }}>
              <div style={{ fontWeight: 650 }}>{m?.nome || "Membro"}{c.socio ? " + sócio" : ""}
                {c.renovacao_de && <span style={{ marginLeft: 8, fontSize: 11.5, fontWeight: 700, color: "var(--p-accent-text)", background: "var(--p-accent-bg)", borderRadius: 6, padding: "2px 7px" }}>Renovação</span>}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--p-muted)" }}>{m?.empresa || ""}</div>
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: ROTULO[c.status].cor, minWidth: 170 }}>
              {ROTULO[c.status].t}{c.status === "enviado" && ass.length ? ` · falta${ass.length - feitas === 1 ? "" : "m"} ${ass.length - feitas} de ${ass.length}` : ""}
              <div style={{ fontWeight: 500, color: "var(--p-muted)", fontSize: 12 }}>
                {c.status === "aguardando_formulario" && (c.whatsapp_erro ? `WhatsApp não enviado: ${c.whatsapp_erro}` : c.formulario_enviado_em ? `link enviado em ${dataBR(c.formulario_enviado_em)}` : "")}
                {c.status === "revisao" && c.formulario_respondido_em && `preenchido em ${dataBR(c.formulario_respondido_em)}`}
                {c.status === "enviado" && c.enviado_em && `enviado em ${dataBR(c.enviado_em)}`}
                {c.status === "assinado" && (c.documento_lido?.data_documento
                  ? <>contrato de {dataBR(c.documento_lido.data_documento)}<div style={{ fontSize: 11.5 }}>assinatura eletrônica em {dataBR(c.assinado_em)}</div></>
                  : c.vigencia_inicio ? `contrato de ${dataBR(c.vigencia_inicio)}` : c.assinado_em && `em ${dataBR(c.assinado_em)}`)}
              </div>
              {(c.status === "enviado" || c.status === "assinado") && <Vigencia c={c} />}
              {renovacao && <div style={{ fontSize: 12, fontWeight: 600, color: "var(--p-accent-text)", marginTop: 4 }}>Renovação: {ROTULO[renovacao.status].t.toLowerCase()}</div>}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} onClick={(e) => e.stopPropagation()}>
              {c.status === "aguardando_formulario" && <>
                <button style={ui.botaoSecundario} disabled={ocupado === c.id} onClick={() => acao(c, { acao: "reenviar_link", id: c.id }, `Link enviado para ${m?.nome}.`)}>{ocupado === c.id ? "Enviando..." : c.formulario_enviado_em ? "Reenviar link" : "Enviar link"}</button>
                <button style={ui.botaoSecundario} onClick={() => copiar(`${PORTAL}/#contrato/${c.token}`)}>Copiar link</button>
              </>}
              {podeRenovar && (
                <button className="cta-btn" style={{ ...ui.botao, padding: "8px 16px", fontSize: 13 }} disabled={ocupado === c.id} onClick={async () => {
                  const antigo = !c.texto;
                  if (!antigo && !confirm(antigo
                    ? `Gerar a renovação do contrato de ${m?.nome}?\n\nO portal lê o contrato assinado, puxa os dados do membro e abre a renovação para você revisar e editar (o que não estiver no documento fica em ____ para preencher). Nada é enviado agora.`
                    : `Gerar a renovação do contrato de ${m?.nome}?\n\nNovo contrato com os mesmos dados, sem taxa de adesão (só a mensalidade: 12x de R$ 1.835). Você revisa e envia para assinatura.`)) return;
                  const r = await acao(c, { acao: "renovar", id: c.id }, r0(antigo));
                  if (r.id && !r.formulario) setAberto(String(r.id));
                  else if (r.formulario) setMsg({ tipo: "erro", texto: "Não deu para ler o contrato assinado. A renovação ficou pelo formulário: clique em \"Enviar link\" quando quiser." });
                }}>{ocupado === c.id ? "Lendo o contrato..." : "Revisar e renovar"}</button>
              )}
              {!c.texto && c.assinado_path && <button style={ui.botaoSecundario} onClick={() => abrirPdfAssinado(c.assinado_path!)}>PDF assinado</button>}
              {c.texto && <button className={c.status === "revisao" ? "cta-btn" : undefined} style={c.status === "revisao" ? { ...ui.botao, padding: "8px 16px", fontSize: 13 } : ui.botaoSecundario} onClick={() => setAberto(c.id)}>{c.status === "revisao" ? "Revisar" : "Abrir"}</button>}
              {c.status !== "cancelado" && c.status !== "assinado" && (
                <button style={ui.botaoPerigo} onClick={() => confirm(`Cancelar o contrato de ${m?.nome}?`) && acao(c, { acao: "cancelar", id: c.id }, "Contrato cancelado.")}>Cancelar</button>
              )}
            </div>
          </div>
        );
      })}
      {!visiveis.length && <div style={ui.aviso}>{contratos.length ? "Nenhum contrato nesta situação." : "Nenhum contrato ainda. Quando um membro novo for cadastrado, o contrato dele aparece aqui."}</div>}

      {novo !== null && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(20,24,34,.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, zIndex: 50 }} onClick={() => setNovo(null)}>
          <div style={{ background: "var(--p-card)", borderRadius: 18, padding: "26px 22px", maxWidth: 520, width: "100%" }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h2 style={{ fontSize: 21, fontWeight: 700, margin: "0 0 8px", color: "var(--p-text)" }}>Enviar formulário do contrato</h2>
            <p style={{ fontSize: 14, color: "var(--p-muted)", margin: "0 0 14px" }}>Só para membro novo. Ele recebe no WhatsApp o link para preencher os dados do contrato.</p>
            <label style={ui.label}>Membro</label>
            <select style={{ ...ui.input, marginBottom: 14 }} value={novo} onChange={(e) => setNovo(e.target.value)}>
              <option value="">Escolha...</option>
              {membros.map((m) => <option key={m.id} value={m.id}>{m.nome}{m.empresa ? ` · ${m.empresa}` : ""}{m.telefone_whatsapp ? "" : " (sem WhatsApp)"}</option>)}
            </select>
            <div style={{ display: "flex", gap: 10 }}>
              <button style={{ ...ui.botaoSecundario, flex: 1 }} onClick={() => setNovo(null)}>Voltar</button>
              <button className="cta-btn" style={{ ...ui.botao, flex: 2 }} disabled={!novo || ocupado === "novo"} onClick={async () => {
                const r = await acao(null, { acao: "convidar", membro_id: novo }, `Formulário enviado para ${membro(novo)?.nome}.`);
                if (!r.erro) setNovo(null);
              }}>{ocupado === "novo" ? "Enviando..." : "Enviar no WhatsApp"}</button>
            </div>
          </div>
        </div>
      )}

      {contratoAberto && (
        <TelaContrato c={contratoAberto} nome={membro(contratoAberto.membro_id)?.nome || "Membro"} foto={membro(contratoAberto.membro_id)?.foto_url} empresa={membro(contratoAberto.membro_id)?.empresa} msg={msg} ocupado={ocupado === contratoAberto.id}
          onFechar={() => { setAberto(null); setMsg(null); }} onAcao={acao} onCopiar={copiar} onSalvo={carregar} setMsg={setMsg} />
      )}
      {/* Todo aviso (erro ou sucesso) aparece fixo no rodapé, à vista mesmo com a tela rolada. */}
      <Aviso msg={msg} onFechar={fecharAviso} />
    </main>
  );
}

// Tela inteira do contrato: ler, Editar -> Salvar, Enviar para assinatura, acompanhar as assinaturas.
// Dados do contrato em revisão: os mesmos campos do formulário do membro, já preenchidos (na renovação de contrato antigo,
// com o que o portal leu do PDF assinado). "Gerar contrato" refaz o texto com os dados novos.
function DadosContrato({ c, onSalvo, setMsg }: { c: Contrato; onSalvo: () => Promise<void>; setMsg: (m: { tipo: "ok" | "erro"; texto: string } | null) => void }) {
  const limpa = (p?: Partial<P>): P => { const x = { ...VAZIO }; for (const [k] of CAMPOS_FORM) { const v = String(p?.[k] ?? ""); x[k] = v.replace(/_{3,}/g, "").trim() ? v : ""; } return x; };
  const ps = c.dados?.participantes || [];
  const [p1, setP1] = useState<P>(limpa(ps[0]));
  const [p2, setP2] = useState<P>(limpa(ps[1]));
  const [socio, setSocio] = useState(ps.length > 1);
  const renov = !!c.renovacao_de;
  const [pagamento, setPagamento] = useState(c.dados?.pagamento || (renov ? "renovacao" : ""));
  const [dia, setDia] = useState(c.dados?.dia_boleto || "");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const faltando = [p1, ...(socio ? [p2] : [])].some((p) => CAMPOS_FORM.some(([k]) => !p[k].trim())) || ((pagamento === "boleto" || pagamento === "renovacao") && !dia);
  const [aberto, setAberto] = useState(faltando);

  async function gerar() {
    setErro("");
    const pessoas = socio ? [p1, p2] : [p1];
    for (const [i, p] of pessoas.entries()) {
      const falta = CAMPOS_FORM.find(([k]) => !p[k].trim());
      if (falta) { setErro(`Preencha "${falta[1]}"${socio ? ` do ${i + 1}º participante` : ""}.`); return; }
    }
    if (!pagamento) { setErro("Escolha a forma de pagamento."); return; }
    if ((pagamento === "boleto" || pagamento === "renovacao") && !dia) { setErro("Escolha o dia do boleto."); return; }
    setSalvando(true);
    const r = await chamar({ acao: "salvar_dados", id: c.id, dados: { participantes: pessoas, pagamento, dia_boleto: dia || undefined } });
    setSalvando(false);
    if (r.erro) { setErro(r.erro); return; }
    setAberto(false);
    setMsg({ tipo: "ok", texto: "Contrato gerado com os dados. Confira o texto abaixo e envie para assinatura." });
    await onSalvo();
  }

  if (!aberto) return (
    <div style={{ ...ui.cartao, padding: "12px 16px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 220px", fontSize: 14 }}><b>Dados do contrato</b> · {(c.dados?.participantes || []).map((p) => p.nome).join(" e ")}{c.dados?.dia_boleto ? ` · boleto dia ${c.dados.dia_boleto}` : ""}</div>
      <button style={ui.botaoSecundario} onClick={() => setAberto(true)}>Editar dados</button>
    </div>
  );
  return (
    <div style={{ ...ui.cartao, padding: "18px 16px" }}>
      <div style={{ fontWeight: 700, fontSize: 17, marginBottom: 4 }}>Dados do contrato{renov ? " · renovação" : ""}</div>
      <div style={{ fontSize: 13, color: "var(--p-muted)", marginBottom: 12 }}>
        {renov ? "Preenchido com o que estava no contrato assinado. Confira, complete o que faltar e clique em Gerar contrato." : "Confira e ajuste os dados. Ao gerar, o texto do contrato é refeito."}
      </div>
      <Pessoa p={p1} onChange={setP1} titulo={socio ? "1º participante" : undefined} />
      <label style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 600, cursor: "pointer", margin: "0 0 12px" }}>
        <input type="checkbox" checked={socio} onChange={(e) => setSocio(e.target.checked)} style={{ width: 20, height: 20 }} /> Com sócio(a)
      </label>
      {socio && <Pessoa p={p2} onChange={setP2} titulo="2º participante" />}
      <div style={{ ...ui.cartao, padding: "16px 18px" }}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>Forma de pagamento</div>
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
        <button className="cta-btn" style={{ ...ui.botao, padding: "11px 20px" }} disabled={salvando} onClick={gerar}>{salvando ? "Gerando..." : "Gerar contrato"}</button>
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
        <button className="tc-voltar" aria-label="Voltar para a lista de contratos" title="Voltar" onClick={() => (editando && texto !== c.texto && !confirm("Sair sem salvar as alterações?")) ? null : onFechar()}>←</button>
        <Avatar src={foto} nome={nome} tam={42} raio="50%" />
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <div className="tc-nome">{nome}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3, flexWrap: "wrap" }}>
            <Etiqueta cor={ROTULO[c.status].cor}>{ROTULO[c.status].t}</Etiqueta>
            {c.renovacao_de && <Etiqueta cor="var(--p-accent-text)">Renovação</Etiqueta>}
            {empresa && <span className="tc-empresa">{empresa}</span>}
          </div>
        </div>
        <div className="tc-acoes">
          {c.status === "revisao" && !editando && (
            <button className="cta-btn" style={{ ...ui.botao, padding: "10px 20px", fontSize: 14.5 }} disabled={ocupado} onClick={() => {
              if (confirm(`Enviar o contrato de ${nome} para assinatura?\n\nVai para a Autentique e cada assinante (membro, Mennandro e testemunhas) recebe o link no WhatsApp.`))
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
              ...(c.status === "enviado" ? [["Reenviar links de assinatura", () => { setMenu(false); onAcao(c, { acao: "reenviar_assinatura", id: c.id }, "Links reenviados no WhatsApp para quem ainda não assinou."); }] as [string, () => void]] : []),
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
          {c.status !== "aguardando_formulario" && <Vigencia c={c} grande />}
          {ass.length > 0 && (
            <div style={{ ...ui.cartao, padding: "14px 16px" }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Assinaturas</div>
              {ass.map((a, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderTop: i ? "1px solid var(--p-line)" : "none", flexWrap: "wrap" }}>
                  <div style={{ flex: "1 1 200px" }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{a.nome}</div>
                    <div style={{ fontSize: 12, color: "var(--p-muted)" }}>{a.papel}</div>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 650, color: a.assinado_em ? "var(--p-accent-text)" : a.recusado_em ? "var(--p-danger)" : "var(--p-warn)" }}>
                    {a.assinado_em ? `✓ Assinou em ${dataBR(a.assinado_em, true)}` : a.recusado_em ? "Recusou" : a.aviso ? `Aguardando · ${a.aviso}` : a.avisado ? "Aguardando · link enviado (WhatsApp e e-mail)" : a.email ? "Aguardando · link enviado por e-mail" : "Aguardando · sem WhatsApp, copie o link"}
                  </div>
                  {!a.assinado_em && a.link && <button style={ui.botaoSecundario} onClick={() => onCopiar(a.link!)}>Copiar link</button>}
                </div>
              ))}
              {c.verificado_em && <div style={{ fontSize: 12, color: "var(--p-muted)", marginTop: 6 }}>Conferido na Autentique em {dataBR(c.verificado_em, true)}. O portal confere sozinho a cada 10 minutos.</div>}
            </div>
          )}
          {c.status === "revisao" && !editando && c.dados && <DadosContrato key={`${c.id}-${c.atualizado_em}`} c={c} onSalvo={onSalvo} setMsg={setMsg} />}
          {c.status === "revisao" && !editando && (
            <div className="tc-guia">
              <b>{c.renovacao_de ? "Renovação, sem taxa de adesão." : "Contrato em revisão."}</b>{" "}
              Confira os dados acima e o texto abaixo; o que está <b style={{ color: "#C62828" }}>em vermelho</b> muda de um membro para outro.
              Para mudar uma cláusula, use <b>⋯ › Editar texto do contrato</b>. O envio só libera quando não houver nenhum <b style={{ color: "#C62828" }}>____</b>.
            </div>
          )}
          {editando ? (
            <textarea value={texto} onChange={(e) => setTexto(e.target.value)} spellCheck
              style={{ ...ui.input, minHeight: "70vh", fontSize: 15, lineHeight: 1.6, padding: "18px 18px", borderRadius: 16, resize: "vertical" }} />
          ) : (
            <article style={{ background: "#fff", color: "#1a1a1a", borderRadius: 16, boxShadow: "var(--p-shadow)", border: "1px solid var(--p-line)", padding: "clamp(20px, 5vw, 56px)", fontSize: 14.5, lineHeight: 1.65 }}>
              {(() => {
                const fimCabecalho = blocos.findIndex((x) => /^De outro lado/.test(x));
                return blocos.map((b, i) => {
                  const titulo = i === 0, forte = titulo || /^CLÁUSULA/.test(b) || /^(\dº PARTICIPANTE|De um lado|De outro lado a CONTRATADA:)/.test(b);
                  // O que muda de um membro para outro (dados do membro, valores e data) fica em vermelho para a revisão.
                  const dadosMembro = i > 0 && (fimCabecalho < 0 || i < fimCabecalho) && /:\s/.test(b) && !/^De um lado/.test(b);
                  const revisar = dadosMembro || /^(5\.1\.|6\.[1-4]\.)\s/.test(b) || /^Salvador, capital/.test(b);
                  const estilo = { margin: titulo ? "0 0 18px" : "0 0 10px", whiteSpace: "pre-wrap" as const, fontWeight: forte ? 700 : 400, textAlign: (titulo ? "center" : "left") as "center" | "left", fontSize: titulo ? 16.5 : undefined, marginTop: /^CLÁUSULA/.test(b) ? 18 : undefined };
                  if (!revisar) return <p key={i} style={estilo}>{b}</p>;
                  return (
                    <p key={i} style={{ ...estilo, color: "#C62828", background: "#FDECEC", borderLeft: "3px solid #E53935", borderRadius: 6, padding: "6px 10px" }}>
                      {dadosMembro ? b.split("\n").map((l, j) => {
                        const k = l.indexOf(": ");
                        return <span key={j}>{j > 0 && "\n"}{k > 0 ? <><span style={{ color: "#1a1a1a" }}>{l.slice(0, k + 2)}</span><b>{l.slice(k + 2)}</b></> : l}</span>;
                      }) : b}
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

const CSS_TC = `
.tc-barra{display:flex;align-items:center;gap:14px;padding:14px clamp(14px,3vw,32px);border-bottom:1px solid var(--p-line);background:var(--p-card);box-shadow:0 6px 18px -14px rgba(0,0,0,.35);flex-wrap:wrap}
.tc-voltar{width:40px;height:40px;border-radius:50%;border:1px solid var(--p-line2);background:var(--p-card);color:var(--p-text);font-size:19px;cursor:pointer;flex:none;display:flex;align-items:center;justify-content:center}
.tc-voltar:hover,.tc-mais:hover{background:var(--p-card2)}
.tc-nome{font-size:19px;font-weight:750;letter-spacing:-.015em;color:var(--p-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-empresa{font-size:13px;color:var(--p-muted)}
.tc-acoes{display:flex;align-items:center;gap:10px;margin-left:auto}
.tc-mais{width:40px;height:40px;border-radius:50%;border:1px solid var(--p-line2);background:var(--p-card);color:var(--p-text);font-size:20px;line-height:1;cursor:pointer}
.tc-menu{position:absolute;right:0;top:46px;min-width:240px;background:var(--p-card);border:1px solid var(--p-line);border-radius:14px;box-shadow:var(--p-shadow);padding:6px;z-index:5;display:flex;flex-direction:column}
.tc-menu button{background:none;border:0;text-align:left;padding:10px 12px;border-radius:10px;font:inherit;font-size:14px;color:var(--p-text);cursor:pointer}
.tc-menu button:hover{background:var(--p-card2)}
.tc-guia{font-size:14px;line-height:1.55;color:var(--p-text2);background:color-mix(in srgb,var(--p-accent) 6%,var(--p-card));border:1px solid color-mix(in srgb,var(--p-accent) 25%,transparent);border-left:4px solid var(--p-accent);border-radius:14px;padding:12px 16px;margin:0 0 14px}
@media (max-width:640px){.tc-acoes{margin-left:0;width:100%}.tc-acoes .cta-btn{flex:1}}
`;

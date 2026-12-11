// Indicações (Fase 2 · Etapa 3, parte 1 — 29/11/2026). Sem cashback ainda (etapa 9) e sem Kommo ainda (etapa 1.2).
// Membro: indicar, compartilhar com textos prontos, acompanhar o status de cada indicação e ver o ranking.
// Equipe (Administração › Indicações): todas as indicações, mudar o status e anotar; dados-modelo marcados "Exemplo".
import { AdminCashback, MeuCashback, REGRAS_RESUMO, POTENCIAL_POR_INDICACAO, brl } from "./Cashback";
import { useLembrar } from "./lembrar";
import { Cabecalho, Abas, MaisAcoes } from "./Cabecalho";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";

type Status = "indicado" | "em_conversa" | "visitou" | "virou_membro" | "nao_avancou";
type Indicacao = { id: string; membro_id: string; nome: string; whatsapp: string; empresa: string | null; motivo: string | null; status: Status;
  observacao_equipe?: string | null; exemplo: boolean; criado_em: string; atualizado_em: string };
type Ranking = { id: string; nome: string; foto_url: string | null; convertidas: number; total: number };
// Indicação conta no potencial enquanto está em andamento e dentro dos 12 meses do registro (regulamento, item 5).
const emAberto = (i: { status: string; criado_em: string }) => !["virou_membro", "nao_avancou"].includes(i.status) && Date.now() - new Date(i.criado_em).getTime() < 365 * 86400000;
type Textos = { link_base: string; codigo: string; politica: string; textos: { nome: string; texto: string }[]; membro_nome?: string; membro_whatsapp?: string | null; whatsapp_ecossistema?: string | null };

export const ETAPAS: { id: Status; rotulo: string }[] = [
  { id: "indicado", rotulo: "Indicado" }, { id: "em_conversa", rotulo: "Em conversa" }, { id: "visitou", rotulo: "Visitou / evento" }, { id: "virou_membro", rotulo: "Virou membro" },
];
const ROTULO: Record<Status, string> = { indicado: "Indicado", em_conversa: "Em conversa", visitou: "Visitou / evento", virou_membro: "Virou membro", nao_avancou: "Não avançou" };

export async function indicacoesLiberada(): Promise<boolean> {
  const { data } = await supabase.rpc("indicacoes_liberada");
  return !!data;
}
const primeiro = (n: string) => (n || "").trim().split(/\s+/)[0] || "";
const soNum = (t: string) => (t || "").replace(/\D/g, "");
const foneBonito = (t: string) => { const d = soNum(t).replace(/^55(?=\d{10,11}$)/, ""); return d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : t; };
const data = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const iniciais = (n: string) => n.replace(/^Exemplo · /, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

const CSS = `
.in h1{ margin:0 0 6px; font-size:30px; line-height:1.15; font-weight:600; letter-spacing:-.022em; color:var(--p-text) }
.in-topo{ display:flex; gap:16px; align-items:flex-end; justify-content:space-between; flex-wrap:wrap }
.in-topo p{ margin:0; color:var(--p-muted); font-size:16px; max-width:640px; line-height:1.5 }
.in-grade{ display:grid; grid-template-columns:1.25fr 1fr; gap:18px; align-items:start; margin-top:18px }
.in-card{ background:var(--surface-card); border:1px solid var(--border); border-radius:var(--radius-md); padding:var(--card-pad); color:var(--text-primary) }
/* Lista no padrão DataList: um card, linhas de 56px com divisória, hover em surface-raised. */
.in-lista{ background:var(--surface-card); border:1px solid var(--border); border-radius:var(--radius-md); color:var(--text-primary) }
.in-lista > .in-item{ padding:8px 20px; min-height:var(--row-height); box-sizing:border-box; border-top:1px solid var(--border); transition:background-color .12s }
.in-lista > .in-item:first-child{ border-top:0 } .in-lista > .in-item:hover{ background:var(--surface-raised) }
.in-lista > .in-vazio{ padding:20px; color:var(--text-secondary); font-size:14px }
.in-lista strong{ font-size:15px; font-weight:600 }
.in-card h2{ margin:0 0 4px; font-size:18px; line-height:26px; font-weight:600 }
.in-sub{ margin:0 0 14px; color:var(--p-muted); font-size:14px; line-height:1.5 }
.in-chips{ display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px }
.in-chip{ border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text2); border-radius:6px; padding:6px 13px; font:inherit; font-size:13px; font-weight:600; cursor:pointer }
.in-chip.on{ background:var(--p-accent-bg); border-color:transparent; color:var(--p-accent-text) }
.in-texto{ white-space:pre-wrap; background:var(--p-hover); border-radius:10px; padding:14px; font-size:14.5px; line-height:1.55; color:var(--p-text) }
.in-acoes{ display:flex; gap:8px; flex-wrap:wrap; margin-top:12px }
.in-item{ display:flex; gap:12px; align-items:center; padding:12px 0; border-top:1px solid var(--p-line) }
.in-item:first-child{ border-top:0 }
.in-av{ width:40px; height:40px; border-radius:50%; flex:0 0 auto; background:var(--p-accent-bg); color:var(--p-accent-text); display:flex; align-items:center; justify-content:center; font-weight:700; font-size:14px; object-fit:cover }
.in-passos{ display:flex; gap:4px; margin-top:6px }
.in-passo{ height:5px; flex:1; border-radius:3px; background:var(--p-line2) }
.in-passo.on{ background:var(--p-accent) }
.in-tag{ font-size:11.5px; font-weight:700; border-radius:6px; padding:3px 9px; white-space:nowrap }
.in-ex{ font-size:10.5px; font-weight:700; color:var(--warning); background:color-mix(in srgb, var(--warning) 16%, transparent); border-radius:6px; padding:2px 6px; margin-left:6px }
.in-modal{ position:fixed; inset:0; background:var(--overlay); display:flex; align-items:center; justify-content:center; z-index:60; padding:16px }
.in-form{ background:var(--p-card); border-radius:10px; padding:24px; width:min(480px,100%); max-height:92vh; overflow:auto; color:var(--p-text) }
.in-form label{ font-size:13px; font-weight:600; color:var(--p-text2); display:block; margin:12px 0 6px }
.in-form label.in-check{ font-weight:400; margin:14px 0 0 }
.in-check{ display:flex; gap:10px; align-items:flex-start; margin-top:14px; font-size:14px; line-height:1.45; color:var(--p-text2); cursor:pointer }
.in-etapa{ display:flex; align-items:center; gap:10px; margin:6px 0 8px; font-size:15px }
.in-num{ width:24px; height:24px; border-radius:50%; background:var(--p-accent-bg); color:var(--p-accent-text); display:inline-flex; align-items:center; justify-content:center; font-size:13px; font-weight:700; flex:0 0 auto }
.in-num.ok{ background:var(--success); color:var(--text-on-inverse) }
.in-campos label{ font-size:13px; font-weight:600; color:var(--p-text2); display:block; margin:12px 0 6px }
.in-campos label.in-check{ font-weight:400; margin:14px 0 0; display:flex }
.in-bloco{ margin-top:16px; padding-top:14px; border-top:1px solid var(--p-line) }
.in-bloco.off{ opacity:.45 }
.in-rank{ display:flex; align-items:center; gap:12px; padding:9px 0 }
.in-pos{ width:26px; text-align:center; font-weight:800; color:var(--p-muted) }
.in-pos.p1{ color:var(--warning) } .in-pos.p2{ color:var(--text-secondary) } .in-pos.p3{ color:var(--warning) }
@media (max-width:900px){ .in-grade{ grid-template-columns:1fr } }
@media (max-width:640px){ .in h1{ font-size:28px } .in-card{ padding:18px } }
`;

function corStatus(s: Status) {
  if (s === "virou_membro") return { background: "var(--p-accent-bg)", color: "var(--p-accent-text)" };
  if (s === "nao_avancou") return { background: "var(--p-hover)", color: "var(--p-muted)" };
  return { background: "color-mix(in srgb, var(--accent) 13%, transparent)", color: "var(--accent-text)" };
}
function Passos({ s }: { s: Status }) {
  const n = s === "nao_avancou" ? 0 : ETAPAS.findIndex((e) => e.id === s) + 1;
  return <div className="in-passos" aria-label={ROTULO[s]}>{ETAPAS.map((e, i) => <span key={e.id} className={`in-passo${i < n ? " on" : ""}`} />)}</div>;
}

// ---------------- Membro ----------------
export function Indicacoes({ somenteVer = false, membroId }: { somenteVer?: boolean; membroId?: string }) {
  const [lista, setLista] = useState<Indicacao[]>([]);
  const [ranking, setRanking] = useState<Ranking[]>([]);
  const [tx, setTx] = useState<Textos | null>(null);
  const [modelo, setModelo] = useState(0);
  const [proprio, setProprio] = useState("");
  const [usarProprio, setUsarProprio] = useState(false);
  const [form, setForm] = useState<{ nome: string; whatsapp: string; empresa: string; motivo: string; sabe: boolean } | null>(null);
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [cashbackAberto, setCashbackAberto] = useState(false);
  const [realizados, setRealizados] = useState<Record<string, number>>({});
  useEffect(() => { supabase.rpc("meu_cashback").then(({ data }) => setCashbackAberto(!!(data as { liberado?: boolean } | null)?.liberado)); }, []);

  async function carregar() {
    let q = supabase.from("indicacoes").select("*").eq("exemplo", false).order("criado_em", { ascending: false });
    if (membroId) q = q.eq("membro_id", membroId);
    const [{ data: l }, { data: r }, { data: t }] = await Promise.all([q, supabase.rpc("ranking_indicacoes_v2"), supabase.rpc("indicacao_textos")]);
    setLista((l as Indicacao[]) || []);
    setRanking((r as Ranking[]) || []);
    if (t) setTx(t as Textos);
  }
  useEffect(() => { carregar(); }, [membroId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Link de indicação (aprovado em 29/11): abre o WhatsApp do Ecossistema com a mensagem pronta, identificando o membro
  // pelo nome e pelo WhatsApp dele. A conversa cai no Kommo como lead.
  const link = !tx ? "" : tx.whatsapp_ecossistema
    ? `https://wa.me/${tx.whatsapp_ecossistema}?text=${encodeURIComponent(`Olá! Vim pela indicação de ${tx.membro_nome || "um membro"}${tx.membro_whatsapp ? ` (${foneBonito(tx.membro_whatsapp)})` : ""} e quero conhecer o Ecossistema Master Business.`)}`
    : `${tx.link_base}${tx.link_base.includes("?") ? "&" : "?"}indicacao=${tx.codigo}`;
  const convertidas = lista.filter((i) => i.status === "virou_membro").length;

  // Fluxo (05/12/2026, pedido do Rodrigo + regulamento, itens 3 e 4.1): 1) preenche a indicação; 2) escolhe a mensagem;
  // 3) "Enviar pelo WhatsApp" registra a indicação e abre o WhatsApp no número do indicado com a mensagem pronta.
  const f = form || { nome: "", whatsapp: "", empresa: "", motivo: "", sabe: false };
  const passo1ok = f.nome.trim().length >= 2 && soNum(f.whatsapp).length >= 10 && f.sabe;
  const msgIndicado = useMemo(() => {
    const base = usarProprio ? proprio : (tx?.textos[modelo]?.texto || "");
    const n = primeiro(f.nome);
    const comNome = n ? base.replaceAll("{nome}", n)
      : base.replace(/^\{nome\},\s*(\S)/, (_m, c: string) => c.toUpperCase()).replace(/,\s*\{nome\}/g, "").replaceAll("{nome}", "");
    return comNome.trim() ? `${comNome.trim()}\n\n${link}` : "";
  }, [usarProprio, proprio, tx, modelo, f.nome, link]);
  async function indicarEEnviar() {
    if (!passo1ok || !msgIndicado) return;
    const fone = soNum(f.whatsapp);
    const url = `https://wa.me/${fone.length <= 11 ? "55" : ""}${fone}?text=${encodeURIComponent(msgIndicado)}`;
    const janela = window.open("", "_blank"); // abre já no clique (o navegador bloqueia janela aberta depois de esperar)
    setEnviando(true); setMsg("");
    const { data: r, error } = await supabase.rpc("indicar", { p_nome: f.nome, p_whatsapp: f.whatsapp, p_empresa: f.empresa, p_motivo: f.motivo, p_sabe: f.sabe });
    setEnviando(false);
    const res = r as { ok?: boolean; erro?: string } | null;
    if (error || !res?.ok) { janela?.close(); setMsg(res?.erro || "Não foi possível registrar agora. Tente de novo em instantes."); return; }
    if (janela) janela.location.href = url; else window.location.href = url;
    setOk(`Indicação de ${primeiro(f.nome)} registrada. Envie a mensagem no WhatsApp que abriu; a equipe do Ecossistema faz o contato e você acompanha aqui.`);
    setForm(null); setUsarProprio(false); setProprio(""); carregar();
  }

  return (
    <div className="in">
      <style>{CSS}</style>
      <Cabecalho caminho={["Portal", "Negócios"]} titulo="Indicações"
        descricao="Conhece um empresário que tem tudo a ver com o Ecossistema? Indique aqui. A equipe faz o contato e você acompanha cada passo."
        acao={!somenteVer && <button style={ui.botao} onClick={() => document.getElementById("in-indicar")?.scrollIntoView({ behavior: "smooth", block: "start" })}>Indicar alguém</button>} />
      {ok && <div style={{ ...ui.ok, marginTop: 14 }}>{ok}</div>}

      <div className="in-grade">
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {!somenteVer && <section className="in-card" id="in-indicar">
            <h2>Indicar alguém</h2>
            <p className="in-sub">Primeiro registre a indicação, depois envie a mensagem. A indicação só vale registrada antes do contato da pessoa com o Ecossistema.</p>

            <div className="in-etapa"><span className={`in-num${passo1ok ? " ok" : ""}`}>{passo1ok ? "✓" : "1"}</span><b>Quem você está indicando</b></div>
            <div className="in-campos">
              <label>Nome</label>
              <input style={ui.input} value={f.nome} onChange={(e) => setForm({ ...f, nome: e.target.value })} />
              <label>WhatsApp (com DDD)</label>
              <input style={ui.input} inputMode="tel" value={f.whatsapp} onChange={(e) => setForm({ ...f, whatsapp: soNum(e.target.value).slice(0, 13) })} placeholder="71 99999-9999" />
              {f.whatsapp && <div style={{ fontSize: 12.5, color: soNum(f.whatsapp).length >= 10 ? "var(--p-muted)" : "var(--p-danger)", marginTop: 4 }}>{foneBonito(f.whatsapp)}</div>}
              <label>Empresa (opcional)</label>
              <input style={ui.input} value={f.empresa} onChange={(e) => setForm({ ...f, empresa: e.target.value })} />
              <label>Por que essa pessoa combina com o Ecossistema? (opcional)</label>
              <textarea style={{ ...ui.input, minHeight: 70, resize: "vertical" }} value={f.motivo} onChange={(e) => setForm({ ...f, motivo: e.target.value })} />
              <label className="in-check"><input type="checkbox" checked={f.sabe} onChange={(e) => setForm({ ...f, sabe: e.target.checked })} style={{ marginTop: 3 }} />
                <span>A pessoa sabe que estou indicando ela e topa receber o contato da equipe.</span></label>
            </div>

            <div className={`in-bloco${passo1ok ? "" : " off"}`} aria-disabled={!passo1ok}>
              <div className="in-etapa"><span className="in-num">2</span><b>Mensagem para {primeiro(f.nome) || "a pessoa"}</b></div>
              {!passo1ok && <div className="in-sub" style={{ margin: "0 0 8px" }}>Preencha a etapa 1 para liberar a mensagem.</div>}
              <div className="in-chips">
                {(tx?.textos || []).map((t, i) => <button key={t.nome} disabled={!passo1ok} className={`in-chip${!usarProprio && modelo === i ? " on" : ""}`} onClick={() => { setUsarProprio(false); setModelo(i); }}>{t.nome}</button>)}
                <button disabled={!passo1ok} className={`in-chip${usarProprio ? " on" : ""}`} onClick={() => setUsarProprio(true)}>Meu texto</button>
              </div>
              {usarProprio && <textarea disabled={!passo1ok} style={{ ...ui.input, minHeight: 110, marginTop: 4, resize: "vertical" }} value={proprio} onChange={(e) => setProprio(e.target.value)} placeholder="Escreva com as suas palavras. Use {nome} para colocar o nome da pessoa." />}
              <div className="in-texto" style={{ marginTop: 10, overflowWrap: "anywhere" }}>{msgIndicado ? (link ? msgIndicado.replace(link, "🔗 link para falar com o Ecossistema") : msgIndicado) : "Escreva o seu texto acima."}</div>

              <div className="in-etapa" style={{ marginTop: 14 }}><span className="in-num">3</span><b>Enviar e registrar</b></div>
              {msg && <div style={{ ...ui.erro, marginBottom: 10 }}>{msg}</div>}
              <button style={{ ...ui.botao, background: "var(--accent)", color: "var(--text-on-accent)", border: 0 }} disabled={!passo1ok || !msgIndicado || enviando} onClick={indicarEEnviar}>
                {enviando ? "Registrando…" : "Enviar pelo WhatsApp"}</button>
              <div style={{ fontSize: 12.5, color: "var(--p-muted)", marginTop: 6 }}>Ao tocar, a indicação é registrada e o WhatsApp abre no número de {primeiro(f.nome) || "quem você indicou"} com a mensagem pronta.</div>
            </div>
          </section>}

          <section className="in-card">
            <h2>Minhas indicações</h2>
            <p className="in-sub">{lista.length ? `${lista.length} indicaç${lista.length > 1 ? "ões" : "ão"} · ${convertidas} virou${convertidas === 1 ? "" : "ram"} membro` : "Quando você indicar alguém, o andamento aparece aqui."}</p>
            {lista.map((i) => (
              <div key={i.id} className="in-item">
                <span className="in-av">{iniciais(i.nome)}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
                    <strong style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.nome}</strong>
                    <span className="in-tag" style={corStatus(i.status)}>{ROTULO[i.status]}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--p-muted)", marginTop: 2 }}>{[i.empresa, `indicado em ${data(i.criado_em)}`].filter(Boolean).join(" · ")}</div>
                  {!somenteVer && (i.status === "virou_membro"
                    ? <div style={{ fontSize: 12.5, marginTop: 2, color: "var(--p-accent-text)", fontWeight: 600 }}>Cashback realizado: {brl(realizados[i.id] || 0)}</div>
                    : emAberto(i) ? <div style={{ fontSize: 12.5, marginTop: 2, color: "var(--p-muted)" }}>Cashback em potencial: {brl(POTENCIAL_POR_INDICACAO)}</div> : null)}
                  <Passos s={i.status} />
                </div>
              </div>
            ))}
          </section>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {!somenteVer && <MeuCashback emAndamento={lista.filter((i) => !i.exemplo && emAberto(i)).length} onDados={(d) => setRealizados(Object.fromEntries(d.historico.filter((h) => h.indicacao_id).reduce((m, h) => m.set(h.indicacao_id!, (m.get(h.indicacao_id!) || 0) + h.valor), new Map<string, number>())))} />}
          <section className="in-card">
            <h2>Ranking</h2>
            <p className="in-sub">Ordem: quem tem mais indicações que viraram membro; no empate, quem tem mais indicações em andamento.</p>
            {ranking.length === 0 && <div style={{ fontSize: 14, color: "var(--p-muted)" }}>O ranking começa com a primeira indicação que virar membro. Pode ser a sua.</div>}
            {ranking.map((r, n) => (
              <div key={r.id} className="in-rank">
                <span className={`in-pos p${n + 1}`}>{n + 1}º</span>
                {r.foto_url ? <img className="in-av" src={r.foto_url} alt="" /> : <span className="in-av">{iniciais(r.nome)}</span>}
                <strong style={{ flex: 1, fontSize: 14.5 }}>{r.nome}</strong>
                <span style={{ fontSize: 12.5, color: "var(--p-muted)", textAlign: "right" }}>{r.total} indicaç{r.total === 1 ? "ão" : "ões"}<br /><b style={{ color: "var(--p-accent-text)" }}>{r.convertidas} virou{r.convertidas === 1 ? "" : "ram"} membro</b></span>
              </div>
            ))}
          </section>
          <section className="in-card">
            <h2>Como funciona</h2>
            <ol style={{ margin: "4px 0 12px", paddingLeft: 20, fontSize: 14.5, lineHeight: 1.6, color: "var(--p-text2)" }}>
              <li>Você preenche a indicação e envia a mensagem pelo WhatsApp.</li>
              <li>A equipe do Ecossistema faz o contato.</li>
              <li>Você acompanha: em conversa, visitou um evento, virou membro.</li>
            </ol>
            {cashbackAberto
              ? <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.55, color: "var(--p-text2)" }}>{REGRAS_RESUMO.map((r) => <li key={r}>{r}</li>)}</ul>
              : <p className="in-sub" style={{ margin: 0 }}>{tx?.politica}</p>}
          </section>
        </div>
      </div>

    </div>
  );
}

// ---------------- Equipe ----------------
export function AdminIndicacoes() {
  const [lista, setLista] = useState<(Indicacao & { quem?: string })[]>([]);
  const [filtro, setFiltro] = useState<Status | "todas">("todas");
  const [liberada, setLiberada] = useState(false);
  const [confirma, setConfirma] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  const [parte, setParte] = useLembrar<"indicacoes" | "cashback">("indic-parte", "indicacoes");

  async function carregar() {
    const { data: l } = await supabase.from("indicacoes").select("*").order("criado_em", { ascending: false }).limit(500);
    const ids = [...new Set(((l as Indicacao[]) || []).map((i) => i.membro_id))];
    const { data: ms } = ids.length ? await supabase.from("membros").select("id,nome").in("id", ids) : { data: [] };
    const nomes = Object.fromEntries(((ms as { id: string; nome: string }[]) || []).map((m) => [m.id, m.nome]));
    setLista(((l as Indicacao[]) || []).map((i) => ({ ...i, quem: nomes[i.membro_id] })));
    setLiberada(await indicacoesLiberada());
  }
  useEffect(() => { carregar(); }, []);
  const visiveis = lista.filter((i) => filtro === "todas" || i.status === filtro);
  const conta = (s: Status) => lista.filter((i) => i.status === s).length;

  async function mudar(i: Indicacao, campos: Partial<Indicacao>) {
    setLista((l) => l.map((x) => x.id === i.id ? { ...x, ...campos } : x));
    await supabase.from("indicacoes").update(campos).eq("id", i.id);
  }
  async function liberar() {
    const { error } = await supabase.from("portal_config").update({ valor: JSON.stringify({ liberada: true }), atualizado_em: new Date().toISOString() }).eq("chave", "indicacoes");
    if (!error) setLiberada(true);
    setConfirma(false);
  }

  return (
    <div className="in">
      <style>{CSS}</style>
      <Abas itens={[["indicacoes", "Indicações", lista.length], ["cashback", "Cashback"]] as const} ativa={parte} onTrocar={setParte} />
      {parte === "cashback" ? <AdminCashback /> : <>
      <section className="in-card" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <div>
            <h2>Indicações dos membros</h2>
            <p className="in-sub" style={{ margin: 0 }}>{liberada ? "A aba Indicações está liberada para os membros." : "A aba Indicações ainda está visível só para a equipe."} Linhas marcadas "Exemplo" são dados-modelo e somem na primeira indicação real.</p>
          </div>
          {!liberada && (confirma
            ? <span style={{ display: "flex", gap: 8 }}><button style={ui.botao} onClick={liberar}>Confirmar: liberar para os membros</button><button style={ui.botaoSecundario} onClick={() => setConfirma(false)}>Cancelar</button></span>
            : <button style={ui.botaoSecundario} onClick={() => setConfirma(true)}>Liberar aba para os membros</button>)}
        </div>
        <div className="in-chips" style={{ marginTop: 14, marginBottom: 0 }}>
          <button className={`in-chip${filtro === "todas" ? " on" : ""}`} onClick={() => setFiltro("todas")}>Todas ({lista.length})</button>
          {([...ETAPAS.map((e) => e.id), "nao_avancou"] as Status[]).map((s) => <button key={s} className={`in-chip${filtro === s ? " on" : ""}`} onClick={() => setFiltro(s)}>{ROTULO[s]} ({conta(s)})</button>)}
        </div>
      </section>
      <section className="in-lista">
        {visiveis.length === 0 && <div className="in-vazio">Nenhuma indicação aqui.</div>}
        {visiveis.map((i) => (
          <div key={i.id} className="in-item" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
            <span className="in-av">{iniciais(i.nome)}</span>
            <div style={{ flex: "1 1 260px", minWidth: 0 }}>
              <strong style={{ fontSize: 15 }}>{i.nome.replace(/^Exemplo · /, "")}</strong>{i.exemplo && <span className="in-ex">Exemplo</span>}
              <div style={{ fontSize: 13, color: "var(--p-muted)", marginTop: 2 }}>
                {[i.empresa, foneBonito(i.whatsapp), `indicado por ${i.quem || "membro"} em ${data(i.criado_em)}`].filter(Boolean).join(" · ")}
              </div>
              {i.motivo && <div style={{ fontSize: 13.5, color: "var(--p-text2)", marginTop: 6, lineHeight: 1.45 }}>“{i.motivo}”</div>}
              {aberta === i.id && (
                <textarea style={{ ...ui.input, minHeight: 70, marginTop: 8, fontSize: 14 }} defaultValue={i.observacao_equipe || ""} placeholder="Anotação da equipe (o membro não vê)"
                  onBlur={(e) => mudar(i, { observacao_equipe: e.target.value.trim() || null })} />
              )}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <select style={{ ...ui.input, width: "auto", minHeight: "var(--control-sm)", height: "var(--control-sm)", padding: "0 10px", fontSize: 13 }} value={i.status} onChange={(e) => mudar(i, { status: e.target.value as Status })}>
                {([...ETAPAS.map((e) => e.id), "nao_avancou"] as Status[]).map((s) => <option key={s} value={s}>{ROTULO[s]}</option>)}
              </select>
              <a style={{ ...ui.botaoLinha, textDecoration: "none" }} href={`https://wa.me/${soNum(i.whatsapp).length <= 11 ? "55" : ""}${soNum(i.whatsapp)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
              <MaisAcoes pequeno itens={[{ t: aberta === i.id ? "Fechar anotação" : i.observacao_equipe ? "Ver anotação" : "Anotar", f: () => setAberta(aberta === i.id ? null : i.id) }]} />
            </div>
          </div>
        ))}
      </section>
      </>}
    </div>
  );
}

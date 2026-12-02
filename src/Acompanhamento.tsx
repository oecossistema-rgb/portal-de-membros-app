// Acompanhamento (Fase 2 · Etapas 4 a 6 — 29/11/2026): carteiras dos mentores, termômetro, reuniões com resumo,
// compromissos, interações e jornada do membro. Sem gravação: só o resumo do Zoom (ou digitado pela equipe).
// Equipe: AdminAcompanhamento (Carteiras · Reuniões · Mentores) + ficha do membro com a jornada.
// Membro: MinhasReunioes e MinhaJornada (só aparecem depois de liberadas).
import { avisar } from "./confirmar";
import { useEffect, useMemo, useState } from "react";
import { irPara, useLembrar } from "./lembrar";
import { Abas } from "./Cabecalho";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { Ic, type IconeV } from "./Visao";

type Linha = {
  id: string; nome: string; empresa: string | null; foto_url: string | null; telefone_whatsapp: string | null;
  mentor_id: string | null; mentor_nome: string | null; origem: "auto" | "manual" | "ia" | null;
  ultima_reuniao: string | null; proxima_reuniao: string | null; compromissos_abertos: number; compromissos_vencidos: number;
  ultimo_acesso: string | null; presencas_90d: number; contrato_fim: string | null; ultima_interacao: string | null;
  alertas: string[]; aguardando: string[]; termometro: "verde" | "amarelo" | "vermelho";
};
type Mentor = { membro_id: string; link_reuniao: string | null; email_zoom: string | null; perfil?: string | null; ativo: boolean; ordem: number; membros: { nome: string; foto_url: string | null } | null };
type Compromisso = { id: string; reuniao_id: string | null; membro_id: string; responsavel: "membro" | "mentor" | "equipe"; texto: string; prazo: string | null; feito_em: string | null; exemplo: boolean };
type Reuniao = {
  id: string; membro_id: string; mentor_id: string | null; quando: string; duracao_min: number | null; status: "agendada" | "realizada" | "cancelada";
  fonte: "manual" | "zoom" | "agendamento"; titulo: string | null; assuntos: string[]; decisoes: string[]; proximos_passos: string[];
  notas_internas: string | null; resumo_original: string | null; visivel_membro: boolean; exemplo: boolean;
};
type Evento = { tipo: string; quando: string; titulo: string; texto: string | null; exemplo?: boolean };
type Pessoa = { id: string; nome: string; foto_url: string | null };

const primeiro = (n?: string | null) => (n || "").trim().split(/\s+/)[0] || "";
const dia = (iso?: string | null) => iso ? new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
const diaHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const haDias = (iso?: string | null) => {
  if (!iso) return null;
  const d = Math.floor((Date.now() - new Date(iso.length === 10 ? iso + "T12:00:00" : iso).getTime()) / 864e5);
  return d <= 0 ? "hoje" : d === 1 ? "ontem" : `há ${d} dias`;
};
const COR = { verde: "#16A34A", amarelo: "#D97706", vermelho: "#DC2626" } as const;
const ROTULO_COR = { verde: "Em dia", amarelo: "Atenção", vermelho: "Precisa de contato" } as const;
const ICONE: Record<string, IconeV> = { entrada: "seta", contrato: "info", onboarding: "foguete", reuniao: "play", compromisso: "check", evento: "cal", oferta: "tag", ajuda: "aperto", indicacao: "estrela", interacao: "rede" };
const TIPO_INTERACAO: [string, string][] = [["ligacao", "Ligação"], ["almoco", "Almoço"], ["mensagem", "Mensagem"], ["visita", "Visita"], ["evento", "Conversa em evento"], ["outro", "Outro"]];
const RESP: Record<string, string> = { membro: "Membro", mentor: "Mentor", equipe: "Equipe" };

const CSS = `
.ac h2{ margin:0 0 4px; font-size:22px; font-weight:700; letter-spacing:-.01em; color:var(--p-text) }
.ac-sub{ color:var(--p-muted); font-size:14.5px; line-height:1.5; margin:0 0 14px; max-width:760px }
.ac-tabs{ display:flex; gap:6px; flex-wrap:wrap; margin:0 0 16px }
.ac-tab{ border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text2); border-radius:6px; padding:7px 14px; font:inherit; font-size:13.5px; font-weight:600; cursor:pointer }
.ac-tab.on{ background:var(--p-accent-bg); border-color:transparent; color:var(--p-accent-text) }
.ac-kpis{ display:grid; grid-template-columns:repeat(4,1fr); gap:12px; margin-bottom:14px }
.ac-kpi{ background:var(--p-card); border:1px solid var(--p-line); border-radius:10px; padding:14px 16px; cursor:pointer; text-align:left; font:inherit; color:var(--p-text) }
.ac-kpi.on{ box-shadow:0 0 0 2px var(--p-accent) }
.ac-kpi b{ display:block; font-size:26px; font-weight:700; letter-spacing:-.02em }
.ac-kpi span{ font-size:13px; color:var(--p-muted) }
.ac-filtros{ display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px; align-items:center }
.ac-filtros select, .ac-filtros input{ padding:8px 12px; border-radius:10px; border:1px solid var(--p-line2); background:var(--p-field); color:var(--p-text); font:inherit; font-size:14px }
.ac-lista{ display:flex; flex-direction:column; gap:8px }
.ac-linha{ background:var(--p-card); border:1px solid var(--p-line); border-radius:10px; padding:14px 16px; display:grid; grid-template-columns:auto 1.6fr 1fr 1fr auto; gap:14px; align-items:center; color:var(--p-text) }
.ac-av{ width:40px; height:40px; border-radius:50%; object-fit:cover; background:var(--p-accent-bg); color:var(--p-accent-text); display:flex; align-items:center; justify-content:center; font-weight:700; font-size:14px; flex:0 0 auto }
.ac-nome{ font-weight:600; font-size:15px }
.ac-mini{ font-size:12.5px; color:var(--p-muted); line-height:1.45 }
.ac-term{ display:inline-flex; align-items:center; gap:6px; font-size:12.5px; font-weight:700; border-radius:6px; padding:3px 10px; white-space:nowrap }
.ac-alertas{ display:flex; flex-wrap:wrap; gap:4px; margin-top:4px }
.ac-alerta{ font-size:11.5px; border-radius:6px; padding:2px 7px; background:var(--p-hover); color:var(--p-text2) }
.ac-ex{ font-size:10.5px; font-weight:700; color:#B45309; background:color-mix(in srgb, #F59E0B 16%, transparent); border-radius:6px; padding:2px 6px; margin-left:6px }
.ac-card{ background:var(--p-card); border:1px solid var(--p-line); border-radius:10px; padding:18px; color:var(--p-text); margin-bottom:10px }
.ac-bloco{ margin-top:10px }
.ac-bloco h4{ margin:0 0 6px; font-size:12.5px; text-transform:uppercase; letter-spacing:.04em; color:var(--p-muted); font-weight:700 }
.ac-bloco ul{ margin:0; padding-left:18px; font-size:14.5px; line-height:1.55 }
.ac-comp{ display:flex; gap:10px; align-items:flex-start; padding:8px 0; border-top:1px solid var(--p-line); font-size:14.5px; line-height:1.45 }
.ac-comp:first-child{ border-top:0 }
.ac-comp.feito .t{ text-decoration:line-through; color:var(--p-muted) }
.ac-modal{ position:fixed; inset:0; background:rgba(0,0,0,.45); display:flex; align-items:flex-start; justify-content:center; z-index:60; padding:24px 16px; overflow:auto }
.ac-form{ background:var(--p-card); border-radius:10px; padding:24px; width:min(760px,100%); color:var(--p-text) }
.ac-form label.t{ font-size:13px; font-weight:600; color:var(--p-text2); display:block; margin:14px 0 6px }
.ac-grid2{ display:grid; grid-template-columns:1fr 1fr; gap:12px }
.ac-tl{ position:relative; padding-left:28px }
.ac-tl:before{ content:""; position:absolute; left:11px; top:6px; bottom:6px; width:2px; background:var(--p-line) }
.ac-ev{ position:relative; padding:0 0 16px }
.ac-ev .i{ position:absolute; left:-28px; top:0; width:24px; height:24px; border-radius:50%; background:var(--p-card); border:1px solid var(--p-line2); display:flex; align-items:center; justify-content:center; font-size:12px }
.ac-ev .d{ font-size:12px; color:var(--p-muted) }
.ac-ev .ti{ font-size:14.5px; font-weight:600 }
.ac-ev .tx{ font-size:13.5px; color:var(--p-text2); line-height:1.5 }
.ac-mentor{ display:flex; gap:14px; align-items:center }
@media (max-width:900px){ .ac-kpis{ grid-template-columns:repeat(2,1fr) } .ac-linha{ grid-template-columns:auto 1fr; } .ac-linha .c3, .ac-linha .c4{ grid-column:2 } .ac-linha .c5{ grid-column:1 / -1 } .ac-grid2{ grid-template-columns:1fr } }
`;

function Av({ p, size = 40 }: { p: { nome: string; foto_url: string | null } | null; size?: number }) {
  const st = { width: size, height: size, fontSize: size * 0.35 };
  if (!p) return <span className="ac-av" style={st}>?</span>;
  if (p.foto_url) return <img className="ac-av" style={st} src={p.foto_url} alt="" />;
  return <span className="ac-av" style={st}>{p.nome.split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase()}</span>;
}
function Termometro({ t }: { t: Linha["termometro"] }) {
  return <span className="ac-term" style={{ background: `color-mix(in srgb, ${COR[t]} 13%, transparent)`, color: COR[t] }}>● {ROTULO_COR[t]}</span>;
}
const listaTexto = (v: string) => v.split("\n").map((x) => x.replace(/^[-•*\s]+/, "").trim()).filter(Boolean);

/* ======================================================================================= */
/* EQUIPE                                                                                   */
/* ======================================================================================= */
export function AdminAcompanhamento({ admin = true }: { admin?: boolean }) {
  const [aba, setAba] = useLembrar<"carteiras" | "reunioes" | "mentores">("acomp-aba", "carteiras");
  useEffect(() => { const f = () => setAba("reunioes"); window.addEventListener("portal:agendar", f); return () => window.removeEventListener("portal:agendar", f); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [mentores, setMentores] = useState<Mentor[]>([]);
  const [ficha, setFicha] = useLembrar<string | null>("acomp-ficha", null);
  const [carregando, setCarregando] = useState(true);

  async function carregar() {
    const [t, m] = await Promise.all([
      supabase.rpc("carteira_termometro"),
      supabase.from("mentores").select("membro_id, link_reuniao, email_zoom, perfil, ativo, ordem, membros(nome, foto_url)").order("ordem"),
    ]);
    setLinhas((t.data as Linha[]) || []);
    setMentores((m.data as unknown as Mentor[]) || []);
    setCarregando(false);
  }
  useEffect(() => { carregar(); }, []);

  return (
    <div className="ac">
      <style>{CSS}</style>
      <Abas itens={[["carteiras", "Carteiras e termômetro"], ["reunioes", "Reuniões"], ["mentores", "Mentores"]] as const} ativa={aba} onTrocar={setAba} />
      {carregando ? <div style={ui.aviso}>Carregando…</div> : <>
        {aba === "carteiras" && <Carteiras linhas={linhas} mentores={mentores} admin={admin} onFicha={setFicha} onMudou={carregar} />}
        {aba === "reunioes" && <Reunioes mentores={mentores} linhas={linhas} onFicha={setFicha} />}
        {aba === "mentores" && <Mentores mentores={mentores} linhas={linhas} admin={admin} onMudou={carregar} />}
      </>}
      {ficha && <Ficha membroId={ficha} linha={linhas.find((l) => l.id === ficha) || null} mentores={mentores} onFechar={() => { setFicha(null); carregar(); }} />}
    </div>
  );
}

function Carteiras({ linhas, mentores, admin, onFicha, onMudou }: { linhas: Linha[]; mentores: Mentor[]; admin: boolean; onFicha: (id: string) => void; onMudou: () => void }) {
  const [filtro, setFiltro] = useState<"todos" | "sem" | "vermelho" | "amarelo">("todos");
  const [mentor, setMentor] = useState("");
  const [busca, setBusca] = useState("");
  const [msg, setMsg] = useState("");
  const [distribuir, setDistribuir] = useState(false);
  const conta = {
    todos: linhas.length, sem: linhas.filter((l) => !l.mentor_id).length,
    vermelho: linhas.filter((l) => l.termometro === "vermelho").length, amarelo: linhas.filter((l) => l.termometro === "amarelo").length,
  };
  const vis = useMemo(() => linhas.filter((l) =>
    (filtro === "todos" || (filtro === "sem" ? !l.mentor_id : l.termometro === filtro)) &&
    (!mentor || l.mentor_id === mentor) &&
    (!busca || `${l.nome} ${l.empresa || ""}`.toLowerCase().includes(busca.toLowerCase()))), [linhas, filtro, mentor, busca]);
  const aguardando = linhas[0]?.aguardando || [];

  async function trocar(l: Linha, novo: string) {
    setMsg("");
    const { data } = await supabase.rpc("definir_mentor", { p_membro: l.id, p_mentor: novo || null });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) { setMsg(r?.erro || "Não foi possível mudar o mentor."); return; }
    onMudou();
  }

  return <>
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 420px" }}>
        <h2>Carteiras dos mentores</h2>
        <p className="ac-sub">A IA distribui cada membro para o mentor mais indicado, olhando tudo o que o portal sabe dele. Depois que as reuniões começam, vale quem mais se reúne com o membro. Ajuste manual prevalece sobre tudo. O termômetro soma os sinais de alerta de cada membro.</p>
      </div>
      {admin && <button style={ui.botao} onClick={() => setDistribuir(true)}>Distribuir com IA</button>}
    </div>
    {distribuir && <DistribuirIA mentores={mentores} onFechar={(mudou) => { setDistribuir(false); if (mudou) onMudou(); }} />}
    {aguardando.length > 0 && <div style={{ ...ui.cartao, padding: "12px 16px", fontSize: 13.5, color: "var(--p-text2)" }}>
      <b>Ainda não entram no termômetro:</b> {aguardando.join(" · ")}. Assim que esses dados começarem a chegar, os alertas passam a contar sozinhos.
    </div>}
    <div className="ac-kpis">
      {([["todos", "Membros acompanhados"], ["sem", "Sem responsável"], ["vermelho", "Precisam de contato"], ["amarelo", "Pedem atenção"]] as const).map(([id, r]) => (
        <button key={id} className={`ac-kpi${filtro === id ? " on" : ""}`} onClick={() => setFiltro(id)}>
          <b style={id === "vermelho" ? { color: COR.vermelho } : id === "amarelo" ? { color: COR.amarelo } : undefined}>{conta[id]}</b><span>{r}</span>
        </button>
      ))}
    </div>
    <div className="ac-filtros">
      <select value={mentor} onChange={(e) => setMentor(e.target.value)}>
        <option value="">Todos os mentores</option>
        {mentores.map((m) => <option key={m.membro_id} value={m.membro_id}>{m.membros?.nome}</option>)}
      </select>
      <input placeholder="Buscar membro ou empresa" value={busca} onChange={(e) => setBusca(e.target.value)} />
    </div>
    {msg && <div style={ui.erro}>{msg}</div>}
    <div className="ac-lista">
      {vis.map((l) => (
        <div className="ac-linha" key={l.id}>
          <Av p={l} />
          <div>
            <div className="ac-nome">{l.nome}</div>
            <div className="ac-mini">{l.empresa || "—"}</div>
            {l.alertas.length > 0 && <div className="ac-alertas">{l.alertas.map((a) => <span key={a} className="ac-alerta">{a}</span>)}</div>}
          </div>
          <div className="c3">
            <Termometro t={l.termometro} />
            <div className="ac-mini" style={{ marginTop: 4 }}>
              Última reunião: {l.ultima_reuniao ? `${dia(l.ultima_reuniao)} (${haDias(l.ultima_reuniao)})` : "—"}<br />
              {l.proxima_reuniao && <>Próxima: {dia(l.proxima_reuniao)}<br /></>}
              Compromissos em aberto: {l.compromissos_abertos}{l.compromissos_vencidos > 0 && <b style={{ color: COR.vermelho }}> · {l.compromissos_vencidos} vencido(s)</b>}
            </div>
          </div>
          <div className="c4">
            {admin ? (
              <select value={l.mentor_id || ""} onChange={(e) => trocar(l, e.target.value)} style={{ ...ui.input, padding: "7px 10px", fontSize: 13.5 }} aria-label="Mentor">
                <option value="">{l.mentor_id ? "Voltar ao automático" : "Sem responsável"}</option>
                {mentores.filter((m) => m.ativo).map((m) => <option key={m.membro_id} value={m.membro_id}>{m.membros?.nome}</option>)}
              </select>
            ) : <div className="ac-mini">{l.mentor_nome || "Sem responsável"}</div>}
            <div className="ac-mini" style={{ marginTop: 4 }}>{l.mentor_id ? (l.origem === "manual" ? "Definido pela equipe" : l.origem === "ia" ? "Distribuído pela IA" : "Automático pelas reuniões") : "Aguardando a primeira reunião"}</div>
          </div>
          <div className="c5"><button style={ui.botaoSecundario} onClick={() => onFicha(l.id)}>Abrir ficha</button></div>
        </div>
      ))}
      {!vis.length && <div style={ui.aviso}>Nenhum membro neste filtro.</div>}
    </div>
  </>;
}

function Reunioes({ mentores, linhas, onFicha }: { mentores: Mentor[]; linhas: Linha[]; onFicha: (id: string) => void }) {
  const [lista, setLista] = useState<Reuniao[]>([]);
  const [comps, setComps] = useState<Compromisso[]>([]);
  const [nova, setNova] = useState(false);
  const [agendar, setAgendar] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  useEffect(() => { // botão "Agendar reunião" do topo abre o agendamento direto
    const abrir = () => { try { if (sessionStorage.getItem("portal-lembrar:acomp-agendar") === "true") { sessionStorage.removeItem("portal-lembrar:acomp-agendar"); setAgendar(true); } } catch { /* */ } };
    abrir(); window.addEventListener("portal:agendar", abrir); return () => window.removeEventListener("portal:agendar", abrir);
  }, []);
  const nomes = useMemo(() => Object.fromEntries(linhas.map((l) => [l.id, l])), [linhas]);
  const nomeMentor = (id: string | null) => mentores.find((m) => m.membro_id === id)?.membros?.nome || "Mentor não definido";
  async function carregar() {
    const [r, c] = await Promise.all([
      supabase.from("reunioes").select("*").order("quando", { ascending: false }).limit(200),
      supabase.from("compromissos").select("*").order("prazo", { ascending: true, nullsFirst: false }),
    ]);
    setLista((r.data as Reuniao[]) || []);
    setComps((c.data as Compromisso[]) || []);
  }
  useEffect(() => { carregar(); }, []);
  const temExemplo = lista.some((r) => r.exemplo);
  return <>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
      <div>
        <h2>Reuniões</h2>
        <p className="ac-sub">Quando o Zoom termina o resumo de uma reunião, ela aparece aqui sozinha, já organizada. Nada é gravado. Reuniões fora do Zoom podem ser registradas à mão.</p>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button style={ui.botao} onClick={() => setAgendar(true)}>+ Agendar reunião</button>
        <button style={ui.botaoSecundario} onClick={() => setNova(true)}>Registrar reunião feita</button>
      </div>
    </div>
    {agendar && <AgendarPelaEquipe linhas={linhas} onFechar={(ok) => { setAgendar(false); if (ok) carregar(); }} />}
    {temExemplo && <div style={{ ...ui.cartao, padding: "12px 16px", fontSize: 13.5 }}><span className="ac-ex" style={{ marginLeft: 0 }}>Exemplo</span> As reuniões marcadas como exemplo servem só para ver a tela. Só a equipe vê, não contam no termômetro e somem quando chegar a primeira reunião real.</div>}
    {lista.map((r) => {
      const ks = comps.filter((k) => k.reuniao_id === r.id);
      const m = nomes[r.membro_id];
      const abre = aberta === r.id;
      return (
        <div className="ac-card" key={r.id}>
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <Av p={m ? { nome: m.nome, foto_url: m.foto_url } : null} size={36} />
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontWeight: 600 }}>{r.titulo || "Reunião"}{r.exemplo && <span className="ac-ex">Exemplo</span>}</div>
              <div className="ac-mini">{m?.nome || "Membro"} · com {primeiro(nomeMentor(r.mentor_id))} · {diaHora(r.quando)}{r.duracao_min ? ` · ${r.duracao_min} min` : ""} · {r.status === "agendada" ? "Agendada" : r.status === "cancelada" ? "Cancelada" : r.fonte === "zoom" ? "Resumo do Zoom" : "Registrada pela equipe"}</div>
            </div>
            <button style={ui.botaoSecundario} onClick={() => setAberta(abre ? null : r.id)}>{abre ? "Fechar" : "Ver resumo"}</button>
            <button style={ui.botaoSecundario} onClick={() => onFicha(r.membro_id)}>Ficha</button>
          </div>
          {abre && <DetalheReuniao r={r} ks={ks} equipe onMudou={carregar} />}
        </div>
      );
    })}
    {!lista.length && <div style={ui.aviso}>Nenhuma reunião ainda. A primeira reunião do Zoom com resumo chega aqui sozinha.</div>}
    {nova && <NovaReuniao linhas={linhas} mentores={mentores} onFechar={(ok) => { setNova(false); if (ok) carregar(); }} />}
  </>;
}

function DetalheReuniao({ r, ks, equipe, onMudou }: { r: Reuniao; ks: Compromisso[]; equipe?: boolean; onMudou?: () => void }) {
  async function marcar(k: Compromisso) {
    if (k.exemplo) return;
    await supabase.from("compromissos").update({ feito_em: k.feito_em ? null : new Date().toISOString() }).eq("id", k.id);
    onMudou?.();
  }
  async function visivel() {
    await supabase.from("reunioes").update({ visivel_membro: !r.visivel_membro }).eq("id", r.id);
    onMudou?.();
  }
  const Bloco = ({ t, l }: { t: string; l: string[] }) => l.length ? <div className="ac-bloco"><h4>{t}</h4><ul>{l.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null;
  return <div style={{ marginTop: 6 }}>
    {equipe && <Bloco t="Assuntos" l={r.assuntos} />}
    <Bloco t="Decisões" l={r.decisoes} />
    <Bloco t="Próximos passos" l={r.proximos_passos} />
    {ks.length > 0 && <div className="ac-bloco"><h4>Compromissos</h4>{ks.map((k) => (
      <div key={k.id} className={`ac-comp${k.feito_em ? " feito" : ""}`}>
        <input type="checkbox" checked={!!k.feito_em} onChange={() => marcar(k)} disabled={k.exemplo} aria-label="Feito" />
        <div style={{ flex: 1 }}><span className="t">{k.texto}</span><div className="ac-mini">{RESP[k.responsavel]}{k.prazo ? ` · até ${dia(k.prazo)}` : ""}{k.feito_em ? ` · feito em ${dia(k.feito_em)}` : k.prazo && k.prazo < new Date().toISOString().slice(0, 10) ? " · vencido" : ""}</div></div>
      </div>))}</div>}
    {equipe && r.notas_internas && <div className="ac-bloco"><h4>Notas internas (o membro não vê)</h4><div style={{ fontSize: 14.5, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{r.notas_internas}</div></div>}
    {equipe && !r.exemplo && <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button style={ui.botaoSecundario} onClick={visivel}>{r.visivel_membro ? "Esconder do membro" : "Mostrar ao membro"}</button>
      <span className="ac-mini" style={{ alignSelf: "center" }}>{r.visivel_membro ? "O membro vê decisões, próximos passos e compromissos." : "O membro não vê esta reunião."}</span>
    </div>}
  </div>;
}

// Equipe agenda uma reunião para um membro (escolhe o membro, o mentor e um horário livre).
function AgendarPelaEquipe({ linhas, membroFixo, onFechar }: { linhas: Linha[]; membroFixo?: string; onFechar: (ok: boolean) => void }) {
  const [membro, setMembro] = useState(membroFixo || "");
  const [feito, setFeito] = useState(false);
  const l = linhas.find((x) => x.id === membro);
  return (
    <div className="ac-modal" onClick={(e) => e.target === e.currentTarget && onFechar(feito)}>
      <div className="ac-card" style={{ width: "min(640px,100%)", margin: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Agendar reunião</h2>
          <button style={ui.botaoSecundario} onClick={() => onFechar(feito)}>Fechar</button>
        </div>
        {!membroFixo && <>
          <label style={ui.label}>Membro</label>
          <select style={{ ...ui.input, marginBottom: 14 }} value={membro} onChange={(e) => setMembro(e.target.value)}>
            <option value="">Escolha o membro</option>
            {linhas.map((x) => <option key={x.id} value={x.id}>{x.nome}{x.empresa ? ` · ${x.empresa}` : ""}</option>)}
          </select>
        </>}
        {l?.proxima_reuniao && <div style={{ ...ui.erro, marginBottom: 10 }}>Esse membro já tem reunião marcada em {diaHora(l.proxima_reuniao)}.</div>}
        {membro && <Agendar key={membro} membroId={membro} mentorSugerido={l?.mentor_id} mentorFixo={null} temMarcada={false} onFeito={() => setFeito(true)} />}
      </div>
    </div>
  );
}

function NovaReuniao({ linhas, mentores, onFechar, membroFixo }: { linhas: Linha[]; mentores: Mentor[]; onFechar: (ok: boolean) => void; membroFixo?: string }) {
  const agora = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  const [f, setF] = useState({ membro: membroFixo || "", mentor: "", quando: agora, status: "realizada", resumo: "", titulo: "", assuntos: "", decisoes: "", passos: "", notas: "", visivel: true });
  const [comps, setComps] = useState<{ responsavel: string; texto: string; prazo: string }[]>([]);
  const [msg, setMsg] = useState("");
  const [ia, setIa] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  async function organizar() {
    setMsg(""); setIa(true);
    const { data, error } = await supabase.functions.invoke("zoom-resumo", { body: { organizar: f.resumo } });
    setIa(false);
    const r = data as { ok?: boolean; erro?: string; titulo?: string; assuntos?: string[]; decisoes?: string[]; proximos_passos?: string[]; compromissos?: { responsavel: string; texto: string; prazo: string | null }[]; notas_internas?: string | null } | null;
    if (error || !r?.ok) { setMsg(r?.erro || "Não foi possível organizar agora. Preencha à mão ou tente de novo."); return; }
    setF((x) => ({ ...x, titulo: r.titulo || x.titulo, assuntos: (r.assuntos || []).join("\n"), decisoes: (r.decisoes || []).join("\n"), passos: (r.proximos_passos || []).join("\n"), notas: r.notas_internas || "" }));
    setComps((r.compromissos || []).map((c) => ({ responsavel: c.responsavel, texto: c.texto, prazo: c.prazo || "" })));
  }
  async function salvar() {
    setMsg("");
    if (!f.membro) { setMsg("Escolha o membro."); return; }
    setSalvando(true);
    const { data: r, error } = await supabase.from("reunioes").insert({
      membro_id: f.membro, mentor_id: f.mentor || null, quando: new Date(f.quando).toISOString(), status: f.status, fonte: "manual",
      titulo: f.titulo.trim() || (f.status === "agendada" ? "Reunião agendada" : "Reunião de acompanhamento"),
      assuntos: listaTexto(f.assuntos), decisoes: listaTexto(f.decisoes), proximos_passos: listaTexto(f.passos),
      notas_internas: f.notas.trim() || null, visivel_membro: f.visivel,
    }).select("id").single();
    if (error || !r) { setSalvando(false); setMsg("Não foi possível salvar. Confira se você tem permissão para este membro."); return; }
    const ks = comps.filter((c) => c.texto.trim().length >= 2);
    if (ks.length) await supabase.from("compromissos").insert(ks.map((c) => ({ reuniao_id: r.id, membro_id: f.membro, responsavel: c.responsavel, texto: c.texto.trim(), prazo: c.prazo || null })));
    setSalvando(false);
    onFechar(true);
  }
  return (
    <div className="ac-modal" onClick={(e) => e.target === e.currentTarget && onFechar(false)}>
      <div className="ac-form">
        <h2>Registrar reunião</h2>
        <p className="ac-sub" style={{ marginBottom: 0 }}>Para reuniões fora do Zoom, ou para agendar a próxima. Cole o resumo e a IA organiza; você confere antes de salvar.</p>
        <div className="ac-grid2">
          <div><label className="t">Membro</label>
            <select style={ui.input} value={f.membro} onChange={(e) => set("membro", e.target.value)} disabled={!!membroFixo}>
              <option value="">Escolha…</option>{linhas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </select></div>
          <div><label className="t">Mentor</label>
            <select style={ui.input} value={f.mentor} onChange={(e) => set("mentor", e.target.value)}>
              <option value="">Escolha…</option>{mentores.map((m) => <option key={m.membro_id} value={m.membro_id}>{m.membros?.nome}</option>)}
            </select></div>
          <div><label className="t">Data e hora</label><input type="datetime-local" style={ui.input} value={f.quando} onChange={(e) => set("quando", e.target.value)} /></div>
          <div><label className="t">Situação</label>
            <select style={ui.input} value={f.status} onChange={(e) => set("status", e.target.value)}><option value="realizada">Realizada</option><option value="agendada">Agendada</option></select></div>
        </div>
        {f.status === "realizada" && <>
          <label className="t">Resumo (cole o texto ou escreva)</label>
          <textarea style={{ ...ui.input, minHeight: 110 }} value={f.resumo} onChange={(e) => set("resumo", e.target.value)} placeholder="Ex.: conversamos sobre a equipe comercial, decidimos implantar uma reunião semanal…" />
          <button style={{ ...ui.botaoSecundario, marginTop: 8 }} onClick={organizar} disabled={ia || f.resumo.trim().length < 40}>{ia ? "Organizando…" : "Organizar com IA"}</button>
          <label className="t">Título</label><input style={ui.input} value={f.titulo} onChange={(e) => set("titulo", e.target.value)} />
          <div className="ac-grid2">
            <div><label className="t">Assuntos (um por linha · só a equipe vê)</label><textarea style={{ ...ui.input, minHeight: 90 }} value={f.assuntos} onChange={(e) => set("assuntos", e.target.value)} /></div>
            <div><label className="t">Decisões (um por linha · o membro vê)</label><textarea style={{ ...ui.input, minHeight: 90 }} value={f.decisoes} onChange={(e) => set("decisoes", e.target.value)} /></div>
          </div>
          <label className="t">Próximos passos (um por linha · o membro vê)</label><textarea style={{ ...ui.input, minHeight: 70 }} value={f.passos} onChange={(e) => set("passos", e.target.value)} />
          <label className="t">Compromissos</label>
          {comps.map((c, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "120px 1fr 150px auto", gap: 6, marginBottom: 6 }}>
              <select style={{ ...ui.input, padding: "8px" }} value={c.responsavel} onChange={(e) => setComps(comps.map((x, j) => j === i ? { ...x, responsavel: e.target.value } : x))}>
                <option value="membro">Membro</option><option value="mentor">Mentor</option><option value="equipe">Equipe</option></select>
              <input style={{ ...ui.input, padding: "8px 10px" }} value={c.texto} onChange={(e) => setComps(comps.map((x, j) => j === i ? { ...x, texto: e.target.value } : x))} placeholder="O que foi combinado" />
              <input type="date" style={{ ...ui.input, padding: "8px" }} value={c.prazo} onChange={(e) => setComps(comps.map((x, j) => j === i ? { ...x, prazo: e.target.value } : x))} />
              <button style={ui.botaoSecundario} onClick={() => setComps(comps.filter((_, j) => j !== i))} aria-label="Remover">✕</button>
            </div>))}
          <button style={ui.botaoSecundario} onClick={() => setComps([...comps, { responsavel: "membro", texto: "", prazo: "" }])}>+ Compromisso</button>
          <label className="t">Notas internas (o membro não vê)</label><textarea style={{ ...ui.input, minHeight: 60 }} value={f.notas} onChange={(e) => set("notas", e.target.value)} />
          <label style={{ display: "flex", gap: 8, marginTop: 12, fontSize: 14, alignItems: "center" }}><input type="checkbox" checked={f.visivel} onChange={(e) => set("visivel", e.target.checked)} /> O membro pode ver decisões, próximos passos e compromissos</label>
        </>}
        {msg && <div style={{ ...ui.erro, marginTop: 12 }}>{msg}</div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
          <button style={ui.botaoSecundario} onClick={() => onFechar(false)}>Cancelar</button>
          <button style={ui.botao} onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar reunião"}</button>
        </div>
      </div>
    </div>
  );
}

function Mentores({ mentores, linhas, admin, onMudou }: { mentores: Mentor[]; linhas: Linha[]; admin: boolean; onMudou: () => void }) {
  const [ed, setEd] = useState<Record<string, { link: string; email: string; perfil: string }>>({});
  const [ok, setOk] = useState("");
  useEffect(() => { setEd(Object.fromEntries(mentores.map((m) => [m.membro_id, { link: m.link_reuniao || "", email: m.email_zoom || "", perfil: m.perfil || "" }]))); }, [mentores]);
  async function salvar(id: string) {
    const v = ed[id];
    const { error } = await supabase.from("mentores").update({ link_reuniao: v.link.trim() || null, email_zoom: v.email.trim() || null, perfil: v.perfil.trim() || null }).eq("membro_id", id);
    setOk(error ? "" : "Salvo."); if (!error) onMudou();
  }
  return <>
    <h2>Mentores</h2>
    <p className="ac-sub">Cada mentor precisa de um link fixo de reunião. Uma conta Zoom só hospeda uma reunião por vez; se dois mentores atenderem no mesmo horário pela mesma conta, uma reunião derruba a outra.</p>
    {ok && <div style={ui.ok}>{ok}</div>}
    {mentores.map((m) => {
      const carteira = linhas.filter((l) => l.mentor_id === m.membro_id);
      return (
        <div className="ac-card" key={m.membro_id}>
          <div className="ac-mentor">
            <Av p={m.membros ? { nome: m.membros.nome, foto_url: m.membros.foto_url } : null} size={48} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 16 }}>{m.membros?.nome}</div>
              <div className="ac-mini">{carteira.length} membro(s) na carteira · {carteira.filter((l) => l.termometro === "vermelho").length} precisando de contato</div>
            </div>
          </div>
          <div className="ac-grid2" style={{ marginTop: 12 }}>
            <div><label style={ui.label}>Link fixo da reunião</label><input style={ui.input} placeholder="https://zoom.us/j/…" value={ed[m.membro_id]?.link || ""} disabled={!admin} onChange={(e) => setEd({ ...ed, [m.membro_id]: { ...ed[m.membro_id], link: e.target.value } })} /></div>
            <div><label style={ui.label}>E-mail no Zoom (para reconhecer as reuniões)</label><input style={ui.input} placeholder="nome@…" value={ed[m.membro_id]?.email || ""} disabled={!admin} onChange={(e) => setEd({ ...ed, [m.membro_id]: { ...ed[m.membro_id], email: e.target.value } })} /></div>
          </div>
          <label style={{ ...ui.label, marginTop: 12 }}>Perfil para a distribuição pela IA</label>
          <textarea style={{ ...ui.input, minHeight: 64, resize: "vertical" }} disabled={!admin} placeholder="Ex.: estratégia e gestão comercial; melhor com empresas de serviços em crescimento; experiência com varejo e franquias"
            value={ed[m.membro_id]?.perfil || ""} onChange={(e) => setEd({ ...ed, [m.membro_id]: { ...ed[m.membro_id], perfil: e.target.value } })} />
          {admin && <button style={{ ...ui.botaoSecundario, marginTop: 10 }} onClick={() => salvar(m.membro_id)}>Salvar</button>}
          <HorariosMentor mentorId={m.membro_id} admin={admin} />
        </div>
      );
    })}
  </>;
}

const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
type Horario = { dia_semana: number; hora_inicio: string; hora_fim: string; duracao_min: number; modelo?: boolean };

// Horários de atendimento do mentor: é deles que saem os horários livres que o membro vê ao agendar.
function HorariosMentor({ mentorId, admin }: { mentorId: string; admin: boolean }) {
  const [lista, setLista] = useState<Horario[]>([]);
  const [orig, setOrig] = useState("");
  const [msg, setMsg] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function carregar() {
    const { data } = await supabase.from("mentor_horarios").select("dia_semana, hora_inicio, hora_fim, duracao_min, modelo").eq("mentor_id", mentorId).order("dia_semana").order("hora_inicio");
    const l = ((data as Horario[]) || []).map((h) => ({ ...h, hora_inicio: h.hora_inicio.slice(0, 5), hora_fim: h.hora_fim.slice(0, 5) }));
    setLista(l); setOrig(JSON.stringify(l));
  }
  useEffect(() => { carregar(); }, [mentorId]); // eslint-disable-line react-hooks/exhaustive-deps
  const mudar = (i: number, k: keyof Horario, v: string | number) => setLista((l) => l.map((h, j) => j === i ? { ...h, [k]: v } : h));
  const mudou = JSON.stringify(lista) !== orig;
  const modelo = lista.some((h) => h.modelo);
  async function salvar() {
    setMsg("");
    for (const h of lista) if (!h.hora_inicio || !h.hora_fim || h.hora_fim <= h.hora_inicio) { setMsg(`Confira o horário de ${DIAS_SEMANA[h.dia_semana]}: o fim precisa ser depois do início.`); return; }
    setSalvando(true);
    const { error: e1 } = await supabase.from("mentor_horarios").delete().eq("mentor_id", mentorId);
    const { error: e2 } = e1 ? { error: e1 } : lista.length ? await supabase.from("mentor_horarios").insert(lista.map((h) => ({ mentor_id: mentorId, dia_semana: h.dia_semana, hora_inicio: h.hora_inicio, hora_fim: h.hora_fim, duracao_min: h.duracao_min, modelo: false }))) : { error: null };
    setSalvando(false);
    if (e1 || e2) { setMsg("Não foi possível salvar agora."); return; }
    setMsg("Horários salvos. O membro já vê os novos horários ao agendar."); carregar();
  }
  return (
    <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--p-line)" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 600, fontSize: 14.5 }}>Horários de atendimento</div>
        {modelo && <span style={{ fontSize: 12.5, color: "var(--p-muted)" }}>horários de exemplo: confira e salve os de verdade</span>}
      </div>
      <div style={{ fontSize: 13, color: "var(--p-muted)", margin: "2px 0 10px" }}>É daqui que saem os horários livres que o membro vê ao agendar a reunião.</div>
      {lista.length === 0 && <div style={{ fontSize: 13.5, color: "var(--p-muted)", marginBottom: 8 }}>Nenhum horário cadastrado: o membro não consegue agendar com este mentor.</div>}
      {lista.map((h, i) => (
        <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
          <select aria-label="Dia da semana" style={{ ...ui.input, width: 140 }} value={h.dia_semana} disabled={!admin} onChange={(e) => mudar(i, "dia_semana", Number(e.target.value))}>
            {DIAS_SEMANA.map((d, n) => <option key={n} value={n}>{d}</option>)}
          </select>
          <input aria-label="Começa" type="time" style={{ ...ui.input, width: 120 }} value={h.hora_inicio} disabled={!admin} onChange={(e) => mudar(i, "hora_inicio", e.target.value)} />
          <span style={{ color: "var(--p-muted)", fontSize: 13.5 }}>às</span>
          <input aria-label="Termina" type="time" style={{ ...ui.input, width: 120 }} value={h.hora_fim} disabled={!admin} onChange={(e) => mudar(i, "hora_fim", e.target.value)} />
          <select aria-label="Duração de cada reunião" style={{ ...ui.input, width: 150 }} value={h.duracao_min} disabled={!admin} onChange={(e) => mudar(i, "duracao_min", Number(e.target.value))}>
            {[30, 45, 60, 90].map((d) => <option key={d} value={d}>reuniões de {d} min</option>)}
          </select>
          {admin && <button style={{ ...ui.botaoSecundario, minHeight: 32, fontSize: 13 }} onClick={() => setLista((l) => l.filter((_, j) => j !== i))}>Remover</button>}
        </div>
      ))}
      {admin && <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
        <button style={{ ...ui.botaoSecundario, minHeight: 32, fontSize: 13 }} onClick={() => setLista((l) => [...l, { dia_semana: 1, hora_inicio: "09:00", hora_fim: "12:00", duracao_min: 60 }])}>+ Adicionar horário</button>
        <button style={ui.botao} disabled={!mudou || salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar horários"}</button>
      </div>}
      {msg && <div style={{ ...(msg.startsWith("Horários salvos") ? ui.ok : ui.erro), marginTop: 10 }}>{msg}</div>}
    </div>
  );
}

function Ficha({ membroId, linha, mentores, onFechar }: { membroId: string; linha: Linha | null; mentores: Mentor[]; onFechar: () => void }) {
  const [jornada, setJornada] = useState<Evento[]>([]);
  const [reunioes, setReunioes] = useState<Reuniao[]>([]);
  const [comps, setComps] = useState<Compromisso[]>([]);
  const [nova, setNova] = useState(false);
  const [agendarF, setAgendarF] = useState(false);
  const [contato, setContato] = useState<{ tipo: string; texto: string } | null>(null);
  const [msg, setMsg] = useState("");
  async function carregar() {
    const [j, r, c] = await Promise.all([
      supabase.rpc("jornada_membro", { p_membro: membroId }),
      supabase.from("reunioes").select("*").eq("membro_id", membroId).order("quando", { ascending: false }),
      supabase.from("compromissos").select("*").eq("membro_id", membroId),
    ]);
    setJornada((j.data as Evento[]) || []); setReunioes((r.data as Reuniao[]) || []); setComps((c.data as Compromisso[]) || []);
  }
  useEffect(() => { carregar(); }, [membroId]); // eslint-disable-line react-hooks/exhaustive-deps
  async function salvarContato() {
    if (!contato) return;
    setMsg("");
    const { error } = await supabase.from("interacoes").insert({ membro_id: membroId, tipo: contato.tipo, texto: contato.texto.trim() });
    if (error) { setMsg("Escreva pelo menos uma frase curta sobre o contato."); return; }
    setContato(null); carregar();
  }
  const abertos = comps.filter((k) => !k.feito_em);
  const l = linha;
  return (
    <div className="ac-modal" onClick={(e) => e.target === e.currentTarget && onFechar()}>
      <div className="ac-form" style={{ width: "min(880px,100%)" }}>
        <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          {l && <Av p={l} size={56} />}
          <div style={{ flex: 1, minWidth: 220 }}>
            <h2 style={{ margin: 0 }}>{l?.nome || "Membro"}</h2>
            <div className="ac-mini">{l?.empresa || ""}{l?.mentor_nome ? ` · Mentor: ${l.mentor_nome}` : " · Sem responsável"}</div>
          </div>
          {l && <Termometro t={l.termometro} />}
          <button style={ui.botaoSecundario} onClick={onFechar}>Fechar</button>
        </div>
        {l && l.alertas.length > 0 && <div className="ac-alertas" style={{ marginTop: 10 }}>{l.alertas.map((a) => <span key={a} className="ac-alerta">{a}</span>)}</div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "16px 0" }}>
          <button style={ui.botao} onClick={() => setAgendarF(true)}>+ Agendar reunião</button>
          <button style={ui.botaoSecundario} onClick={() => setNova(true)}>Registrar reunião feita</button>
          <button style={ui.botaoSecundario} onClick={() => setContato({ tipo: "ligacao", texto: "" })}>+ Registrar contato</button>
          {l?.telefone_whatsapp && <button style={ui.botaoSecundario} onClick={() => irPara("admin:whatsapp", { "wa-sub": "conversas", "wa-conversa": membroId, "acomp-ficha": null })}>WhatsApp no portal</button>}
        </div>
        {contato && <div className="ac-card">
          <div className="ac-grid2">
            <div><label style={ui.label}>Tipo de contato</label><select style={ui.input} value={contato.tipo} onChange={(e) => setContato({ ...contato, tipo: e.target.value })}>{TIPO_INTERACAO.map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></div>
          </div>
          <label style={{ ...ui.label, marginTop: 10 }}>O que foi conversado</label>
          <textarea style={{ ...ui.input, minHeight: 70 }} value={contato.texto} onChange={(e) => setContato({ ...contato, texto: e.target.value })} />
          {msg && <div style={{ ...ui.erro, marginTop: 8 }}>{msg}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}><button style={ui.botao} onClick={salvarContato}>Salvar contato</button><button style={ui.botaoSecundario} onClick={() => setContato(null)}>Cancelar</button></div>
        </div>}
        <div className="ac-grid2" style={{ alignItems: "start" }}>
          <div>
            <h4 style={{ margin: "0 0 10px", fontSize: 15 }}>Jornada</h4>
            <div className="ac-tl">
              {jornada.map((e, i) => (
                <div className="ac-ev" key={i}>
                  <span className="i">{ICONE[e.tipo] ? <Ic n={ICONE[e.tipo]} t={15} /> : "•"}</span>
                  <div className="d">{dia(e.quando)}{e.exemplo && <span className="ac-ex">Exemplo</span>}</div>
                  <div className="ti">{e.titulo}</div>
                  {e.texto && <div className="tx">{e.texto}</div>}
                </div>))}
              {!jornada.length && <div className="ac-mini">Sem registros ainda.</div>}
            </div>
          </div>
          <div>
            <h4 style={{ margin: "0 0 10px", fontSize: 15 }}>Compromissos em aberto ({abertos.length})</h4>
            <div className="ac-card" style={{ padding: "6px 14px" }}>
              {abertos.map((k) => <div className="ac-comp" key={k.id}><span>•</span><div style={{ flex: 1 }}>{k.texto}<div className="ac-mini">{RESP[k.responsavel]}{k.prazo ? ` · até ${dia(k.prazo)}` : ""}{k.exemplo && <span className="ac-ex">Exemplo</span>}</div></div></div>)}
              {!abertos.length && <div className="ac-mini" style={{ padding: "8px 0" }}>Nenhum compromisso em aberto.</div>}
            </div>
            <h4 style={{ margin: "16px 0 10px", fontSize: 15 }}>Reuniões ({reunioes.length})</h4>
            {reunioes.map((r) => <div className="ac-card" key={r.id} style={{ padding: 14 }}>
              <div style={{ fontWeight: 600, fontSize: 14.5 }}>{r.titulo}{r.exemplo && <span className="ac-ex">Exemplo</span>}</div>
              <div className="ac-mini">{diaHora(r.quando)} · {r.status === "agendada" ? "Agendada" : "Realizada"} · {primeiro(mentores.find((m) => m.membro_id === r.mentor_id)?.membros?.nome) || "—"}</div>
              {r.status === "realizada" && <DetalheReuniao r={r} ks={comps.filter((k) => k.reuniao_id === r.id)} equipe onMudou={carregar} />}
            </div>)}
          </div>
        </div>
      </div>
      {nova && l && <NovaReuniao linhas={[l]} mentores={mentores} membroFixo={membroId} onFechar={(ok) => { setNova(false); if (ok) carregar(); }} />}
      {agendarF && l && <AgendarPelaEquipe linhas={[l]} membroFixo={membroId} onFechar={(ok) => { setAgendarF(false); if (ok) carregar(); }} />}
    </div>
  );
}

/* ======================================================================================= */
/* MEMBRO                                                                                   */
/* ======================================================================================= */
type MinhasR = {
  mentor: { id: string; nome: string; foto_url: string | null; link_reuniao: string | null; whatsapp: string | null } | null;
  reunioes: { id: string; quando: string; status: string; titulo: string | null; mentor: string; decisoes: string[]; proximos_passos: string[];
    compromissos: { id: string; texto: string; prazo: string | null; responsavel: string; feito_em: string | null }[] }[];
};
export async function reunioesMembroLiberada(): Promise<boolean> {
  const { data } = await supabase.rpc("reunioes_membro_liberada");
  return !!data;
}

// "membroId": quando a equipe agenda pelo membro (02/12/2026); sem ele, é o próprio membro agendando.
function Agendar({ mentorFixo, temMarcada, onFeito, membroId, mentorSugerido }: { mentorFixo: { id: string; nome: string } | null; temMarcada: boolean; onFeito: () => void; membroId?: string; mentorSugerido?: string | null }) {
  const [mentores, setMentores] = useState<{ id: string; nome: string; foto_url: string | null }[]>([]);
  const [mentor, setMentor] = useState(mentorFixo?.id || mentorSugerido || "");
  const [slots, setSlots] = useState<{ inicio: string; duracao: number }[] | null>(null);
  const [escolha, setEscolha] = useState("");
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");
  useEffect(() => { if (!mentorFixo) supabase.rpc("mentores_para_agendar").then(({ data }) => setMentores((data as typeof mentores) || [])); }, [mentorFixo]);
  useEffect(() => {
    if (!mentor) { setSlots(null); return; }
    setSlots(null); setEscolha("");
    supabase.rpc("horarios_livres", { p_mentor: mentor }).then(({ data }) => setSlots((data as { inicio: string; duracao: number }[]) || []));
  }, [mentor]);
  const porDia = useMemo(() => {
    const g: Record<string, { inicio: string; duracao: number }[]> = {};
    (slots || []).forEach((s) => { const k = new Date(s.inicio).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" }); (g[k] ||= []).push(s); });
    return Object.entries(g);
  }, [slots]);
  async function confirmar() {
    setMsg("");
    const { data } = membroId
      ? await supabase.rpc("agendar_reuniao_equipe", { p_membro: membroId, p_mentor: mentor, p_inicio: escolha })
      : await supabase.rpc("agendar_reuniao", { p_mentor: mentor, p_inicio: escolha });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) { setMsg(r?.erro || "Não foi possível agendar agora."); return; }
    setOk(membroId ? `Reunião marcada para ${diaHora(escolha)}. O membro e o mentor foram avisados no portal e recebem lembrete 1 dia e 1 hora antes.` : `Reunião marcada para ${diaHora(escolha)}. Você recebe um lembrete 1 dia antes e 1 hora antes.`);
    onFeito();
  }
  if (temMarcada) return null;
  return (
    <div className="ac-card">
      <h2 style={{ fontSize: 18 }}>Agendar reunião</h2>
      {ok ? <div style={ui.ok}>{ok}</div> : <>
        {!mentorFixo && <>
          <p className="ac-sub" style={{ marginBottom: 8 }}>{membroId ? "Mentor" : "Escolha com quem quer conversar."}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            {mentores.map((m) => <button key={m.id} className={`ac-tab${mentor === m.id ? " on" : ""}`} onClick={() => setMentor(m.id)}>{m.nome.split(" ")[0]}</button>)}
          </div>
        </>}
        {mentor && slots === null && <div className="ac-mini">Buscando horários…</div>}
        {slots && slots.length === 0 && <div className="ac-mini">Sem horários livres nos próximos 14 dias. Fale com a equipe pelo WhatsApp.</div>}
        {porDia.map(([d, ss]) => <div key={d} style={{ marginBottom: 10 }}>
          <div className="ac-mini" style={{ fontWeight: 600, textTransform: "capitalize", marginBottom: 6 }}>{d}</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {ss.map((s) => <button key={s.inicio} className={`ac-tab${escolha === s.inicio ? " on" : ""}`} onClick={() => setEscolha(s.inicio)}>
              {new Date(s.inicio).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</button>)}
          </div>
        </div>)}
        {msg && <div style={{ ...ui.erro, marginTop: 8 }}>{msg}</div>}
        {escolha && <button style={{ ...ui.botao, marginTop: 8 }} onClick={confirmar}>Confirmar {diaHora(escolha)}</button>}
      </>}
    </div>
  );
}

export function MinhasReunioes() {
  const [d, setD] = useState<MinhasR | null>(null);
  async function carregar() { const { data } = await supabase.rpc("minhas_reunioes"); setD((data as MinhasR) || { mentor: null, reunioes: [] }); }
  useEffect(() => { carregar(); }, []);
  async function marcar(id: string, feito: boolean) { await supabase.rpc("marcar_compromisso", { p_id: id, p_feito: feito }); carregar(); }
  async function desmarcar(id: string) {
    const { data } = await supabase.rpc("desmarcar_reuniao", { p_id: id });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) avisar(r?.erro || "Não foi possível desmarcar.");
    carregar();
  }
  // Botão "Agendar reunião" do topo: rola até o agendamento (ou até a reunião já marcada).
  useEffect(() => {
    const ir = () => { let pedir = false; try { pedir = sessionStorage.getItem("portal-lembrar:abrir-agendar") === "true"; sessionStorage.removeItem("portal-lembrar:abrir-agendar"); } catch { /* */ }
      if (pedir) window.setTimeout(() => document.getElementById("agendar-reuniao")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150); };
    if (d) ir();
    window.addEventListener("portal:agendar", ir); return () => window.removeEventListener("portal:agendar", ir);
  }, [d]);
  if (!d) return <div style={ui.aviso}>Carregando…</div>;
  const proxima = d.reunioes.filter((r) => r.status === "agendada" && r.quando > new Date().toISOString()).sort((a, b) => a.quando.localeCompare(b.quando))[0];
  const feitas = d.reunioes.filter((r) => r.status === "realizada");
  const pendentes = feitas.flatMap((r) => r.compromissos.filter((k) => k.responsavel === "membro" && !k.feito_em));
  const waMentor = d.mentor?.whatsapp ? `https://wa.me/${d.mentor.whatsapp.replace(/\D/g, "").replace(/^(?!55)/, "55")}?text=${encodeURIComponent(`Oi, ${primeiro(d.mentor.nome)}! Quero marcar nossa próxima reunião.`)}` : null;
  return (
    <div className="ac">
      <style>{CSS}</style>
      <section style={ui.hero}><div style={ui.heroInner}>
        <div style={ui.heroEyebrow}>Portal › Agenda</div>
        <h1 style={ui.heroTitle}>Minhas reuniões</h1>
        <p style={ui.heroSub}>Suas reuniões de acompanhamento com o que ficou decidido, os próximos passos e os seus compromissos.</p>
      </div></section>
      <div className="ac-card" style={{ marginTop: 16 }}>
        {d.mentor ? <div className="ac-mentor" style={{ flexWrap: "wrap" }}>
          <Av p={d.mentor} size={56} />
          <div style={{ flex: 1, minWidth: 200 }}>
            <div className="ac-mini">Seu mentor</div>
            <div style={{ fontWeight: 700, fontSize: 18 }}>{d.mentor.nome}</div>
            {proxima && <div className="ac-mini">Próxima reunião: {diaHora(proxima.quando)} · <button onClick={() => desmarcar(proxima.id)} style={{ background: "none", border: 0, padding: 0, color: "var(--p-muted)", textDecoration: "underline", cursor: "pointer", font: "inherit" }}>desmarcar</button></div>}
          </div>
          {d.mentor.link_reuniao && <a style={{ ...ui.botao, textDecoration: "none" }} href={d.mentor.link_reuniao} target="_blank" rel="noreferrer">Entrar na sala</a>}
          {waMentor && <a style={{ ...ui.botaoSecundario, textDecoration: "none" }} href={waMentor} target="_blank" rel="noreferrer">Marcar pelo WhatsApp</a>}
        </div> : <div className="ac-mini" style={{ fontSize: 14.5 }}>Seu mentor aparece aqui depois da primeira reunião de acompanhamento. Você já pode agendar abaixo.</div>}
      </div>
      <div id="agendar-reuniao"><Agendar mentorFixo={d.mentor ? { id: d.mentor.id, nome: d.mentor.nome } : null} temMarcada={!!proxima} onFeito={carregar} /></div>
      {pendentes.length > 0 && <div className="ac-card">
        <h2 style={{ fontSize: 18 }}>Seus compromissos em aberto</h2>
        {pendentes.map((k) => <div key={k.id} className="ac-comp">
          <input type="checkbox" onChange={() => marcar(k.id, true)} aria-label="Marcar como feito" />
          <div style={{ flex: 1 }}>{k.texto}{k.prazo && <div className="ac-mini">até {dia(k.prazo)}</div>}</div>
        </div>)}
      </div>}
      {feitas.map((r) => <div className="ac-card" key={r.id}>
        <div style={{ fontWeight: 600 }}>{r.titulo || "Reunião de acompanhamento"}</div>
        <div className="ac-mini">{diaHora(r.quando)}{r.mentor ? ` · com ${r.mentor}` : ""}</div>
        {r.decisoes.length > 0 && <div className="ac-bloco"><h4>Decisões</h4><ul>{r.decisoes.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
        {r.proximos_passos.length > 0 && <div className="ac-bloco"><h4>Próximos passos</h4><ul>{r.proximos_passos.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
        {r.compromissos.length > 0 && <div className="ac-bloco"><h4>Compromissos</h4>{r.compromissos.map((k) => (
          <div key={k.id} className={`ac-comp${k.feito_em ? " feito" : ""}`}>
            {k.responsavel === "membro" ? <input type="checkbox" checked={!!k.feito_em} onChange={() => marcar(k.id, !k.feito_em)} aria-label="Feito" /> : <span>•</span>}
            <div style={{ flex: 1 }}><span className="t">{k.texto}</span><div className="ac-mini">{k.responsavel === "membro" ? "Seu" : k.responsavel === "mentor" ? "Do mentor" : "Da equipe"}{k.prazo ? ` · até ${dia(k.prazo)}` : ""}</div></div>
          </div>))}</div>}
      </div>)}
      {!feitas.length && <div style={ui.aviso}>Suas reuniões aparecem aqui assim que acontecer a primeira.</div>}
    </div>
  );
}

export function MinhaJornada() {
  const [j, setJ] = useState<Evento[] | null>(null);
  useEffect(() => { supabase.rpc("minha_jornada").then(({ data }) => setJ((data as Evento[]) || [])); }, []);
  const conta = (t: string) => (j || []).filter((e) => e.tipo === t).length;
  return (
    <div className="ac">
      <style>{CSS}</style>
      <section style={ui.hero}><div style={ui.heroInner}>
        <div style={ui.heroEyebrow}>Portal › Meu espaço</div>
        <h1 style={ui.heroTitle}>Minha jornada</h1>
        <p style={ui.heroSub}>Tudo o que você construiu no Ecossistema, do primeiro dia até hoje.</p>
      </div></section>
      {!j ? <div style={ui.aviso}>Carregando…</div> : <>
        <div className="ac-kpis" style={{ marginTop: 16 }}>
          {([["reuniao", "Reuniões"], ["compromisso", "Compromissos cumpridos"], ["evento", "Eventos"], ["indicacao", "Indicações"]] as const).map(([t, r]) => (
            <div className="ac-kpi" key={t} style={{ cursor: "default" }}><b>{conta(t)}</b><span>{r}</span></div>
          ))}
        </div>
        <div className="ac-card"><div className="ac-tl">
          {j.map((e, i) => <div className="ac-ev" key={i}>
            <span className="i">{ICONE[e.tipo] ? <Ic n={ICONE[e.tipo]} t={15} /> : "•"}</span>
            <div className="d">{dia(e.quando)}</div>
            <div className="ti">{e.titulo}</div>
            {e.texto && <div className="tx">{e.texto}</div>}
          </div>)}
          {!j.length && <div className="ac-mini">Sua jornada começa a aparecer aqui.</div>}
        </div></div>
      </>}
    </div>
  );
}


// ===== Distribuição pela IA: sugere, a equipe confere e aplica =====
type Sugestao = { membro_id: string; nome: string; empresa: string | null; mentor_id: string; mentor_nome: string; motivo: string };
function DistribuirIA({ mentores, onFechar }: { mentores: Mentor[]; onFechar: (mudou: boolean) => void }) {
  const [todos, setTodos] = useState(false);
  const [estado, setEstado] = useState<"inicio" | "pensando" | "pronto" | "aplicando">("inicio");
  const [lista, setLista] = useState<Sugestao[]>([]);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  async function gerar() {
    setErro(""); setAviso(""); setEstado("pensando");
    const { data, error } = await supabase.functions.invoke("distribuir-carteira", { body: { todos } });
    const d = data as { sugestoes?: Sugestao[]; erro?: string; aviso?: string } | null;
    if (error || !d?.sugestoes) { setErro(d?.erro || "Não foi possível montar a distribuição agora."); setEstado("inicio"); return; }
    setLista(d.sugestoes); setAviso(d.aviso || ""); setEstado(d.sugestoes.length ? "pronto" : "inicio");
  }
  async function aplicar() {
    setEstado("aplicando");
    const { data } = await supabase.rpc("aplicar_distribuicao", { p_itens: lista.map((x) => ({ membro_id: x.membro_id, mentor_id: x.mentor_id, motivo: x.motivo })) });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) { setErro(r?.erro || "Não foi possível aplicar."); setEstado("pronto"); return; }
    onFechar(true);
  }
  const porMentor = mentores.map((m) => ({ nome: m.membros?.nome || "", n: lista.filter((x) => x.mentor_id === m.membro_id).length }));
  return (
    <div className="ac-modal" onClick={(e) => e.target === e.currentTarget && onFechar(false)}>
      <div className="ac-form" style={{ maxWidth: 820 }}>
        <h2>Distribuir com IA</h2>
        <p className="ac-sub" style={{ marginBottom: 0 }}>A IA lê o cadastro e o onboarding de cada membro (o que busca, desafios, áreas em que quer apoio, perfil de gestão) e o perfil de cada mentor, e equilibra as carteiras. Nada muda até você aplicar. Quem foi definido pela equipe ou já tem reuniões continua onde está.</p>
        {estado !== "pronto" && estado !== "aplicando" && <>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, margin: "14px 0" }}>
            <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
            Refazer também quem já foi distribuído pela IA antes (o padrão é só quem está sem mentor)
          </label>
          {erro && <div style={ui.erro}>{erro}</div>}
          {aviso && <div style={ui.ok}>{aviso}</div>}
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button style={ui.botaoSecundario} onClick={() => onFechar(false)}>Cancelar</button>
            <button style={ui.botao} disabled={estado === "pensando"} onClick={gerar}>{estado === "pensando" ? "A IA está analisando os membros…" : "Gerar sugestão"}</button>
          </div>
        </>}
        {(estado === "pronto" || estado === "aplicando") && <>
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13.5, color: "var(--p-muted)", margin: "14px 0 10px" }}>
            {porMentor.map((m) => <span key={m.nome}><b style={{ color: "var(--p-text)" }}>{m.n}</b> para {m.nome}</span>)}
          </div>
          <div style={{ border: "1px solid var(--p-line)", borderRadius: 10, maxHeight: "52vh", overflow: "auto" }}>
            {lista.map((x, i) => (
              <div key={x.membro_id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1.1fr) 190px", gap: 12, padding: "12px 14px", borderTop: i ? "1px solid var(--p-line)" : 0, alignItems: "center" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{x.nome}{x.empresa ? <span style={{ fontWeight: 400, color: "var(--p-muted)" }}> · {x.empresa}</span> : null}</div>
                  <div style={{ fontSize: 13, color: "var(--p-muted)", marginTop: 2 }}>{x.motivo}</div>
                </div>
                <select aria-label={`Mentor de ${x.nome}`} style={ui.input} value={x.mentor_id}
                  onChange={(e) => setLista((l) => l.map((y) => y.membro_id === x.membro_id ? { ...y, mentor_id: e.target.value, mentor_nome: mentores.find((m) => m.membro_id === e.target.value)?.membros?.nome || "", motivo: y.motivo + " (ajustado pela equipe)" } : y))}>
                  {mentores.map((m) => <option key={m.membro_id} value={m.membro_id}>{m.membros?.nome}</option>)}
                </select>
              </div>
            ))}
          </div>
          {erro && <div style={{ ...ui.erro, marginTop: 10 }}>{erro}</div>}
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 14 }}>
            <button style={ui.botaoSecundario} onClick={() => { setEstado("inicio"); setLista([]); }}>Gerar de novo</button>
            <button style={ui.botao} disabled={estado === "aplicando"} onClick={aplicar}>{estado === "aplicando" ? "Aplicando…" : `Aplicar para ${lista.length} membro(s)`}</button>
          </div>
        </>}
      </div>
    </div>
  );
}

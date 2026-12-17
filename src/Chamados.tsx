// Central de Chamados (aprovada por Rodrigo em 15/12/2026): tudo o que está em aberto com cada membro, num lugar só.
// Entram pela equipe ("Abrir chamado") e pelo membro ("Falar com a equipe" no chat de ajuda). Nada é enviado ao membro daqui.
import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { Abas, AcaoTopo, Etiqueta, MaisAcoes } from "./Cabecalho";
import { pedirAbrir } from "./Sino";
import { confirmar } from "./confirmar";

type Status = "aberto" | "andamento" | "aguardando_membro" | "resolvido";
type Assunto = "acesso" | "contrato" | "financeiro" | "eventos" | "mentoria" | "tecnico" | "outros";
type Prioridade = "alta" | "media" | "baixa";
type Chamado = {
  id: string; numero: number; membro_id: string | null; membro: string | null; empresa: string | null; assunto: Assunto;
  titulo: string; descricao: string | null; origem: "membro" | "equipe" | "automatico"; status: Status;
  responsavel_id: string | null; responsavel: string | null; prazo: string | null; criado_em: string; atualizado_em: string;
  resolvido_em: string | null; criado_por: string | null; comentarios: number;
  prioridade?: Prioridade; motivo_responsavel?: string | null; agente_resumo?: string | null; agente_resumo_em?: string | null; mensagens?: number;
};
type Comentario = { id: string; autor_id: string | null; tipo: "comentario" | "sistema" | "mensagem" | "entrada" | "agente"; texto: string; criado_em: string };
type Pessoa = { id: string; nome: string; equipe: boolean; is_admin: boolean; empresa: string | null };

const STATUS: Record<Status, { t: string; cor: string }> = {
  aberto: { t: "Aberto", cor: "var(--accent-text)" },
  andamento: { t: "Em andamento", cor: "var(--warning)" },
  aguardando_membro: { t: "Aguardando o membro", cor: "var(--text-secondary)" },
  resolvido: { t: "Resolvido", cor: "var(--success)" },
};
const ASSUNTOS: Record<Assunto, string> = { acesso: "Acesso", contrato: "Contrato", financeiro: "Financeiro", eventos: "Eventos", mentoria: "Mentoria", tecnico: "Técnico", outros: "Outros" };
const PRIORIDADE: Record<Prioridade, string> = { alta: "Alta", media: "Média", baixa: "Baixa" };
const ORIGEM: Record<Chamado["origem"], string> = { membro: "aberto pelo membro", equipe: "aberto pela equipe", automatico: "aberto pelo portal" };

const hoje = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Bahia" })).toISOString().slice(0, 10);
const atrasado = (c: Chamado) => c.status !== "resolvido" && !!c.prazo && c.prazo < hoje();
const dataBR = (d: string) => { const [a, m, dd] = d.slice(0, 10).split("-"); return `${dd}/${m}/${a}`; };
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Bahia", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function haQuanto(iso: string) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? "hoje" : d === 1 ? "há 1 dia" : `há ${d} dias`;
}
const primeiro = (n?: string | null) => (n || "").split(" ")[0];

const CSS = `
.ch-filtros{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 12px}
.ch-filtros select,.ch-filtros input{min-height:var(--control-sm);height:var(--control-sm);font-size:13px;padding:0 10px;width:auto}
.ch-filtros input{min-width:220px}
.ch-num{font-size:12px;color:var(--text-secondary);font-variant-numeric:tabular-nums}
.ch-atraso{color:var(--danger);font-weight:600}
.ch-card{background:var(--surface-card);border:1px solid var(--border);border-radius:var(--radius-md);padding:20px;margin-bottom:16px}
.ch-grade{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.ch-campo{display:flex;flex-direction:column;gap:6px;font-size:12px;line-height:16px;font-weight:500;color:var(--text-secondary)}
.ch-hist{display:flex;flex-direction:column;gap:12px}
.ch-com{border-left:2px solid var(--border);padding:2px 0 2px 12px}
.ch-motivo{font-size:12px;color:var(--text-secondary);font-weight:400}
.ch-agente{border:1px solid var(--border);border-radius:var(--radius-md);padding:12px 14px;background:var(--surface-raised)}
.ch-agente b{font-size:13px;font-weight:600}.ch-agente small{font-size:12px;color:var(--text-secondary);margin-left:6px}.ch-agente .ch-desc{margin-top:4px}
.ch-com.ag{border-left-color:var(--accent)}
.ch-wa{max-width:78%;padding:8px 12px;border-radius:var(--radius-md);font-size:14px;line-height:21px}
.ch-wa p{margin:2px 0 0;white-space:pre-wrap}.ch-wa small{font-size:12px;color:var(--text-secondary)}
.ch-wa.in{align-self:flex-start;background:var(--surface-raised);border:1px solid var(--border)}
.ch-wa.out{align-self:flex-end;background:color-mix(in srgb, var(--accent) 14%, var(--surface-card));border:1px solid color-mix(in srgb, var(--accent) 30%, var(--border))}
.ch-com.sis{color:var(--text-secondary);font-size:13px}
.ch-com b{font-weight:600;color:var(--text-primary)}
.ch-com small{color:var(--text-secondary);font-size:12px;margin-left:6px}
.ch-desc{white-space:pre-wrap;font-size:14px;line-height:22px;color:var(--text-primary);margin:0}
@media (max-width:767px){.ch-grade{grid-template-columns:1fr 1fr}.ch-filtros input{min-width:0;flex:1 1 100%}}
`;

export default function Chamados() {
  const [lista, setLista] = useState<Chamado[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [podeEditar, setPodeEditar] = useState(false);
  const [aba, setAba] = useState<"abertos" | "atrasados" | "aguardando" | "resolvidos">("abertos");
  const [assunto, setAssunto] = useState<"" | Assunto>("");
  const [resp, setResp] = useState("");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<Chamado | null>(null);
  const [novo, setNovo] = useState(false);
  const [ok, setOk] = useState("");
  const [carregado, setCarregado] = useState(false);

  async function carregar() {
    const { data } = await supabase.rpc("chamados_lista");
    const l = (data as Chamado[]) || [];
    setLista(l); setCarregado(true);
    setAberto((a) => (a ? l.find((x) => x.id === a.id) || null : null));
  }
  useEffect(() => {
    carregar();
    supabase.from("membros").select("id,nome,equipe,is_admin,empresa").eq("ativo", true).order("nome").then(({ data }) => setPessoas((data as Pessoa[]) || []));
    supabase.rpc("minhas_permissoes").then(({ data }) => setPodeEditar((data as Record<string, string> | null)?.chamados === "editar"));
  }, []);

  const equipe = useMemo(() => pessoas.filter((p) => p.equipe || p.is_admin), [pessoas]);
  const abertos = lista.filter((c) => c.status !== "resolvido");
  const cont = { abertos: abertos.length, atrasados: abertos.filter(atrasado).length, aguardando: abertos.filter((c) => c.status === "aguardando_membro").length, resolvidos: lista.length - abertos.length };
  const vis = lista.filter((c) => (aba === "abertos" ? c.status !== "resolvido" : aba === "atrasados" ? atrasado(c) : aba === "aguardando" ? c.status === "aguardando_membro" : c.status === "resolvido")
    && (!assunto || c.assunto === assunto) && (!resp || (resp === "ninguem" ? !c.responsavel_id : c.responsavel_id === resp))
    && (!busca.trim() || `${c.numero} ${c.titulo} ${c.membro || ""} ${c.empresa || ""}`.toLowerCase().includes(busca.trim().toLowerCase())));

  if (novo) return <NovoChamado pessoas={pessoas} equipe={equipe} onVoltar={() => setNovo(false)} onCriado={async (id) => { setNovo(false); const { data } = await supabase.rpc("chamados_lista"); const l = (data as Chamado[]) || []; setLista(l); setAberto(l.find((x) => x.id === id) || null); }} />;
  if (aberto) return <Detalhe c={aberto} equipe={equipe} podeEditar={podeEditar} onVoltar={() => { setAberto(null); carregar(); }} onMudou={carregar} />;

  return (
    <div>
      <style>{CSS}</style>
      {podeEditar && <AcaoTopo><button style={ui.botao} onClick={() => { setOk(""); setNovo(true); }}>Abrir chamado</button></AcaoTopo>}
      {ok && <div style={{ ...ui.ok, marginBottom: 14 }}>{ok}</div>}
      <Abas itens={[["abertos", "Em aberto", cont.abertos], ["atrasados", "Atrasados", cont.atrasados], ["aguardando", "Aguardando o membro", cont.aguardando], ["resolvidos", "Resolvidos", cont.resolvidos]] as const} ativa={aba} onTrocar={setAba} />
      <div className="ch-filtros">
        <input style={{ ...ui.input, width: "auto", flex: "1 1 260px", maxWidth: 380 }} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por número, membro ou assunto" aria-label="Buscar" />
        <select style={{ ...ui.input, width: "auto" }} value={assunto} onChange={(e) => setAssunto(e.target.value as Assunto | "")} aria-label="Assunto">
          <option value="">Todos os assuntos</option>{(Object.keys(ASSUNTOS) as Assunto[]).map((a) => <option key={a} value={a}>{ASSUNTOS[a]}</option>)}
        </select>
        <select style={{ ...ui.input, width: "auto" }} value={resp} onChange={(e) => setResp(e.target.value)} aria-label="Responsável">
          <option value="">Todos os responsáveis</option><option value="ninguem">Sem responsável</option>
          {equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
      </div>
      <div className="dl" style={{ ["--dl-cols" as string]: "minmax(0,1fr) 110px 150px 120px 190px" }}>
        <div className="dl-cab"><span>Chamado</span><span>Assunto</span><span>Responsável</span><span>Prazo</span><span>Situação</span></div>
        {!carregado ? <div className="dl-vazio">Carregando…</div>
          : !vis.length ? <div className="dl-vazio">{aba === "resolvidos" ? "Nenhum chamado resolvido nos últimos 60 dias." : "Nenhum chamado aqui."}</div>
          : vis.map((c) => (
            <div key={c.id} className="dl-l clicavel" onClick={() => setAberto(c)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") setAberto(c); }}>
              <div className="dl-c1">
                <div className="dl-nome"><span className="ch-num">#{c.numero}</span> {c.titulo}</div>
                <div className="dl-meta">{c.membro || "Sem membro"}{c.empresa ? ` · ${c.empresa}` : ""} · {ORIGEM[c.origem]} {haQuanto(c.criado_em)}{c.comentarios ? ` · ${c.comentarios} comentário${c.comentarios === 1 ? "" : "s"}` : ""}{c.mensagens ? ` · ${c.mensagens} mensage${c.mensagens === 1 ? "m" : "ns"} no WhatsApp` : ""}{c.prioridade === "alta" ? " · prioridade alta" : ""}</div>
              </div>
              <span className="dl-txt dl-sec">{ASSUNTOS[c.assunto]}</span>
              <span className="dl-txt dl-sec">{c.responsavel || "Sem responsável"}</span>
              <span className={`dl-txt dl-sec${atrasado(c) ? " ch-atraso" : ""}`}>{c.prazo ? `${dataBR(c.prazo)}${atrasado(c) ? " · atrasado" : ""}` : "Sem prazo"}</span>
              <span className="dl-st"><Etiqueta cor={atrasado(c) ? "var(--danger)" : STATUS[c.status].cor}>{atrasado(c) ? "Atrasado" : STATUS[c.status].t}</Etiqueta></span>
            </div>
          ))}
      </div>
    </div>
  );
}

function NovoChamado({ pessoas, equipe, onVoltar, onCriado }: { pessoas: Pessoa[]; equipe: Pessoa[]; onVoltar: () => void; onCriado: (id: string) => void }) {
  const [f, setF] = useState({ membro_id: "", assunto: "outros" as Assunto, titulo: "", descricao: "", responsavel_id: "", prazo: "" });
  const [msg, setMsg] = useState("");
  const [salvando, setSalvando] = useState(false);
  const membros = pessoas.filter((p) => !p.equipe);
  async function salvar() {
    if (f.titulo.trim().length < 3) return setMsg("Escreva o assunto do chamado.");
    setSalvando(true); setMsg("");
    const { data, error } = await supabase.from("chamados").insert({ membro_id: f.membro_id || null, assunto: f.assunto, titulo: f.titulo.trim(), descricao: f.descricao.trim() || null,
      origem: "equipe", responsavel_id: f.responsavel_id || null, prazo: f.prazo || null }).select("id").single();
    setSalvando(false);
    if (error || !data) return setMsg("Não foi possível abrir o chamado.");
    onCriado(data.id as string);
  }
  return (
    <div className="ch-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <style>{CSS}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Abrir chamado</h2>
        <button style={ui.botaoSecundario} onClick={onVoltar}>Voltar</button>
      </div>
      <div className="ch-grade">
        <label className="ch-campo" style={{ gridColumn: "span 2" }}>Membro
          <select style={ui.input} value={f.membro_id} onChange={(e) => setF({ ...f, membro_id: e.target.value })}>
            <option value="">Sem membro (assunto interno)</option>{membros.map((p) => <option key={p.id} value={p.id}>{p.nome}{p.empresa ? ` · ${p.empresa}` : ""}</option>)}
          </select></label>
        <label className="ch-campo">Assunto
          <select style={ui.input} value={f.assunto} onChange={(e) => setF({ ...f, assunto: e.target.value as Assunto })}>
            {(Object.keys(ASSUNTOS) as Assunto[]).map((a) => <option key={a} value={a}>{ASSUNTOS[a]}</option>)}
          </select></label>
        <label className="ch-campo">Prazo<input type="date" style={ui.input} value={f.prazo} onChange={(e) => setF({ ...f, prazo: e.target.value })} /></label>
      </div>
      <label className="ch-campo">Título<input style={ui.input} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Ex.: Cadastro duplicado no primeiro acesso" /></label>
      <label className="ch-campo">Descrição<textarea style={{ ...ui.input, minHeight: 120, padding: "10px 12px", lineHeight: "22px", resize: "vertical" }} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="O que aconteceu, o que já se sabe e o que precisa ser feito." /></label>
      <label className="ch-campo" style={{ maxWidth: 360 }}>Responsável
        <select style={ui.input} value={f.responsavel_id} onChange={(e) => setF({ ...f, responsavel_id: e.target.value })}>
          <option value="">Sem responsável</option>{equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select></label>
      {msg && <div style={ui.erro}>{msg}</div>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button style={ui.botaoSecundario} onClick={onVoltar} disabled={salvando}>Cancelar</button>
        <button style={ui.botao} onClick={salvar} disabled={salvando}>{salvando ? "Abrindo…" : "Abrir chamado"}</button>
      </div>
    </div>
  );
}

function Detalhe({ c, equipe, podeEditar, onVoltar, onMudou }: { c: Chamado; equipe: Pessoa[]; podeEditar: boolean; onVoltar: () => void; onMudou: () => Promise<void> }) {
  const [hist, setHist] = useState<Comentario[]>([]);
  const [texto, setTexto] = useState("");
  const [msg, setMsg] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [paraMembro, setParaMembro] = useState(false);
  const nomeDe = (id: string | null) => equipe.find((p) => p.id === id)?.nome || (id ? "Equipe" : "Portal");
  async function carregarHist() {
    const { data } = await supabase.from("chamado_comentarios").select("id,autor_id,tipo,texto,criado_em").eq("chamado_id", c.id).order("criado_em");
    setHist((data as Comentario[]) || []);
  }
  useEffect(() => { carregarHist(); }, [c.id, c.atualizado_em]); // eslint-disable-line react-hooks/exhaustive-deps
  async function mudar(campos: Partial<Pick<Chamado, "status" | "responsavel_id" | "prazo" | "prioridade">>) {
    setMsg("");
    const { error } = await supabase.from("chamados").update(campos).eq("id", c.id);
    if (error) return setMsg("Não foi possível salvar.");
    await onMudou();
  }
  async function comentar() {
    if (!texto.trim()) return;
    setSalvando(true); setMsg("");
    const { data: u } = await supabase.auth.getUser();
    const { data: m } = await supabase.from("membros").select("id").eq("auth_user_id", u.user?.id || "").maybeSingle();
    const autor = (m?.id as string) || null;
    const { error } = await supabase.from("chamado_comentarios").insert({ chamado_id: c.id, autor_id: autor, tipo: "comentario", texto: texto.trim() });
    setSalvando(false);
    if (error) return setMsg("Não foi possível salvar o comentário.");
    setTexto(""); await carregarHist(); await onMudou();
  }
  // Mensagem ao membro (16/12/2026): sai no WhatsApp do portal assinada com o nome de quem envia e fica no histórico do chamado.
  async function enviarAoMembro() {
    if (!texto.trim() || !c.membro_id) return;
    if (!(await confirmar(`Enviar esta mensagem para ${c.membro || "o membro"} no WhatsApp?`, { ok: "Enviar" }))) return;
    setSalvando(true); setMsg("");
    const { data, error } = await supabase.functions.invoke("whatsapp", { body: { acao: "chamado_mensagem", chamado_id: c.id, texto: texto.trim() } });
    setSalvando(false);
    const r = data as { ok?: boolean; erro?: string } | null;
    if (error || !r?.ok) return setMsg(r?.erro || "Não foi possível enviar a mensagem.");
    setTexto(""); await carregarHist(); await onMudou();
  }
  const sel = { ...ui.input, minHeight: "var(--control-sm)", height: "var(--control-sm)", fontSize: 13, padding: "0 10px" };
  return (
    <div>
      <style>{CSS}</style>
      <div className="ch-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div style={{ minWidth: 0, flex: "1 1 320px" }}>
            <div className="ch-num">#{c.numero} · {ASSUNTOS[c.assunto]} · {ORIGEM[c.origem]}{c.criado_por ? ` (${c.criado_por})` : ""} em {quando(c.criado_em)}</div>
            <h2 style={{ margin: "4px 0 0", fontSize: 20, lineHeight: "28px", fontWeight: 600 }}>{c.titulo}</h2>
            <div style={{ marginTop: 6 }}><Etiqueta cor={atrasado(c) ? "var(--danger)" : STATUS[c.status].cor}>{atrasado(c) ? `Atrasado · ${STATUS[c.status].t}` : STATUS[c.status].t}</Etiqueta></div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {c.membro_id && <button style={ui.botaoSecundario} onClick={() => { pedirAbrir(`membros/${c.membro_id}`); window.dispatchEvent(new CustomEvent("portal:ir", { detail: "admin:membros" })); }}>Ver cadastro do membro</button>}
            <button style={ui.botaoSecundario} onClick={onVoltar}>Voltar</button>
            {podeEditar && <MaisAcoes itens={[
              ...(c.status !== "resolvido" ? [{ t: "Marcar como resolvido", f: () => mudar({ status: "resolvido" }) }] : [{ t: "Reabrir", f: () => mudar({ status: "aberto" }) }]),
            ]} />}
          </div>
        </div>
        <div className="ch-grade">
          <div className="ch-campo">Membro<span style={{ fontSize: 14, color: "var(--text-primary)", fontWeight: 400 }}>{c.membro || "Sem membro"}{c.empresa ? ` · ${c.empresa}` : ""}</span></div>
          <label className="ch-campo">Situação
            <select style={sel} disabled={!podeEditar} value={c.status} onChange={(e) => mudar({ status: e.target.value as Status })}>
              {(Object.keys(STATUS) as Status[]).map((s) => <option key={s} value={s}>{STATUS[s].t}</option>)}
            </select></label>
          <label className="ch-campo">Responsável
            <select style={sel} disabled={!podeEditar} value={c.responsavel_id || ""} onChange={(e) => mudar({ responsavel_id: e.target.value || null })}>
              <option value="">Sem responsável</option>{equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>{c.motivo_responsavel && <small className="ch-motivo">{c.motivo_responsavel}</small>}</label>
          <label className="ch-campo">Prioridade
            <select style={sel} disabled={!podeEditar} value={c.prioridade || "media"} onChange={(e) => mudar({ prioridade: e.target.value as Prioridade })}>
              {(Object.keys(PRIORIDADE) as Prioridade[]).map((x) => <option key={x} value={x}>{PRIORIDADE[x]}</option>)}
            </select></label>
          <label className="ch-campo">Prazo<input type="date" style={sel} disabled={!podeEditar} value={c.prazo || ""} onChange={(e) => mudar({ prazo: e.target.value || null })} /></label>
        </div>
        {c.agente_resumo && <div className="ch-agente"><b>Agente de suporte · em que pé está</b><small>{c.agente_resumo_em ? quando(c.agente_resumo_em) : ""}</small><p className="ch-desc">{c.agente_resumo}</p></div>}
        {c.descricao && <p className="ch-desc">{c.descricao}</p>}
      </div>
      <div className="ch-card">
        <h3 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 600 }}>Histórico</h3>
        <div className="ch-hist">
          {!hist.length && <div className="dl-txt">Nada registrado ainda.</div>}
          {hist.map((h) => h.tipo === "sistema"
            ? <div key={h.id} className="ch-com sis">{h.texto}<small>{primeiro(nomeDe(h.autor_id))} · {quando(h.criado_em)}</small></div>
            : h.tipo === "entrada" || h.tipo === "mensagem"
              ? <div key={h.id} className={`ch-wa ${h.tipo === "entrada" ? "in" : "out"}`}><small>{h.tipo === "entrada" ? `${c.membro || "Membro"} no WhatsApp` : `${h.autor_id ? nomeDe(h.autor_id) : "Equipe"} → WhatsApp do membro`} · {quando(h.criado_em)}</small><p>{h.tipo === "mensagem" ? h.texto.replace(/^Mensagem enviada ao membro no WhatsApp \([^)]*\):\n/, "") : h.texto}</p></div>
              : h.tipo === "agente"
                ? <div key={h.id} className="ch-com ag"><b>Agente de suporte</b><small>{quando(h.criado_em)}</small><p className="ch-desc" style={{ marginTop: 4 }}>{h.texto}</p></div>
                : <div key={h.id} className="ch-com"><b>{nomeDe(h.autor_id)}</b><small>{quando(h.criado_em)}</small><p className="ch-desc" style={{ marginTop: 4 }}>{h.texto}</p></div>)}
        </div>
        {podeEditar && (
          <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
            {c.membro_id && <div style={{ display: "flex", gap: 8 }}>
              <button style={paraMembro ? ui.botaoGhost : ui.botaoSecundario} onClick={() => setParaMembro(false)}>Comentário da equipe</button>
              <button style={paraMembro ? ui.botaoSecundario : ui.botaoGhost} onClick={() => setParaMembro(true)}>Mensagem ao membro</button>
            </div>}
            <textarea style={{ ...ui.input, minHeight: 80, padding: "10px 12px", lineHeight: "22px", resize: "vertical" }} value={texto} onChange={(e) => setTexto(e.target.value)}
              placeholder={paraMembro ? `Mensagem para ${c.membro || "o membro"}. Sai no WhatsApp do portal com o seu nome e fica registrada aqui.` : "Escreva o que foi feito ou o que falta. Fica só para a equipe; nada vai para o membro."} />
            {msg && <div style={ui.erro}>{msg}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end" }}>{paraMembro
              ? <button style={ui.botao} disabled={salvando || !texto.trim()} onClick={enviarAoMembro}>{salvando ? "Enviando…" : "Enviar no WhatsApp"}</button>
              : <button style={ui.botao} disabled={salvando || !texto.trim()} onClick={comentar}>{salvando ? "Salvando…" : "Comentar"}</button>}</div>
          </div>
        )}
      </div>
    </div>
  );
}

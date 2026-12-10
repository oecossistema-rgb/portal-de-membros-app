// Administração › WhatsApp: disparo em massa para membros e conversas com o membro, pelo número da Z-API do portal.
// Envio de verdade só acontece quando alguém clica em "Disparar" (ou no horário agendado). Só administradores veem.
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useLembrar } from "./lembrar";
import { Abas } from "./Cabecalho";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { Programadas } from "./Programadas";

type Publico = { tipo: "grupo" | "todos" | "segmento" | "nao_acessou" | "evento" | "contrato_vencendo" | "lista"; valor?: string; ids?: string[]; nome?: string };
export type Grupo = { id: string; nome: string };
type MembroMin = { id: string; nome: string; empresa: string | null; foto_url?: string | null; segmento?: string | null; telefone_whatsapp?: string | null };
type Disparo = { id: string; titulo: string; texto: string; status: string; criado_em: string; agendado_para: string | null; iniciado_em: string | null; concluido_em: string | null; midia_tipo: string | null; publico: Publico };
type Envio = { id: string; disparo_id: string; membro_id: string; status: string; motivo: string | null; enviado_em: string | null };
type Modelo = { id: string; nome: string; texto: string; midia_url: string | null; midia_tipo: string | null };
type Msg = { id: string; membro_id: string; direcao: "entrada" | "saida"; texto: string | null; midia_url: string | null; midia_tipo: string | null; status: string | null; origem: string; momento: string; lida: boolean; enviado_por: string | null };

async function chamar(corpo: Record<string, unknown>): Promise<{ ok?: boolean; erro?: string; [k: string]: unknown }> {
  const { data, error } = await supabase.functions.invoke("whatsapp", { body: corpo });
  if (error) {
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.erro) return { erro: j.erro }; } catch { /* */ }
    return { erro: "Não foi possível falar com o servidor." };
  }
  return data;
}
const primeiro = (n: string) => { const p = (n || "").trim().split(/\s+/)[0] || ""; return p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : ""; };
const personalizar = (t: string, m?: MembroMin) => !m ? t : t.replaceAll("{primeiro_nome}", primeiro(m.nome)).replaceAll("{nome}", m.nome).replaceAll("{empresa}", m.empresa || "");
// +55 (71) 99999-8888
const fone = (t?: string | null) => {
  const d = (t || "").replace(/\D/g, ""); const n = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  return n.length >= 10 ? `+55 (${n.slice(0, 2)}) ${n.slice(2, n.length - 4)}-${n.slice(-4)}` : t || "";
};
const hora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
// Prévia com a formatação do WhatsApp (*negrito*, _itálico_, ~riscado~).
function Formatado({ t }: { t: string }) {
  const partes = t.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g);
  return <>{partes.map((p, i) => /^\*.+\*$/.test(p) ? <b key={i}>{p.slice(1, -1)}</b> : /^_.+_$/.test(p) ? <i key={i}>{p.slice(1, -1)}</i> : /^~.+~$/.test(p) ? <s key={i}>{p.slice(1, -1)}</s> : p)}</>;
}
const iniciais = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

const ROTULO: Record<string, { t: string; cor: string }> = {
  agendado: { t: "Agendado", cor: "#7A6AD8" }, enviando: { t: "Enviando", cor: "#1F8F4E" }, pausado: { t: "Parado", cor: "#D98A1F" },
  concluido: { t: "Concluído", cor: "var(--p-muted)" }, cancelado: { t: "Cancelado", cor: "var(--p-danger)" },
};
const ENVIO: Record<string, string> = { pendente: "Na fila", enviado: "Enviado", entregue: "Entregue", lido: "Lido", falha: "Falha", pulado: "Pulado" };

const CSS = `
.wa{ text-align:left; display:flex; flex-direction:column; gap:16px }
.wa-sub{ display:flex; gap:8px }
.wa-grid{ display:grid; grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr); gap:16px; align-items:start }
.wa-campo{ display:flex; flex-direction:column; gap:6px; margin-bottom:14px }
.wa-chips{ display:flex; gap:6px; flex-wrap:wrap }
.wa-chip{ border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); border-radius:6px; padding:6px 12px; font:inherit; font-size:13px; font-weight:600; cursor:pointer }
.wa-chip.on{ background:var(--p-accent); color:var(--p-on-accent); border-color:transparent }
.wa-tel{ background:#0b141a; border-radius:10px; padding:16px; min-height:180px; background-image:radial-gradient(rgba(255,255,255,.03) 1px,transparent 1px); background-size:14px 14px }
.wa-bolha{ max-width:88%; background:#005c4b; color:#e9edef; border-radius:10px 0 10px 10px; padding:8px 10px 6px; margin-left:auto; font-size:14.5px; line-height:1.4; white-space:pre-wrap; word-break:break-word; box-shadow:0 1px 1px rgba(0,0,0,.3) }
.wa-bolha.in{ background:#202c33; border-radius:0 10px 10px 10px; margin-left:0; margin-right:auto }
.wa-bolha img{ display:block; max-width:100%; border-radius:6px; margin-bottom:6px }
.wa-bolha small{ display:block; text-align:right; font-size:11px; color:rgba(233,237,239,.6); margin-top:2px }
.wa-barra{ height:8px; border-radius:6px; background:var(--p-hover); overflow:hidden }
.wa-barra i{ display:block; height:100%; background:var(--p-accent) }
.wa-passo{ border-top:1px solid var(--p-line); padding-top:16px; margin-top:4px }
.wa-passo-t{ display:flex; gap:10px; align-items:center; font-size:15px; font-weight:700; margin-bottom:12px }
.wa-passo-t i{ font-style:normal; width:24px; height:24px; border-radius:50%; background:var(--p-accent-bg); color:var(--p-accent-text); display:inline-flex; align-items:center; justify-content:center; font-size:12.5px }
.wa-seg{ display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px }
.wa-seg button{ text-align:left; border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); border-radius:8px; padding:10px 12px; font:inherit; cursor:pointer }
.wa-seg button b{ display:block; font-size:14px } .wa-seg button span{ font-size:12.5px; color:var(--p-muted) }
.wa-marca{ display:inline-flex; align-items:center; justify-content:center; width:16px; height:16px; border:1.5px solid var(--p-line2); border-radius:4px; margin-right:8px; font-size:11px; vertical-align:-2px; color:var(--p-on-accent) }
.wa-seg button.on .wa-marca{ background:var(--p-accent); border-color:var(--p-accent) }
.wa-seg button.on{ border-color:var(--p-accent); box-shadow:0 0 0 1px var(--p-accent) inset }
.wa-lista{ max-height:240px; overflow:auto; border:1px solid var(--p-line); border-radius:10px; padding:6px 10px; font-size:13px }
.wa-lista div{ padding:4px 0; border-bottom:1px solid var(--p-line) }
.wa-lista div:last-child{ border-bottom:0 }
/* A linha da grade fica presa na altura da caixa (minmax(0,1fr)): sem isso, uma conversa longa esticava a lista e o painel e nada rolava. */
.wa-chat{ display:grid; grid-template-columns:clamp(220px,32%,360px) minmax(0,1fr); grid-template-rows:minmax(0,1fr); height:clamp(460px,calc(100dvh - 328px),900px); border:1px solid var(--p-line); border-radius:10px; overflow:hidden; background:var(--p-card) }
.wa-pessoas{ border-right:1px solid var(--p-line); min-height:0; overflow:auto }
.wa-pessoa{ display:flex; gap:10px; align-items:center; padding:10px 12px; width:100%; border:0; border-bottom:1px solid var(--p-line); background:none; color:var(--p-text); text-align:left; cursor:pointer; font:inherit }
.wa-pessoa.on{ background:var(--p-hover) }
.wa-av{ width:40px; height:40px; border-radius:50%; flex:none; object-fit:cover; background:var(--p-accent-bg); color:var(--p-accent-text); display:flex; align-items:center; justify-content:center; font-weight:800; font-size:13px }
.wa-pessoa div{ min-width:0; flex:1 } .wa-pessoa strong{ display:block; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.wa-pessoa div span{ display:block; font-size:12.5px; color:var(--p-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.wa-nlida{ background:#25D366; color:#fff; border-radius:6px; font-size:11px; font-weight:800; padding:1px 7px }
.wa-conversa{ display:flex; flex-direction:column; min-width:0; min-height:0 }
.wa-topo{ padding:12px 16px; border-bottom:1px solid var(--p-line); display:flex; gap:10px; align-items:center }
.wa-msgs{ flex:1; min-height:0; overflow:auto; padding:16px; display:flex; flex-direction:column; gap:6px; background:#0b141a; background-image:radial-gradient(rgba(255,255,255,.03) 1px,transparent 1px); background-size:14px 14px }
.wa-envio{ display:flex; gap:8px; padding:10px; border-top:1px solid var(--p-line) }
@media (max-width:900px){ .wa-grid{ grid-template-columns:1fr } .wa-chat{ grid-template-columns:minmax(0,1fr); grid-template-rows:auto auto; height:auto } .wa-pessoas{ max-height:260px; border-right:0; border-bottom:1px solid var(--p-line) } .wa-conversa{ height:clamp(420px,70dvh,640px); scroll-margin-top:64px } }
`;

export function AdminWhatsApp({ onVerPerfil }: { onVerPerfil?: (id: string) => void } = {}) {
  const [sub, setSub] = useLembrar<"disparos" | "conversas" | "programadas">("wa-sub", "conversas");
  return (
    <div className="wa">
      <style>{CSS}</style>
      <Abas itens={[["conversas", "Conversas"], ["disparos", "Disparos"], ["programadas", "Programadas"]] as const} ativa={sub} onTrocar={setSub} />
      {sub === "disparos" ? <Disparos /> : sub === "programadas" ? <Programadas /> : <Conversas onVerPerfil={onVerPerfil} />}
    </div>
  );
}

// ---------------- Disparos ----------------
function Disparos() {
  const [membros, setMembros] = useState<MembroMin[]>([]);
  const [eventos, setEventos] = useState<{ id: string; titulo: string; quando: string }[]>([]);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [disparos, setDisparos] = useState<Disparo[]>([]);
  const [envios, setEnvios] = useState<Envio[]>([]);
  const [publico, setPublico] = useState<Publico>({ tipo: "todos" });
  const [grupos, setGrupos] = useState<Grupo[] | null>(null);
  const [grupoPadrao, setGrupoPadrao] = useState<string | null>(null);
  // Destino: no grupo, para os membros (um a um) ou os dois ao mesmo tempo (09/12/2026).
  const [grupoOn, setGrupoOn] = useState(false);
  const [grupoId, setGrupoId] = useState<string>("");
  const [membrosOn, setMembrosOn] = useState(true);
  const paraGrupo = grupoOn && !membrosOn; // só no grupo
  const nomeGrupo = (id?: string) => grupos?.find((g) => g.id === id)?.nome || "grupo";
  async function alternarGrupo() {
    if (grupoOn) { setGrupoOn(false); return; }
    setGrupoOn(true);
    if (!grupos) {
      const r = await chamar({ acao: "grupos" });
      if (r.erro) { setMsg({ tipo: "erro", texto: r.erro }); setGrupoOn(false); return; }
      setGrupos((r.grupos as Grupo[]) || []); setGrupoPadrao((r.padrao as string) || null);
      if (!grupoId) setGrupoId((r.padrao as string) || "");
    } else if (!grupoId) setGrupoId(grupoPadrao || "");
  }
  const [prev, setPrev] = useState<{ total: number; recebem: MembroMin[]; fora: { nome: string; motivo: string }[] } | null>(null);
  const [verLista, setVerLista] = useState(false);
  const [busca, setBusca] = useState("");
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const [midia, setMidia] = useState<{ url: string; tipo: "imagem" | "documento"; nome: string } | null>(null);
  const [agendar, setAgendar] = useState(false);
  const [quando, setQuando] = useState("");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const caixa = useRef<HTMLTextAreaElement>(null);

  async function carregar() {
    const [{ data: d }, { data: e }] = await Promise.all([
      supabase.from("wa_disparos").select("*").order("criado_em", { ascending: false }).limit(30),
      supabase.from("wa_envios").select("id,disparo_id,membro_id,status,motivo,enviado_em"),
    ]);
    setDisparos((d as Disparo[]) || []); setEnvios((e as Envio[]) || []);
  }
  useEffect(() => {
    supabase.from("membros").select("id,nome,empresa,foto_url,segmento").eq("ativo", true).eq("equipe", false).order("nome").then(({ data }) => setMembros((data as MembroMin[]) || []));
    supabase.from("eventos").select("id,titulo,quando").eq("ativo", true).order("data_inicio").then(({ data }) => setEventos(data || []));
    supabase.from("wa_modelos").select("*").order("nome").then(({ data }) => setModelos((data as Modelo[]) || []));
    carregar();
  }, []);
  const ativo = disparos.some((d) => d.status === "enviando" || d.status === "agendado");
  useEffect(() => { if (!ativo) return; const t = window.setInterval(carregar, 10000); return () => window.clearInterval(t); }, [ativo]);

  // Quem recebe: recalcula quando o público muda.
  useEffect(() => {
    let vivo = true;
    setPrev(null);
    if (publico.tipo === "segmento" && !publico.valor) return;
    if (publico.tipo === "evento" && !publico.valor) return;
    if (publico.tipo === "lista" && !(publico.ids || []).length) { setPrev({ total: 0, recebem: [], fora: [] }); return; }
    const t = window.setTimeout(async () => {
      const r = await chamar({ acao: "publico", publico });
      if (vivo && !r.erro) setPrev(r as unknown as { total: number; recebem: MembroMin[]; fora: { nome: string; motivo: string }[] });
    }, 350);
    return () => { vivo = false; window.clearTimeout(t); };
  }, [publico]);

  const segmentos = useMemo(() => [...new Set(membros.map((m) => (m.segmento || "").split(/[,;·]/)[0].trim()).filter(Boolean))].sort(), [membros]);
  const exemplo = prev?.recebem?.[0] || membros[0];
  const inserir = (v: string) => {
    const el = caixa.current; if (!el) { setTexto(texto + v); return; }
    const a = el.selectionStart, b = el.selectionEnd; const novo = texto.slice(0, a) + v + texto.slice(b);
    setTexto(novo); requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = a + v.length; });
  };

  async function enviarArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0]; e.target.value = "";
    if (!arq) return;
    const doc = !/^image\/(jpeg|png|webp)$/.test(arq.type); // imagem vai como imagem; qualquer outro arquivo vai como documento
    if (arq.size > 15 * 1024 * 1024) { setMsg({ tipo: "erro", texto: "Arquivo grande demais (máx. 15 MB)." }); return; }
    setOcupado("arquivo");
    const nome = arq.name.normalize("NFD").replace(/[^\w.-]+/g, "-");
    const caminho = `whatsapp/${Date.now()}-${nome}`;
    const { error } = await supabase.storage.from("portal-midia").upload(caminho, arq, { contentType: arq.type });
    setOcupado("");
    if (error) { setMsg({ tipo: "erro", texto: "Não foi possível enviar o arquivo." }); return; }
    setMidia({ url: supabase.storage.from("portal-midia").getPublicUrl(caminho).data.publicUrl, tipo: doc ? "documento" : "imagem", nome: arq.name });
  }

  const corpo = () => ({ titulo: titulo.trim() || texto.trim().slice(0, 60), texto, publico, midia_url: midia?.url, midia_tipo: midia?.tipo, midia_nome: midia?.nome,
    agendado_para: agendar && quando ? new Date(quando).toISOString() : undefined });
  // Teste igual ao das Programadas (auditoria de 09/12/2026): escolhe quem da equipe recebe, ou digita um número.
  const [equipeT, setEquipeT] = useState<{ id: string; nome: string; tem: boolean }[]>([]);
  const [testeT, setTesteT] = useState<{ ids: string[]; numero: string; aberto: boolean }>({ ids: [], numero: "", aberto: false });
  useEffect(() => {
    supabase.from("membros").select("id,nome,telefone_whatsapp").eq("ativo", true).or("equipe.eq.true,is_admin.eq.true").order("nome")
      .then(({ data }) => setEquipeT(((data || []) as { id: string; nome: string; telefone_whatsapp: string | null }[]).map((m) => ({ id: m.id, nome: m.nome, tem: !!m.telefone_whatsapp }))));
  }, []);
  async function teste() {
    setOcupado("teste"); setMsg(null);
    const t = "*[TESTE]*\n\n" + texto.replaceAll("{primeiro_nome}", "{nome}").replaceAll("{empresa}", "Sua Empresa");
    const r = await chamar({ acao: "teste_equipe", membro_ids: testeT.ids, numero: testeT.numero, texto: t, midia_url: midia?.url, midia_tipo: midia?.tipo, midia_nome: midia?.nome });
    setOcupado("");
    const res = r.resultado as { nome: string; ok: boolean }[] | undefined;
    setMsg(r.erro || !res ? { tipo: "erro", texto: (r.erro as string) || "Não foi possível enviar o teste." } : { tipo: "ok", texto: res.map((x) => `${x.nome.split(" ")[0]}: ${x.ok ? "enviado" : "falhou"}`).join(" · ") });
  }
  async function disparar() {
    setOcupado("disparar"); setMsg(null); setConfirmar(false);
    const partes: string[] = [];
    if (grupoOn && grupoId) {
      const r = await chamar({ acao: "disparar", ...corpo(), publico: { tipo: "grupo", valor: grupoId, nome: nomeGrupo(grupoId) } });
      if (r.erro) { setOcupado(""); setMsg({ tipo: "erro", texto: r.erro }); return; }
      partes.push(r.agendado ? `agendada no grupo ${nomeGrupo(grupoId)}` : `saindo no grupo ${nomeGrupo(grupoId)}`);
    }
    if (membrosOn) {
      const r = await chamar({ acao: "disparar", ...corpo() });
      if (r.erro) { setOcupado(""); setMsg({ tipo: "erro", texto: (partes.length ? `Grupo ok, mas membros: ` : "") + r.erro }); carregar(); return; }
      partes.push(r.agendado ? `agendada para ${r.total} membros` : `saindo para ${r.total} membros, um por vez`);
    }
    setOcupado("");
    setMsg({ tipo: "ok", texto: `Mensagem ${partes.join(" e ")}.` });
    setTexto(""); setTitulo(""); setMidia(null); setAgendar(false); setQuando("");
    carregar();
  }
  async function controlar(id: string, acao: string) {
    const r = await chamar({ acao, id });
    if (r.erro) setMsg({ tipo: "erro", texto: r.erro });
    carregar();
  }
  async function salvarModelo() {
    const nome = window.prompt("Nome do modelo (ex.: Lembrete de evento)");
    if (!nome?.trim()) return;
    const { data, error } = await supabase.from("wa_modelos").insert({ nome: nome.trim().slice(0, 60), texto, midia_url: midia?.url || null, midia_tipo: midia?.tipo || null }).select("*").single();
    if (error) { setMsg({ tipo: "erro", texto: "Não foi possível salvar o modelo." }); return; }
    setModelos([...modelos, data as Modelo].sort((a, b) => a.nome.localeCompare(b.nome)));
    setMsg({ tipo: "ok", texto: "Modelo salvo." });
  }

  const marcados = new Set(publico.ids || []);
  const filtrados = membros.filter((m) => !busca.trim() || `${m.nome} ${m.empresa || ""}`.toLowerCase().includes(busca.toLowerCase()));
  const pode = (texto.trim() || midia) && ((grupoOn && !!grupoId) || membrosOn) && (!membrosOn || (prev?.total || 0) > 0) && (!agendar || quando);
  const resumoDestino = [grupoOn && grupoId ? `grupo ${nomeGrupo(grupoId)}` : "", membrosOn ? `${prev?.total || 0} membros` : ""].filter(Boolean).join(" + ");

  return (
    <>
      <div className="wa-grid">
        <div style={{ ...ui.cartao, marginBottom: 0 }}>
          <h3 style={{ margin: "0 0 14px", fontSize: 19 }}>Novo disparo</h3>
          <div className="wa-passo" style={{ borderTop: 0, paddingTop: 0 }}>
            <div className="wa-passo-t"><i>1</i>Para onde vai</div>
            <div className="wa-seg">
              <button className={grupoOn ? "on" : ""} onClick={alternarGrupo}><b><span className="wa-marca">{grupoOn ? "✓" : ""}</span>Num grupo do WhatsApp</b><span>Uma mensagem no grupo escolhido</span></button>
              <button className={membrosOn ? "on" : ""} onClick={() => setMembrosOn(!membrosOn)}><b><span className="wa-marca">{membrosOn ? "✓" : ""}</span>Para membros, um a um</b><span>Cada membro recebe no privado</span></button>
            </div>
            <div style={{ fontSize: 12.5, color: "var(--p-muted)", margin: "-4px 0 10px" }}>Pode marcar os dois: sai no grupo e no privado de cada membro.</div>
            {grupoOn && (
              <div className="wa-campo">
                <label style={ui.label}>Grupo</label>
                <select style={ui.input} value={grupoId} onChange={(e) => setGrupoId(e.target.value)}>
                  <option value="">{grupos === null ? "Carregando grupos…" : "Escolha o grupo…"}</option>
                  {(grupos || []).map((g) => <option key={g.id} value={g.id}>{g.nome}{g.id === grupoPadrao ? " (grupo de membros)" : ""}</option>)}
                </select>
              </div>
            )}
            {membrosOn && (
              <div className="wa-campo">
                <label style={ui.label}>Quais membros</label>
                <select style={ui.input} value={publico.tipo} onChange={(e) => setPublico({ tipo: e.target.value as Publico["tipo"] })}>
                  {([["todos", "Todos os membros"], ["segmento", "Por segmento"], ["evento", "Confirmados num evento"], ["nao_acessou", "Ainda não entraram no portal"], ["contrato_vencendo", "Contrato vencendo (60 dias)"], ["lista", "Escolher um por um"]] as [Publico["tipo"], string][]).map(([t, r]) => <option key={t} value={t}>{r}</option>)}
                </select>
            {publico.tipo === "segmento" && (
                  <select style={ui.input} value={publico.valor || ""} onChange={(e) => setPublico({ tipo: "segmento", valor: e.target.value })}>
                    <option value="">Escolha o segmento…</option>
                    {segmentos.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                )}
                {publico.tipo === "evento" && (
                  <select style={ui.input} value={publico.valor || ""} onChange={(e) => setPublico({ tipo: "evento", valor: e.target.value })}>
                    <option value="">Escolha o evento…</option>
                    {eventos.map((ev) => <option key={ev.id} value={ev.id}>{ev.titulo} · {ev.quando}</option>)}
                  </select>
                )}
                {publico.tipo === "lista" && (
                  <>
                    <input style={ui.input} placeholder="Buscar membro" value={busca} onChange={(e) => setBusca(e.target.value)} />
                    <div className="wa-lista">
                      {filtrados.map((m) => (
                        <div key={m.id}><label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
                          <input type="checkbox" checked={marcados.has(m.id)} onChange={() => { const s = new Set(marcados); if (s.has(m.id)) s.delete(m.id); else s.add(m.id); setPublico({ tipo: "lista", ids: [...s] }); }} />
                          {m.nome}{m.empresa ? <span style={{ color: "var(--p-muted)" }}> · {m.empresa}</span> : null}
                        </label></div>
                      ))}
                    </div>
                  </>
                )}
                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  {prev ? <>Vão receber: <span style={{ color: "var(--p-accent-text)" }}>{prev.total} {prev.total === 1 ? "membro" : "membros"}</span>
                    {prev.fora.length > 0 && <span style={{ color: "var(--p-muted)", fontWeight: 500 }}> · {prev.fora.length} de fora</span>}
                    {" "}<button style={{ ...ui.botaoSecundario, padding: "3px 10px", fontSize: 12 }} onClick={() => setVerLista(!verLista)}>{verLista ? "Esconder" : "Ver quem"}</button></>
                    : <span style={{ color: "var(--p-muted)", fontWeight: 500 }}>Calculando…</span>}
                </div>
                {verLista && prev && (
                  <div className="wa-lista">
                    {prev.recebem.map((m) => <div key={m.id}>✓ {m.nome}{m.empresa ? ` · ${m.empresa}` : ""}</div>)}
                    {prev.fora.map((m, i) => <div key={i} style={{ color: "var(--p-muted)" }}>✕ {m.nome} · {m.motivo}</div>)}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="wa-passo">
            <div className="wa-passo-t"><i>2</i>Mensagem</div>
          <div className="wa-campo">
            <label style={ui.label}>Título (só para vocês)</label>
            <input style={ui.input} value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Lembrete Growth Session dezembro" />
          </div>
          <div className="wa-campo">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <label style={{ ...ui.label, marginBottom: 0 }}>Mensagem</label>
              {modelos.length > 0 && (
                <select style={{ ...ui.input, width: "auto", padding: "6px 10px", fontSize: 13 }} value="" onChange={(e) => { const m = modelos.find((x) => x.id === e.target.value); if (m) { setTexto(m.texto); setMidia(m.midia_url ? { url: m.midia_url, tipo: (m.midia_tipo as "imagem" | "documento") || "imagem", nome: m.midia_url.split("/").pop() || "arquivo" } : null); } }}>
                  <option value="">Usar um modelo…</option>
                  {modelos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                </select>
              )}
            </div>
            <textarea ref={caixa} style={{ ...ui.input, minHeight: 150, resize: "vertical" }} maxLength={4000} value={texto} onChange={(e) => setTexto(e.target.value)}
              placeholder={"Olá, {primeiro_nome}! Tudo bem?\n\nPassando para lembrar..."} />
            <div className="wa-chips">
              {!paraGrupo && <span style={{ fontSize: 12.5, color: "var(--p-muted)", alignSelf: "center" }}>Inserir:</span>}
              {!paraGrupo && [["{primeiro_nome}", "Primeiro nome"], ["{nome}", "Nome completo"], ["{empresa}", "Empresa"]].map(([v, r]) => <button key={v} className="wa-chip" onClick={() => inserir(v)}>{r}</button>)}
              <span style={{ fontSize: 12.5, color: "var(--p-muted)", alignSelf: "center" }}>Negrito: *texto* · Itálico: _texto_</span>
            </div>
          </div>
          <div className="wa-campo">
            <label style={ui.label}>Anexo (opcional)</label>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <label style={{ ...ui.botaoSecundario, display: "inline-block" }}>{ocupado === "arquivo" ? "Enviando…" : midia ? "Trocar anexo" : "Imagem, PDF ou outro arquivo"}
                <input type="file" hidden onChange={enviarArquivo} /></label>
              {midia && <><span style={{ fontSize: 13 }}>{midia.tipo === "imagem" ? "Imagem:" : "Documento:"} {midia.nome}</span><button style={ui.botaoSecundario} onClick={() => setMidia(null)}>Remover</button></>}
            </div>
          </div>
          </div>

          <div className="wa-passo">
            <div className="wa-passo-t"><i>3</i>Quando</div>
            <div className="wa-seg">
              <button className={!agendar ? "on" : ""} onClick={() => setAgendar(false)}><b>Agora</b><span>Sai assim que confirmar</span></button>
              <button className={agendar ? "on" : ""} onClick={() => setAgendar(true)}><b>Agendar</b><span>Escolha dia e hora</span></button>
            </div>
            {agendar && <div className="wa-campo"><input type="datetime-local" style={ui.input} value={quando} onChange={(e) => setQuando(e.target.value)} /></div>}
          </div>
          {testeT.aberto && (
            <div style={{ border: "1px solid var(--p-line)", borderRadius: 10, padding: "12px 14px", marginBottom: 12 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>Enviar teste para <span style={{ fontWeight: 400, color: "var(--p-muted)" }}>(chega com "[TESTE]" no topo; só quem você marcar recebe)</span></div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                {equipeT.map((p) => { const on = testeT.ids.includes(p.id); return (
                  <button key={p.id} type="button" disabled={!p.tem} title={p.tem ? "" : "Sem WhatsApp no cadastro"} onClick={() => setTesteT({ ...testeT, ids: on ? testeT.ids.filter((x) => x !== p.id) : [...testeT.ids, p.id] })}
                    style={{ border: `1px solid ${on ? "var(--p-accent)" : "var(--p-line2)"}`, background: on ? "var(--p-accent-bg)" : "var(--p-card)", color: on ? "var(--p-accent-text)" : "var(--p-text)", borderRadius: 6, minHeight: 32, padding: "0 10px", font: "inherit", fontSize: 13, cursor: p.tem ? "pointer" : "default", opacity: p.tem ? 1 : 0.45 }}>
                    {on ? "✓ " : ""}{p.nome.split(/\s+/).slice(0, 2).join(" ")}</button>); })}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input style={{ ...ui.input, width: 240, minHeight: 34, padding: "0 10px", fontSize: 13 }} placeholder="ou um número com DDD" value={testeT.numero} onChange={(e) => setTesteT({ ...testeT, numero: e.target.value })} />
                <button style={ui.botao} disabled={!(texto.trim() || midia) || !!ocupado || (!testeT.ids.length && testeT.numero.replace(/\D/g, "").length < 10)} onClick={teste}>{ocupado === "teste" ? "Enviando…" : "Enviar teste"}</button>
              </div>
            </div>
          )}
          {msg && <div style={msg.tipo === "ok" ? ui.ok : ui.erro}>{msg.texto}</div>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={ui.botaoSecundario} disabled={!(texto.trim() || midia) || !!ocupado} onClick={() => setTesteT({ ...testeT, aberto: !testeT.aberto })}>{testeT.aberto ? "Fechar teste" : "Enviar teste"}</button>
            {texto.trim() && <button style={ui.botaoSecundario} onClick={salvarModelo}>Salvar como modelo</button>}
            {!confirmar
              ? <button style={{ ...ui.botao, opacity: pode ? 1 : 0.5 }} disabled={!pode || !!ocupado} onClick={() => setConfirmar(true)}>{agendar ? "Agendar" : "Enviar"}: {resumoDestino || "escolha o destino"}</button>
              : <><button style={ui.botao} onClick={disparar}>{ocupado === "disparar" ? "Criando…" : `Confirmar: ${resumoDestino}`}</button><button style={ui.botaoSecundario} onClick={() => setConfirmar(false)}>Voltar</button></>}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--p-muted)", marginTop: 10 }}>{grupoOn && <>No grupo sai uma mensagem só; onde tiver nome, vira "Pessoal". </>}{membrosOn && <>Segurança: sai um por vez, com 20 a 60 segundos entre cada mensagem, até 300 por dia. Quem responder SAIR não recebe mais disparos.</>}</div>
        </div>

        <div style={{ ...ui.cartao, marginBottom: 0, position: "sticky", top: 80 }}>
          <h3 style={{ margin: "0 0 4px", fontSize: 17 }}>Prévia</h3>
          <div style={{ fontSize: 13, color: "var(--p-muted)", marginBottom: 10 }}>{paraGrupo ? `Como chega no grupo ${grupoId ? nomeGrupo(grupoId) : ""}` : `Como chega para ${exemplo ? primeiro(exemplo.nome) : "o membro"}`}</div>
          <div className="wa-tel">
            {(texto.trim() || midia) ? (
              <div className="wa-bolha">
                {midia?.tipo === "imagem" && <img src={midia.url} alt="" />}
                {midia?.tipo === "documento" && <div style={{ background: "rgba(0,0,0,.25)", borderRadius: 6, padding: "8px 10px", marginBottom: 6 }}>Documento: {midia.nome}</div>}
                <Formatado t={paraGrupo ? personalizar(texto, { id: "", nome: "pessoal", empresa: "" }) : personalizar(texto, exemplo)} />
                <small>{new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} ✓✓</small>
              </div>
            ) : <div style={{ color: "rgba(233,237,239,.5)", fontSize: 14, textAlign: "center", paddingTop: 60 }}>Escreva a mensagem para ver a prévia</div>}
          </div>
        </div>
      </div>

      <div>
        <h3 style={{ margin: "8px 0 10px", fontSize: 19 }}>Disparos</h3>
        {disparos.length === 0 && <div style={ui.aviso}>Nenhum disparo ainda.</div>}
        {disparos.map((d) => {
          const es = envios.filter((e) => e.disparo_id === d.id);
          const n = (s: string[]) => es.filter((e) => s.includes(e.status)).length;
          const feitos = n(["enviado", "entregue", "lido", "falha", "pulado"]);
          const pct = es.length ? Math.round((feitos / es.length) * 100) : 0;
          const r = ROTULO[d.status] || { t: d.status, cor: "var(--p-muted)" };
          return (
            <div key={d.id} style={{ ...ui.cartao, padding: "14px 16px" }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{d.titulo}</div>
                  <div style={{ fontSize: 12.5, color: "var(--p-muted)" }}>{d.publico?.tipo === "grupo" ? `No grupo ${d.publico.nome || ""} · ` : ""}{d.status === "agendado" && d.agendado_para ? `Agendado para ${hora(d.agendado_para)}` : `Criado em ${hora(d.criado_em)}`}{d.midia_tipo ? ` · com ${d.midia_tipo}` : ""}</div>
                </div>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#fff", background: r.cor, borderRadius: 6, padding: "3px 10px" }}>{r.t}</span>
                <div style={{ display: "flex", gap: 6 }}>
                  {d.status === "enviando" && <button style={ui.botaoPerigo} onClick={() => controlar(d.id, "parar")}>Parar</button>}
                  {d.status === "pausado" && <button style={ui.botaoSecundario} onClick={() => controlar(d.id, "retomar")}>Retomar</button>}
                  {["agendado", "pausado"].includes(d.status) && <button style={ui.botaoPerigo} onClick={() => controlar(d.id, "cancelar")}>Cancelar</button>}
                  <button style={ui.botaoSecundario} onClick={() => setAberto(aberto === d.id ? null : d.id)}>{aberto === d.id ? "Fechar" : "Relatório"}</button>
                </div>
              </div>
              <div className="wa-barra" style={{ margin: "10px 0 6px" }}><i style={{ width: `${pct}%` }} /></div>
              <div style={{ fontSize: 12.5, color: "var(--p-muted)" }}>
                {feitos} de {es.length} · ✓ {n(["enviado", "entregue", "lido"])} enviadas · ✓✓ {n(["entregue", "lido"])} entregues · {n(["lido"])} lidas{n(["falha"]) ? ` · ${n(["falha"])} falhas` : ""}{n(["pulado"]) ? ` · ${n(["pulado"])} puladas` : ""}
              </div>
              {aberto === d.id && (
                <div className="wa-lista" style={{ marginTop: 10 }}>
                  {es.map((e) => {
                    const m = membros.find((x) => x.id === e.membro_id);
                    return <div key={e.id} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <span>{e.membro_id ? m?.nome || "Membro" : `Grupo: ${d.publico?.nome || "WhatsApp"}`}</span>
                      <span style={{ color: e.status === "falha" ? "var(--p-danger)" : "var(--p-muted)" }}>{ENVIO[e.status]}{e.motivo ? ` · ${e.motivo}` : ""}{e.enviado_em ? ` · ${hora(e.enviado_em)}` : ""}</span>
                    </div>;
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

// ---------------- Conversas ----------------
function Conversas({ onVerPerfil }: { onVerPerfil?: (id: string) => void }) {
  const [membros, setMembros] = useState<MembroMin[]>([]);
  const [equipe, setEquipe] = useState<Record<string, string>>({}); // id -> nome de quem respondeu
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [sel, setSel] = useLembrar<string | null>("wa-conversa", null);
  const [busca, setBusca] = useState("");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const fim = useRef<HTMLDivElement>(null);
  const painelConversa = useRef<HTMLDivElement>(null);

  async function carregar() {
    const { data } = await supabase.from("wa_mensagens").select("*").order("momento", { ascending: true }).limit(3000);
    const lista = (data as Msg[]) || [];
    setMsgs(lista);
    // Nome de quem da equipe mandou cada mensagem (Mennandro, Cíntia, Rodrigo…)
    const ids = [...new Set(lista.map((m) => m.enviado_por).filter(Boolean))] as string[];
    if (ids.length) {
      const { data: q } = await supabase.from("membros").select("id,nome").in("id", ids);
      setEquipe(Object.fromEntries(((q as { id: string; nome: string }[]) || []).map((x) => [x.id, primeiro(x.nome)])));
    }
  }
  useEffect(() => {
    supabase.from("membros").select("id,nome,empresa,foto_url,telefone_whatsapp").eq("ativo", true).eq("equipe", false).order("nome").then(({ data }) => setMembros((data as MembroMin[]) || []));
    carregar();
    const canal = supabase.channel("wa-mensagens").on("postgres_changes", { event: "*", schema: "public", table: "wa_mensagens" }, () => carregar()).subscribe();
    const t = window.setInterval(carregar, 20000);
    return () => { supabase.removeChannel(canal); window.clearInterval(t); };
  }, []);

  const resumo = useMemo(() => {
    const r = new Map<string, { ultima: Msg; naoLidas: number }>();
    for (const m of msgs) {
      const x = r.get(m.membro_id) || { ultima: m, naoLidas: 0 };
      x.ultima = m; if (m.direcao === "entrada" && !m.lida) x.naoLidas++;
      r.set(m.membro_id, x);
    }
    return r;
  }, [msgs]);
  const lista = membros
    .filter((m) => !busca.trim() || `${m.nome} ${m.empresa || ""}`.toLowerCase().includes(busca.toLowerCase()))
    .sort((a, b) => (resumo.get(b.id)?.ultima.momento || "").localeCompare(resumo.get(a.id)?.ultima.momento || ""));
  const atual = membros.find((m) => m.id === sel) || null;
  const conversa = msgs.filter((m) => m.membro_id === sel);
  const autor = (m: Msg) => { const n = (m.enviado_por && equipe[m.enviado_por]) || ""; return m.origem === "disparo" ? (n ? `Disparo de ${n}` : "Disparo") : m.origem === "externo" ? "Pelo Kommo/celular" : n || "Equipe"; };

  useEffect(() => {
    // Rola só o painel de mensagens até a última (scrollIntoView puxava a página inteira junto).
    const painel = fim.current?.parentElement; if (painel) painel.scrollTop = painel.scrollHeight;
    const naoLidas = conversa.filter((m) => m.direcao === "entrada" && !m.lida).map((m) => m.id);
    if (naoLidas.length) supabase.from("wa_mensagens").update({ lida: true }).in("id", naoLidas).then(() => {});
  }, [sel, atual?.id, conversa.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // No celular a conversa fica embaixo da lista: ao escolher alguém, a página desce até ela.
  function escolher(id: string) {
    setSel(id);
    if (window.matchMedia("(max-width:900px)").matches) requestAnimationFrame(() => painelConversa.current?.scrollIntoView({ block: "start" }));
  }

  async function enviar() {
    if (!sel || !texto.trim()) return;
    setEnviando(true); setErro("");
    const r = await chamar({ acao: "responder", membro_id: sel, texto });
    setEnviando(false);
    if (r.erro) { setErro(r.erro); return; }
    setTexto(""); carregar();
  }

  const Av = ({ m }: { m: MembroMin }) => m.foto_url ? <img className="wa-av" src={m.foto_url} alt="" /> : <span className="wa-av">{iniciais(m.nome)}</span>;
  return (
    <>
      {msgs.length === 0 && <div style={{ ...ui.aviso, textAlign: "left", padding: 16, fontSize: 14 }}>As mensagens que os membros mandarem para o WhatsApp do Ecossistema aparecem aqui. Você responde por aqui e a resposta sai pelo mesmo número.</div>}
      <div className="wa-chat">
        <div className="wa-pessoas">
          <div style={{ padding: 10, borderBottom: "1px solid var(--p-line)" }}><input style={ui.input} placeholder="Buscar membro" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          {lista.map((m) => {
            const r = resumo.get(m.id);
            return (
              <button key={m.id} className={`wa-pessoa${sel === m.id ? " on" : ""}`} onClick={() => escolher(m.id)}>
                <Av m={m} />
                <div><strong>{m.nome}</strong><span>{r ? `${r.ultima.direcao === "saida" ? `${autor(r.ultima)}: ` : ""}${r.ultima.texto || (r.ultima.midia_tipo ? `[${r.ultima.midia_tipo}]` : "")}` : m.telefone_whatsapp ? m.empresa || "" : <em style={{ color: "var(--p-danger)", fontStyle: "normal" }}>sem WhatsApp no cadastro</em>}</span></div>
                {r?.naoLidas ? <span className="wa-nlida">{r.naoLidas}</span> : null}
              </button>
            );
          })}
        </div>
        <div className="wa-conversa" ref={painelConversa}>
          {!atual ? <div style={{ margin: "auto", color: "var(--p-muted)", padding: 40, textAlign: "center" }}>Escolha um membro para ver a conversa</div> : (
            <>
              <div className="wa-topo"><Av m={atual} /><div style={{ flex: 1, minWidth: 0 }}><strong>{atual.nome}</strong><div style={{ fontSize: 12.5, color: "var(--p-muted)" }}>{[atual.empresa, atual.telefone_whatsapp ? fone(atual.telefone_whatsapp) : null].filter(Boolean).join(" · ")}{!atual.telefone_whatsapp && <span style={{ color: "var(--p-danger)" }}>{atual.empresa ? " · " : ""}sem WhatsApp no cadastro</span>}</div></div>
                {onVerPerfil && <button style={{ ...ui.botaoSecundario, padding: "7px 14px", fontSize: 13, whiteSpace: "nowrap" }} onClick={() => onVerPerfil(atual.id)}>Ver perfil</button>}</div>
              <div className="wa-msgs">
                {conversa.length === 0 && <div style={{ color: "rgba(233,237,239,.5)", textAlign: "center", marginTop: 40 }}>Nenhuma mensagem com {primeiro(atual.nome)} ainda.</div>}
                {conversa.map((m) => (
                  <div key={m.id} className={`wa-bolha${m.direcao === "entrada" ? " in" : ""}`}>
                    {m.midia_url && m.midia_tipo === "imagem" && <img src={m.midia_url} alt="" />}
                    {m.midia_url && m.midia_tipo !== "imagem" && <a href={m.midia_url} target="_blank" rel="noopener noreferrer" style={{ color: "#8fd3ff" }}>Abrir {m.midia_tipo}</a>}
                    {m.texto && <Formatado t={m.texto} />}
                    <small>{m.direcao === "saida" ? `${autor(m)} · ` : ""}{hora(m.momento)}{m.direcao === "saida" ? (m.status === "lido" ? " ✓✓ lida" : m.status === "entregue" ? " ✓✓" : " ✓") : ""}</small>
                  </div>
                ))}
                <div ref={fim} />
              </div>
              {erro && <div style={{ ...ui.erro, margin: "8px 10px 0" }}>{erro}</div>}
              {!atual.telefone_whatsapp && <div style={{ ...ui.aviso, margin: "8px 10px 0", textAlign: "left" }}>{primeiro(atual.nome)} não tem WhatsApp no cadastro. Coloque o número em Membros para conseguir responder.</div>}
              <div className="wa-envio">
                <textarea style={{ ...ui.input, minHeight: 44, maxHeight: 140, resize: "vertical" }} placeholder={`Mensagem para ${primeiro(atual.nome)}`} value={texto}
                  onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
                <button style={ui.botao} disabled={enviando || !texto.trim() || !atual.telefone_whatsapp} onClick={enviar}>{enviando ? "…" : "Enviar"}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

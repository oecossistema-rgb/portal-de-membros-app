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
  agendado: { t: "Agendado", cor: "var(--text-secondary)" }, enviando: { t: "Enviando", cor: "var(--success)" }, pausado: { t: "Parado", cor: "var(--warning)" },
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
.wa-tel{ background:var(--wa-bg); border-radius:10px; padding:16px; min-height:180px; background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' fill='none' stroke='%23ffffff' stroke-opacity='.035' stroke-width='1.4'%3E%3Ccircle cx='20' cy='22' r='9'/%3E%3Cpath d='M70 14l10 10M80 14L70 24'/%3E%3Crect x='86' y='66' width='18' height='14' rx='3'/%3E%3Cpath d='M18 84c6-8 14-8 20 0M52 60l8 14H44z'/%3E%3Ccircle cx='96' cy='32' r='3'/%3E%3Cpath d='M30 104h22M64 98l12 12'/%3E%3C/svg%3E") }
.wa-bolha{ max-width:88%; background:var(--wa-out); color:var(--wa-text); border-radius:10px 0 10px 10px; padding:8px 10px 6px; margin-left:auto; font-size:14.5px; line-height:1.4; white-space:pre-wrap; word-break:break-word; box-shadow:0 1px 1px rgba(0,0,0,.3) }
.wa-bolha.in{ background:var(--wa-in); border-radius:0 10px 10px 10px; margin-left:0; margin-right:auto }
.wa-bolha img{ display:block; max-width:100%; border-radius:6px; margin-bottom:6px }
.wa-bolha small{ display:block; text-align:right; font-size:11px; color:color-mix(in srgb, var(--wa-text) 60%, transparent); margin-top:2px }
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
.wa-chat{ display:grid; grid-template-columns:300px minmax(0,1fr); height:min(72vh,720px); border:1px solid var(--p-line); border-radius:10px; overflow:hidden; background:var(--p-card) }
.wa-pessoas{ border-right:1px solid var(--p-line); overflow:auto }
.wa-pessoa{ display:flex; gap:10px; align-items:center; padding:10px 12px; width:100%; border:0; border-bottom:1px solid var(--p-line); background:none; color:var(--p-text); text-align:left; cursor:pointer; font:inherit }
.wa-pessoa.on{ background:var(--p-hover) }
.wa-av{ width:40px; height:40px; border-radius:50%; flex:none; object-fit:cover; background:var(--p-accent-bg); color:var(--p-accent-text); display:flex; align-items:center; justify-content:center; font-weight:800; font-size:13px }
.wa-pessoa div{ min-width:0; flex:1 } .wa-pessoa strong{ display:block; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.wa-pessoa div span{ display:block; font-size:12.5px; color:var(--p-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.wa-nlida{ background:var(--accent); color:var(--text-on-accent); border-radius:6px; font-size:11px; font-weight:800; padding:1px 7px }
.wa-conversa{ display:flex; flex-direction:column; min-width:0 }
.wa-topo{ padding:12px 16px; border-bottom:1px solid var(--p-line); display:flex; gap:10px; align-items:center }
.wa-msgs{ flex:1; overflow:auto; padding:16px; display:flex; flex-direction:column; gap:6px; background:var(--wa-bg); background-image:radial-gradient(color-mix(in srgb, var(--on-media) 3%, transparent) 1px,transparent 1px); background-size:14px 14px }
.wa-envio{ display:flex; gap:8px; padding:10px; border-top:1px solid var(--p-line) }
@media (max-width:900px){ .wa-grid{ grid-template-columns:1fr } .wa-chat{ grid-template-columns:1fr; height:auto } .wa-pessoas{ max-height:260px; border-right:0; border-bottom:1px solid var(--p-line) } .wa-msgs{ min-height:360px } }
`;

export function AdminWhatsApp({ onVerPerfil }: { onVerPerfil?: (id: string) => void } = {}) {
  const [sub, setSub] = useLembrar<"disparos" | "conversas" | "programadas">("wa-sub", "conversas");
  // Link direto (ex.: botão "Abrir" do ONE): #admin/whatsapp/<aba>/... abre a aba certa (10/12/2026).
  useEffect(() => { const p = window.location.hash.replace("#", "").split("/"); if (p[0] === "admin" && p[1] === "whatsapp" && ["disparos", "conversas", "programadas"].includes(p[2])) setSub(p[2] as "programadas"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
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
                {midia?.tipo === "documento" && <div style={{ background: "color-mix(in srgb, var(--media-bg) 25%, transparent)", borderRadius: 6, padding: "8px 10px", marginBottom: 6 }}>Documento: {midia.nome}</div>}
                <Formatado t={paraGrupo ? personalizar(texto, { id: "", nome: "pessoal", empresa: "" }) : personalizar(texto, exemplo)} />
                <small>{new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} ✓✓</small>
              </div>
            ) : <div style={{ color: "color-mix(in srgb, var(--wa-text) 50%, transparent)", fontSize: 14, textAlign: "center", paddingTop: 60 }}>Escreva a mensagem para ver a prévia</div>}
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
                <span style={{ fontSize: 12, fontWeight: 800, color: "var(--on-media)", background: r.cor, borderRadius: 6, padding: "3px 10px" }}>{r.t}</span>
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
// Conversas no modelo do WhatsApp Web (11/12/2026): modelo visual de todas as telas de mensagem do portal.
const WAW = `
.waw{ display:grid; grid-template-columns:360px minmax(0,1fr); gap:var(--space-4); height:max(520px, calc(100vh - 112px)); color:var(--text-primary); font-size:14px }
.waw *{ box-sizing:border-box }
.waw-lado{ display:flex; flex-direction:column; min-height:0; background:var(--surface-card); border:1px solid var(--border); border-radius:var(--radius-md); overflow:hidden }
.waw-cab{ display:flex; align-items:center; justify-content:space-between; padding:18px 18px 10px }
.waw-cab h2{ margin:0; font-size:18px; line-height:26px; font-weight:600; color:var(--text-primary) }
.waw-busca{ position:relative; margin:0 14px }
.waw-busca input{ width:100%; height:var(--control-md); border-radius:var(--radius-sm); border:1px solid var(--border-strong); background:var(--surface-raised); color:var(--text-primary); padding:0 12px 0 38px; font:inherit; font-size:14px; outline:none }
.waw-busca input::placeholder{ color:var(--text-secondary) }
.waw-busca svg{ position:absolute; left:12px; top:12px; width:16px; height:16px; color:var(--text-secondary) }
.waw-fil{ display:flex; gap:8px; padding:12px 14px 8px; flex-wrap:wrap }
.waw-fil button{ box-sizing:border-box; height:34px; border:1px solid var(--border); background:transparent; color:var(--text-secondary); border-radius:8px; padding:0 14px; font:inherit; font-size:13px; font-weight:500; cursor:pointer; white-space:nowrap; transition:border-color .15s, color .15s, box-shadow .15s }
.waw-fil button:hover{ border-color:var(--border-strong); color:var(--text-primary); filter:none }
.waw-fil button.on{ color:var(--text-primary); border-color:var(--accent); box-shadow:0 0 0 3px color-mix(in srgb, var(--accent) 25%, transparent) }
:root[data-tema="claro"] .waw-fil button.on{ border-color:var(--accent-text) }
.waw-fil small{ font-size:12px; opacity:.85; margin-left:4px }
.waw-lista{ flex:1; overflow-y:auto; padding:4px 8px 8px; scrollbar-color:var(--border-strong) transparent }
.waw-it{ display:grid; grid-template-columns:52px minmax(0,1fr) auto; gap:12px; align-items:center; width:100%; text-align:left; border:0; background:transparent; color:inherit; border-radius:10px; padding:10px 10px; cursor:pointer; font:inherit }
.waw-it:hover{ background:var(--surface-raised) } .waw-it.on{ background:var(--surface-raised); box-shadow:inset 0 0 0 1px var(--border-strong) }
.waw-av{ width:44px; height:44px; border-radius:50%; object-fit:cover; display:grid; place-items:center; background:var(--surface-raised); color:var(--text-secondary); font-weight:600; font-size:16px; flex:none }
.waw-nome{ display:block; font-size:15px; font-weight:600; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.waw-prev{ display:block; color:var(--text-secondary); font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:2px }
.waw-prev .ck{ color:var(--accent-text) } .waw-prev .sem{ color:var(--danger) }
.waw-dir{ display:flex; flex-direction:column; align-items:flex-end; gap:6px; align-self:start; padding-top:2px; font-size:12.5px; color:var(--text-secondary) }
.waw-it.nl .waw-dir time{ color:var(--accent-text) }
.waw-n{ background:var(--accent-text); color:var(--surface-card); border-radius:12px; min-width:22px; height:22px; display:grid; place-items:center; font-size:12px; font-weight:700; padding:0 6px }
.waw-sep{ color:var(--text-secondary); font-size:12.5px; padding:14px 12px 6px }
.waw-main{ display:flex; flex-direction:column; min-height:0; min-width:0; background:var(--surface-card); border:1px solid var(--border); border-radius:var(--radius-md); overflow:hidden }
.waw-topo{ display:flex; align-items:center; gap:12px; padding:10px 20px; background:transparent; border-bottom:1px solid var(--border); min-height:var(--row-height) }
.waw-topo .waw-av{ width:42px; height:42px; font-size:14px }
.waw-topo b{ display:block; font-size:15px; font-weight:600; color:var(--text-primary) }
.waw-topo small{ display:block; font-size:13px; color:var(--text-secondary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.waw-topo button{ margin-left:auto; display:flex; align-items:center; gap:8px; border:1px solid var(--border-strong); background:transparent; color:var(--text-primary); border-radius:var(--radius-sm); height:var(--control-sm); padding:0 12px; font:inherit; font-size:13px; font-weight:500; cursor:pointer; white-space:nowrap }
.waw-topo button:hover{ border-color:var(--text-secondary); filter:none }
.waw-msgs{ flex:1; overflow-y:auto; padding:18px 7% 12px; display:flex; flex-direction:column; gap:3px; scrollbar-color:var(--border-strong) transparent;
  background-color:var(--surface-card) }
.waw-dia{ align-self:center; background:var(--surface-raised); color:var(--text-secondary); font-size:12px; padding:4px 10px; border-radius:var(--radius-sm); margin:12px 0 8px; box-shadow:none }
.waw-b{ position:relative; max-width:min(620px,72%); padding:6px 9px 8px; border-radius:8px; font-size:14.5px; line-height:1.38; white-space:pre-wrap; overflow-wrap:anywhere; box-shadow:none; margin-top:2px }
.waw-b.in{ align-self:flex-start; background:var(--surface-raised); border-top-left-radius:0 }
.waw-b.out{ align-self:flex-end; background:color-mix(in srgb, var(--accent) 20%, var(--surface-card)); border-top-right-radius:0 }
.waw-b.seg{ margin-top:0; border-radius:8px }
.waw-b img{ display:block; max-width:100%; border-radius:6px; margin-bottom:4px }
.waw-b a{ color:var(--accent-text) }
.waw-quem{ display:block; font-size:12.5px; font-weight:600; color:var(--accent-text); margin-bottom:1px }
.waw-h{ float:right; margin:8px 0 -4px 12px; font-size:11px; color:var(--text-secondary); white-space:nowrap }
.waw-h .ck{ color:var(--accent-text) }
.waw-envio{ display:flex; align-items:flex-end; gap:8px; padding:12px 16px; background:transparent; border-top:1px solid var(--border) }
.waw-envio textarea{ flex:1; resize:none; min-height:var(--control-md); max-height:140px; border-radius:var(--radius-sm); border:1px solid var(--border-strong); background:var(--surface-raised); color:var(--text-primary); padding:9px 12px; font:inherit; font-size:14px; line-height:1.4; outline:none }
.waw-envio textarea::placeholder{ color:var(--text-secondary) }
.waw-env{ width:var(--control-md); height:var(--control-md); border-radius:var(--radius-sm); border:0; background:var(--accent); color:var(--text-on-accent); display:grid; place-items:center; cursor:pointer; flex:none }
.waw-env:disabled{ background:var(--border); color:var(--text-secondary); cursor:default }
.waw-env svg{ width:20px; height:20px }
.waw-clip{ width:var(--control-md); height:var(--control-md); border-radius:var(--radius-sm); border:0; background:transparent; color:var(--text-secondary); display:grid; place-items:center; cursor:pointer; flex:none }
.waw-clip:hover{ background:var(--surface-raised) } .waw-clip:disabled{ opacity:.4; cursor:default }
.waw-clip svg{ width:23px; height:23px }
.waw-menu{ position:absolute; bottom:54px; left:0; background:var(--surface-card); border:1px solid var(--border); border-radius:var(--radius-md); padding:8px; box-shadow:var(--shadow-overlay); z-index:5; min-width:190px }
.waw-menu button{ display:flex; align-items:center; gap:12px; width:100%; border:0; background:transparent; color:var(--text-primary); padding:9px 10px; border-radius:8px; font:inherit; font-size:15px; cursor:pointer; text-align:left }
.waw-menu button:hover{ background:var(--surface-raised) }
.waw-menu i{ font-style:normal; width:30px; height:30px; border-radius:50%; display:grid; place-items:center; font-size:15px }
.waw-anexo{ display:flex; align-items:center; gap:12px; margin:0 16px 8px; padding:8px 10px; border-radius:10px; background:var(--surface-raised); color:var(--text-primary) }
.waw-anexo img{ width:52px; height:52px; object-fit:cover; border-radius:6px }
.waw-anexo span{ flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.waw-anexo small{ display:block; color:var(--text-secondary); font-size:12.5px }
.waw-anexo button{ border:0; background:none; color:var(--text-secondary); font-size:18px; cursor:pointer; padding:4px 8px }
.waw-doc{ width:42px; height:52px; border-radius:6px; background:var(--danger); color:var(--on-media); display:grid; place-items:center; font-size:11px; font-weight:700; flex:none !important }
.waw-aviso{ margin:0 16px 8px; padding:8px 12px; border-radius:8px; background:color-mix(in srgb, var(--warning) 15%, transparent); color:var(--warning); font-size:13px }
.waw-vazio{ margin:auto; text-align:center; color:var(--text-secondary); padding:40px; max-width:440px; line-height:1.5 }
.waw-vazio b{ display:block; color:var(--text-primary); font-size:22px; font-weight:400; margin-bottom:8px }
.waw-topo .waw-volta{ display:none; border:0; background:none; color:var(--text-secondary); font-size:26px; line-height:1; padding:0 4px; cursor:pointer }
/* Celular (11/12/2026): a lista fica na página; a conversa aberta ocupa a tela inteira, como no app do WhatsApp. */
@media (max-width:900px){
  .waw{ grid-template-columns:1fr; height:auto; border-radius:12px }
  .waw-lista{ overflow:visible }
  .waw-it{ padding:12px 8px } .waw-nome{ font-size:17px } .waw-prev{ font-size:15px }
  .waw:not(.aberta) .waw-main{ display:none }
  .waw.aberta .waw-main{ position:fixed; inset:0; z-index:300; height:100dvh }
  .waw-topo{ gap:10px; padding:calc(8px + env(safe-area-inset-top)) 10px 8px 6px; min-height:60px }
  .waw-topo .waw-volta{ display:block; font-size:30px; padding:0 6px }
  .waw-topo .waw-av{ width:40px; height:40px }
  .waw-topo b{ font-size:17px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
  .waw-topo small{ font-size:13px }
  .waw-topo .waw-perfil{ border:0; padding:8px; border-radius:50% }
  .waw-topo .waw-perfil span{ display:none }
  .waw-msgs{ padding:10px 12px }
  .waw-b{ max-width:85%; font-size:15.5px }
  .waw-envio{ padding:8px 8px calc(8px + env(safe-area-inset-bottom)) }
  .waw-menu{ bottom:56px }
}
`;
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
function quandoLista(iso: string) {
  const d = new Date(iso), h = new Date(); const ontem = new Date(); ontem.setDate(h.getDate() - 1);
  if (d.toDateString() === h.toDateString()) return hhmm(iso);
  if (d.toDateString() === ontem.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}
function diaConversa(iso: string) {
  const d = new Date(iso), h = new Date(); const ontem = new Date(); ontem.setDate(h.getDate() - 1);
  if (d.toDateString() === h.toDateString()) return "Hoje";
  if (d.toDateString() === ontem.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

function Conversas({ onVerPerfil }: { onVerPerfil?: (id: string) => void }) {
  const [membros, setMembros] = useState<MembroMin[]>([]);
  const [equipe, setEquipe] = useState<Record<string, string>>({}); // id -> nome de quem respondeu
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [sel, setSel] = useLembrar<string | null>("wa-conversa", null);
  useEffect(() => { const p = window.location.hash.replace("#", "").split("/"); if (p[2] === "conversas" && /^[0-9a-f-]{36}$/.test(p[3] || "")) setSel(p[3]); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<"tudo" | "nl" | "resp">("tudo");
  const [aberta, setAberta] = useState(false); // celular: conversa aberta
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  // Anexo (11/12/2026): foto ou documento, como no clipe do WhatsApp.
  const [anexo, setAnexo] = useState<{ url: string; tipo: "imagem" | "documento"; nome: string } | null>(null);
  const [menuAnexo, setMenuAnexo] = useState(false);
  const [subindo, setSubindo] = useState(false);
  const inFoto = useRef<HTMLInputElement>(null), inDoc = useRef<HTMLInputElement>(null);
  async function anexar(e: ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0]; e.target.value = ""; setMenuAnexo(false);
    if (!arq) return;
    if (arq.size > 15 * 1024 * 1024) { setErro("Arquivo grande demais (máx. 15 MB)."); return; }
    setSubindo(true); setErro("");
    const nome = arq.name.normalize("NFD").replace(/[^\w.-]+/g, "-");
    const caminho = `whatsapp/${Date.now()}-${nome}`;
    const { error } = await supabase.storage.from("portal-midia").upload(caminho, arq, { contentType: arq.type });
    setSubindo(false);
    if (error) { setErro("Não foi possível enviar o arquivo."); return; }
    setAnexo({ url: supabase.storage.from("portal-midia").getPublicUrl(caminho).data.publicUrl, tipo: /^image\/(jpeg|png|webp)$/.test(arq.type) ? "imagem" : "documento", nome: arq.name });
  }
  const caixa = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLDivElement>(null);
  // Ao abrir, a tela de conversas ocupa a janela inteira (como o WhatsApp Web); o resto da página fica acima.
  useEffect(() => { const el = tela.current; if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 96, behavior: "smooth" }); }, []);

  async function carregar() {
    const { data } = await supabase.from("wa_mensagens").select("*").order("momento", { ascending: true }).limit(3000);
    const lista = (data as Msg[]) || [];
    setMsgs(lista);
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
  const nNl = [...resumo.values()].filter((x) => x.naoLidas > 0).length;
  const nResp = [...resumo.values()].filter((x) => x.ultima.direcao === "entrada").length;
  const achou = (m: MembroMin) => !busca.trim() || `${m.nome} ${m.empresa || ""}`.toLowerCase().includes(busca.toLowerCase());
  const comConversa = membros.filter((m) => resumo.has(m.id) && achou(m)
      && (filtro === "tudo" || (filtro === "nl" ? resumo.get(m.id)!.naoLidas > 0 : resumo.get(m.id)!.ultima.direcao === "entrada")))
    .sort((a, b) => resumo.get(b.id)!.ultima.momento.localeCompare(resumo.get(a.id)!.ultima.momento));
  // Sem conversa ainda: só aparecem na busca, para começar uma conversa nova.
  const semConversa = busca.trim() && filtro === "tudo" ? membros.filter((m) => !resumo.has(m.id) && achou(m)) : [];
  const atual = membros.find((m) => m.id === sel) || null;
  const conversa = msgs.filter((m) => m.membro_id === sel);
  const autor = (m: Msg) => { const n = (m.enviado_por && equipe[m.enviado_por]) || ""; return m.origem === "disparo" ? (n ? `Disparo · ${n}` : "Disparo") : m.origem === "programada" ? "Mensagem automática" : m.origem === "externo" ? "Pelo Kommo/celular" : n || "Equipe"; };

  useEffect(() => {
    const c = caixa.current; if (c) c.scrollTop = c.scrollHeight;
    const naoLidas = conversa.filter((m) => m.direcao === "entrada" && !m.lida).map((m) => m.id);
    if (naoLidas.length) supabase.from("wa_mensagens").update({ lida: true }).in("id", naoLidas).then(() => {});
  }, [sel, conversa.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function enviar() {
    if (!sel || (!texto.trim() && !anexo)) return;
    setEnviando(true); setErro("");
    const r = await chamar({ acao: "responder", membro_id: sel, texto, ...(anexo ? { midia_url: anexo.url, midia_tipo: anexo.tipo, midia_nome: anexo.nome } : {}) });
    setEnviando(false);
    if (r.erro) { setErro(r.erro); return; }
    setTexto(""); setAnexo(null); carregar();
  }
  const abrir = (id: string) => { setSel(id); setAberta(true); };
  // No celular, com a conversa em tela cheia, a página de trás não rola; o botão voltar do aparelho fecha a conversa.
  useEffect(() => {
    if (!aberta || window.innerWidth > 900) return;
    const antes = document.body.style.overflow; document.body.style.overflow = "hidden";
    history.pushState({ waConversa: true }, "");
    const voltar = () => setAberta(false);
    window.addEventListener("popstate", voltar);
    return () => { document.body.style.overflow = antes; window.removeEventListener("popstate", voltar); };
  }, [aberta]);
  const fecharConversa = () => { if (window.innerWidth <= 900 && history.state?.waConversa) history.back(); else setAberta(false); };
  const Av = ({ m }: { m: MembroMin }) => m.foto_url ? <img className="waw-av" src={m.foto_url} alt="" /> : <span className="waw-av">{iniciais(m.nome)}</span>;
  const Item = ({ m }: { m: MembroMin }) => {
    const r = resumo.get(m.id);
    return (
      <button className={`waw-it${sel === m.id ? " on" : ""}${r?.naoLidas ? " nl" : ""}`} onClick={() => abrir(m.id)}>
        <Av m={m} />
        <span style={{ minWidth: 0 }}><span className="waw-nome">{m.nome}</span>
          <span className="waw-prev">{r ? <>{r.ultima.direcao === "saida" && <span className="ck">✓✓ </span>}{r.ultima.direcao === "saida" ? `${autor(r.ultima)}: ` : ""}{r.ultima.texto || (r.ultima.midia_tipo ? `📎 ${r.ultima.midia_tipo}` : "")}</>
            : m.telefone_whatsapp ? (m.empresa || "Começar conversa") : <span className="sem">sem WhatsApp no cadastro</span>}</span></span>
        <span className="waw-dir">{r && <time>{quandoLista(r.ultima.momento)}</time>}{r?.naoLidas ? <span className="waw-n">{r.naoLidas}</span> : null}</span>
      </button>
    );
  };
  let dia = "", ant: Msg | null = null;
  return (
    <div className={"waw" + (aberta ? " aberta" : "")} ref={tela}>
      <style>{WAW}</style>
      <aside className="waw-lado">
        <div className="waw-cab"><h2>Conversas</h2></div>
        <div className="waw-busca">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input placeholder={window.innerWidth <= 900 ? "Pesquisar..." : "Pesquisar ou começar uma nova conversa"} value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <div className="waw-fil">
          <button className={filtro === "tudo" ? "on" : ""} onClick={() => setFiltro("tudo")}>Tudo</button>
          <button className={filtro === "nl" ? "on" : ""} onClick={() => setFiltro("nl")}>Não lidas{nNl ? <small>{nNl}</small> : null}</button>
          <button className={filtro === "resp" ? "on" : ""} onClick={() => setFiltro("resp")}>Sem resposta{nResp ? <small>{nResp}</small> : null}</button>
        </div>
        <div className="waw-lista">
          {comConversa.map((m) => <Item key={m.id} m={m} />)}
          {!comConversa.length && !semConversa.length && <div className="waw-sep">{busca.trim() ? "Ninguém encontrado." : filtro === "tudo" ? "Nenhuma conversa ainda. Pesquise um membro para começar." : "Nada por aqui."}</div>}
          {semConversa.length > 0 && <><div className="waw-sep">Começar conversa</div>{semConversa.map((m) => <Item key={m.id} m={m} />)}</>}
        </div>
      </aside>
      <section className="waw-main">
        {!atual ? <div className="waw-vazio"><b>WhatsApp do Ecossistema</b>As mensagens que os membros mandam para o WhatsApp do Ecossistema aparecem aqui. Escolha uma conversa para ler e responder; a resposta sai pelo mesmo número.</div> : (
          <>
            <div className="waw-topo">
              <button className="waw-volta" style={{ marginLeft: 0, border: 0, padding: 0, background: "none" }} aria-label="Voltar" onClick={fecharConversa}>‹</button>
              <Av m={atual} />
              <div style={{ minWidth: 0 }}><b>{atual.nome}</b><small>{[atual.empresa, atual.telefone_whatsapp ? fone(atual.telefone_whatsapp) : "sem WhatsApp no cadastro"].filter(Boolean).join(" · ")}</small></div>
              {onVerPerfil && <button className="waw-perfil" aria-label="Ver perfil" onClick={() => onVerPerfil(atual.id)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg><span>Ver perfil</span></button>}
            </div>
            <div className="waw-msgs" ref={caixa}>
              {conversa.length === 0 && <div className="waw-dia">Nenhuma mensagem com {primeiro(atual.nome)} ainda</div>}
              {conversa.map((m) => {
                const d = diaConversa(m.momento); const sep = d !== dia ? <div className="waw-dia">{d}</div> : null;
                const seg = !sep && ant && ant.direcao === m.direcao && (m.direcao === "entrada" || autor(ant) === autor(m));
                dia = d; ant = m;
                return (
                  <div key={m.id} style={{ display: "contents" }}>{sep}
                    <div className={`waw-b ${m.direcao === "entrada" ? "in" : "out"}${seg ? " seg" : ""}`}>
                      {m.direcao === "saida" && !seg && <span className="waw-quem">{autor(m)}</span>}
                      {m.midia_url && m.midia_tipo === "imagem" && <img src={m.midia_url} alt="" />}
                      {m.midia_url && m.midia_tipo !== "imagem" && <a href={m.midia_url} target="_blank" rel="noopener noreferrer">📎 Abrir {m.midia_tipo}</a>}
                      {m.texto && <Formatado t={m.texto} />}
                      <span className="waw-h">{hhmm(m.momento)}{m.direcao === "saida" && <span className={m.status === "lido" ? "ck" : ""}>{m.status === "lido" || m.status === "entregue" ? " ✓✓" : " ✓"}</span>}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            {erro && <div className="waw-aviso">{erro}</div>}
            {!atual.telefone_whatsapp && <div className="waw-aviso">{primeiro(atual.nome)} não tem WhatsApp no cadastro. Coloque o número em Gestão de membros para conseguir responder.</div>}
            {anexo && <div className="waw-anexo">
              {anexo.tipo === "imagem" ? <img src={anexo.url} alt="" /> : <span className="waw-doc">{(anexo.nome.split(".").pop() || "ARQ").toUpperCase().slice(0, 4)}</span>}
              <span>{anexo.nome}<small>{anexo.tipo === "imagem" ? "Foto · escreva uma legenda se quiser" : "Documento"}</small></span>
              <button aria-label="Tirar anexo" onClick={() => setAnexo(null)}>✕</button></div>}
            <div className="waw-envio">
              <div style={{ position: "relative" }}>
                <button className="waw-clip" aria-label="Anexar" title="Anexar foto ou documento" disabled={!atual.telefone_whatsapp || subindo} onClick={() => setMenuAnexo(!menuAnexo)}>
                  {subindo ? <span style={{ fontSize: 12 }}>…</span> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7" /></svg>}</button>
                {menuAnexo && <div className="waw-menu">
                  <button onClick={() => inDoc.current?.click()}><i style={{ background: "var(--text-secondary)" }}>📄</i>Documento</button>
                  <button onClick={() => inFoto.current?.click()}><i style={{ background: "var(--accent)" }}>🖼</i>Fotos</button>
                </div>}
                <input ref={inFoto} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={anexar} />
                <input ref={inDoc} type="file" hidden onChange={anexar} />
              </div>
              <textarea rows={1} placeholder={anexo ? "Legenda (opcional)" : "Digite uma mensagem"} value={texto}
                onChange={(e) => { setTexto(e.target.value); e.target.style.height = "auto"; e.target.style.height = Math.min(140, e.target.scrollHeight) + "px"; }}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
              <button className="waw-env" aria-label="Enviar" disabled={enviando || subindo || (!texto.trim() && !anexo) || !atual.telefone_whatsapp} onClick={enviar}>
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 20.5 21 12 3 3.5 3 10l12 2-12 2z" /></svg></button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

// Pesquisas integradas (Fase 2 · Etapa 8 — 29/11/2026).
// Equipe (Administração › Pesquisas): criar (modelos prontos), escolher o público, publicar, ver resultados, exportar.
// Membro (Conteúdo › Pesquisas): responde uma pergunta por tela, pensado para o celular.
import { AcaoTopo, Cabecalho, Etiqueta, MaisAcoes } from "./Cabecalho";
import { confirmar } from "./confirmar";
import { useEffect, useMemo, useState } from "react";
import { pegarPedido } from "./Sino";
import { supabase } from "./supabase";
import { ui } from "./ui";

type Tipo = "aberta" | "multipla" | "nota" | "sim_nao" | "arquivo";
// Bloco de perguntas (14/12/2026): título, descrição e um anexo opcional da equipe (PDF, imagem) para ler antes de responder.
type Bloco = { titulo: string; descricao?: string; anexo_url?: string; anexo_nome?: string };
type Pergunta = { id?: string; tipo: Tipo; texto: string; opcoes: string[]; obrigatoria: boolean; bloco?: number };
type Publico = { tipo: "todos" | "segmento" | "evento"; valor?: string };
type Pesquisa = { id: string; titulo: string; descricao: string | null; anonima: boolean; publico: Publico; prazo: string | null; status: "rascunho" | "teste" | "publicada" | "encerrada"; blocos?: Bloco[]; exemplo: boolean; criado_em: string; publicada_em: string | null };
type Minha = { id: string; titulo: string; descricao: string | null; anonima: boolean; prazo: string | null; status: string; respondeu_em: string | null; blocos?: Bloco[]; perguntas: number };

const TIPOS: [Tipo, string][] = [["nota", "Nota de 0 a 10"], ["multipla", "Múltipla escolha"], ["sim_nao", "Sim ou não"], ["aberta", "Resposta aberta"], ["arquivo", "Envio de arquivo"]];
const ROT_TIPO = Object.fromEntries(TIPOS) as Record<Tipo, string>;
const MODELOS: { nome: string; titulo: string; descricao: string; anonima: boolean; perguntas: Pergunta[] }[] = [
  { nome: "Satisfação pós-evento", titulo: "Como foi o encontro?", descricao: "Leva menos de 1 minuto. Sua resposta ajuda a melhorar os próximos encontros.", anonima: true, perguntas: [
    { tipo: "nota", texto: "De 0 a 10, quanto você recomendaria este encontro a um amigo empresário?", opcoes: [], obrigatoria: true },
    { tipo: "multipla", texto: "O que mais gerou valor para você?", opcoes: ["Conexões com membros", "Conteúdo", "Mentoria em grupo", "Networking livre"], obrigatoria: true },
    { tipo: "sim_nao", texto: "Você fechou ou encaminhou algum negócio no encontro?", opcoes: [], obrigatoria: true },
    { tipo: "aberta", texto: "O que podemos melhorar?", opcoes: [], obrigatoria: false }] },
  { nome: "NPS trimestral", titulo: "Como está sua experiência no Ecossistema?", descricao: "Pesquisa rápida do trimestre.", anonima: false, perguntas: [
    { tipo: "nota", texto: "De 0 a 10, quanto você recomendaria o Ecossistema Master Business a um empresário?", opcoes: [], obrigatoria: true },
    { tipo: "aberta", texto: "O que mais te fez ficar ou o que faria você sair?", opcoes: [], obrigatoria: false }] },
  { nome: "Interesse em temas", titulo: "Quais temas você quer nos próximos encontros?", descricao: "Ajude a montar a agenda dos próximos meses.", anonima: false, perguntas: [
    { tipo: "multipla", texto: "Qual tema é mais urgente para a sua empresa agora?", opcoes: ["Vendas e comercial", "Gestão e processos", "Pessoas e liderança", "Finanças", "Marketing", "Tecnologia e IA"], obrigatoria: true },
    { tipo: "aberta", texto: "Algum tema que não está na lista?", opcoes: [], obrigatoria: false }] },
];

const data = (iso: string | null) => iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "";
const csv = (linhas: string[][]) => linhas.map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");

const CSS = `
.ps h1{ margin:0 0 6px; font-size:30px; line-height:1.15; font-weight:600; letter-spacing:-.022em; color:var(--p-text) }
.ps-topo{ display:flex; gap:16px; align-items:flex-end; justify-content:space-between; flex-wrap:wrap }
.ps-topo p{ margin:0; color:var(--p-muted); font-size:16px; max-width:640px; line-height:1.5 }
.ps-card{ background:var(--surface-card); border:1px solid var(--border); border-radius:var(--radius-md); padding:var(--card-pad); color:var(--text-primary) }
.ps-card h2{ margin:0 0 4px; font-size:18px; font-weight:700 }
.ps-lista{ display:flex; flex-direction:column; gap:12px; margin-top:16px }
.ps-linha{ display:flex; gap:12px; align-items:center; justify-content:space-between; flex-wrap:wrap }
.ps-mini{ font-size:13px; color:var(--p-muted) }
.ps-tag{ font-size:11.5px; font-weight:700; border-radius:6px; padding:3px 10px; white-space:nowrap }
.ps-tag.rascunho{ background:var(--p-hover); color:var(--p-text2) } .ps-tag.publicada{ background:var(--p-accent-bg); color:var(--p-accent-text) } .ps-tag.encerrada{ background:color-mix(in srgb, var(--accent) 13%, transparent); color:var(--accent-text) }
.ps-ex{ font-size:10.5px; font-weight:700; color:var(--warning); background:color-mix(in srgb, var(--warning) 16%, transparent); border-radius:6px; padding:2px 6px; margin-left:6px }
.ps-acoes{ display:flex; gap:8px; flex-wrap:wrap }
.ps-barra{ height:8px; border-radius:5px; background:var(--p-line2); overflow:hidden } .ps-barra > span{ display:block; height:100%; background:var(--p-accent); border-radius:5px }
.ps-chips{ display:flex; gap:6px; flex-wrap:wrap }
.ps-chip{ border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text2); border-radius:6px; padding:7px 14px; font:inherit; font-size:13.5px; font-weight:600; cursor:pointer }
.ps-chip.on{ background:var(--p-accent-bg); border-color:transparent; color:var(--p-accent-text) }
.ps-q{ border:1px solid var(--p-line); border-radius:10px; padding:14px; display:flex; flex-direction:column; gap:8px; background:var(--p-bg) }
/* Blocos de perguntas (14/12/2026): um card por bloco, com cabeçalho e as perguntas dentro. */
.ps-bloco{ border:1px solid var(--border); border-radius:var(--radius-md); background:var(--surface-card); padding:var(--card-pad); display:flex; flex-direction:column; gap:12px }
.ps-bloco-cab{ display:flex; flex-direction:column; gap:8px; padding-bottom:12px; border-bottom:1px solid var(--border) }
.ps-anexo{ display:inline-flex; align-items:center; gap:6px; height:var(--control-sm); padding:0 12px; border:1px solid var(--border-strong); border-radius:var(--radius-sm); color:var(--text-primary); text-decoration:none; font-size:13px; font-weight:500; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.ps-anexo:hover{ border-color:var(--text-secondary) }
.ps-bloco-resp{ border:1px solid var(--border); border-radius:var(--radius-md); background:var(--surface-raised); padding:12px 16px; margin-bottom:16px }
.ps-bloco-resp small{ display:block; font-size:12px; font-weight:500; color:var(--text-secondary) }
.ps-bloco-resp b{ display:block; font-size:15px; font-weight:600; margin-top:2px }
.ps-bloco-resp p{ margin:4px 0 0; font-size:13px; line-height:20px; color:var(--text-secondary) }
.ps-arquivo{ display:flex; align-items:center; gap:10px; flex-wrap:wrap; border:1px dashed var(--border-strong); border-radius:var(--radius-md); padding:16px; background:var(--surface-raised) }
.ps-res{ display:grid; grid-template-columns:repeat(2,1fr); gap:14px }
.ps-op{ display:grid; grid-template-columns:1fr 3fr auto; gap:10px; align-items:center; font-size:13.5px; margin-top:8px }
.ps-big{ font-size:34px; font-weight:800; letter-spacing:-1px }
.ps-nota{ display:grid; grid-template-columns:repeat(11,1fr); gap:6px }
.ps-nota button{ height:48px; border-radius:10px; border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); font:inherit; font-weight:700; font-size:16px; cursor:pointer }
.ps-nota button.on, .ps-opcao.on{ background:var(--p-accent); color:var(--p-on-accent); border-color:var(--p-accent) }
.ps-opcao{ width:100%; text-align:left; padding:14px 16px; border-radius:10px; border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); font:inherit; font-size:15.5px; font-weight:600; cursor:pointer; margin-top:8px }
.ps-resp{ max-width:640px; margin:18px auto 0 }
@media (max-width:900px){ .ps-res{ grid-template-columns:1fr } }
@media (max-width:640px){ .ps h1{ font-size:28px } .ps-card{ padding:16px } .ps-nota{ grid-template-columns:repeat(6,1fr) } }
`;

// ---------------- Equipe ----------------
export function AdminPesquisas() {
  const [lista, setLista] = useState<(Pesquisa & { total: number; responderam: number; respostas: number })[]>([]);
  const [editando, setEditando] = useState<Editando | null>(null);
  // Criar a partir de texto (14/12/2026): cola o texto, a IA monta e o editor abre para conferir antes de salvar.
  const [colando, setColando] = useState<string | null>(null);
  const [montando, setMontando] = useState(false);
  async function montarDoTexto() {
    if (!colando || colando.trim().length < 20) return setMsg("Cole o texto da pesquisa.");
    setMontando(true); setMsg("");
    const { data, error } = await supabase.functions.invoke("pesquisa-do-texto", { body: { texto: colando } });
    setMontando(false);
    const r = data as { ok?: boolean; erro?: string; titulo: string; descricao: string; anonima: boolean; blocos: Bloco[]; perguntas: Pergunta[] } | null;
    if (error || !r?.ok) {
      let erro = r?.erro;
      try { erro = erro || (await (error as { context?: Response })?.context?.json())?.erro; } catch { /* */ }
      return setMsg(erro || "Não consegui montar a pesquisa. Tente de novo.");
    }
    setColando(null);
    setEditando({ titulo: r.titulo, descricao: r.descricao, anonima: r.anonima, publico: { tipo: "todos" }, prazo: null, blocos: r.blocos, perguntas: r.perguntas });
    setMsg("");
  }
  const [vendo, setVendo] = useState<Pesquisa | null>(null);
  const [eventos, setEventos] = useState<{ id: string; titulo: string }[]>([]);
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");
  const setConfirma = (_: null) => {};
  const [salvando, setSalvando] = useState(false);

  async function carregar() {
    const [{ data: ps }, { data: ds }, { data: rs }] = await Promise.all([
      supabase.from("pesquisas").select("*").order("criado_em", { ascending: false }),
      supabase.from("pesquisa_destinatarios").select("pesquisa_id,respondeu_em"),
      supabase.from("pesquisa_respostas").select("pesquisa_id"),
    ]);
    const d = (ds as { pesquisa_id: string; respondeu_em: string | null }[]) || [];
    const r = (rs as { pesquisa_id: string }[]) || [];
    setLista(((ps as Pesquisa[]) || []).map((p) => ({ ...p, total: d.filter((x) => x.pesquisa_id === p.id).length, responderam: d.filter((x) => x.pesquisa_id === p.id && x.respondeu_em).length, respostas: r.filter((x) => x.pesquisa_id === p.id).length })));
  }
  useEffect(() => {
    carregar();
    supabase.from("eventos").select("id,titulo").order("id", { ascending: false }).limit(40).then(({ data }) => setEventos((data as { id: string; titulo: string }[]) || []));
  }, []);

  // Link da pesquisa para mandar à mão pelo WhatsApp (Rodrigo, 14/12/2026). Abre o portal na pesquisa; quem não
  // estiver logado entra primeiro e depois cai nela. Só funciona para quem está no público da pesquisa.
  const linkDe = (p: Pesquisa) => `https://portal.oecossistemabusiness.com/#pesquisas/${p.id.slice(0, 8)}`;
  const mensagemDe = (p: Pesquisa) => `*${p.titulo.replace(/^Exemplo · /, "")}*\n${p.descricao ? `${p.descricao}\n` : ""}${p.prazo ? `Responda até ${data(p.prazo)}.\n` : ""}\n${linkDe(p)}`;
  async function copiar(texto: string, aviso: string) {
    try { await navigator.clipboard.writeText(texto); setOk(aviso); }
    catch { window.prompt("Copie o texto abaixo:", texto); }
  }

  function nova(m?: typeof MODELOS[number]) {
    setMsg(""); setOk("");
    setEditando({ titulo: m?.titulo || "", descricao: m?.descricao || "", anonima: m?.anonima ?? false, publico: { tipo: "todos" }, prazo: null, blocos: [], perguntas: m ? m.perguntas.map((q) => ({ ...q, opcoes: [...q.opcoes] })) : [{ tipo: "nota", texto: "", opcoes: [], obrigatoria: true }] });
  }
  async function editar(p: Pesquisa & { respostas?: number }) {
    setMsg(""); setOk("");
    const { data } = await supabase.from("pesquisa_perguntas").select("*").eq("pesquisa_id", p.id).order("ordem");
    // Publicada (14/12/2026): com respostas, as perguntas que já existem ficam presas no tipo e nas opções.
    const publicada = p.status === "publicada";
    const originais: Record<string, { tipo: Tipo; opcoes: string[] }> = {};
    if (publicada && (p.respostas || 0) > 0) for (const q of (data as Pergunta[]) || []) if (q.id) originais[q.id] = { tipo: q.tipo, opcoes: [...(q.opcoes || [])] };
    setEditando({ publicada, respostas: p.respostas || 0, originais, id: p.id, titulo: p.titulo, descricao: p.descricao || "", anonima: p.anonima, publico: p.publico || { tipo: "todos" }, prazo: p.prazo, blocos: p.blocos || [], perguntas: ((data as Pergunta[]) || []).sort((a, b) => (a.bloco || 0) - (b.bloco || 0)).map((q) => ({ ...q, opcoes: q.opcoes || [] })) });
  }
  async function salvar(publicar = false) {
    if (!editando) return;
    const e = editando;
    if (e.titulo.trim().length < 3) return setMsg("Escreva o título da pesquisa.");
    const nb = e.blocos.length;
    const qs = e.perguntas.map((q) => ({ ...q, bloco: nb ? Math.min(q.bloco || 0, nb - 1) : 0, texto: q.texto.trim(), opcoes: q.opcoes.map((o) => o.trim()).filter(Boolean) }))
      .map((q, i) => ({ q, i })).sort((a, b) => a.q.bloco - b.q.bloco || a.i - b.i).map((x) => x.q);
    const blocos = e.blocos.map((b) => ({ ...b, titulo: b.titulo.trim(), descricao: (b.descricao || "").trim() || undefined }));
    if (blocos.some((b) => b.titulo.length < 2)) return setMsg("Dê um título a cada bloco.");
    if (blocos.some((_, bi) => !qs.some((q) => q.bloco === bi))) return setMsg("Todo bloco precisa de pelo menos uma pergunta.");
    if (!qs.length) return setMsg("Coloque pelo menos uma pergunta.");
    if (qs.some((q) => q.texto.length < 3)) return setMsg("Todas as perguntas precisam de texto.");
    if (qs.some((q) => q.tipo === "multipla" && q.opcoes.length < 2)) return setMsg("Perguntas de múltipla escolha precisam de pelo menos 2 opções.");
    setSalvando(true); setMsg("");
    if (e.publicada && e.id) {
      const { data: r } = await supabase.rpc("editar_pesquisa_publicada", { p_id: e.id, p_dados: { titulo: e.titulo.trim(), descricao: (e.descricao || "").trim(), prazo: e.prazo || "", blocos,
        perguntas: qs.map((q) => ({ id: q.id || null, tipo: q.tipo, texto: q.texto, opcoes: q.tipo === "multipla" ? q.opcoes : [], obrigatoria: q.obrigatoria, bloco: q.bloco })) } });
      const res = r as { ok?: boolean; erro?: string } | null;
      setSalvando(false);
      if (!res?.ok) return setMsg(res?.erro || "Não foi possível salvar as alterações.");
      setOk("Alterações salvas. Quem ainda não respondeu já vê a pesquisa nova; nenhuma mensagem foi enviada.");
      setEditando(null); carregar(); return;
    }
    const corpo = { titulo: e.titulo.trim(), descricao: (e.descricao || "").trim() || null, anonima: e.anonima, publico: e.publico, prazo: e.prazo || null, blocos };
    let id = e.id;
    if (id) {
      const { error } = await supabase.from("pesquisas").update(corpo).eq("id", id);
      if (error) { setSalvando(false); return setMsg("Não foi possível salvar."); }
      await supabase.from("pesquisa_perguntas").delete().eq("pesquisa_id", id);
    } else {
      const { data: u } = await supabase.auth.getUser();
      const { data: eu } = await supabase.from("membros").select("id").eq("auth_user_id", u.user?.id || "").maybeSingle();
      const { data, error } = await supabase.from("pesquisas").insert({ ...corpo, criado_por: eu?.id || null }).select("id").single();
      if (error || !data) { setSalvando(false); return setMsg("Não foi possível criar a pesquisa."); }
      id = data.id as string;
    }
    const { error: eq } = await supabase.from("pesquisa_perguntas").insert(qs.map((q, i) => ({ pesquisa_id: id, ordem: i + 1, bloco: q.bloco, tipo: q.tipo, texto: q.texto, opcoes: q.tipo === "multipla" ? q.opcoes : [], obrigatoria: q.obrigatoria })));
    if (eq) { setSalvando(false); return setMsg("Não foi possível salvar as perguntas."); }
    if (publicar) {
      const { data: r } = await supabase.rpc("publicar_pesquisa", { p_id: id });
      const res = r as { ok?: boolean; erro?: string; destinatarios?: number } | null;
      setSalvando(false);
      if (!res?.ok) { setEditando({ ...e, id }); return setMsg(res?.erro || "Não foi possível publicar."); }
      setOk(`Pesquisa publicada para ${res.destinatarios} membro${res.destinatarios === 1 ? "" : "s"}. Eles foram avisados no sino.`);
    } else { setSalvando(false); setOk("Rascunho salvo."); }
    setEditando(null); setConfirma(null); carregar();
  }
  async function acao(p: Pesquisa, tipo: "publicar" | "encerrar" | "apagar") {
    setMsg(""); setOk("");
    if (tipo === "apagar") { await supabase.from("pesquisas").delete().eq("id", p.id); setConfirma(null); return carregar(); }
    const { data } = await supabase.rpc(tipo === "publicar" ? "publicar_pesquisa" : "encerrar_pesquisa", { p_id: p.id });
    const r = data as { ok?: boolean; erro?: string; destinatarios?: number } | null;
    if (!r?.ok) setMsg(r?.erro || "Não foi possível.");
    else setOk(tipo === "publicar" ? `Pesquisa publicada para ${r.destinatarios} membros.` : "Pesquisa encerrada.");
    setConfirma(null); carregar();
  }
  // Teste (14/12/2026): libera o rascunho só para quem clicou; ninguém mais recebe nada.
  async function testar(p: Pesquisa) {
    setMsg(""); setOk("");
    const { data } = await supabase.rpc("testar_pesquisa", { p_id: p.id });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) { setMsg(r?.erro || "Não foi possível começar o teste."); return; }
    responderTeste(p);
  }
  // Abre a pesquisa como o membro vê. O portal recarrega para o menu Pesquisas aparecer para quem está testando.
  function responderTeste(p: Pesquisa) {
    window.location.hash = `pesquisas/${p.id.slice(0, 8)}`;
    window.location.reload();
  }
  // Excluir em qualquer situação (14/12/2026): some a pesquisa, as respostas, os arquivos dos membros e os avisos do sino.
  async function excluir(p: Pesquisa & { respostas?: number }) {
    const resp = p.status === "rascunho" ? "" : ` As ${p.respostas || 0} resposta(s) e os arquivos enviados também serão apagados.`;
    if (!(await confirmar(`Excluir "${p.titulo}"?${resp} Essa ação não pode ser desfeita. Se quiser guardar as respostas, use "Baixar respostas" antes.`, { ok: "Excluir", perigo: true }))) return;
    setMsg(""); setOk("");
    const { data: arqs } = await supabase.storage.from("pesquisa-arquivos").list(p.id, { limit: 1000 });
    if (arqs?.length) await supabase.storage.from("pesquisa-arquivos").remove(arqs.map((a) => `${p.id}/${a.name}`));
    const { data } = await supabase.rpc("excluir_pesquisa", { p_id: p.id });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) setMsg(r?.erro || "Não foi possível excluir a pesquisa.");
    else setOk("Pesquisa excluída.");
    carregar();
  }
  async function apagarTeste(p: Pesquisa) {
    if (!(await confirmar(`Apagar o teste de "${p.titulo}"? As respostas e os arquivos do teste somem e a pesquisa volta a ser rascunho, pronta para editar ou publicar.`, { ok: "Apagar teste" }))) return;
    setMsg(""); setOk("");
    const { data: arqs } = await supabase.storage.from("pesquisa-arquivos").list(p.id, { limit: 1000 });
    if (arqs?.length) await supabase.storage.from("pesquisa-arquivos").remove(arqs.map((a) => `${p.id}/${a.name}`));
    const { data } = await supabase.rpc("apagar_teste_pesquisa", { p_id: p.id });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) setMsg(r?.erro || "Não foi possível apagar o teste.");
    else setOk("Teste apagado. A pesquisa voltou a ser rascunho.");
    carregar();
  }
  const pub = (p: Publico) => p?.tipo === "segmento" ? `Segmento: ${p.valor}` : p?.tipo === "evento" ? `Participantes de: ${eventos.find((e) => e.id === p.valor)?.titulo || "evento"}` : "Todos os membros";

  if (vendo) return <Resultados p={vendo} onVoltar={() => setVendo(null)} />;
  if (editando) return <Editor e={editando} set={setEditando} eventos={eventos} msg={msg} salvando={salvando} onSalvar={salvar} onCancelar={() => setEditando(null)} />;

  return (
    <div className="ps">
      <style>{CSS}</style>
      <section className="ps-card">
        <div className="ps-linha">
          <div>
            <h2>Pesquisas</h2>
            <div className="ps-mini">Crie, escolha o público e publique. Só quem recebe a pesquisa vê a aba Pesquisas no portal.</div>
          </div>
          <AcaoTopo><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button style={ui.botaoSecundario} onClick={() => { setMsg(""); setColando(""); }}>Criar a partir de texto</button><button style={ui.botao} onClick={() => nova()}>Nova pesquisa</button></div></AcaoTopo>
        </div>
        <div style={{ marginTop: 14 }}>
          <div className="ps-mini" style={{ fontWeight: 600, marginBottom: 6 }}>Começar de um modelo pronto</div>
          <div className="ps-chips">{MODELOS.map((m) => <button key={m.nome} className="ps-chip" onClick={() => nova(m)}>{m.nome}</button>)}</div>
        </div>
      </section>
      {colando !== null && (
        <section className="ps-card" style={{ marginTop: 14 }}>
          <h2>Criar a partir de texto</h2>
          <div className="ps-mini" style={{ marginBottom: 10 }}>Cole o texto inteiro da pesquisa, do jeito que estiver (Word, Google Forms, WhatsApp). A IA monta os blocos e as perguntas e abre o editor para você conferir. Nada é salvo nem enviado até você salvar.</div>
          <textarea style={{ ...ui.input, minHeight: 260, padding: "10px 12px", lineHeight: "22px", width: "100%", fontFamily: "inherit", resize: "vertical" }} value={colando} onChange={(ev) => setColando(ev.target.value)} placeholder={"Ex.:\nPesquisa de satisfação 2026\n\nBLOCO 1 – Atendimento\n1. De 0 a 10, como você avalia...\n2. Você indicaria? (sim/não)\n\nBLOCO 2 – Eventos\n3. Qual formato prefere? a) Presencial b) Online"} disabled={montando} />
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 10 }}>
            <button style={ui.botaoSecundario} onClick={() => setColando(null)} disabled={montando}>Cancelar</button>
            <button style={ui.botao} onClick={montarDoTexto} disabled={montando}>{montando ? "Montando a pesquisa…" : "Montar pesquisa"}</button>
          </div>
        </section>
      )}
      {ok && <div style={{ ...ui.ok, marginTop: 14 }}>{ok}</div>}
      {msg && <div style={{ ...ui.erro, marginTop: 14 }}>{msg}</div>}
      {lista.length === 0 ? <div style={{ ...ui.aviso, marginTop: 16 }}>Nenhuma pesquisa ainda.</div> : (
      <div className="dl" style={{ marginTop: 16, ["--dl-cols" as string]: "minmax(0,1fr) 150px 190px 280px" }}>
        <div className="dl-cab"><span>Pesquisa</span><span>Respostas</span><span>Situação</span><span /></div>
        {lista.map((p) => {
          const pct = p.total ? Math.round((p.responderam / p.total) * 100) : 0;
          const st = p.status === "rascunho" ? ["Rascunho", "var(--text-secondary)"] : p.status === "teste" ? ["Em teste (só você)", "var(--text-secondary)"] : p.status === "publicada" ? ["Recebendo respostas", "var(--warning)"] : ["Encerrada", "var(--success)"];
          const pedir = async (texto: string, ok: string, f: () => void, perigo?: boolean) => { if (await confirmar(texto, { ok, perigo })) f(); };
          return (
            <div key={p.id} className="dl-l">
              <div className="dl-c1">
                <div className="dl-nome">{p.titulo.replace(/^Exemplo · /, "")}{p.exemplo ? " (exemplo)" : ""}</div>
                <div className="dl-meta">{[pub(p.publico), p.anonima ? "anônima" : "identificada", p.prazo ? `prazo ${data(p.prazo)}` : null, p.publicada_em ? `publicada em ${data(p.publicada_em)}` : null].filter(Boolean).join(" · ")}</div>
              </div>
              <div className="dl-sec dl-txt">{p.status === "rascunho" ? "—" : p.total ? `${p.responderam} de ${p.total} (${pct}%)` : `${p.respostas} respostas`}</div>
              <div className="dl-st"><Etiqueta cor={st[1]}>{st[0]}</Etiqueta></div>
              <div className="dl-acoes">
                {p.status === "rascunho" ? <button style={ui.botaoLinha} onClick={() => editar(p)}>Editar</button> : p.status === "teste" ? <button style={ui.botaoLinha} onClick={() => responderTeste(p)}>Responder teste</button> : <button style={ui.botaoLinha} onClick={() => setVendo(p)}>Ver resultados</button>}
                <button style={{ ...ui.botaoLinha, color: "var(--danger)" }} onClick={() => excluir(p)}>Excluir</button>
                <MaisAcoes pequeno itens={[
                  ...(p.status === "rascunho" ? [{ t: "Testar (só eu recebo)", f: () => testar(p) }] : []),
                  ...(p.status === "teste" ? [{ t: "Ver resultado do teste", f: () => setVendo(p) }, { t: "Apagar teste e voltar a rascunho", f: () => apagarTeste(p) }] : []),
                  ...(p.status === "rascunho" ? [{ t: "Publicar", f: () => pedir(`Publicar "${p.titulo}"? Os membros passam a ver e responder.`, "Publicar", () => acao(p, "publicar")) }] : []),
                  ...(p.status === "publicada" ? [
                    { t: "Editar", f: () => editar(p) },
                    { t: "Copiar link", f: () => copiar(linkDe(p), "Link copiado. Ao abrir, o membro entra no portal e cai direto na pesquisa.") },
                    { t: "Copiar mensagem para o WhatsApp", f: () => copiar(mensagemDe(p), "Mensagem copiada, com o link. É só colar no WhatsApp.") },
                  ] : []),
                  ...(p.status === "publicada" ? [{ t: "Encerrar", f: () => pedir(`Encerrar "${p.titulo}"? Ninguém mais consegue responder.`, "Encerrar", () => acao(p, "encerrar")) }] : []),
                ]} />
              </div>
            </div>
          );
        })}
      </div>)}
    </div>
  );
}

type Editando = Omit<Pesquisa, "id" | "status" | "exemplo" | "criado_em" | "publicada_em" | "blocos"> & { id?: string; perguntas: Pergunta[]; blocos: Bloco[];
  publicada?: boolean; respostas?: number; originais?: Record<string, { tipo: Tipo; opcoes: string[] }> };
function Editor({ e, set, eventos, msg, salvando, onSalvar, onCancelar }: { e: Editando; set: (x: Editando) => void; eventos: { id: string; titulo: string }[]; msg: string; salvando: boolean; onSalvar: (publicar?: boolean) => void; onCancelar: () => void }) {
  const [confirma, setConfirma] = useState(false);
  const preso = (q: Pergunta) => !!(q.id && e.originais?.[q.id]);
  const opPresa = (q: Pergunta, o: string) => !!(q.id && e.originais?.[q.id]?.opcoes.includes(o));
  const mudarQ = (i: number, q: Partial<Pergunta>) => set({ ...e, perguntas: e.perguntas.map((x, j) => j === i ? { ...x, ...q } : x) });
  // Troca a pergunta i de lugar com a pergunta j (a vizinha dentro do mesmo bloco).
  const mover = (i: number, j?: number) => { if (j === undefined) return; const p = [...e.perguntas]; [p[i], p[j]] = [p[j], p[i]]; set({ ...e, perguntas: p }); };
  const grupos = e.blocos.length ? e.blocos.map((_, bi) => bi) : [0];
  const mudarB = (bi: number, b: Partial<Bloco>) => set({ ...e, blocos: e.blocos.map((x, j) => j === bi ? { ...x, ...b } : x) });
  // Primeiro bloco: as perguntas que já existem entram nele.
  const novoBloco = () => set(e.blocos.length
    ? { ...e, blocos: [...e.blocos, { titulo: "" }], perguntas: [...e.perguntas, { tipo: "aberta", texto: "", opcoes: [], obrigatoria: false, bloco: e.blocos.length }] }
    : { ...e, blocos: [{ titulo: "" }], perguntas: e.perguntas.map((q) => ({ ...q, bloco: 0 })) });
  const removerBloco = (bi: number) => {
    const destino = Math.max(0, bi - 1);
    set({ ...e, blocos: e.blocos.filter((_, j) => j !== bi), perguntas: e.perguntas.map((q) => { const b = q.bloco || 0; return { ...q, bloco: b === bi ? destino : b > bi ? b - 1 : b }; }) });
  };
  const moverBloco = (bi: number, d: number) => {
    const bj = bi + d; if (bj < 0 || bj >= e.blocos.length) return;
    const bl = [...e.blocos]; [bl[bi], bl[bj]] = [bl[bj], bl[bi]];
    set({ ...e, blocos: bl, perguntas: e.perguntas.map((q) => ({ ...q, bloco: q.bloco === bi ? bj : q.bloco === bj ? bi : q.bloco })) });
  };
  const [subindo, setSubindo] = useState<number | null>(null);
  async function anexar(bi: number, f: File) {
    if (f.size > 15 * 1024 * 1024) { await confirmar("Arquivo grande demais (máx. 15 MB).", { ok: "Entendi" }); return; }
    setSubindo(bi);
    const caminho = `pesquisas/${crypto.randomUUID()}-${f.name.normalize("NFD").replace(/[^\w.-]+/g, "-")}`;
    const { error } = await supabase.storage.from("portal-midia").upload(caminho, f, { contentType: f.type || "application/octet-stream" });
    setSubindo(null);
    if (error) { await confirmar("Não foi possível enviar o arquivo. Tente de novo.", { ok: "Entendi" }); return; }
    mudarB(bi, { anexo_url: supabase.storage.from("portal-midia").getPublicUrl(caminho).data.publicUrl, anexo_nome: f.name });
  }
  return (
    <div className="ps">
      <style>{CSS}</style>
      <section className="ps-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="ps-linha"><h2>{e.publicada ? "Editar pesquisa publicada" : e.id ? "Editar pesquisa" : "Nova pesquisa"}</h2><button style={ui.botaoSecundario} onClick={onCancelar}>Voltar</button></div>
        {e.publicada && <div className="ps-mini" style={{ padding: "10px 12px", borderRadius: "var(--radius-sm)", background: "var(--surface-raised)", border: "1px solid var(--border)" }}>
          {e.respostas ? `Esta pesquisa já tem ${e.respostas} resposta${e.respostas === 1 ? "" : "s"}. Dá para corrigir textos, mudar o prazo, acrescentar perguntas, opções e blocos. As perguntas que já existem não podem ser apagadas, mudar de tipo ou perder opções; para isso, exclua e crie de novo.` : "Esta pesquisa ainda não tem respostas: dá para mudar tudo, menos o público e o anonimato."}
          {" "}Quem já respondeu não precisa responder de novo, e nenhuma mensagem é enviada aos membros.
        </div>}
        <label style={ui.label}>Título<input style={{ ...ui.input, marginTop: 6 }} value={e.titulo} onChange={(x) => set({ ...e, titulo: x.target.value })} /></label>
        <label style={ui.label}>Texto de abertura (opcional)<textarea style={{ ...ui.input, marginTop: 6, minHeight: 60 }} value={e.descricao || ""} onChange={(x) => set({ ...e, descricao: x.target.value })} /></label>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <label style={{ ...ui.label, flex: "1 1 200px" }}>Quem recebe
            <select disabled={e.publicada} style={{ ...ui.input, marginTop: 6 }} value={e.publico.tipo} onChange={(x) => set({ ...e, publico: { tipo: x.target.value as Publico["tipo"], valor: "" } })}>
              <option value="todos">Todos os membros</option><option value="segmento">Um segmento</option><option value="evento">Participantes de um evento</option>
            </select></label>
          {e.publico.tipo === "segmento" && <label style={{ ...ui.label, flex: "1 1 200px" }}>Segmento<input style={{ ...ui.input, marginTop: 6 }} value={e.publico.valor || ""} onChange={(x) => set({ ...e, publico: { ...e.publico, valor: x.target.value } })} placeholder="Ex.: saúde" /></label>}
          {e.publico.tipo === "evento" && <label style={{ ...ui.label, flex: "1 1 200px" }}>Evento
            <select style={{ ...ui.input, marginTop: 6 }} value={e.publico.valor || ""} onChange={(x) => set({ ...e, publico: { ...e.publico, valor: x.target.value } })}>
              <option value="">Escolha…</option>{eventos.map((ev) => <option key={ev.id} value={ev.id}>{ev.titulo}</option>)}
            </select></label>}
          <label style={{ ...ui.label, flex: "0 1 180px" }}>Prazo (opcional)<input type="date" style={{ ...ui.input, marginTop: 6 }} value={e.prazo || ""} onChange={(x) => set({ ...e, prazo: x.target.value || null })} /></label>
        </div>
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 14, color: "var(--p-text2)", cursor: "pointer" }}>
          <input type="checkbox" disabled={e.publicada} checked={e.anonima} onChange={(x) => set({ ...e, anonima: x.target.checked })} style={{ marginTop: 3 }} />
          <span><strong>Pesquisa anônima.</strong> O portal sabe quem já respondeu (para a lista de quem falta), mas a resposta não fica ligada à pessoa.</span>
        </label>
      </section>
      <div className="ps-lista">
        {grupos.map((bi) => {
          const b = e.blocos[bi];
          const daqui = e.perguntas.map((q, i) => ({ q, i })).filter((x) => (e.blocos.length ? (x.q.bloco || 0) : 0) === bi);
          return (
            <div key={`b${bi}`} className={b ? "ps-bloco" : "ps-lista"}>
              {b && (
                <div className="ps-bloco-cab">
                  <div className="ps-linha">
                    <strong style={{ fontSize: 15 }}>Bloco {bi + 1}</strong>
                    <span className="ps-acoes">
                      <button style={ui.botaoLinha} onClick={() => moverBloco(bi, -1)} disabled={bi === 0} aria-label="Subir bloco">↑</button>
                      <button style={ui.botaoLinha} onClick={() => moverBloco(bi, 1)} disabled={bi === e.blocos.length - 1} aria-label="Descer bloco">↓</button>
                      <MaisAcoes pequeno itens={[{ t: e.blocos.length > 1 ? "Remover bloco (as perguntas vão para o bloco anterior)" : "Remover bloco (as perguntas ficam soltas)", f: () => removerBloco(bi), perigo: true }]} />
                    </span>
                  </div>
                  <input style={ui.input} value={b.titulo} onChange={(x) => mudarB(bi, { titulo: x.target.value })} placeholder="Título do bloco (ex.: Sobre o encontro)" />
                  <textarea style={{ ...ui.input, minHeight: 64 }} value={b.descricao || ""} onChange={(x) => mudarB(bi, { descricao: x.target.value })} placeholder="Texto de abertura do bloco (opcional)" />
                  <div className="ps-linha" style={{ justifyContent: "flex-start", gap: 8 }}>
                    {b.anexo_url
                      ? <><a href={b.anexo_url} target="_blank" rel="noopener noreferrer" className="ps-anexo">📎 {b.anexo_nome || "Arquivo"}</a><button style={ui.botaoGhost} onClick={() => mudarB(bi, { anexo_url: undefined, anexo_nome: undefined })}>Tirar arquivo</button></>
                      : <label style={{ ...ui.botaoLinha, cursor: "pointer" }}>{subindo === bi ? "Enviando…" : "Anexar arquivo ao bloco"}<input type="file" hidden onChange={(x) => { const f = x.target.files?.[0]; x.target.value = ""; if (f) anexar(bi, f); }} /></label>}
                    <span className="ps-mini">PDF, imagem ou documento para o membro ver antes de responder (até 15 MB).</span>
                  </div>
                </div>
              )}
              {daqui.map(({ q, i }, k) => (
                <div key={i} className="ps-q">
                  <div className="ps-linha">
                    <strong style={{ fontSize: 14 }}>Pergunta {i + 1}</strong>
                    <span className="ps-acoes">
                      {e.blocos.length > 1 && <select aria-label="Bloco da pergunta" style={{ ...ui.input, width: "auto", minHeight: "var(--control-sm)", height: "var(--control-sm)", padding: "0 8px", fontSize: 13 }} value={q.bloco || 0} onChange={(x) => mudarQ(i, { bloco: Number(x.target.value) })}>
                        {e.blocos.map((bb, z) => <option key={z} value={z}>{`Bloco ${z + 1}${bb.titulo ? ` · ${bb.titulo.slice(0, 24)}` : ""}`}</option>)}
                      </select>}
                      <button style={ui.botaoLinha} onClick={() => mover(i, daqui[k - 1]?.i)} disabled={k === 0} aria-label="Subir pergunta">↑</button>
                      <button style={ui.botaoLinha} onClick={() => mover(i, daqui[k + 1]?.i)} disabled={k === daqui.length - 1} aria-label="Descer pergunta">↓</button>
                      {!preso(q) && <MaisAcoes pequeno itens={[{ t: "Remover pergunta", f: () => set({ ...e, perguntas: e.perguntas.filter((_, j) => j !== i) }), perigo: true }]} />}
                    </span>
                  </div>
                  <div className="ps-chips">{TIPOS.map(([t, r]) => <button key={t} disabled={preso(q) && q.tipo !== t} style={preso(q) && q.tipo !== t ? { opacity: 0.4, cursor: "not-allowed" } : undefined} className={`ps-chip${q.tipo === t ? " on" : ""}`} onClick={() => mudarQ(i, { tipo: t, opcoes: t === "multipla" && !q.opcoes.length ? ["", ""] : q.opcoes })}>{r}</button>)}</div>
                  <input style={ui.input} value={q.texto} onChange={(x) => mudarQ(i, { texto: x.target.value })} placeholder={q.tipo === "arquivo" ? "O que o membro deve enviar (ex.: Envie a logo da sua empresa)" : "Escreva a pergunta"} />
                  {q.tipo === "arquivo" && <div className="ps-mini">O membro envia um arquivo de até 20 MB (PDF, imagem, planilha ou documento). Só a equipe com acesso a Pesquisas abre.</div>}
                  {q.tipo === "multipla" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {q.opcoes.map((o, k2) => (
                        <div key={k2} style={{ display: "flex", gap: 6 }}>
                          <input style={ui.input} readOnly={opPresa(q, o)} title={opPresa(q, o) ? "Já tem respostas com esta opção" : undefined} value={o} onChange={(x) => mudarQ(i, { opcoes: q.opcoes.map((y, z) => z === k2 ? x.target.value : y) })} placeholder={`Opção ${k2 + 1}`} />
                          {!opPresa(q, o) && <button style={ui.botaoSecundario} onClick={() => mudarQ(i, { opcoes: q.opcoes.filter((_, z) => z !== k2) })} aria-label="Tirar opção">×</button>}
                        </div>
                      ))}
                      <button style={{ ...ui.botaoSecundario, alignSelf: "flex-start" }} onClick={() => mudarQ(i, { opcoes: [...q.opcoes, ""] })}>+ Opção</button>
                    </div>
                  )}
                  <label style={{ fontSize: 13.5, color: "var(--text-secondary)", display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={q.obrigatoria} onChange={(x) => mudarQ(i, { obrigatoria: x.target.checked })} />Obrigatória</label>
                </div>
              ))}
              <button style={{ ...ui.botaoSecundario, alignSelf: "flex-start" }} onClick={() => set({ ...e, perguntas: [...e.perguntas, { tipo: "aberta", texto: "", opcoes: [], obrigatoria: false, bloco: bi }] })}>{b ? "+ Pergunta neste bloco" : "+ Pergunta"}</button>
            </div>
          );
        })}
        <button style={{ ...ui.botaoSecundario, alignSelf: "flex-start" }} onClick={novoBloco}>+ Bloco</button>
      </div>
      {msg && <div style={{ ...ui.erro, marginTop: 14 }}>{msg}</div>}
      <div className="ps-acoes" style={{ marginTop: 16, justifyContent: "flex-end" }}>
        {e.publicada ? <><button style={ui.botaoSecundario} disabled={salvando} onClick={onCancelar}>Cancelar</button><button style={ui.botao} disabled={salvando} onClick={() => onSalvar(false)}>{salvando ? "Salvando…" : "Salvar alterações"}</button></> : <>
        <button style={ui.botaoSecundario} disabled={salvando} onClick={() => onSalvar(false)}>Salvar rascunho</button>
        {confirma ? <><button style={ui.botao} disabled={salvando} onClick={() => onSalvar(true)}>{salvando ? "Publicando…" : "Confirmar: publicar e avisar os membros"}</button><button style={ui.botaoSecundario} onClick={() => setConfirma(false)}>Cancelar</button></>
          : <button style={ui.botao} disabled={salvando} onClick={() => setConfirma(true)}>Publicar</button>}</>}
      </div>
    </div>
  );
}

function Resultados({ p, onVoltar }: { p: Pesquisa; onVoltar: () => void }) {
  const [qs, setQs] = useState<(Pergunta & { id: string })[]>([]);
  const [rs, setRs] = useState<{ membro_id: string | null; respostas: Record<string, string>; criado_em: string }[]>([]);
  const [dest, setDest] = useState<{ membro_id: string; respondeu_em: string | null; nome?: string }[]>([]);
  const [verFaltam, setVerFaltam] = useState(false);
  const [aviso, setAviso] = useState("");
  async function lembrar() {
    const { data } = await supabase.rpc("lembrar_quem_falta", { p_id: p.id });
    const r = data as { ok?: boolean; erro?: string; avisados?: number } | null;
    setAviso(r?.ok ? `Lembrete enviado no sino para ${r.avisados} membro${r.avisados === 1 ? "" : "s"}.` : r?.erro || "Não foi possível enviar agora.");
  }
  useEffect(() => {
    (async () => {
      const [{ data: q }, { data: r }, { data: d }] = await Promise.all([
        supabase.from("pesquisa_perguntas").select("*").eq("pesquisa_id", p.id).order("bloco").order("ordem"),
        supabase.from("pesquisa_respostas").select("membro_id,respostas,criado_em").eq("pesquisa_id", p.id),
        supabase.from("pesquisa_destinatarios").select("membro_id,respondeu_em").eq("pesquisa_id", p.id),
      ]);
      const ds = (d as { membro_id: string; respondeu_em: string | null }[]) || [];
      const ids = [...new Set([...ds.map((x) => x.membro_id), ...((r as { membro_id: string | null }[]) || []).map((x) => x.membro_id).filter(Boolean)])] as string[];
      const { data: ms } = ids.length ? await supabase.from("membros").select("id,nome").in("id", ids) : { data: [] };
      const nomes = Object.fromEntries(((ms as { id: string; nome: string }[]) || []).map((m) => [m.id, m.nome]));
      setQs((q as (Pergunta & { id: string })[]) || []);
      setRs(((r as { membro_id: string | null; respostas: Record<string, string>; criado_em: string }[]) || []).map((x) => ({ ...x, nome: x.membro_id ? nomes[x.membro_id] : undefined })) as typeof rs);
      setDest(ds.map((x) => ({ ...x, nome: nomes[x.membro_id] })).sort((a, b) => (a.nome || "").localeCompare(b.nome || "")));
    })();
  }, [p.id]);
  const faltam = dest.filter((d) => !d.respondeu_em);
  // Arquivo enviado pelo membro: fica em pasta privada; abre por um link que vale 10 minutos.
  async function abrirArquivo(v: string) {
    const janela = window.open("", "_blank");
    const { data } = await supabase.storage.from("pesquisa-arquivos").createSignedUrl(v.split("|")[0], 600);
    if (data?.signedUrl && janela) janela.location.href = data.signedUrl; else janela?.close();
  }
  function exportar() {
    const linhas = [["Data", ...(p.anonima ? [] : ["Membro"]), ...qs.map((q) => q.texto)],
      ...rs.map((r) => [new Date(r.criado_em).toLocaleString("pt-BR"), ...(p.anonima ? [] : [(r as unknown as { nome?: string }).nome || ""]), ...qs.map((q) => q.tipo === "arquivo" ? (r.respostas[q.id] ? `${r.respostas[q.id].split("|")[1] || "arquivo"} (abrir pelo portal)` : "") : r.respostas[q.id] === "nao" ? "Não" : r.respostas[q.id] === "sim" ? "Sim" : r.respostas[q.id] || "")])];
    const blob = new Blob(["﻿" + csv(linhas)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `pesquisa-${p.titulo.replace(/[^\w]+/g, "-").toLowerCase()}.csv`; a.click();
  }
  return (
    <div className="ps">
      <style>{CSS}</style>
      <section className="ps-card">
        <div className="ps-linha">
          <div><h2>{p.titulo.replace(/^Exemplo · /, "")}{p.exemplo && <span className="ps-ex">Exemplo</span>}</h2>
            <div className="ps-mini">{rs.length} resposta{rs.length === 1 ? "" : "s"}{dest.length ? ` de ${dest.length} membros (${Math.round((dest.length - faltam.length) / dest.length * 100)}%)` : ""} · {p.anonima ? "anônima" : "identificada"}</div></div>
          <span className="ps-acoes"><button style={ui.botaoSecundario} onClick={exportar} disabled={!rs.length}>Exportar para Excel</button><button style={ui.botaoSecundario} onClick={onVoltar}>Voltar</button></span>
        </div>
        {dest.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <button style={ui.botaoSecundario} onClick={() => setVerFaltam(!verFaltam)}>{verFaltam ? "Esconder" : "Ver"} quem respondeu e quem falta ({faltam.length} falta{faltam.length === 1 ? "" : "m"})</button>
            {!p.exemplo && p.status === "publicada" && faltam.length > 0 && <button style={{ ...ui.botaoSecundario, marginLeft: 8 }} onClick={lembrar}>Lembrar quem falta</button>}
            {aviso && <div className="ps-mini" style={{ marginTop: 8 }}>{aviso} O lembrete automático também sai 1 dia antes do prazo.</div>}
            {verFaltam && (
              <div className="ps-res" style={{ marginTop: 12 }}>
                <div><div className="ps-mini" style={{ fontWeight: 700, marginBottom: 6 }}>Responderam</div>{dest.filter((d) => d.respondeu_em).map((d) => <div key={d.membro_id} style={{ fontSize: 14, padding: "3px 0" }}>✓ {d.nome}</div>)}</div>
                <div><div className="ps-mini" style={{ fontWeight: 700, marginBottom: 6 }}>Faltam</div>{faltam.map((d) => <div key={d.membro_id} style={{ fontSize: 14, padding: "3px 0", color: "var(--p-text2)" }}>• {d.nome}</div>)}</div>
              </div>
            )}
          </div>
        )}
      </section>
      <div className="ps-res" style={{ marginTop: 16 }}>
        {qs.map((q, i) => {
          const vals = rs.map((r) => r.respostas[q.id]).filter((v) => v !== undefined && v !== "");
          return (
            <section key={q.id} className="ps-card" style={q.tipo === "aberta" || q.tipo === "arquivo" ? { gridColumn: "1 / -1" } : undefined}>
              <div className="ps-mini">{(p.blocos || []).length ? `Bloco ${(q.bloco || 0) + 1}: ${(p.blocos || [])[q.bloco || 0]?.titulo || ""} · ` : ""}{i + 1}. {ROT_TIPO[q.tipo]} · {vals.length} resposta{vals.length === 1 ? "" : "s"}</div>
              <strong style={{ display: "block", fontSize: 15.5, margin: "4px 0 10px" }}>{q.texto}</strong>
              {q.tipo === "nota" && (() => {
                const n = vals.map(Number); const media = n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0;
                const prom = n.filter((x) => x >= 9).length, det = n.filter((x) => x <= 6).length;
                const nps = n.length ? Math.round(((prom - det) / n.length) * 100) : 0;
                return (<>
                  <div style={{ display: "flex", gap: 24 }}><div><div className="ps-big">{media.toFixed(1)}</div><div className="ps-mini">média</div></div><div><div className="ps-big" style={{ color: nps >= 50 ? "var(--p-accent-text)" : nps >= 0 ? "var(--warning)" : "var(--p-danger)" }}>{nps}</div><div className="ps-mini">NPS</div></div></div>
                  <div className="ps-mini" style={{ marginTop: 6 }}>{prom} promotores (9–10) · {n.length - prom - det} neutros (7–8) · {det} detratores (0–6)</div>
                </>);
              })()}
              {(q.tipo === "multipla" || q.tipo === "sim_nao") && (q.tipo === "sim_nao" ? ["sim", "nao"] : q.opcoes).map((o) => {
                const c = vals.filter((v) => v === o).length; const pc = vals.length ? Math.round((c / vals.length) * 100) : 0;
                return <div key={o} className="ps-op"><span>{o === "sim" ? "Sim" : o === "nao" ? "Não" : o}</span><div className="ps-barra"><span style={{ width: `${pc}%` }} /></div><span style={{ fontWeight: 700 }}>{pc}%</span></div>;
              })}
              {q.tipo === "arquivo" && (vals.length ? vals.map((v, k) => (
                <div key={k} className="ps-linha" style={{ padding: "8px 0", borderTop: k ? "1px solid var(--border)" : 0 }}>
                  <span style={{ fontSize: 14, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.anonima ? "" : `${(rs.find((r) => r.respostas[q.id] === v) as unknown as { nome?: string })?.nome || ""} · `}{v.split("|")[1] || "arquivo"}</span>
                  <button style={ui.botaoLinha} onClick={() => abrirArquivo(v)}>Abrir</button>
                </div>
              )) : <div className="ps-mini">Nenhum arquivo enviado.</div>)}
              {q.tipo === "aberta" && (vals.length ? vals.map((v, k) => <div key={k} style={{ fontSize: 14.5, padding: "8px 0", borderTop: k ? "1px solid var(--p-line)" : 0 }}>“{v}”</div>) : <div className="ps-mini">Sem respostas.</div>)}
            </section>
          );
        })}
      </div>
    </div>
  );
}

// ---------------- Membro ----------------
export async function temPesquisas(): Promise<boolean> {
  const { data } = await supabase.rpc("minhas_pesquisas");
  return Array.isArray(data) && data.length > 0;
}
export function Pesquisas({ somenteVer = false }: { somenteVer?: boolean }) {
  const [lista, setLista] = useState<Minha[]>([]);
  const [aberta, setAberta] = useState<Minha | null>(null);
  const carregar = () => supabase.rpc("minhas_pesquisas").then(({ data }) => { const l = (data as Minha[]) || []; setLista(l); return l; });
  useEffect(() => {
    carregar().then((l) => { const id = pegarPedido("pesquisas"); const p = id && l.find((x) => x.id.startsWith(id)); if (p && !p.respondeu_em && (p.status === "publicada" || p.status === "teste")) setAberta(p); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (aberta) return <Responder p={aberta} somenteVer={somenteVer} onFim={() => { setAberta(null); carregar(); }} />;
  const pend = lista.filter((p) => !p.respondeu_em && (p.status === "publicada" || p.status === "teste"));
  const resp = lista.filter((p) => p.respondeu_em || p.status !== "publicada");
  return (
    <div className="ps">
      <style>{CSS}</style>
      <Cabecalho caminho={["Portal", "Conteúdo"]} titulo="Pesquisas" descricao="Sua opinião ajuda a montar os próximos encontros e a melhorar o Ecossistema. Leva menos de um minuto." />
      <div className="ps-lista">
        {pend.length === 0 && <div style={ui.aviso}>Nenhuma pesquisa esperando sua resposta. Obrigado!</div>}
        {pend.map((p) => (
          <section key={p.id} className="ps-card">
            <div className="ps-linha">
              <div><strong style={{ fontSize: 16 }}>{p.titulo}</strong><div className="ps-mini" style={{ marginTop: 3 }}>{[`${p.perguntas} pergunta${p.perguntas === 1 ? "" : "s"}`, p.anonima ? "anônima" : null, p.prazo ? `responda até ${data(p.prazo)}` : null].filter(Boolean).join(" · ")}</div></div>
              <button style={ui.botao} onClick={() => setAberta(p)}>Responder</button>
            </div>
          </section>
        ))}
        {resp.length > 0 && <div className="ps-mini" style={{ fontWeight: 700, marginTop: 8 }}>Respondidas e encerradas</div>}
        {resp.map((p) => (
          <section key={p.id} className="ps-card" style={{ opacity: .85 }}>
            <div className="ps-linha"><strong style={{ fontSize: 15 }}>{p.titulo}</strong><span className={`ps-tag ${p.respondeu_em ? "publicada" : "encerrada"}`}>{p.respondeu_em ? `Respondida em ${data(p.respondeu_em)}` : "Encerrada"}</span></div>
          </section>
        ))}
      </div>
    </div>
  );
}

function Responder({ p, somenteVer, onFim }: { p: Minha; somenteVer: boolean; onFim: () => void }) {
  const [qs, setQs] = useState<(Pergunta & { id: string })[]>([]);
  const [i, setI] = useState(0);
  const [r, setR] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState(false);
  useEffect(() => { supabase.rpc("perguntas_da_pesquisa", { p_id: p.id }).then(({ data }) => setQs((data as (Pergunta & { id: string })[]) || [])); }, [p.id]);
  const q = qs[i];
  const blocos = p.blocos || [];
  const bloco = q && blocos.length ? blocos[q.bloco || 0] : undefined;
  // Envio de arquivo: vai para a pasta privada da pesquisa, com nome aleatório (não identifica quem enviou).
  const [subindo, setSubindo] = useState(false);
  async function enviarArquivo(qid: string, f: File) {
    if (f.size > 20 * 1024 * 1024) { setMsg("Arquivo grande demais (máx. 20 MB)."); return; }
    setSubindo(true); setMsg("");
    const caminho = `${p.id}/${crypto.randomUUID()}-${f.name.normalize("NFD").replace(/[^\w.-]+/g, "-").slice(-80)}`;
    const { error } = await supabase.storage.from("pesquisa-arquivos").upload(caminho, f, { contentType: f.type || "application/octet-stream" });
    setSubindo(false);
    if (error) { setMsg("Não foi possível enviar o arquivo. Tente de novo."); return; }
    setR((x) => ({ ...x, [qid]: `${caminho}|${f.name.slice(0, 120)}` }));
  }
  const pode = useMemo(() => !q || !q.obrigatoria || !!(r[q.id] || "").trim(), [q, r]);
  async function enviar() {
    setEnviando(true); setMsg("");
    const { data } = await supabase.rpc("responder_pesquisa", { p_id: p.id, p_respostas: r });
    setEnviando(false);
    const res = data as { ok?: boolean; erro?: string } | null;
    if (!res?.ok) { setMsg(res?.erro || "Não foi possível enviar. Tente de novo."); return; }
    setFeito(true);
  }
  return (
    <div className="ps">
      <style>{CSS}</style>
      <div className="ps-resp">
        {feito ? (
          <section className="ps-card" style={{ textAlign: "center", padding: "32px 20px" }}>
            <div style={{ width: 48, height: 48, borderRadius: "50%", margin: "0 auto 12px", display: "grid", placeItems: "center", border: "1px solid var(--border)", background: "var(--surface-raised)", color: "var(--success)", fontSize: 22, fontWeight: 600 }}>✓</div>
            <h2 style={{ fontSize: 24, lineHeight: "32px", fontWeight: 600, margin: "0 0 4px" }}>Pesquisa concluída</h2>
            <p className="ps-mini" style={{ fontSize: 14, margin: "0 auto", maxWidth: 420 }}>Obrigado! Sua resposta foi enviada{p.anonima ? " de forma anônima: ninguém vê quem respondeu o quê" : ""}. Ela ajuda a montar os próximos encontros e a melhorar o Ecossistema.</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 20 }}>
              {p.status === "teste"
                ? <button style={ui.botao} onClick={() => window.dispatchEvent(new CustomEvent("portal:ir", { detail: "admin:pesquisas" }))}>Voltar para Pesquisas da equipe</button>
                : <button style={ui.botao} onClick={() => window.dispatchEvent(new CustomEvent("portal:ir", { detail: "visao" }))}>Voltar para a Visão geral</button>}
              <button style={ui.botaoGhost} onClick={onFim}>Ver minhas pesquisas</button>
            </div>
          </section>
        ) : (
          <section className="ps-card">
            <div className="ps-linha"><span className="ps-mini">{p.titulo}</span><button style={ui.botaoSecundario} onClick={onFim}>Sair</button></div>
            {p.status === "teste" && <div className="ps-mini" style={{ marginTop: 6, color: "var(--warning)" }}>Teste: só você recebe esta pesquisa. Nada é enviado aos membros.</div>}
            {i === 0 && p.descricao && <p style={{ fontSize: 14.5, color: "var(--p-text2)", lineHeight: 1.5 }}>{p.descricao}</p>}
            {bloco && (
              <div className="ps-bloco-resp">
                <small>Bloco {(q?.bloco || 0) + 1} de {blocos.length}</small>
                <b>{bloco.titulo}</b>
                {bloco.descricao && <p>{bloco.descricao}</p>}
                {bloco.anexo_url && <a className="ps-anexo" style={{ marginTop: 8 }} href={bloco.anexo_url} target="_blank" rel="noopener noreferrer">📎 {bloco.anexo_nome || "Abrir arquivo"}</a>}
              </div>
            )}
            <div className="ps-barra" style={{ margin: "12px 0 18px" }}><span style={{ width: `${qs.length ? ((i + 1) / qs.length) * 100 : 0}%` }} /></div>
            {q && (<>
              <div className="ps-mini">Pergunta {i + 1} de {qs.length}{q.obrigatoria ? "" : " · opcional"}</div>
              <h2 style={{ fontSize: 20, lineHeight: 1.35, margin: "6px 0 14px" }}>{q.texto}</h2>
              {q.tipo === "nota" && <div className="ps-nota">{Array.from({ length: 11 }, (_, n) => <button key={n} className={r[q.id] === String(n) ? "on" : ""} onClick={() => setR({ ...r, [q.id]: String(n) })}>{n}</button>)}</div>}
              {q.tipo === "nota" && <div className="ps-linha ps-mini" style={{ marginTop: 6 }}><span>Nada provável</span><span>Muito provável</span></div>}
              {q.tipo === "sim_nao" && [["sim", "Sim"], ["nao", "Não"]].map(([v, t]) => <button key={v} className={`ps-opcao${r[q.id] === v ? " on" : ""}`} onClick={() => setR({ ...r, [q.id]: v })}>{t}</button>)}
              {q.tipo === "multipla" && q.opcoes.map((o) => <button key={o} className={`ps-opcao${r[q.id] === o ? " on" : ""}`} onClick={() => setR({ ...r, [q.id]: o })}>{o}</button>)}
              {q.tipo === "arquivo" && (
                <div className="ps-arquivo">
                  {r[q.id]
                    ? <><span style={{ fontSize: 14, fontWeight: 500 }}>✓ {r[q.id].split("|")[1] || "Arquivo enviado"}</span><label style={{ ...ui.botaoLinha, cursor: "pointer" }}>Trocar arquivo<input type="file" hidden onChange={(x) => { const f = x.target.files?.[0]; x.target.value = ""; if (f) enviarArquivo(q.id, f); }} /></label></>
                    : <label style={{ ...ui.botaoSecundario, cursor: "pointer" }}>{subindo ? "Enviando…" : "Escolher arquivo"}<input type="file" hidden disabled={subindo || somenteVer} onChange={(x) => { const f = x.target.files?.[0]; x.target.value = ""; if (f) enviarArquivo(q.id, f); }} /></label>}
                  <span className="ps-mini">PDF, imagem, planilha ou documento, até 20 MB.</span>
                </div>
              )}
              {q.tipo === "aberta" && <textarea style={{ ...ui.input, minHeight: 120 }} maxLength={2000} value={r[q.id] || ""} onChange={(e) => setR({ ...r, [q.id]: e.target.value })} placeholder="Escreva aqui" />}
            </>)}
            {msg && <div style={{ ...ui.erro, marginTop: 14 }}>{msg}</div>}
            <div className="ps-linha" style={{ marginTop: 20 }}>
              <button style={ui.botaoSecundario} disabled={i === 0} onClick={() => setI(i - 1)}>Voltar</button>
              {i < qs.length - 1
                ? <button style={ui.botao} disabled={!pode} onClick={() => setI(i + 1)}>Próxima</button>
                : <button style={ui.botao} disabled={!pode || enviando || somenteVer} onClick={enviar}>{enviando ? "Enviando…" : "Enviar respostas"}</button>}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

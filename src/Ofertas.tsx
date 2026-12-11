// Aba "Ofertas": cada membro divulga os próprios produtos e serviços para os outros membros.
// Até ser liberada (portal_config 'ofertas'), só administradores veem a aba. Limite de 5 ofertas por membro.
import { Cabecalho } from "./Cabecalho";
import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { pegarPedido } from "./Sino";
import { supabase } from "./supabase";
import { ui } from "./ui";

type Dono = { id: string; nome: string; empresa: string | null; foto_url: string | null; telefone_whatsapp: string | null; segmento: string | null };
export type Oferta = {
  id: string; membro_id: string; tipo: "produto" | "servico"; titulo: string; descricao: string;
  condicao_membro: string | null; preco: string | null; link: string | null; imagem_url: string | null;
  ativo: boolean; created_at: string; dono?: Dono | null;
};
type Rascunho = { id?: string; membro_id: string; tipo: "produto" | "servico"; titulo: string; descricao: string; condicao_membro: string; preco: string; link: string; imagem_url: string | null };

export async function ofertasLiberada(): Promise<boolean> {
  const { data } = await supabase.rpc("ofertas_liberada");
  return !!data;
}

const LIMITE = 5;
const iniciais = (t: string) => t.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
const soDigitos = (t: string) => t.replace(/\D/g, "");
const foneWa = (t: string) => { const d = soDigitos(t); return d.length <= 11 ? `55${d}` : d; };
const linkValido = (t: string) => !t || /^https?:\/\/\S+\.\S+/i.test(t);
const vazio = (membro_id = ""): Rascunho => ({ membro_id, tipo: "servico", titulo: "", descricao: "", condicao_membro: "", preco: "", link: "", imagem_url: null });

// Reduz a imagem no navegador (máx. 1400 px, JPG) para caber no limite de 2 MB e carregar rápido.
async function reduzir(arquivo: File): Promise<Blob> {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = falha; i.src = url; });
    const esc = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error("imagem"))), "image/jpeg", 0.85));
  } finally { URL.revokeObjectURL(url); }
}

const CSS = `
.of{ text-align:left; display:flex; flex-direction:column; gap:22px; min-width:0 }
.of-topo{ display:flex; gap:16px; align-items:flex-end; justify-content:space-between; flex-wrap:wrap }
.of-topo h1{ margin:0 0 6px; font-size:30px; line-height:1.15; font-weight:600; letter-spacing:-.022em; color:var(--p-text) }
.of-topo p{ margin:0; color:var(--p-muted); font-size:16px; max-width:640px; line-height:1.5 }
.of-aviso{ display:flex; gap:14px; align-items:center; justify-content:space-between; flex-wrap:wrap; border:1px dashed color-mix(in srgb, var(--p-accent) 45%, transparent); background:color-mix(in srgb, var(--p-accent) 7%, transparent); color:var(--p-text); border-radius:10px; padding:14px 18px; font-size:14px }
.of-filtros{ display:flex; gap:10px; align-items:center; flex-wrap:wrap }
.of-busca{ flex:1 1 260px; display:flex; align-items:center; gap:10px; background:var(--p-card); border:1px solid var(--p-line2); border-radius:10px; padding:0 14px; height:46px }
.of-busca input{ flex:1; border:0; outline:0; background:transparent; font:inherit; font-size:15px; color:var(--p-text); min-width:0 }
.of-chip{ border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); border-radius:6px; padding:9px 15px; font:inherit; font-size:13.5px; font-weight:600; cursor:pointer; white-space:nowrap }
.of-chip.on{ background:var(--p-text); color:var(--p-bg); border-color:var(--p-text) }
.of-grade{ display:grid; grid-template-columns:repeat(auto-fill,minmax(270px,1fr)); gap:18px }
.of-card{ display:flex; flex-direction:column; background:var(--p-card); border:1px solid var(--p-line); border-radius:10px; overflow:hidden; box-shadow:var(--p-shadow); cursor:pointer; text-align:left; padding:0; font:inherit; color:var(--p-text); transition:transform .2s ease, box-shadow .2s ease; min-width:0 }
.of-card:hover{ transform:translateY(-3px) }
.of-card.pausada{ opacity:.6 }
.of-capa{ position:relative; aspect-ratio:16/10; background:linear-gradient(135deg,var(--bg-sidebar),var(--bg-page) 60%,var(--bg-page)); overflow:hidden }
.of-capa img{ position:relative; width:100%; height:100%; object-fit:contain; display:block; z-index:1 }
.of-capa .of-fundo{ position:absolute; inset:-20px; background-size:cover; background-position:center; filter:blur(22px) brightness(.55); transform:scale(1.1) }
.of-capa .of-ini{ position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:46px; font-weight:800; letter-spacing:.04em; color:color-mix(in srgb, var(--on-media) 88%, transparent) }
.of-capa .of-ini small{ position:absolute; bottom:12px; left:0; right:0; text-align:center; font-size:11px; letter-spacing:.18em; font-weight:700; color:var(--warning) }
.of-sug{ background:var(--p-card); border:1px solid color-mix(in srgb, var(--p-accent) 35%, transparent); border-radius:10px; padding:18px; margin:0 0 16px; box-shadow:var(--p-shadow) }
.of-sug-item{ border-top:1px solid var(--p-line); padding:14px 0 6px }
.of-tipo{ position:absolute; top:12px; left:12px; background:color-mix(in srgb, var(--media-bg) 62%, transparent); backdrop-filter:blur(6px); color:var(--on-media); font-size:11px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; border-radius:6px; padding:4px 10px }
.of-pausa{ position:absolute; top:12px; right:12px; background:var(--on-media); color:var(--media-bg); font-size:11px; font-weight:800; border-radius:6px; padding:4px 10px }
.of-corpo{ padding:16px 18px 18px; display:flex; flex-direction:column; gap:9px; flex:1; min-width:0 }
.of-corpo h3{ margin:0; font-size:17px; font-weight:600; color:var(--p-text); line-height:1.3; letter-spacing:-.01em; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden }
.of-desc{ margin:0; font-size:14px; line-height:1.5; color:var(--p-muted); display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden }
.of-cond{ align-self:flex-start; display:inline-flex; gap:6px; align-items:center; background:linear-gradient(90deg,color-mix(in srgb, var(--warning) 60%, transparent),var(--warning)); color:var(--text-on-inverse); font-size:12px; font-weight:750; border-radius:6px; padding:5px 11px; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.of-preco{ font-size:14px; font-weight:700; color:var(--p-text) }
.of-dono{ display:flex; gap:10px; align-items:center; margin-top:auto; padding-top:12px; border-top:1px solid var(--p-line); min-width:0 }
.of-av{ width:36px; height:36px; border-radius:50%; flex:none; object-fit:cover; background:var(--p-accent-bg); color:var(--p-accent-text); display:flex; align-items:center; justify-content:center; font-size:13px; font-weight:800 }
.of-dono div{ min-width:0 } .of-dono strong{ display:block; font-size:13.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.of-dono div span{ display:block; font-size:12px; color:var(--p-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.of-vazio{ background:var(--p-card); border:1px dashed var(--p-line2); border-radius:10px; padding:48px 24px; text-align:center; color:var(--p-muted) }
.of-vazio h3{ color:var(--p-text); margin:0 0 6px; font-size:19px }
.of-modal{ position:fixed; inset:0; z-index:10003; background:var(--overlay); backdrop-filter:blur(4px); display:flex; align-items:flex-start; justify-content:center; padding:32px 16px; overflow-y:auto }
.of-caixa{ position:relative; width:min(720px,100%); background:var(--p-card); color:var(--p-text); border-radius:10px; box-shadow:0 30px 80px rgba(0,0,0,.35); overflow:hidden }
.of-caixa .of-capa{ aspect-ratio:auto; height:min(56vh,460px) }
.of-x{ position:absolute; top:12px; right:12px; z-index:2; width:40px; height:40px; border-radius:50%; border:0; background:color-mix(in srgb, var(--media-bg) 55%, transparent); color:var(--on-media); font-size:22px; cursor:pointer }
.of-det{ padding:22px 24px 24px; display:flex; flex-direction:column; gap:14px }
.of-det h2{ margin:0; font-size:24px; line-height:1.2; letter-spacing:-.02em; color:var(--p-text); font-weight:600 }
.of-rotulo{ font-size:11.5px; font-weight:600; letter-spacing:.08em; text-transform:uppercase; color:var(--p-muted) }
.of-det p{ margin:0; white-space:pre-wrap; line-height:1.6; font-size:15px; color:var(--p-text2, var(--p-text)) }
.of-bts{ display:flex; gap:10px; flex-wrap:wrap }
.of-wa{ display:inline-flex; align-items:center; gap:8px; background:var(--success); color:var(--on-media); border:0; border-radius:6px; padding:12px 20px; font:inherit; font-size:15px; font-weight:700; cursor:pointer; text-decoration:none }
.of-form{ padding:24px; display:flex; flex-direction:column; gap:14px }
.of-form h2{ margin:0 0 4px; font-size:22px; letter-spacing:-.02em }
.of-linha{ display:grid; grid-template-columns:1fr 1fr; gap:12px }
.of-seg{ display:flex; gap:8px }
.of-conta{ font-size:12px; color:var(--p-muted); text-align:right; margin-top:4px }
.of-img{ display:flex; gap:14px; align-items:center; flex-wrap:wrap }
.of-img .of-prev{ width:140px; aspect-ratio:16/10; border-radius:10px; overflow:hidden; background:var(--p-hover); flex:none }
.of-img .of-prev img{ width:100%; height:100%; object-fit:contain; display:block; background:var(--surface-card) }
@media (max-width:640px){ .of-topo h1{ font-size:28px } .of-linha{ grid-template-columns:1fr } .of-det, .of-form{ padding:18px } }
`;

function Capa({ o }: { o: Oferta }) {
  return (
    <div className="of-capa">
      {o.imagem_url
        ? <><div className="of-fundo" style={{ backgroundImage: `url("${o.imagem_url}")` }} /><img src={o.imagem_url} alt="" loading="lazy" /></>
        : <div className="of-ini">{iniciais(o.dono?.empresa || o.dono?.nome || o.titulo)}<small>ECOSSISTEMA</small></div>}

    </div>
  );
}

function Avatar({ d }: { d?: Dono | null }) {
  if (d?.foto_url) return <img className="of-av" src={d.foto_url} alt="" />;
  return <span className="of-av">{iniciais(d?.nome || "?")}</span>;
}

// Sugestões do grupo do WhatsApp (02/12/2026): ofertas que os membros divulgaram no grupo dos membros, já em rascunho.
// A equipe confere, ajusta o texto e aprova (vira oferta no perfil de quem postou) ou descarta.
type Sugerida = { id: string; membro_id: string; momento: string; texto_original: string | null; imagem_url: string | null; tipo: "produto" | "servico"; titulo: string; descricao: string; preco: string | null; condicao_membro: string | null; link: string | null; membro: { nome: string; empresa: string | null } | null };
function SugestoesDoGrupo({ onMudou }: { onMudou: () => void }) {
  const [lista, setLista] = useState<Sugerida[]>([]);
  const [ed, setEd] = useState<Record<string, Partial<Sugerida>>>({});
  const [verOriginal, setVerOriginal] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  async function carregar() {
    const { data } = await supabase.from("ofertas_sugeridas").select("id,membro_id,momento,texto_original,imagem_url,tipo,titulo,descricao,preco,condicao_membro,link,membro:membros!ofertas_sugeridas_membro_id_fkey(nome,empresa)").eq("status", "nova").order("momento", { ascending: false });
    setLista((data as unknown as Sugerida[]) || []);
  }
  useEffect(() => { carregar(); }, []);
  async function decidir(s: Sugerida, aprovar: boolean) {
    setErro("");
    const e = { ...s, ...(ed[s.id] || {}) };
    const { data } = await supabase.rpc("decidir_oferta_sugerida", { p_id: s.id, p_aprovar: aprovar, p_oferta: aprovar ? { tipo: e.tipo, titulo: e.titulo, descricao: e.descricao, preco: e.preco || "", link: e.link || "", condicao_membro: e.condicao_membro || "" } : null });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) { setErro(r?.erro || "Não foi possível agora."); return; }
    await carregar(); if (aprovar) onMudou();
  }
  async function trocarImagem(s: Sugerida, arq: File | undefined) {
    if (!arq) return;
    setErro("");
    const ext = (arq.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
    const caminho = `ofertas-grupo/${s.id}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("fotos-membros").upload(caminho, arq, { contentType: arq.type || "image/jpeg", upsert: true });
    if (error) { setErro("Não foi possível enviar a imagem."); return; }
    const url = supabase.storage.from("fotos-membros").getPublicUrl(caminho).data.publicUrl;
    const { data } = await supabase.rpc("imagem_oferta_sugerida", { p_id: s.id, p_url: url });
    if (!(data as { ok?: boolean } | null)?.ok) { setErro("Não foi possível salvar a imagem."); return; }
    setLista((l) => l.map((x) => x.id === s.id ? { ...x, imagem_url: url } : x));
  }
  if (!lista.length) return null;
  const campo = (s: Sugerida, k: "titulo" | "descricao" | "preco" | "condicao_membro", rot: string, area = false) => {
    const v = String((ed[s.id]?.[k] ?? s[k]) || "");
    const mudar = (x: string) => setEd((d) => ({ ...d, [s.id]: { ...d[s.id], [k]: x } }));
    return <div style={{ marginBottom: 10 }}><label style={ui.label}>{rot}</label>
      {area ? <textarea style={{ ...ui.input, minHeight: 90, resize: "vertical" }} value={v} onChange={(e) => mudar(e.target.value)} />
        : <input style={ui.input} value={v} onChange={(e) => mudar(e.target.value)} />}</div>;
  };
  return (
    <section className="of-sug">
      <div style={{ fontWeight: 700, fontSize: 16 }}>Ofertas divulgadas no grupo dos membros ({lista.length})</div>
      <div style={{ fontSize: 13.5, color: "var(--p-muted)", margin: "4px 0 12px" }}>O portal leu o grupo e montou o rascunho no perfil de quem postou. Ajuste o que quiser e aprove: a oferta vai para o perfil do membro.</div>
      {erro && <div style={ui.erro}>{erro}</div>}
      {lista.map((s) => (
        <div key={s.id} className="of-sug-item">
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
            <strong>{s.membro?.nome}</strong>{s.membro?.empresa && <span style={{ color: "var(--p-muted)", fontSize: 13 }}>{s.membro.empresa}</span>}
            <span style={{ color: "var(--p-muted)", fontSize: 12.5, marginLeft: "auto" }}>postado em {new Date(s.momento).toLocaleDateString("pt-BR")}</span>
          </div>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            <div style={{ width: 140, flex: "none", display: "flex", flexDirection: "column", gap: 8 }}>
              {s.imagem_url
                ? <img src={s.imagem_url} alt="" style={{ width: 140, height: 140, objectFit: "contain", background: "var(--surface-card)", borderRadius: 10, border: "1px solid var(--p-line)" }} />
                : <div style={{ width: 140, height: 140, borderRadius: 10, border: "1px dashed var(--p-line2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12.5, color: "var(--p-muted)", textAlign: "center", padding: 10 }}>Sem imagem</div>}
              <label style={{ ...ui.botaoSecundario, minHeight: 32, fontSize: 13, cursor: "pointer" }}>
                {s.imagem_url ? "Trocar imagem" : "Adicionar imagem"}
                <input type="file" accept="image/*" aria-label={`Imagem da oferta ${s.titulo || ""}`} data-sugerida={s.id} style={{ display: "none" }} onChange={(e) => { trocarImagem(s, e.target.files?.[0]); e.target.value = ""; }} />
              </label>
            </div>
            <div style={{ flex: "1 1 320px", minWidth: 0 }}>
              {campo(s, "titulo", "Título")}
              {campo(s, "descricao", "Descrição", true)}
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 160px" }}>{campo(s, "preco", "Preço (opcional)")}</div>
                <div style={{ flex: "2 1 220px" }}>{campo(s, "condicao_membro", "Condição para membros (opcional)")}</div>
              </div>
            </div>
          </div>
          {s.texto_original && <button style={{ ...ui.botaoSecundario, border: 0, padding: "4px 0", color: "var(--p-muted)" }} onClick={() => setVerOriginal(verOriginal === s.id ? null : s.id)}>{verOriginal === s.id ? "Esconder a mensagem original" : "Ver a mensagem original"}</button>}
          {verOriginal === s.id && <div style={{ whiteSpace: "pre-wrap", fontSize: 13.5, background: "var(--p-card2)", borderRadius: 10, padding: "10px 12px", margin: "6px 0" }}>{s.texto_original}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button style={ui.botao} onClick={() => decidir(s, true)}>Aprovar e publicar no perfil</button>
            <button style={ui.botaoSecundario} onClick={() => decidir(s, false)}>Descartar</button>
          </div>
        </div>
      ))}
    </section>
  );
}

export function Ofertas({ admin, somenteVer }: { admin: boolean; somenteVer?: boolean }) {
  const [lista, setLista] = useState<Oferta[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [meuId, setMeuId] = useState<string | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [liberada, setLiberada] = useState(true);
  const [membrosAdm, setMembrosAdm] = useState<{ id: string; nome: string; empresa: string | null }[]>([]);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<"todas" | "produto" | "servico" | "condicao" | "minhas">("todas");
  const [aberta, setAberta] = useState<Oferta | null>(null);
  const [form, setForm] = useState<Rascunho | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [enviandoImg, setEnviandoImg] = useState(false);
  const [msgForm, setMsgForm] = useState("");
  const [confirmaApagar, setConfirmaApagar] = useState<string | null>(null);
  const [confirmaLiberar, setConfirmaLiberar] = useState(false);

  async function carregar() {
    setErro("");
    const { data, error } = await supabase.from("ofertas")
      .select("id,membro_id,tipo,titulo,descricao,condicao_membro,preco,link,imagem_url,ativo,created_at,dono:membros(id,nome,empresa,foto_url,telefone_whatsapp,segmento)")
      .order("created_at", { ascending: false });
    if (error) setErro("Não foi possível carregar as ofertas agora.");
    const l = ((data || []) as unknown as Oferta[]);
    setLista(l);
    setCarregando(false);
    abrirPedido(l);
  }
  // Link direto para uma oferta (sino do portal ou link do WhatsApp: #ofertas/<id>).
  function abrirPedido(l: Oferta[]) {
    const id = pegarPedido("ofertas");
    if (!id) return;
    const o = l.find((x) => x.id.startsWith(id)); // o link do WhatsApp usa só o começo do código
    if (o) setAberta(o);
    if (window.location.hash !== "#ofertas") history.replaceState(null, "", "#ofertas");
  }

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      const id = u.user?.id || null;
      setUid(id);
      if (id) {
        const { data: m } = await supabase.from("membros").select("id,equipe").eq("auth_user_id", id).eq("ativo", true).maybeSingle();
        if (m && !m.equipe) setMeuId(m.id);
      }
      setLiberada(await ofertasLiberada());
      if (admin) {
        const { data: ms } = await supabase.from("membros").select("id,nome,empresa").eq("ativo", true).eq("equipe", false).order("nome");
        setMembrosAdm(ms || []);
      }
      await carregar();
    })();
  }, [admin]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const ouvir = () => abrirPedido(lista);
    window.addEventListener("portal:abrir", ouvir);
    return () => window.removeEventListener("portal:abrir", ouvir);
  }, [lista]); // eslint-disable-line react-hooks/exhaustive-deps

  const minhas = useMemo(() => lista.filter((o) => o.membro_id === meuId), [lista, meuId]);
  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return lista
      .filter((o) => (filtro === "minhas" ? o.membro_id === meuId : (o.ativo || o.membro_id === meuId || admin)))
      .filter((o) => filtro === "produto" || filtro === "servico" ? o.tipo === filtro : true)
      .filter((o) => filtro === "condicao" ? !!o.condicao_membro : true)
      .filter((o) => !t || [o.titulo, o.descricao, o.condicao_membro, o.dono?.nome, o.dono?.empresa, o.dono?.segmento].some((x) => (x || "").toLowerCase().includes(t)));
  }, [lista, busca, filtro, meuId, admin]);

  const podeEditar = (o: Oferta) => !somenteVer && (admin || o.membro_id === meuId);
  const podeCriar = !somenteVer && (admin || (!!meuId && minhas.length < LIMITE));

  function abrirNova() {
    setMsgForm("");
    setForm(vazio(meuId || (admin ? "" : "")));
  }
  function editar(o: Oferta) {
    setAberta(null); setMsgForm("");
    setForm({ id: o.id, membro_id: o.membro_id, tipo: o.tipo, titulo: o.titulo, descricao: o.descricao, condicao_membro: o.condicao_membro || "", preco: o.preco || "", link: o.link || "", imagem_url: o.imagem_url });
  }

  async function enviarImagem(e: ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0];
    e.target.value = "";
    if (!arq || !form || !uid) return;
    if (!/^image\/(jpeg|png|webp)$/.test(arq.type)) { setMsgForm("Use uma imagem JPG, PNG ou WEBP."); return; }
    setEnviandoImg(true); setMsgForm("");
    try {
      const blob = await reduzir(arq);
      const caminho = `${uid}/oferta-${Date.now()}.jpg`;
      const { error } = await supabase.storage.from("fotos-membros").upload(caminho, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      setForm({ ...form, imagem_url: supabase.storage.from("fotos-membros").getPublicUrl(caminho).data.publicUrl });
    } catch {
      setMsgForm("Não foi possível enviar a imagem. Tente outra.");
    }
    setEnviandoImg(false);
  }

  async function salvar() {
    if (!form) return;
    const f = { ...form, titulo: form.titulo.trim(), descricao: form.descricao.trim(), condicao_membro: form.condicao_membro.trim(), preco: form.preco.trim(), link: form.link.trim() };
    if (!f.membro_id) return setMsgForm("Escolha o membro dono da oferta.");
    if (f.titulo.length < 3) return setMsgForm("Escreva o nome da oferta.");
    if (f.descricao.length < 10) return setMsgForm("Descreva a oferta em pelo menos uma frase.");
    if (f.link && !/^https?:\/\//i.test(f.link)) f.link = `https://${f.link}`;
    if (!linkValido(f.link)) return setMsgForm("O link não parece válido.");
    setSalvando(true); setMsgForm("");
    const corpo = { tipo: f.tipo, titulo: f.titulo, descricao: f.descricao, condicao_membro: f.condicao_membro || null, preco: f.preco || null, link: f.link || null, imagem_url: f.imagem_url };
    const { error } = f.id
      ? await supabase.from("ofertas").update(corpo).eq("id", f.id)
      : await supabase.from("ofertas").insert({ ...corpo, membro_id: f.membro_id });
    setSalvando(false);
    if (error) return setMsgForm(/Limite/.test(error.message) ? "Cada membro pode ter até 5 ofertas." : "Não foi possível salvar. Confira os campos e tente de novo.");
    setForm(null);
    carregar();
  }

  async function alternar(o: Oferta) {
    await supabase.from("ofertas").update({ ativo: !o.ativo }).eq("id", o.id);
    setAberta(null); carregar();
  }
  async function apagar(id: string) {
    await supabase.from("ofertas").delete().eq("id", id);
    setConfirmaApagar(null); setAberta(null); carregar();
  }
  async function liberar() {
    const { error } = await supabase.from("portal_config").update({ valor: JSON.stringify({ liberada: true }), atualizado_em: new Date().toISOString() }).eq("chave", "ofertas");
    if (!error) setLiberada(true);
    setConfirmaLiberar(false);
  }

  const whats = (o: Oferta) => {
    const f = o.dono?.telefone_whatsapp;
    if (!f) return null;
    const primeiro = (o.dono?.nome || "").split(" ")[0];
    return `https://wa.me/${foneWa(f)}?text=${encodeURIComponent(`Olá, ${primeiro}! Vi sua oferta "${o.titulo}" no portal do Ecossistema e quero saber mais.`)}`;
  };

  return (
    <div className="of">
      <style>{CSS}</style>
      <Cabecalho caminho={["Portal", "Negócios"]} titulo="Ofertas"
        descricao="O que cada empresa do Ecossistema oferece, com condições especiais para quem é membro. Fale direto com o dono pelo WhatsApp."
        acao={<>{podeCriar && <button style={ui.botao} onClick={abrirNova}>+ Nova oferta</button>}
          {!somenteVer && !admin && meuId && minhas.length >= LIMITE && <span style={{ fontSize: 13, color: "var(--p-muted)" }}>Você já tem {LIMITE} ofertas (o máximo).</span>}</>} />

      {admin && !somenteVer && <SugestoesDoGrupo onMudou={() => carregar()} />}
      {admin && !somenteVer && !liberada && (
        <div className="of-aviso">
          <span><strong>Prévia:</strong> por enquanto só administradores veem esta aba. Os membros ainda não veem nada.</span>
          {confirmaLiberar
            ? <span style={{ display: "flex", gap: 8 }}><button style={ui.botao} onClick={liberar}>Sim, liberar agora</button><button style={ui.botaoSecundario} onClick={() => setConfirmaLiberar(false)}>Cancelar</button></span>
            : <button style={ui.botaoSecundario} onClick={() => setConfirmaLiberar(true)}>Liberar para os membros</button>}
        </div>
      )}

      <div className="of-filtros">
        <label className="of-busca">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: "var(--p-muted)" }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por produto, serviço, empresa ou segmento" />
        </label>
        {([["todas", "Todas"], ["servico", "Serviços"], ["produto", "Produtos"], ["condicao", "Condição para membros"], ...(meuId && !somenteVer ? [["minhas", `Minhas (${minhas.length})`]] : [])] as [typeof filtro, string][]).map(([k, t]) => (
          <button key={k} className={`of-chip${filtro === k ? " on" : ""}`} onClick={() => setFiltro(k)}>{t}</button>
        ))}
      </div>

      {erro && <div style={ui.erro}>{erro}</div>}
      {carregando ? <div style={ui.aviso}>Carregando ofertas…</div>
        : visiveis.length === 0 ? (
          <div className="of-vazio">
            <h3>{lista.length === 0 ? "Nenhuma oferta publicada ainda" : "Nada encontrado"}</h3>
            <div>{lista.length === 0 ? podeCriar ? "Seja o primeiro: use \"+ Nova oferta\" para mostrar o que a sua empresa oferece aos membros." : "Seja o primeiro a mostrar o que a sua empresa oferece aos membros." : "Tente outra busca ou outro filtro."}</div>
          </div>
        ) : (
          <div className="of-grade">
            {visiveis.map((o) => (
              <button key={o.id} className={`of-card${o.ativo ? "" : " pausada"}`} onClick={() => setAberta(o)}>
                <Capa o={o} />
                <div className="of-corpo">
                  <div className="of-rotulo">{o.tipo === "produto" ? "Produto" : "Serviço"}{!o.ativo ? " · Pausada" : ""}</div>
                  <h3 style={{ marginTop: -4 }}>{o.titulo}</h3>
                  {o.condicao_membro && <span className="of-cond">★ {o.condicao_membro}</span>}
                  <p className="of-desc">{o.descricao}</p>
                  {o.preco && <div className="of-preco">{o.preco}</div>}
                  <div className="of-dono"><Avatar d={o.dono} /><div><strong>{o.dono?.nome}</strong><span>{o.dono?.empresa || o.dono?.segmento || "Membro Master"}</span></div></div>
                </div>
              </button>
            ))}
          </div>
        )}

      {aberta && (
        <div className="of-modal" onClick={() => { setAberta(null); setConfirmaApagar(null); }}>
          <div className="of-caixa" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <button className="of-x" onClick={() => setAberta(null)} aria-label="Fechar">×</button>
            <Capa o={aberta} />
            <div className="of-det">
              <div className="of-rotulo">{aberta.tipo === "produto" ? "Produto" : "Serviço"}</div>
              <h2 style={{ marginTop: -8 }}>{aberta.titulo}</h2>
              {aberta.condicao_membro && <span className="of-cond">★ {aberta.condicao_membro}</span>}
              <p>{aberta.descricao}</p>
              {aberta.preco && <div className="of-preco">{aberta.preco}</div>}
              <div className="of-dono" style={{ marginTop: 0 }}><Avatar d={aberta.dono} /><div><strong>{aberta.dono?.nome}</strong><span>{[aberta.dono?.empresa, aberta.dono?.segmento].filter(Boolean).join(" · ") || "Membro Master"}</span></div></div>
              <div className="of-bts">
                {whats(aberta) && <a className="of-wa" href={whats(aberta)!} target="_blank" rel="noopener noreferrer">Falar no WhatsApp</a>}
                {aberta.link && <a style={{ ...ui.botaoSecundario, padding: "12px 20px", fontSize: 15, textDecoration: "none" }} href={aberta.link} target="_blank" rel="noopener noreferrer">Ver mais ↗</a>}
              </div>
              {podeEditar(aberta) && (
                <div className="of-bts" style={{ borderTop: "1px solid var(--p-line)", paddingTop: 14 }}>
                  <button style={ui.botaoSecundario} onClick={() => editar(aberta)}>Editar</button>
                  <button style={ui.botaoSecundario} onClick={() => alternar(aberta)}>{aberta.ativo ? "Pausar" : "Reativar"}</button>
                  {confirmaApagar === aberta.id
                    ? <><button style={ui.botaoPerigo} onClick={() => apagar(aberta.id)}>Confirmar exclusão</button><button style={ui.botaoSecundario} onClick={() => setConfirmaApagar(null)}>Cancelar</button></>
                    : <button style={ui.botaoPerigo} onClick={() => setConfirmaApagar(aberta.id)}>Excluir</button>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {form && (
        <div className="of-modal" onClick={() => !salvando && setForm(null)}>
          <div className="of-caixa" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <button className="of-x" onClick={() => setForm(null)} aria-label="Fechar">×</button>
            <div className="of-form">
              <h2>{form.id ? "Editar oferta" : "Nova oferta"}</h2>
              {admin && !form.id && (
                <div>
                  <label style={ui.label}>Membro dono da oferta</label>
                  <select style={ui.input} value={form.membro_id} onChange={(e) => setForm({ ...form, membro_id: e.target.value })}>
                    <option value="">Escolha…</option>
                    {membrosAdm.map((m) => <option key={m.id} value={m.id}>{m.nome}{m.empresa ? ` · ${m.empresa}` : ""}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label style={ui.label}>Tipo</label>
                <div className="of-seg">
                  {(["servico", "produto"] as const).map((t) => <button key={t} type="button" className={`of-chip${form.tipo === t ? " on" : ""}`} onClick={() => setForm({ ...form, tipo: t })}>{t === "servico" ? "Serviço" : "Produto"}</button>)}
                </div>
              </div>
              <div>
                <label style={ui.label}>Nome da oferta</label>
                <input style={ui.input} maxLength={90} value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Ex.: Consultoria tributária para empresas do Simples" />
              </div>
              <div>
                <label style={ui.label}>Descrição</label>
                <textarea style={{ ...ui.input, minHeight: 120, resize: "vertical" }} maxLength={1200} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} placeholder="O que é, para quem serve e o que a pessoa recebe." />
                <div className="of-conta">{form.descricao.length}/1200</div>
              </div>
              <div>
                <label style={ui.label}>Condição especial para membros <span style={{ fontWeight: 400, color: "var(--p-muted)" }}>(opcional)</span></label>
                <input style={ui.input} maxLength={200} value={form.condicao_membro} onChange={(e) => setForm({ ...form, condicao_membro: e.target.value })} placeholder="Ex.: 15% de desconto ou diagnóstico gratuito" />
              </div>
              <div className="of-linha">
                <div>
                  <label style={ui.label}>Preço <span style={{ fontWeight: 400, color: "var(--p-muted)" }}>(opcional)</span></label>
                  <input style={ui.input} maxLength={60} value={form.preco} onChange={(e) => setForm({ ...form, preco: e.target.value })} placeholder="Ex.: a partir de R$ 490" />
                </div>
                <div>
                  <label style={ui.label}>Link <span style={{ fontWeight: 400, color: "var(--p-muted)" }}>(opcional)</span></label>
                  <input style={ui.input} maxLength={300} value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} placeholder="site, catálogo ou Instagram" />
                </div>
              </div>
              <div>
                <label style={ui.label}>Imagem <span style={{ fontWeight: 400, color: "var(--p-muted)" }}>(opcional)</span></label>
                <div className="of-img">
                  <div className="of-prev">{form.imagem_url ? <img src={form.imagem_url} alt="" /> : null}</div>
                  <label style={{ ...ui.botaoSecundario, display: "inline-block" }}>
                    {enviandoImg ? "Enviando…" : form.imagem_url ? "Trocar imagem" : "Enviar imagem"}
                    <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={enviarImagem} disabled={enviandoImg} />
                  </label>
                  {form.imagem_url && <button type="button" style={ui.botaoSecundario} onClick={() => setForm({ ...form, imagem_url: null })}>Remover</button>}
                </div>
              </div>
              {msgForm && <div style={ui.erro}>{msgForm}</div>}
              <div className="of-bts" style={{ justifyContent: "flex-end" }}>
                <button style={ui.botaoSecundario} onClick={() => setForm(null)} disabled={salvando}>Cancelar</button>
                <button style={ui.botao} onClick={salvar} disabled={salvando || enviandoImg}>{salvando ? "Salvando…" : form.id ? "Salvar" : "Publicar oferta"}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

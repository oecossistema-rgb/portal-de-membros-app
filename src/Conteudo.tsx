// Aba "Conteúdo": vídeos do canal do YouTube do Ecossistema e fotos, numa grade visual.
// ConteudoMembro = o que o membro vê. AdminConteudo = gestão (canal do YouTube, itens manuais, destaque, ocultar).
import { confirmar } from "./confirmar";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { Abas, Etiqueta, MaisAcoes } from "./Cabecalho";
import { useLembrar } from "./lembrar";

export type Conteudo = {
  id: string; tipo: "video" | "foto"; titulo: string; descricao: string | null; categoria: string | null;
  url: string; capa_url: string | null; youtube_id: string | null; publicado_em: string; destaque: boolean; ativo: boolean; origem: string; exclusivo?: boolean;
};

const ytId = (url: string) => /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(url)?.[1] || null;
const capaDe = (c: Conteudo) => c.capa_url || (c.youtube_id || ytId(c.url) ? `https://i.ytimg.com/vi/${c.youtube_id || ytId(c.url)}/hqdefault.jpg` : c.url);
const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).replace(".", "");

const CSS = `
.ct{ text-align:left; display:flex; flex-direction:column; gap:26px; min-width:0 }
.ct-topo{ display:flex; gap:12px; align-items:center; flex-wrap:wrap }
.ct-busca{ flex:1 1 260px; display:flex; align-items:center; gap:10px; background:var(--p-card); border:1px solid var(--p-line2); border-radius:10px; padding:0 14px; height:46px }
.ct-busca input{ flex:1; border:0; outline:0; background:transparent; font:inherit; font-size:15px; color:var(--p-text) }
.ct-hero{ position:relative; border-radius:10px; overflow:hidden; aspect-ratio:21/8; background:var(--bg-sidebar); box-shadow:var(--p-shadow) }
.ct-hero img{ position:absolute; inset:0; width:100%; height:100%; object-fit:cover }
.ct-hero::after{ content:""; position:absolute; inset:0; background:linear-gradient(90deg,color-mix(in srgb, var(--media-bg) 92%, transparent) 0%,color-mix(in srgb, var(--media-bg) 60%, transparent) 42%,transparent 75%) }
.ct-hero-txt{ position:absolute; z-index:1; left:36px; bottom:32px; right:42%; color:var(--on-media) }
.ct-hero-txt small{ font-size:12px; font-weight:700; letter-spacing:.14em; text-transform:uppercase; color:var(--accent-text) }
.ct-hero-txt h2{ color:var(--on-media); margin:10px 0 18px; font-size:30px; line-height:1.15; font-weight:750; letter-spacing:-.02em; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden }
.ct-hero-bts{ display:flex; gap:10px; flex-wrap:wrap }
.ct-bt{ display:inline-flex; align-items:center; gap:9px; border:0; border-radius:6px; padding:12px 22px; font:inherit; font-size:15px; font-weight:700; cursor:pointer }
.ct-bt.prim{ background:var(--on-media); color:var(--bg-sidebar) }
.ct-bt.sec{ background:color-mix(in srgb, var(--on-media) 18%, transparent); color:var(--on-media); backdrop-filter:blur(8px) }
.ct-fila h3{ margin:0 0 12px; font-size:19px; font-weight:700; letter-spacing:-.02em; color:var(--p-text); display:flex; align-items:baseline; gap:10px }
.ct-fila h3 span{ font-size:13px; font-weight:500; color:var(--p-muted) }
.ct-trilho-wrap{ position:relative }
.ct-trilho{ display:grid; grid-auto-flow:column; grid-auto-columns:calc((100% - 48px) / 4); gap:16px; overflow-x:auto; scroll-snap-type:x mandatory; scrollbar-width:none; padding:2px 2px 6px }
.ct-trilho::-webkit-scrollbar{ display:none }
.ct-seta{ position:absolute; top:calc(50% - 40px); width:40px; height:40px; border-radius:50%; border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); box-shadow:var(--p-shadow); cursor:pointer; font-size:20px; z-index:2; display:flex; align-items:center; justify-content:center }
.ct-seta.esq{ left:-14px } .ct-seta.dir{ right:-14px }
.ct-card{ scroll-snap-align:start; border:0; padding:0; background:none; text-align:left; cursor:pointer; color:var(--p-text); font:inherit; min-width:0 }
.ct-capa{ position:relative; aspect-ratio:16/9; border-radius:10px; overflow:hidden; background:var(--p-hover) }
.ct-capa img{ width:100%; height:100%; object-fit:cover; display:block; transition:transform .4s ease }
.ct-card:hover .ct-capa img{ transform:scale(1.05) }
.ct-mini{ position:absolute; left:10px; bottom:12px; width:32px; height:32px; border-radius:50%; background:color-mix(in srgb, var(--media-bg) 55%, transparent); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center }
.ct-selo{ position:absolute; top:10px; left:10px; background:var(--p-accent); color:var(--p-on-accent); font-size:10.5px; font-weight:800; letter-spacing:.06em; text-transform:uppercase; border-radius:6px; padding:3px 9px }
.ct-visto{ position:absolute; top:10px; right:10px; background:color-mix(in srgb, var(--media-bg) 60%, transparent); color:var(--on-media); font-size:11px; font-weight:700; border-radius:6px; padding:3px 9px }
.ct-prog{ position:absolute; left:0; right:0; bottom:0; height:4px; background:color-mix(in srgb, var(--on-media) 25%, transparent) }
.ct-prog i{ display:block; height:100%; background:var(--p-accent) }
.ct-card h4{ margin:9px 2px 2px; font-size:14.5px; font-weight:650; line-height:1.3; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden }
.ct-card small{ margin:0 2px; font-size:12px; color:var(--p-muted) }
.ct-grade{ display:grid; grid-template-columns:repeat(4,1fr); gap:16px }
.ct-vazio{ background:var(--p-card); border:1px dashed var(--p-line2); border-radius:10px; padding:48px 24px; text-align:center; color:var(--p-muted) }
.ct-modal{ position:fixed; inset:0; z-index:10003; background:color-mix(in srgb, var(--media-bg) 92%, transparent); display:flex; align-items:center; justify-content:center; padding:20px; overflow-y:auto }
.ct-player{ width:min(1100px,96vw) }
.ct-player-tela{ aspect-ratio:16/9; background:var(--media-bg); border-radius:10px; overflow:hidden }
.ct-player-tela > div, .ct-player-tela iframe, .ct-player-tela video{ width:100%; height:100%; border:0; display:block }
.ct-player-info{ display:flex; gap:14px; align-items:flex-start; justify-content:space-between; color:var(--on-media); margin-top:14px }
.ct-player-info h3{ margin:0; font-size:18px; font-weight:700; line-height:1.3; color:var(--on-media) }
.ct-player-info small{ color:color-mix(in srgb, var(--on-media) 65%, transparent); font-size:13px }
.ct-modal-x{ position:fixed; top:16px; right:16px; border:0; width:44px; height:44px; border-radius:50%; background:color-mix(in srgb, var(--on-media) 14%, transparent); color:var(--on-media); font-size:24px; cursor:pointer; z-index:2 }
.ct-cheia{ position:fixed; inset:0; z-index:10003; background:var(--media-bg); display:flex; align-items:center; justify-content:center }
.ct-cheia-video{ width:100%; height:100%; border:0; display:block; background:var(--media-bg) }
.ct-cheia-video > div, .ct-cheia-video iframe{ width:100%; height:100%; border:0; display:block }
.ct-cheia-topo{ position:absolute; top:0; left:0; right:0; display:flex; align-items:center; gap:10px; padding:12px 14px; background:linear-gradient(180deg,color-mix(in srgb, var(--media-bg) 70%, transparent),transparent); pointer-events:none }
.ct-cheia-topo > *{ pointer-events:auto }
.ct-cheia-tit{ flex:1; min-width:0; color:var(--on-media); font-size:14.5px; font-weight:650; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.ct-cheia-bt{ border:0; border-radius:6px; background:color-mix(in srgb, var(--on-media) 18%, transparent); color:var(--on-media); padding:8px 14px; font:inherit; font-size:13px; font-weight:700; cursor:pointer; backdrop-filter:blur(8px); white-space:nowrap }
.ct-cheia-x{ border:0; width:40px; height:40px; border-radius:50%; background:color-mix(in srgb, var(--on-media) 18%, transparent); color:var(--on-media); font-size:22px; cursor:pointer; flex-shrink:0 }
.ct-modal img.ct-foto{ max-width:96vw; max-height:88vh; object-fit:contain; border-radius:6px }
@media (max-width:1100px){ .ct-trilho{ grid-auto-columns:calc((100% - 32px) / 3) } .ct-grade{ grid-template-columns:repeat(3,1fr) } }
@media (max-width:640px){
  .ct{ gap:22px }
  .ct-trilho{ grid-auto-columns:72%; gap:12px } .ct-seta{ display:none } .ct-grade{ grid-template-columns:1fr 1fr; gap:12px }
  .ct-hero{ aspect-ratio:4/5 } .ct-hero::after{ background:linear-gradient(0deg,color-mix(in srgb, var(--media-bg) 95%, transparent) 0%,color-mix(in srgb, var(--media-bg) 55%, transparent) 45%,color-mix(in srgb, var(--media-bg) 10%, transparent) 75%) }
  .ct-hero-txt{ left:20px; right:20px; bottom:22px } .ct-hero-txt h2{ font-size:23px }
  .ct-player-info{ flex-direction:column }
}
`;

const Play = ({ t = 16, cor = "var(--on-media)" }: { t?: number; cor?: string }) => <svg width={t} height={t} viewBox="0 0 24 24" fill={cor} aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>;
type Progresso = { conteudo_id: string; segundos: number; duracao: number | null; concluido: boolean; atualizado_em: string };

// Carrega a API de vídeo do YouTube uma vez (para lembrar onde o membro parou).
type YTPlayer = { getCurrentTime: () => number; getDuration: () => number; destroy: () => void };
let ytPronto: Promise<void> | null = null;
function carregarYT(): Promise<void> {
  const w = window as unknown as { YT?: { Player: unknown }; onYouTubeIframeAPIReady?: () => void };
  if (w.YT?.Player) return Promise.resolve();
  if (!ytPronto) ytPronto = new Promise((ok) => {
    w.onYouTubeIframeAPIReady = () => ok();
    const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(s);
  });
  return ytPronto;
}

function Cartao({ c, p, onAbrir }: { c: Conteudo; p?: Progresso; onAbrir: () => void }) {
  const pct = p?.duracao ? Math.min(100, Math.round((p.segundos / p.duracao) * 100)) : 0;
  return (
    <button className="ct-card" onClick={onAbrir} title={c.titulo}>
      <div className="ct-capa">
        <img src={capaDe(c)} alt="" loading="lazy" />
        {c.tipo === "video" && <span className="ct-mini"><Play t={13} /></span>}
        {!p?.concluido && pct > 0 && <span className="ct-prog"><i style={{ width: `${pct}%` }} /></span>}
      </div>
      <h4>{c.titulo}</h4>
      <small>{[c.exclusivo ? "Exclusivo" : "", p?.concluido ? "✓ Assistido" : "", dataBR(c.publicado_em), c.categoria || ""].filter(Boolean).join(" · ")}</small>
    </button>
  );
}

function Fila({ titulo, itens, prog, onAbrir, extra }: { titulo: string; itens: Conteudo[]; prog: Record<string, Progresso>; onAbrir: (c: Conteudo) => void; extra?: string }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  if (!itens.length) return null;
  const rolar = (d: number) => el?.scrollBy({ left: d * el.clientWidth * 0.9, behavior: "smooth" });
  return (
    <section className="ct-fila">
      <h3>{titulo}{extra && <span>{extra}</span>}</h3>
      <div className="ct-trilho-wrap">
        {itens.length > 4 && <button className="ct-seta esq" onClick={() => rolar(-1)} aria-label="Anteriores">‹</button>}
        <div className="ct-trilho" ref={setEl}>
          {itens.map((c) => <Cartao key={c.id} c={c} p={prog[c.id]} onAbrir={() => onAbrir(c)} />)}
        </div>
        {itens.length > 4 && <button className="ct-seta dir" onClick={() => rolar(1)} aria-label="Próximos">›</button>}
      </div>
    </section>
  );
}

function Player({ c, prog, naLista, onLista, onSalvar, onFechar }: {
  c: Conteudo; prog?: Progresso; naLista: boolean; onLista: () => void; onSalvar: (seg: number, dur: number, fim: boolean) => void; onFechar: () => void;
}) {
  const yid = c.tipo === "video" ? c.youtube_id || ytId(c.url) : null;
  const alvo = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLDivElement>(null);
  // Igual ao vídeo do evento realizado: abre em tela cheia e, no celular, acompanha o giro para a horizontal.
  useEffect(() => {
    if (c.tipo !== "video") return;
    const el = tela.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    try { if (el?.requestFullscreen) el.requestFullscreen().catch(() => {}); else el?.webkitRequestFullscreen?.(); } catch { /* sem suporte */ }
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    try { o?.lock?.("landscape").catch(() => {}); } catch { /* sem suporte */ }
    let entrou = false;
    const mudou = () => { if (document.fullscreenElement) entrou = true; else if (entrou) onFechar(); };
    document.addEventListener("fullscreenchange", mudou);
    return () => {
      document.removeEventListener("fullscreenchange", mudou);
      try { o?.unlock?.(); } catch { /* */ }
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const inicio = prog && !prog.concluido ? Math.max(0, Math.floor(prog.segundos) - 3) : 0;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onFechar]);
  useEffect(() => {
    if (!yid || !alvo.current) return;
    let player: YTPlayer | null = null; let t = 0; let vivo = true;
    carregarYT().then(() => {
      if (!vivo || !alvo.current) return;
      const YT = (window as unknown as { YT: { Player: new (el: HTMLElement, o: unknown) => YTPlayer; PlayerState: { ENDED: number } } }).YT;
      player = new YT.Player(alvo.current, {
        videoId: yid, playerVars: { autoplay: 1, rel: 0, playsinline: 1, start: inicio, modestbranding: 1 },
        events: { onStateChange: (ev: { data: number }) => { if (ev.data === YT.PlayerState.ENDED && player) onSalvar(player.getDuration(), player.getDuration(), true); } },
      });
      t = window.setInterval(() => {
        try { const s = player!.getCurrentTime(), d = player!.getDuration(); if (d > 0 && s > 5) onSalvar(s, d, s / d > 0.95); } catch { /* ainda carregando */ }
      }, 10000);
    });
    return () => {
      vivo = false; window.clearInterval(t);
      try { if (player) { const s = player.getCurrentTime(), d = player.getDuration(); if (d > 0 && s > 5) onSalvar(s, d, s / d > 0.95); player.destroy(); } } catch { /* */ }
    };
  }, [yid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (c.tipo === "foto") return (
    <div className="ct-modal" onClick={onFechar} role="dialog" aria-label={c.titulo}>
      <button className="ct-modal-x" onClick={onFechar} aria-label="Fechar">×</button>
      <img className="ct-foto" src={c.url} alt={c.titulo} onClick={(e) => e.stopPropagation()} />
    </div>
  );
  return (
    <div className="ct-cheia" ref={tela} role="dialog" aria-label={c.titulo}>
      {yid ? <div className="ct-cheia-video"><div ref={alvo} /></div> : <video className="ct-cheia-video" src={c.url} controls autoPlay playsInline
        onLoadedMetadata={(e) => { if (inicio) e.currentTarget.currentTime = inicio; }}
        onPause={(e) => onSalvar(e.currentTarget.currentTime, e.currentTarget.duration, e.currentTarget.ended)}
        onEnded={(e) => onSalvar(e.currentTarget.duration, e.currentTarget.duration, true)} />}
      <div className="ct-cheia-topo">
        <div className="ct-cheia-tit">{c.titulo}</div>
        <button className="ct-cheia-bt" onClick={onLista}>{naLista ? "✓ Na lista" : "+ Minha lista"}</button>
        <button className="ct-cheia-x" onClick={onFechar} aria-label="Fechar">×</button>
      </div>
    </div>
  );
}

const TEXTOS_PADRAO = { titulo: "Aprenda, reveja e se inspire.", subtitulo: "Episódios do Ecossistema Podcast, conteúdos exclusivos para membros e os melhores momentos da comunidade." };

export function ConteudoMembro() {
  const [itens, setItens] = useState<Conteudo[]>([]);
  const [prog, setProg] = useState<Record<string, Progresso>>({});
  const [lista, setLista] = useState<Set<string>>(new Set());
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<Conteudo | null>(null);
  const [textos, setTextos] = useState<{ titulo?: string; subtitulo?: string }>({});
  useEffect(() => { supabase.rpc("textos_conteudo").then(({ data }) => { if (data && typeof data === "object") setTextos(data as typeof textos); }, () => {}); }, []);
  useEffect(() => {
    Promise.all([
      supabase.from("conteudos").select("*").eq("ativo", true).order("publicado_em", { ascending: false }),
      supabase.from("conteudo_progresso").select("conteudo_id,segundos,duracao,concluido,atualizado_em"),
      supabase.from("conteudo_favoritos").select("conteudo_id"),
    ]).then(([c, p, f]) => {
      setItens((c.data as Conteudo[]) || []);
      const m: Record<string, Progresso> = {}; ((p.data as Progresso[]) || []).forEach((x) => { m[x.conteudo_id] = x; }); setProg(m);
      setLista(new Set(((f.data as { conteudo_id: string }[]) || []).map((x) => x.conteudo_id)));
      setCarregando(false);
    });
  }, []);

  const salvar = (c: Conteudo) => (seg: number, dur: number, fim: boolean) => {
    const linha = { conteudo_id: c.id, segundos: Math.floor(seg), duracao: Math.floor(dur) || null, concluido: fim, atualizado_em: new Date().toISOString() };
    setProg((p) => ({ ...p, [c.id]: { ...linha, concluido: fim || !!p[c.id]?.concluido } }));
    supabase.from("conteudo_progresso").upsert({ ...linha, concluido: fim || !!prog[c.id]?.concluido }).then(() => {});
  };
  const alternarLista = async (c: Conteudo) => {
    const tem = lista.has(c.id);
    const n = new Set(lista); if (tem) n.delete(c.id); else n.add(c.id); setLista(n);
    if (tem) await supabase.from("conteudo_favoritos").delete().eq("conteudo_id", c.id);
    else await supabase.from("conteudo_favoritos").insert({ conteudo_id: c.id });
  };

  const videos = itens.filter((i) => i.tipo === "video");
  const fotos = itens.filter((i) => i.tipo === "foto");
  const termo = busca.trim().toLowerCase();
  const achados = termo ? itens.filter((i) => `${i.titulo} ${i.categoria || ""} ${i.descricao || ""}`.toLowerCase().includes(termo)) : [];
  const continuar = videos.filter((v) => prog[v.id] && !prog[v.id].concluido && prog[v.id].segundos > 10)
    .sort((a, b) => prog[b.id].atualizado_em.localeCompare(prog[a.id].atualizado_em));
  const exclusivos = videos.filter((v) => v.exclusivo);
  const minhaLista = itens.filter((i) => lista.has(i.id));
  const categorias = useMemo(() => {
    const m = new Map<string, Conteudo[]>();
    videos.forEach((v) => { const k = v.categoria || "Mais vídeos"; if (!m.has(k)) m.set(k, []); m.get(k)!.push(v); });
    return [...m].sort((a, b) => (a[0] === "Mais vídeos" ? 1 : b[0] === "Mais vídeos" ? -1 : b[1].length - a[1].length));
  }, [itens]); // eslint-disable-line react-hooks/exhaustive-deps
  const destaque = videos.find((v) => v.destaque) || exclusivos[0] || videos[0];
  const pDest = destaque ? prog[destaque.id] : undefined;

  return (
    <div className="ct">
      <style>{CSS}</style>
      <section style={ui.hero}>
        <div style={ui.heroInner}>
          <div style={ui.heroEyebrow}>Portal › Conteúdo</div>
          <h1 style={ui.heroTitle}>{textos.titulo || TEXTOS_PADRAO.titulo}</h1>
          <p style={ui.heroSub}>{textos.subtitulo || TEXTOS_PADRAO.subtitulo}</p>
        </div>
      </section>
      {carregando ? <div className="ct-vazio">Carregando...</div> : !itens.length ? (
        <div className="ct-vazio">
          
          <div style={{ fontWeight: 700, fontSize: 17, color: "var(--p-text)" }}>Conteúdos chegando em breve</div>
        </div>
      ) : (
        <>
          <div className="ct-topo">
            <label className="ct-busca">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: "var(--p-muted)" }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input placeholder="Buscar por tema, convidado ou episódio" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </label>
          </div>
          {termo ? (
            achados.length ? (
              <section className="ct-fila">
                <h3>Resultados<span>{achados.length}</span></h3>
                <div className="ct-grade">{achados.map((c) => <Cartao key={c.id} c={c} p={prog[c.id]} onAbrir={() => setAberto(c)} />)}</div>
              </section>
            ) : <div className="ct-vazio">Nada encontrado para "{busca}".</div>
          ) : (
            <>
              {destaque && (
                <section className="ct-hero">
                  <img src={capaDe(destaque).replace("hqdefault", "maxresdefault")} onError={(e) => { (e.target as HTMLImageElement).src = capaDe(destaque); }} alt="" />
                  <div className="ct-hero-txt">
                    <small>{destaque.exclusivo ? "Exclusivo para membros" : destaque.destaque ? "Em destaque" : "Mais recente"}{destaque.categoria ? ` · ${destaque.categoria}` : ""}</small>
                    <h2>{destaque.titulo}</h2>
                    <div className="ct-hero-bts">
                      <button className="ct-bt prim" onClick={() => setAberto(destaque)}><Play cor="var(--bg-sidebar)" />{pDest && !pDest.concluido && pDest.segundos > 10 ? "Continuar" : "Assistir"}</button>
                      <button className="ct-bt sec" onClick={() => alternarLista(destaque)}>{lista.has(destaque.id) ? "✓ Na minha lista" : "+ Minha lista"}</button>
                    </div>
                  </div>
                </section>
              )}
              <Fila titulo="Continuar assistindo" itens={continuar} prog={prog} onAbrir={setAberto} />
              <Fila titulo="Exclusivo para membros" itens={exclusivos} prog={prog} onAbrir={setAberto} />
              <Fila titulo="Novos" itens={videos.slice(0, 12)} prog={prog} onAbrir={setAberto} />
              <Fila titulo="Minha lista" itens={minhaLista} prog={prog} onAbrir={setAberto} />
              {categorias.map(([cat, vs]) => <Fila key={cat} titulo={cat} itens={vs} prog={prog} onAbrir={setAberto} extra={`${vs.length} ${vs.length === 1 ? "vídeo" : "vídeos"}`} />)}
              <Fila titulo="Fotos" itens={fotos} prog={prog} onAbrir={setAberto} />
            </>
          )}
        </>
      )}
      {aberto && <Player c={aberto} prog={prog[aberto.id]} naLista={lista.has(aberto.id)} onLista={() => alternarLista(aberto)} onSalvar={salvar(aberto)} onFechar={() => setAberto(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ADMINISTRAÇÃO > CONTEÚDO                                            */
/* ------------------------------------------------------------------ */

const VAZIO = { tipo: "video" as "video" | "foto", titulo: "", url: "", categoria: "", destaque: false, exclusivo: true };

export function AdminConteudo() {
  const [itens, setItens] = useState<Conteudo[]>([]);
  const [canal, setCanal] = useState("");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [novo, setNovo] = useState(VAZIO);
  const [ocupado, setOcupado] = useState("");
  // Edição melhorada (02/12/2026): abas, frase da página editável, edição de cada item (título, categoria, capa) e ações no ⋯.
  const [parte, setParte] = useLembrar<"itens" | "adicionar" | "pagina" | "youtube">("conteudo-parte", "itens");
  const [textos, setTextos] = useState(TEXTOS_PADRAO);
  const [editando, setEditando] = useState<Conteudo | null>(null);
  const [buscaAdm, setBuscaAdm] = useState("");
  async function carregar() {
    const [{ data: c }, { data: cfg }] = await Promise.all([
      supabase.from("conteudos").select("*").order("publicado_em", { ascending: false }),
      supabase.from("portal_config").select("valor").eq("chave", "youtube_playlists").maybeSingle(),
    ]);
    setItens((c as Conteudo[]) || []);
    if (cfg?.valor) setCanal(cfg.valor);
    const { data: t } = await supabase.from("portal_config").select("valor").eq("chave", "conteudo_textos").maybeSingle();
    if (t?.valor) { try { setTextos({ ...TEXTOS_PADRAO, ...JSON.parse(t.valor) }); } catch { /* */ } }
  }
  useEffect(() => { carregar(); }, []);

  async function sincronizar(completo = false) {
    setOcupado(completo ? "completo" : "sync"); setMsg(null);
    const { data, error } = await supabase.functions.invoke("youtube-sincronizar", { body: completo ? { completo: true } : {} });
    setOcupado("");
    if (error || data?.erro) { setMsg({ tipo: "erro", texto: data?.erro ? `Não foi possível: ${data.erro}.` : "Não foi possível sincronizar agora." }); return; }
    if (data?.aviso) { setMsg({ tipo: "erro", texto: "Cole o link de pelo menos uma playlist \"Portal\" primeiro." }); return; }
    const nomes = (data.playlists || []).map((p: { nome: string; videos: number }) => `${p.nome || "(playlist sem acesso)"}: ${p.videos}`).join(" · ");
    setMsg({ tipo: "ok", texto: `Playlists conferidas (${nomes}). Novos: ${data.novos} · Voltaram: ${data.voltaram} · Saíram do portal: ${data.sairam}.` });
    carregar();
  }

  async function salvarCanal() {
    setOcupado("canal");
    const { error } = await supabase.from("portal_config").upsert({ chave: "youtube_playlists", valor: canal.trim(), atualizado_em: new Date().toISOString() });
    setOcupado("");
    if (error) { setMsg({ tipo: "erro", texto: "Não foi possível salvar as playlists." }); return; }
    await sincronizar();
  }

  async function enviarFoto(arq: File) {
    setOcupado("foto");
    const caminho = `conteudo/${Date.now()}-${arq.name.replace(/[^\w.-]/g, "_")}`;
    const { error } = await supabase.storage.from("portal-midia").upload(caminho, arq, { contentType: arq.type, cacheControl: "31536000" });
    setOcupado("");
    if (error) { setMsg({ tipo: "erro", texto: "Não foi possível enviar a imagem (até 50 MB, JPG/PNG/WebP)." }); return; }
    setNovo({ ...novo, tipo: "foto", url: supabase.storage.from("portal-midia").getPublicUrl(caminho).data.publicUrl });
  }

  async function adicionar() {
    if (!novo.titulo.trim() || !novo.url.trim()) { setMsg({ tipo: "erro", texto: "Preencha o título e o link (ou envie a foto)." }); return; }
    const yid = novo.tipo === "video" ? ytId(novo.url) : null;
    const { error } = await supabase.from("conteudos").insert({
      tipo: novo.tipo, titulo: novo.titulo.trim(), url: novo.url.trim(), categoria: novo.categoria.trim() || null, destaque: novo.destaque, exclusivo: novo.exclusivo,
      youtube_id: yid, capa_url: yid ? `https://i.ytimg.com/vi/${yid}/hqdefault.jpg` : null,
    });
    if (error) { setMsg({ tipo: "erro", texto: error.code === "23505" ? "Esse vídeo já está no Conteúdo." : "Não foi possível adicionar." }); return; }
    setNovo(VAZIO); setMsg({ tipo: "ok", texto: "Adicionado ao Conteúdo." }); carregar();
  }

  async function alterar(c: Conteudo, campos: Partial<Conteudo>) {
    if (campos.destaque) await supabase.from("conteudos").update({ destaque: false }).neq("id", c.id).eq("destaque", true);
    await supabase.from("conteudos").update(campos).eq("id", c.id); carregar();
  }
  async function salvarTextos() {
    if (!textos.titulo.trim()) { setMsg({ tipo: "erro", texto: "Escreva a frase principal." }); return; }
    setOcupado("textos");
    const { error } = await supabase.from("portal_config").upsert({ chave: "conteudo_textos", valor: JSON.stringify({ titulo: textos.titulo.trim().slice(0, 90), subtitulo: textos.subtitulo.trim().slice(0, 240) }), atualizado_em: new Date().toISOString() });
    setOcupado("");
    setMsg(error ? { tipo: "erro", texto: "Não foi possível salvar a frase." } : { tipo: "ok", texto: "Frase da página salva. Os membros já veem a nova." });
  }
  async function salvarItem() {
    if (!editando) return;
    if (!editando.titulo.trim()) { setMsg({ tipo: "erro", texto: "O título não pode ficar vazio." }); return; }
    setOcupado("item");
    const { error } = await supabase.from("conteudos").update({ titulo: editando.titulo.trim(), descricao: editando.descricao?.trim() || null, categoria: editando.categoria?.trim() || null, capa_url: editando.capa_url || null }).eq("id", editando.id);
    setOcupado("");
    if (error) { setMsg({ tipo: "erro", texto: "Não foi possível salvar." }); return; }
    setEditando(null); setMsg({ tipo: "ok", texto: "Conteúdo atualizado." }); carregar();
  }
  async function trocarCapa(arq: File) {
    if (!editando) return;
    setOcupado("capa");
    const caminho = `conteudo/capas/${Date.now()}-${arq.name.replace(/[^\w.-]/g, "_")}`;
    const { error } = await supabase.storage.from("portal-midia").upload(caminho, arq, { contentType: arq.type, cacheControl: "31536000" });
    setOcupado("");
    if (error) { setMsg({ tipo: "erro", texto: "Não foi possível enviar a capa (JPG, PNG ou WebP)." }); return; }
    setEditando({ ...editando, capa_url: supabase.storage.from("portal-midia").getPublicUrl(caminho).data.publicUrl });
  }
  async function excluir(c: Conteudo) {
    if (!(await confirmar(`Excluir "${c.titulo}" do Conteúdo?${c.origem === "youtube" ? "\n\nNo YouTube ele continua; aqui some. Para só esconder, use Ocultar." : ""}`, { ok: "Excluir", perigo: true }))) return;
    await supabase.from("conteudos").delete().eq("id", c.id); carregar();
  }

  return (
    <main style={ui.largo}>
      <Abas itens={[["itens", "Conteúdos", itens.length], ["adicionar", "Adicionar"], ["pagina", "Frase da página"], ["youtube", "Playlists do YouTube"]] as const} ativa={parte} onTrocar={(p) => { setParte(p); setMsg(null); }} />
      {msg && <div style={msg.tipo === "ok" ? ui.ok : ui.erro}>{msg.texto}</div>}
      {parte === "pagina" && (
        <div style={{ ...ui.cartao, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>Frase que abre a página Conteúdo</div>
          <div style={{ fontSize: 13.5, color: "var(--p-muted)" }}>É a primeira coisa que o membro lê ao entrar em Conteúdo. Uma frase curta que resume tudo.</div>
          <label style={ui.label}>Frase principal (até 90 letras)</label>
          <input style={{ ...ui.input, fontSize: 18, fontWeight: 700 }} maxLength={90} value={textos.titulo} onChange={(e) => setTextos({ ...textos, titulo: e.target.value })} />
          <label style={ui.label}>Linha de apoio (até 240 letras)</label>
          <textarea style={{ ...ui.input, minHeight: 70, resize: "vertical" }} maxLength={240} value={textos.subtitulo} onChange={(e) => setTextos({ ...textos, subtitulo: e.target.value })} />
          <div style={{ border: "1px dashed var(--p-line2)", borderRadius: 10, padding: "14px 16px" }}>
            <div style={{ fontSize: 12, color: "var(--p-muted)", marginBottom: 6 }}>Como o membro vê</div>
            <div style={{ ...ui.heroTitle, margin: "0 0 6px" }}>{textos.titulo || "…"}</div>
            <div style={{ ...ui.heroSub, fontSize: 15 }}>{textos.subtitulo}</div>
          </div>
          <div><button className="cta-btn" style={ui.botao} onClick={salvarTextos} disabled={ocupado === "textos"}>{ocupado === "textos" ? "Salvando..." : "Salvar frase"}</button></div>
        </div>
      )}
      {parte === "youtube" && <div style={{ ...ui.cartao, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>Playlists do portal (YouTube)</div>
        <div style={{ fontSize: 13.5, color: "var(--p-muted)", lineHeight: 1.5 }}>
          Só entra no portal o que estiver nestas playlists. Crie no YouTube Studio playlists com o nome <strong>"Portal · Categoria"</strong>
          (ex.: Portal · Imersões) e cole o link de cada uma abaixo, uma por linha. Vídeo <strong>não listado</strong> entra como
          "Exclusivo para membros". Tirou da playlist, sai do portal. O portal confere a cada hora.
        </div>
        <textarea style={{ ...ui.input, minHeight: 84, fontFamily: "inherit" }} placeholder={"https://www.youtube.com/playlist?list=...\nhttps://www.youtube.com/playlist?list=..."} value={canal} onChange={(e) => setCanal(e.target.value)} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="cta-btn" style={ui.botao} onClick={salvarCanal} disabled={!canal.trim() || !!ocupado}>{ocupado === "canal" ? "Salvando..." : "Salvar playlists"}</button>
          <button style={ui.botaoSecundario} onClick={() => sincronizar()} disabled={!!ocupado}>{ocupado === "sync" ? "Sincronizando..." : "Sincronizar agora"}</button>
        </div>
      </div>}
      {parte === "adicionar" && <div style={{ ...ui.cartao, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>Adicionar conteúdo exclusivo ou manual</div>
        <div style={{ fontSize: 13.5, color: "var(--p-muted)" }}>Para exclusivos: suba o vídeo no YouTube como <strong>não listado</strong> e cole o link aqui.</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <select style={{ ...ui.input, flex: "0 0 140px" }} value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value as "video" | "foto", url: "" })}>
            <option value="video">Vídeo</option><option value="foto">Foto</option>
          </select>
          <input style={{ ...ui.input, flex: "1 1 240px" }} placeholder="Título" value={novo.titulo} onChange={(e) => setNovo({ ...novo, titulo: e.target.value })} />
          <input style={{ ...ui.input, flex: "0 1 200px" }} placeholder="Categoria (opcional)" value={novo.categoria} onChange={(e) => setNovo({ ...novo, categoria: e.target.value })} />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input style={{ ...ui.input, flex: "1 1 320px" }} placeholder={novo.tipo === "video" ? "Link do vídeo no YouTube" : "Link da imagem ou envie o arquivo"} value={novo.url} onChange={(e) => setNovo({ ...novo, url: e.target.value })} />
          {novo.tipo === "foto" && (
            <label style={{ ...ui.botaoSecundario, display: "inline-flex", alignItems: "center" }}>
              {ocupado === "foto" ? "Enviando..." : "Enviar foto"}
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) enviarFoto(f); e.target.value = ""; }} />
            </label>
          )}
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
            <input type="checkbox" checked={novo.destaque} onChange={(e) => setNovo({ ...novo, destaque: e.target.checked })} style={{ width: 18, height: 18, accentColor: "var(--p-accent)" }} />Destaque
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
            <input type="checkbox" checked={novo.exclusivo} onChange={(e) => setNovo({ ...novo, exclusivo: e.target.checked })} style={{ width: 18, height: 18, accentColor: "var(--p-accent)" }} />Exclusivo para membros
          </label>
          <button className="cta-btn" style={ui.botao} onClick={adicionar}>Adicionar</button>
        </div>
      </div>}
      {parte === "itens" && <>
      <input style={{ ...ui.input, marginBottom: 12 }} placeholder="Buscar pelo título ou categoria" value={buscaAdm} onChange={(e) => setBuscaAdm(e.target.value)} />
      <div className="dl" style={{ ["--dl-cols" as string]: "88px minmax(0,1fr) 150px 120px" }}>
      <div className="dl-cab"><span /><span>Conteúdo</span><span>Situação</span><span /></div>
      {!itens.length && <div className="dl-vazio">Nenhum conteúdo ainda. Use "Adicionar" para publicar o primeiro.</div>}
      {itens.filter((c) => !buscaAdm.trim() || `${c.titulo} ${c.categoria || ""}`.toLowerCase().includes(buscaAdm.trim().toLowerCase())).map((c) => (
        <div key={c.id} className="dl-l">
          <img className="dl-sec" src={capaDe(c)} alt="" style={{ width: 88, height: 50, objectFit: "cover", borderRadius: "var(--radius-sm)", background: "var(--surface-raised)" }} />
          <div className="dl-c1">
            <div className="dl-nome">{c.titulo}</div>
            <div className="dl-meta">
              {c.tipo === "video" ? "Vídeo" : "Foto"} · {dataBR(c.publicado_em)}{c.categoria ? ` · ${c.categoria}` : ""}{c.origem === "youtube" ? " · do canal" : ""}{c.destaque ? " · ★ Destaque" : ""}{c.exclusivo ? " · Exclusivo" : ""}
            </div>
          </div>
          <div className="dl-st"><Etiqueta cor={c.ativo ? "var(--success)" : "var(--text-secondary)"}>{c.ativo ? "No portal" : "Oculto"}</Etiqueta></div>
          <div className="dl-acoes">
          <button style={ui.botaoLinha} onClick={() => { setMsg(null); setEditando({ ...c }); }}>Editar</button>
          <MaisAcoes itens={[
            { t: c.destaque ? "Tirar do destaque" : "Colocar em destaque", f: () => alterar(c, { destaque: !c.destaque }) },
            { t: c.exclusivo ? "Liberar para todos (tirar exclusivo)" : "Marcar como exclusivo para membros", f: () => alterar(c, { exclusivo: !c.exclusivo }) },
            { t: c.ativo ? "Ocultar do portal" : "Mostrar no portal", f: () => alterar(c, { ativo: !c.ativo }) },
            { t: "Excluir", f: () => excluir(c), perigo: true },
          ]} pequeno />
          </div>
        </div>
      ))}
      </div>
      </>}
      {editando && (
        <div style={{ position: "fixed", inset: 0, background: "var(--overlay)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "24px 16px", overflow: "auto" }} onClick={(e) => e.target === e.currentTarget && setEditando(null)}>
          <div style={{ ...ui.cartao, width: "min(620px,100%)", margin: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 18 }}>Editar conteúdo</div>
              <button style={ui.botaoSecundario} onClick={() => setEditando(null)}>Fechar</button>
            </div>
            <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
              <img src={editando.capa_url || capaDe(editando)} alt="" style={{ width: 200, aspectRatio: "16/9", objectFit: "cover", borderRadius: 10, background: "var(--p-hover)" }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <label style={{ ...ui.botaoSecundario, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                  {ocupado === "capa" ? "Enviando..." : "Trocar capa"}
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) trocarCapa(f); e.target.value = ""; }} />
                </label>
                {editando.youtube_id && <button style={ui.botaoSecundario} onClick={() => setEditando({ ...editando, capa_url: `https://i.ytimg.com/vi/${editando.youtube_id}/hqdefault.jpg` })}>Usar a capa do YouTube</button>}
              </div>
            </div>
            <label style={ui.label}>Título</label>
            <input style={{ ...ui.input, marginBottom: 10 }} value={editando.titulo} onChange={(e) => setEditando({ ...editando, titulo: e.target.value })} />
            <label style={ui.label}>Descrição (opcional)</label>
            <textarea style={{ ...ui.input, minHeight: 80, resize: "vertical", marginBottom: 10 }} value={editando.descricao || ""} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })} />
            <label style={ui.label}>Categoria</label>
            <input style={{ ...ui.input, marginBottom: 14 }} list="ct-categorias" value={editando.categoria || ""} onChange={(e) => setEditando({ ...editando, categoria: e.target.value })} />
            <datalist id="ct-categorias">{[...new Set(itens.map((x) => x.categoria).filter(Boolean))].map((x) => <option key={x!} value={x!} />)}</datalist>
            <button className="cta-btn" style={ui.botao} onClick={salvarItem} disabled={ocupado === "item"}>{ocupado === "item" ? "Salvando..." : "Salvar"}</button>
          </div>
        </div>
      )}
    </main>
  );
}

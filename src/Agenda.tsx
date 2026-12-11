import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AcaoVaga, CSS_VAGAS, FotosConfirmados, estadoEvento, horario, type AcoesVaga, type VagaInfo } from "./Vagas";

// Agenda de Eventos: visual minimalista, agrupado por mês, com bloco de data e destaque do próximo encontro.
// Galeria de fotos e vídeos do evento: pastas do Google Drive compartilhadas por link (nada fica nos nossos servidores).
export type ItemGaleria = { id: string; nome: string; tipo: "foto" | "video"; dia: string; credito: string; t?: string; c?: string };
export type Galeria = { pasta?: string; dias: { titulo: string; pastas: { nome: string; id: string }[] }[]; itens?: ItemGaleria[] };
export type EventoAgenda = { id: string; trilha: string; titulo: string; quando: string; diaSemana: string; dataOrdenacao: string; inscrivel?: boolean; local?: string | null; galeria?: Galeria | null; vaga?: VagaInfo; videoUrl?: string | null; videoPrevia?: string | null; horaInicio?: string | null; horaFim?: string | null; arte?: string | null };

const TIPOS: Record<string, { rotulo: string; plural: string; cor: string }> = {
  imersao: { rotulo: "Imersão", plural: "Imersões", cor: "var(--accent)" },
  "business-day": { rotulo: "Business Day", plural: "Business Day", cor: "var(--p-text)" },
  growth: { rotulo: "Growth Session", plural: "Growth Sessions", cor: "color-mix(in srgb, var(--accent) 45%, transparent)" },
  conselho: { rotulo: "Conselho", plural: "Conselho", cor: "var(--text-secondary)" },
  outros: { rotulo: "Evento", plural: "Outros eventos", cor: "var(--text-secondary)" },
};
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SEMANA = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

const C = { tinta: "var(--p-text)", texto: "var(--p-text2)", suave: "var(--p-muted)", claro: "var(--p-faint)", oliva: "var(--p-accent)", olivaEsc: "var(--p-accent)", olivaClaro: "color-mix(in srgb, var(--p-accent) 10%, transparent)", borda: "var(--p-line)", fundo: "var(--p-field)", tinta2: "var(--p-hover)" };

const CSS = `
.ag{ text-align:left }
.ag-hero{ background:radial-gradient(120% 140% at 100% 0%, color-mix(in srgb, var(--p-accent) 20%, transparent) 0%, color-mix(in srgb, var(--p-accent) 0%, transparent) 45%), linear-gradient(100deg,var(--p-bg) 0%,var(--p-card) 55%,var(--p-accent-bg) 100%); color:var(--p-text); border-radius:10px; border:1px solid var(--p-line) }
.ag-hero-in{ padding:26px 26px 24px; display:flex; gap:24px; align-items:flex-end; justify-content:space-between; flex-wrap:wrap }
.ag-prox{ background:var(--p-card); border:1px solid var(--p-line); border-radius:10px; padding:16px 18px; min-width:260px; box-shadow:inset 0 1px 0 rgba(255,255,255,.05) }
.ag-barra{ background:linear-gradient(180deg,var(--p-card) 0%,var(--p-card) 100%); border-bottom:1px solid ${C.borda}; position:sticky; top:60px; z-index:5; border:0; background:var(--p-bg); margin-top:8px }
.ag-barra-in{ padding:10px 0; display:flex; gap:6px; overflow-x:auto }
.ag-filtro{ border:1px solid transparent; background:transparent; border-radius:6px; padding:8px 14px; font:inherit; font-size:14px; font-weight:700; color:${C.texto}; cursor:pointer; white-space:nowrap; display:flex; gap:7px; align-items:center }
.ag-filtro:hover{ background:${C.fundo} }
.ag-filtro.on{ background:var(--p-accent); color:var(--p-on-accent) }
.ag-lista{ padding:16px 0 24px }
.ag-mes{ display:flex; align-items:center; gap:12px; margin:26px 0 12px; font-size:12px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:${C.suave} }
.ag-mes:first-child{ margin-top:0 }
.ag-mes::after{ content:""; flex:1; height:1px; background:${C.borda} }
.ag-ev{ display:grid; grid-template-columns:76px 1fr auto; gap:18px; align-items:center; background:linear-gradient(180deg,var(--p-card) 0%,var(--p-card) 100%); border:1px solid ${C.borda}; border-radius:10px; box-shadow:var(--p-shadow); padding:14px 18px 14px 14px; margin-bottom:10px; transition:box-shadow .18s ease, transform .18s ease, border-color .18s ease }
.ag-ev:hover{ box-shadow:0 12px 28px -16px rgba(26,31,43,.28); transform:translateY(-1px) }
.ag-ev.prox{ border-color:${C.oliva}; box-shadow:0 0 0 3px var(--p-accent-bg) }
.ag-ev.passado .ag-data{ opacity:.7 }
.ag-ev.com-arte{ grid-template-columns:76px 76px 1fr auto }
.ag-arte{ width:76px; height:76px; border-radius:10px; overflow:hidden; background:var(--p-hover); display:flex; align-items:center; justify-content:center }
.ag-arte img{ max-width:100%; max-height:100%; object-fit:contain; display:block }
.ag-secao{ display:flex; align-items:baseline; justify-content:space-between; gap:12px; margin:34px 0 4px }
.ag-secao h2{ margin:0; font-size:22px; font-weight:700; letter-spacing:-0.02em; color:var(--p-text) }
.ag-btn2{ display:inline-flex; align-items:center; gap:8px; text-decoration:none; border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); border-radius:6px; padding:9px 16px; font:inherit; font-size:14px; font-weight:600; cursor:pointer; white-space:nowrap }
.ag-btn2:hover{ background:var(--p-hover) }
.gal-fundo{ position:fixed; inset:0; background:var(--overlay); backdrop-filter:blur(6px); -webkit-backdrop-filter:blur(6px); z-index:10000; display:flex; align-items:center; justify-content:center; padding:20px }
.gal{ background:var(--p-card); color:var(--p-text); border:1px solid var(--p-line); border-radius:10px; width:min(1180px,100%); height:min(860px,100%); display:flex; flex-direction:column; overflow:hidden; box-shadow:0 30px 80px rgba(0,0,0,.35) }
.gal-topo{ padding:18px 22px 12px; border-bottom:1px solid var(--p-line); display:flex; flex-direction:column; gap:12px }
.gal-x{ border:0; background:var(--p-hover); color:var(--p-text); width:34px; height:34px; border-radius:50%; font-size:18px; cursor:pointer; flex:0 0 auto }
.gal-chips{ display:flex; gap:6px; flex-wrap:wrap }
.gal-chip{ display:inline-flex; align-items:center; gap:6px; border:1px solid var(--p-line2); background:transparent; color:var(--p-text2); border-radius:6px; padding:6px 14px; font:inherit; font-size:13px; font-weight:500; cursor:pointer }
.gal-chip.on{ background:var(--p-accent); border-color:var(--p-accent); color:var(--p-on-accent); font-weight:600 }
.gal-corpo{ flex:1; min-height:0; background:var(--paper) }
.gal-corpo iframe{ width:100%; height:100%; border:0; display:block }
.ev-video{ position:relative; display:block; width:100%; max-width:440px; aspect-ratio:16/9; margin-top:8px; border:0; padding:0; border-radius:10px; overflow:hidden; background:var(--media-bg); cursor:pointer; box-shadow:0 10px 30px -14px rgba(0,0,0,.45) }
.ev-video video, .ev-video img{ width:100%; height:100%; object-fit:cover; display:block }
.ev-video img{ animation:ev-ken 14s ease-in-out infinite alternate }
@keyframes ev-ken{ from{ transform:scale(1) } to{ transform:scale(1.12) } }
.ev-video::after{ content:""; position:absolute; inset:0; background:linear-gradient(180deg,transparent 45%,color-mix(in srgb, var(--media-bg) 55%, transparent) 100%) }
.ev-video-play{ position:absolute; z-index:1; left:12px; bottom:10px; display:flex; align-items:center; gap:8px; color:var(--on-media); font-size:13px; font-weight:600; text-align:left; white-space:nowrap }
.ev-video-play i{ width:34px; height:34px; border-radius:50%; background:color-mix(in srgb, var(--on-media) 22%, transparent); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; transition:transform .2s }
.ev-video:hover .ev-video-play i{ transform:scale(1.1) }
.ev-tela{ position:fixed; inset:0; z-index:10002; background:var(--media-bg); display:flex; align-items:center; justify-content:center }
.ev-tela video, .ev-tela iframe{ width:100%; height:100%; max-height:100vh; border:0; background:var(--media-bg) }
.ev-tela-x{ position:absolute; top:14px; right:14px; z-index:2; border:0; width:44px; height:44px; border-radius:50%; background:color-mix(in srgb, var(--on-media) 16%, transparent); color:var(--on-media); font-size:24px; cursor:pointer }
.gal-tipos{ display:grid; grid-template-columns:1fr 1fr; gap:4px; background:var(--p-hover); border-radius:10px; padding:4px; max-width:420px }
.gal-tipos button{ display:flex; align-items:center; justify-content:center; gap:8px; border:0; background:transparent; color:var(--p-text2); border-radius:10px; padding:10px 12px; font:inherit; font-size:15px; font-weight:650; cursor:pointer }
.gal-tipos button span{ font-size:12.5px; font-weight:600; opacity:.6 }
.gal-tipos button.on{ background:var(--p-accent); color:var(--p-on-accent); box-shadow:0 6px 16px -8px var(--p-accent) }
.gal-tipos button.on span{ opacity:.85 }
.gal-dias{ display:flex; gap:8px; overflow-x:auto; scrollbar-width:none }
.gal-dias::-webkit-scrollbar{ display:none }
.gal-dias button{ flex:0 0 auto; display:inline-flex; align-items:center; gap:7px; border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); border-radius:6px; padding:7px 15px; font:inherit; font-size:14px; font-weight:600; cursor:pointer }
.gal-dias button span{ font-size:12px; color:var(--p-muted); font-weight:600 }
.gal-dias button.on{ border-color:var(--p-text); background:var(--p-text); color:var(--p-card) }
.gal-dias button.on span{ color:var(--p-card); opacity:.75 }
.gal-olho{ font-size:12.5px; font-weight:600; color:var(--p-accent-text); letter-spacing:.01em }
.gal-titulo{ font-size:24px; line-height:1.15; font-weight:750; letter-spacing:-0.025em; margin-top:3px; color:var(--p-text) }
.gal-corpo.grade{ background:var(--p-bg); overflow-y:auto; overscroll-behavior:contain; -webkit-overflow-scrolling:touch; padding:14px }
.gal-grade{ display:grid; grid-template-columns:repeat(auto-fill,minmax(180px,1fr)); gap:8px }
.gal-item{ position:relative; aspect-ratio:1/1; border:0; padding:0; border-radius:10px; overflow:hidden; background:var(--p-hover); cursor:pointer; display:block }
.gal-item img{ width:100%; height:100%; object-fit:cover; display:block; transition:transform .35s ease }
.gal-item:hover img{ transform:scale(1.04) }
.gal-credito{ position:absolute; left:8px; bottom:8px; font-size:10.5px; font-weight:600; color:var(--on-media); background:color-mix(in srgb, var(--media-bg) 45%, transparent); backdrop-filter:blur(6px); border-radius:6px; padding:2px 8px; letter-spacing:.01em }
.gal-play{ position:absolute; inset:0; display:flex; align-items:center; justify-content:center }
.gal-play span{ width:46px; height:46px; border-radius:50%; background:color-mix(in srgb, var(--media-bg) 50%, transparent); backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center }
.gal-mais{ display:block; margin:16px auto 6px }
.gal-vazio{ padding:40px 10px; text-align:center; color:var(--p-muted) }
.gal-luz{ position:fixed; inset:0; z-index:10001; background:color-mix(in srgb, var(--media-bg) 94%, transparent); display:flex; align-items:center; justify-content:center }
.gal-luz img{ max-width:94vw; max-height:84vh; object-fit:contain; border-radius:6px }
.gal-luz iframe{ width:min(94vw,1200px); aspect-ratio:16/9; max-height:84vh; border:0; border-radius:6px; background:var(--media-bg) }
.gal-luz-x, .gal-luz-seta{ position:absolute; border:0; background:color-mix(in srgb, var(--on-media) 12%, transparent); color:var(--on-media); width:44px; height:44px; border-radius:50%; font-size:22px; cursor:pointer; display:flex; align-items:center; justify-content:center }
.gal-luz-x{ top:16px; right:16px }
.gal-luz-seta.esq{ left:16px; top:50% } .gal-luz-seta.dir{ right:16px; top:50% }
.gal-luz-rodape{ position:absolute; bottom:18px; left:0; right:0; text-align:center; color:color-mix(in srgb, var(--on-media) 75%, transparent); font-size:13px }
.gal-luz-rodape a{ color:var(--on-media); margin-left:12px }
@media (max-width:640px){ .gal-topo{ padding:12px 14px 10px; gap:10px } .gal-titulo{ font-size:21px } .gal-corpo.grade{ padding:6px }
  .gal-grade{ grid-template-columns:repeat(3,1fr); gap:4px } .gal-item{ border-radius:6px } .gal-credito{ font-size:9.5px; left:4px; bottom:4px; padding:1px 6px } .gal-luz-seta{ top:auto; bottom:60px } }
@media (max-width:640px){ .gal-fundo{ padding:0 } .gal{ border-radius:0; height:100% } }
.ag-data{ border-radius:10px; background:${C.fundo}; text-align:center; padding:9px 0 8px }
.ag-btn{ border:0; background:linear-gradient(180deg,var(--p-accent) 0%,var(--p-accent) 100%); color:var(--p-on-accent); border-radius:6px; padding:10px 18px; font:inherit; font-size:14px; font-weight:600; cursor:pointer; white-space:nowrap }
.ag-btn:hover{ filter:brightness(1.06) }
.ag-ok{ display:flex; align-items:center; gap:10px; border:1px solid var(--p-line); background:${C.olivaClaro}; color:${C.olivaEsc}; border-radius:10px; padding:8px 12px; font:inherit; cursor:pointer; text-align:left }
.ag-ok:hover .ag-ok-sub{ text-decoration:underline }
@media (max-width:640px){
  .ag-ev{ grid-template-columns:62px 1fr; gap:12px }
  .ag-ev.com-arte{ grid-template-columns:62px 62px 1fr }
  .ag-arte{ width:62px; height:62px }
  .ag-acao{ grid-column:1 / -1 }
  .ag-acao > *{ width:100%; justify-content:center }
  .ag-hero-in{ padding:26px 16px 22px }
  .ag-lista, .ag-barra-in{ padding-left:16px; padding-right:16px }
}`;

function dataDe(e: EventoAgenda): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(e.dataOrdenacao || "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
const hoje0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

function Ponto({ cor }: { cor: string }) {
  return <span style={{ width: 8, height: 8, borderRadius: "50%", background: cor, display: "inline-block", flex: "0 0 auto" }} />;
}

export function Agenda({ eventos, carregando, filtro, setFiltro, confirmacoes, onConfirmar, onCancelar, onLista }: {
  eventos: EventoAgenda[]; carregando: boolean; filtro: string; setFiltro: (f: string) => void;
  confirmacoes: Record<string, string>; onConfirmar?: (e: EventoAgenda) => void; onCancelar?: (e: EventoAgenda) => void;
  onLista?: AcoesVaga["onLista"];
}) {
  const hoje = hoje0();
  const ordenados = useMemo(() => [...eventos].sort((a, b) => (a.dataOrdenacao || "").localeCompare(b.dataOrdenacao || "")), [eventos]);
  const proximo = ordenados.find((e) => { const d = dataDe(e); return d && d >= hoje; });
  const [galeriaDe, setGaleriaDe] = useState<EventoAgenda | null>(null);
  const [videoDe, setVideoDe] = useState<EventoAgenda | null>(null);
  // A galeria aberta fica guardada no endereço (#agenda/galeria/<evento>/<dia>/<fotos|videos>):
  // se a página recarregar (ex.: puxar para baixo no celular), ela volta aberta no mesmo lugar.
  const [galeriaInicio] = useState(() => {
    const p = window.location.hash.replace("#", "").split("/");
    return p[1] === "galeria" ? { id: p[2], dia: Number(p[3]) || 0, tipo: p[4] === "videos" ? "video" as const : "foto" as const } : null;
  });
  useEffect(() => {
    if (!galeriaInicio || galeriaDe) return;
    const e = eventos.find((x) => x.id === galeriaInicio.id);
    if (e?.galeria) setGaleriaDe(e);
  }, [eventos]); // eslint-disable-line react-hooks/exhaustive-deps
  const fecharGaleria = () => { setGaleriaDe(null); history.replaceState(null, "", "#agenda"); };
  const doFiltro = filtro === "todos" ? ordenados : ordenados.filter((e) => e.trilha === filtro);
  // Encontros já realizados ficam sempre visíveis, numa seção própria, do mais recente para o mais antigo.
  const realizados = doFiltro.filter((e) => { const d = dataDe(e); return d && d < hoje; }).reverse();
  const visiveis = doFiltro.filter((e) => { const d = dataDe(e); return !d || d >= hoje; });
  const conta = (t: string) => ordenados.filter((e) => e.trilha === t).length;
  const confirmados = Object.keys(confirmacoes).filter((id) => ordenados.some((e) => e.id === id)).length;

  const grupos: { chave: string; titulo: string; itens: EventoAgenda[] }[] = [];
  for (const e of visiveis) {
    const d = dataDe(e);
    const chave = d ? `${d.getFullYear()}-${d.getMonth()}` : "sem-data";
    const titulo = d ? `${MESES[d.getMonth()]} ${d.getFullYear()}` : "Sem data";
    const g = grupos.find((x) => x.chave === chave);
    if (g) g.itens.push(e); else grupos.push({ chave, titulo, itens: [e] });
  }

  const diasAte = (e: EventoAgenda) => { const d = dataDe(e); return d ? Math.round((d.getTime() - hoje.getTime()) / 86400000) : null; };
  const quandoTexto = (n: number | null) => n === null ? "" : n === 0 ? "é hoje" : n === 1 ? "é amanhã" : `em ${n} dias`;

  const acoes: AcoesVaga = { onConfirmar: onConfirmar as AcoesVaga["onConfirmar"], onCancelar: onCancelar as AcoesVaga["onCancelar"], onLista };
  const acao = (e: EventoAgenda): ReactNode => {
    const estado = estadoEvento(e, !!confirmacoes[e.id]);
    if (estado === "passado") return e.galeria?.dias?.length
      ? <button className="ag-btn" onClick={() => setGaleriaDe(e)}>Fotos e vídeos</button>
      : <span style={{ fontSize: 13, fontWeight: 600, color: "var(--p-warn)" }}>Realizado</span>;
    return <AcaoVaga e={e} estado={estado} acoes={acoes} botao="ag-btn" />;
  };

  const cartao = (e: EventoAgenda) => {
    const t = TIPOS[e.trilha] || TIPOS.growth;
    const d = dataDe(e);
    const passado = !!d && d < hoje;
    const ehProx = proximo?.id === e.id;
    return (
      <article key={e.id} className={`ag-ev${ehProx ? " prox" : ""}${passado ? " passado" : ""}${e.arte ? " com-arte" : ""}`}>
        <div className="ag-data" style={{ borderTop: `3px solid ${t.cor}` }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.2, color: C.suave }}>{d ? SEMANA[d.getDay()] : ""}</div>
          <div style={{ fontSize: 26, fontWeight: 700, color: C.tinta, lineHeight: 1.1 }}>{d ? d.getDate() : "–"}</div>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.suave, textTransform: "uppercase" }}>{d ? MESES[d.getMonth()].slice(0, 3) : ""}</div>
        </div>
        {/* Miniatura da arte do evento, inteira (sem corte e sem nada por cima). */}
        {e.arte && <div className="ag-arte"><img src={e.arte} alt={`Arte do evento ${e.titulo}`} loading="lazy" /></div>}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", color: C.suave }}>
            <Ponto cor={t.cor} />{t.rotulo}
            {ehProx && <span style={{ marginLeft: 4, background: C.olivaClaro, color: C.olivaEsc, borderRadius: 6, padding: "2px 8px", letterSpacing: 0.5 }}>Próximo</span>}
            {passado && <span style={{ marginLeft: 4, background: "var(--p-accent-bg)", color: "var(--p-accent-text)", borderRadius: 6, padding: "2px 8px", letterSpacing: 0.5 }}>Realizado</span>}
          </div>
          {passado && (e.videoUrl || e.videoPrevia) ? <VideoEvento e={e} onAbrir={() => setVideoDe(e)} /> : (<>
          <h3 style={{ margin: "4px 0 2px", fontSize: 17, fontWeight: 700, color: passado ? "var(--p-warn)" : "var(--p-accent-text)", letterSpacing: -0.2 }}>{e.titulo}</h3>
          <div style={{ fontSize: 14, color: C.suave }}>{[e.quando, e.diaSemana, horario(e)].filter(Boolean).join(" · ")}</div>
          {/* Endereço fora do título (auditoria de 09/12/2026). */}
          {e.local && <div style={{ fontSize: 13.5, color: C.suave, marginTop: 2 }}>{e.local}</div>}</>)}
          {!passado && <div style={{ marginTop: 8 }}><FotosConfirmados v={e.vaga} /></div>}
        </div>
        <div className="ag-acao">{acao(e)}</div>
      </article>
    );
  };

  return (
    <div className="ag">
      <style>{CSS + CSS_VAGAS}</style>
      {videoDe && <TelaVideo e={videoDe} onFechar={() => setVideoDe(null)} />}
      {galeriaDe?.galeria && <GaleriaEvento evento={galeriaDe} galeria={galeriaDe.galeria} onFechar={fecharGaleria}
        inicio={galeriaInicio?.id === galeriaDe.id ? galeriaInicio : null} />}
      <section className="ag-hero">
        <div className="ag-hero-in">
          <div style={{ maxWidth: 560 }}>
            <div style={{ fontSize: 14, letterSpacing: 0, fontWeight: 600, color: C.oliva }}>Agenda 2026 / 27</div>
            <h1 style={{ margin: "8px 0 8px", fontSize: 30, lineHeight: 1.15, fontWeight: 600, letterSpacing: -0.6, color: "var(--p-text)" }}>A jornada do ano em um só lugar</h1>
            <p style={{ margin: 0, color: "var(--p-muted)", fontSize: 15.5, lineHeight: 1.5 }}>Imersões, Business Day, Growth Sessions e reuniões de conselho. Confirme sua presença com um clique.</p>
            <div style={{ display: "flex", gap: 22, marginTop: 18, color: "var(--p-muted)", fontSize: 13.5 }}>
              <span><strong style={{ color: "var(--p-text)", fontSize: 18 }}>{ordenados.length}</strong> encontros</span>
              <span><strong style={{ color: "var(--p-text)", fontSize: 18 }}>{confirmados}</strong> com sua presença confirmada</span>
            </div>
          </div>
          {proximo && (() => {
            const t = TIPOS[proximo.trilha] || TIPOS.growth;
            return (
              <div className="ag-prox">
                <div style={{ fontSize: 13, letterSpacing: 0, fontWeight: 600, color: C.oliva }}>Próximo encontro · {quandoTexto(diasAte(proximo))}</div>
                <div style={{ fontSize: 17, fontWeight: 700, margin: "8px 0 4px" }}>{proximo.titulo}</div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--p-muted)", fontSize: 13.5 }}><Ponto cor={t.cor === C.tinta ? "var(--on-media)" : t.cor} />{t.rotulo} · {proximo.quando}{horario(proximo) ? ` · ${horario(proximo)}` : ""}</div>
              </div>
            );
          })()}
        </div>
      </section>

      <div className="ag-barra">
        <div className="ag-barra-in">
          {[["todos", "Todos", ordenados.length] as const, ...Object.entries(TIPOS).filter(([id]) => id !== "outros" || conta(id) > 0).map(([id, t]) => [id, t.plural, conta(id)] as const)].map(([id, r, n]) => (
            <button key={id} className={`ag-filtro${filtro === id ? " on" : ""}`} onClick={() => setFiltro(id)}>
              {id !== "todos" && <Ponto cor={TIPOS[id].cor} />}
              {r}<span style={{ opacity: 0.55, fontWeight: 600 }}>{n}</span>
            </button>
          ))}
        </div>
      </div>

      <main className="ag-lista">
        {carregando && <div style={{ color: C.suave, padding: 20 }}>Carregando agenda...</div>}
        {!carregando && visiveis.length === 0 && realizados.length === 0 && <div style={{ color: C.suave, padding: 20 }}>Nenhum evento nesta categoria.</div>}
        {!carregando && visiveis.length > 0 && <div className="ag-secao" style={{ marginTop: 6 }}><h2>Próximos encontros</h2></div>}
        {grupos.map((g) => (
          <section key={g.chave}>
            <div className="ag-mes">{g.titulo}</div>
            {g.itens.map(cartao)}
          </section>
        ))}
        {!carregando && realizados.length > 0 && (
          <section>
            <div className="ag-secao"><h2>Encontros realizados</h2><span style={{ fontSize: 13.5, color: C.suave }}>{realizados.length} {realizados.length === 1 ? "encontro" : "encontros"}</span></div>
            <p style={{ margin: "0 0 14px", fontSize: 14, color: C.suave }}>Reveja os encontros que já aconteceram. Onde houver, as fotos e os vídeos estão a um clique.</p>
            {realizados.map(cartao)}
          </section>
        )}
      </main>
    </div>
  );
}

// Galeria do evento: abas por dia e por videomaker; cada pasta do Drive aparece embutida no portal.
// Nome da galeria: tipo do encontro + lugar (ex.: "Imersão Morro de São Paulo"); sem lugar, o título do evento.
function nomeGaleria(e: EventoAgenda) {
  const tipo = (TIPOS[e.trilha] || TIPOS.growth).rotulo;
  return e.local ? `${tipo} ${e.local}` : e.titulo;
}

function GaleriaEvento({ evento, galeria, onFechar, inicio }: { evento: EventoAgenda; galeria: Galeria; onFechar: () => void; inicio?: { dia: number; tipo: "foto" | "video" } | null }) {
  const [dia, setDia] = useState(Math.min(inicio?.dia || 0, Math.max(0, galeria.dias.length - 1)));
  const [pasta, setPasta] = useState(0);
  const [tipo, setTipo] = useState<"foto" | "video">(inicio?.tipo || "foto");
  useEffect(() => { history.replaceState(null, "", `#agenda/galeria/${evento.id}/${dia}/${tipo === "video" ? "videos" : "fotos"}`); }, [evento.id, dia, tipo]);
  // Com a galeria aberta, puxar a tela para baixo no celular não recarrega a página.
  useEffect(() => {
    const h = document.documentElement, b = document.body;
    const antes = [h.style.overscrollBehaviorY, b.style.overscrollBehaviorY, b.style.overflow];
    h.style.overscrollBehaviorY = "none"; b.style.overscrollBehaviorY = "none"; b.style.overflow = "hidden";
    return () => { h.style.overscrollBehaviorY = antes[0]; b.style.overscrollBehaviorY = antes[1]; b.style.overflow = antes[2]; };
  }, []);
  const [limite, setLimite] = useState(36);
  const [aberto, setAberto] = useState<number | null>(null);
  const d = galeria.dias[dia];
  const p = d?.pastas[pasta] || d?.pastas[0];
  const indexada = !!galeria.itens?.length;
  const doDia = useMemo(() => (galeria.itens || []).filter((x) => x.dia === d?.titulo), [galeria.itens, d?.titulo]);
  const fotos = doDia.filter((x) => x.tipo === "foto"), videos = doDia.filter((x) => x.tipo === "video");
  const lista = tipo === "foto" ? fotos : videos;
  const totalTipo = (t: "foto" | "video") => (galeria.itens || []).filter((x) => x.tipo === t).length;
  useEffect(() => { setLimite(36); }, [dia, tipo]);
  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => {
      if (aberto !== null) {
        if (ev.key === "Escape") setAberto(null);
        if (ev.key === "ArrowRight") setAberto((a) => (a === null ? a : Math.min(lista.length - 1, a + 1)));
        if (ev.key === "ArrowLeft") setAberto((a) => (a === null ? a : Math.max(0, a - 1)));
      } else if (ev.key === "Escape") onFechar();
    };
    window.addEventListener("keydown", tecla); return () => window.removeEventListener("keydown", tecla);
  }, [onFechar, aberto, lista.length]);
  const atual = aberto !== null ? lista[aberto] : null;
  // Miniatura rápida (servidor de imagens do Google, a mesma que o Drive usa); se falhar, usa a do Drive.
  // Grade: miniatura guardada no próprio portal (rápida e permanente); foto aberta: versão grande do Google.
  const miniatura = (x: ItemGaleria, w = 400) => (w <= 400 && x.c ? x.c : x.t ? `${x.t}=s${w}` : `https://drive.google.com/thumbnail?id=${x.id}&sz=w${w}`);
  const reserva = (ev: React.SyntheticEvent<HTMLImageElement>, x: ItemGaleria, w = 400) => {
    const img = ev.currentTarget;
    const opcoes = [x.t ? `${x.t}=s${w}` : "", `https://drive.google.com/thumbnail?id=${x.id}&sz=w${w}`].filter(Boolean);
    const prox = opcoes[opcoes.indexOf(img.src) + 1] ?? (opcoes.includes(img.src) ? null : opcoes[0]);
    if (prox) img.src = prox;
  };
  return (
    <div className="gal-fundo" onClick={onFechar}>
      <div className="gal" role="dialog" aria-label={`Fotos e vídeos: ${evento.titulo}`} onClick={(ev) => ev.stopPropagation()}>
        <div className="gal-topo">
          <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="gal-olho">Fotos e vídeos · {evento.quando}</div>
              <div className="gal-titulo">{nomeGaleria(evento)}</div>
            </div>
            <button className="gal-x" onClick={onFechar} aria-label="Fechar">×</button>
          </div>
          {indexada ? (
            <>
              {/* 1º escolhe Fotos ou Vídeos; 2º, numa linha própria, o dia. */}
              <div className="gal-tipos">
                <button className={tipo === "foto" ? "on" : ""} onClick={() => setTipo("foto")}><IconeFoto />Fotos <span>{totalTipo("foto")}</span></button>
                <button className={tipo === "video" ? "on" : ""} onClick={() => setTipo("video")}><IconeVideo />Vídeos <span>{totalTipo("video")}</span></button>
              </div>
              <div className="gal-dias">
                {galeria.dias.map((x, i) => (
                  <button key={x.titulo} className={i === dia ? "on" : ""} onClick={() => setDia(i)}>
                    {x.titulo}<span>{(galeria.itens || []).filter((it) => it.dia === x.titulo && it.tipo === tipo).length}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="pv-seg" style={{ alignSelf: "flex-start" }}>
              {galeria.dias.map((x, i) => <button key={x.titulo} className={i === dia ? "on" : ""} onClick={() => { setDia(i); setPasta(0); }}>{x.titulo}</button>)}
            </div>
          )}
          {!indexada && d && d.pastas.length > 1 && (
            <div className="gal-chips">
              {d.pastas.map((x, i) => <button key={x.id} className={`gal-chip${p?.id === x.id ? " on" : ""}`} onClick={() => setPasta(i)}>Registro de {x.nome}</button>)}
            </div>
          )}
        </div>
        {indexada ? (
          <div className="gal-corpo grade">
            {lista.length === 0 ? <div className="gal-vazio">Nenhum{tipo === "foto" ? "a foto" : " vídeo"} neste dia.</div> : (
              <>
                <div className="gal-grade">
                  {lista.slice(0, limite).map((x, i) => (
                    <button key={x.id} className="gal-item" onClick={() => setAberto(i)}>
                      <img src={miniatura(x, 320)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(ev) => reserva(ev, x, 320)} />
                      {x.tipo === "video" && <span className="gal-play"><span><svg width="18" height="18" viewBox="0 0 24 24" fill="var(--on-media)"><path d="M8 5v14l11-7z" /></svg></span></span>}
                    </button>
                  ))}
                </div>
                {lista.length > limite && <button className="ag-btn2 gal-mais" onClick={() => setLimite((l) => l + 36)}>Ver mais ({lista.length - limite})</button>}
              </>
            )}
          </div>
        ) : (
          <div className="gal-corpo">
            {p ? <iframe key={p.id} title={`${d.titulo} · ${p.nome}`} src={`https://drive.google.com/embeddedfolderview?id=${p.id}#grid`} loading="lazy" />
              : <div style={{ padding: 30, color: "var(--text-secondary)" }}>Nenhuma pasta neste dia.</div>}
          </div>
        )}
      </div>
      {atual && (
        <div className="gal-luz" onClick={(ev) => { ev.stopPropagation(); setAberto(null); }}>
          <div onClick={(ev) => ev.stopPropagation()} style={{ display: "contents" }}>
            {atual.tipo === "foto"
              ? <img src={miniatura(atual, 1600)} alt="" referrerPolicy="no-referrer" onError={(ev) => reserva(ev, atual, 1600)} />
              : <iframe key={atual.id} src={`https://drive.google.com/file/d/${atual.id}/preview`} allow="autoplay; fullscreen" allowFullScreen title={atual.nome} />}
          </div>
          <button className="gal-luz-x" onClick={(ev) => { ev.stopPropagation(); setAberto(null); }} aria-label="Fechar">×</button>
          {aberto! > 0 && <button className="gal-luz-seta esq" onClick={(ev) => { ev.stopPropagation(); setAberto(aberto! - 1); }} aria-label="Anterior">‹</button>}
          {aberto! < lista.length - 1 && <button className="gal-luz-seta dir" onClick={(ev) => { ev.stopPropagation(); setAberto(aberto! + 1); }} aria-label="Próxima">›</button>}
          <div className="gal-luz-rodape" onClick={(ev) => ev.stopPropagation()}>
            {aberto! + 1} de {lista.length}
            <a href={`https://drive.google.com/file/d/${atual.id}/view`} target="_blank" rel="noreferrer">Baixar</a>
          </div>
        </div>
      )}
    </div>
  );
}

// Vídeo do evento: trecho rodando em loop, sem som, no card; um toque abre o vídeo em tela cheia.
type FonteVideo = { tipo: "youtube" | "drive" | "arquivo"; id?: string; url: string };
export function fonteVideo(url?: string | null): FonteVideo | null {
  if (!url) return null;
  const yt = /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(url);
  if (yt) return { tipo: "youtube", id: yt[1], url };
  const dr = /drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/.exec(url);
  if (dr) return { tipo: "drive", id: dr[1], url };
  return { tipo: "arquivo", url };
}

function VideoEvento({ e, onAbrir }: { e: EventoAgenda; onAbrir: () => void }) {
  const previa = fonteVideo(e.videoPrevia) || fonteVideo(e.videoUrl);
  const capa = previa?.tipo === "youtube" ? `https://i.ytimg.com/vi/${previa.id}/hqdefault.jpg`
    : previa?.tipo === "drive" ? `https://drive.google.com/thumbnail?id=${previa.id}&sz=w800` : null;
  return (
    <button className="ev-video" onClick={onAbrir} aria-label={`Assistir ao vídeo: ${e.titulo}`}>
      {previa?.tipo === "arquivo"
        ? <video src={previa.url} muted autoPlay loop playsInline preload="metadata" />
        : capa && <img src={capa} alt="" referrerPolicy="no-referrer" />}
      <span className="ev-video-play"><i><svg width="14" height="14" viewBox="0 0 24 24" fill="var(--on-media)"><path d="M8 5v14l11-7z" /></svg></i>Assistir ao vídeo do evento</span>
    </button>
  );
}

function TelaVideo({ e, onFechar }: { e: EventoAgenda; onFechar: () => void }) {
  const f = fonteVideo(e.videoUrl) || fonteVideo(e.videoPrevia);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    // Tela cheia e, no celular, acompanha o giro para a horizontal.
    try { if (el?.requestFullscreen) el.requestFullscreen().catch(() => {}); else el?.webkitRequestFullscreen?.(); } catch { /* sem suporte */ }
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    try { o?.lock?.("landscape").catch(() => {}); } catch { /* sem suporte */ }
    const esc = (ev: KeyboardEvent) => { if (ev.key === "Escape") onFechar(); };
    const saiu = () => { if (!document.fullscreenElement) onFechar(); };
    window.addEventListener("keydown", esc); document.addEventListener("fullscreenchange", saiu);
    return () => {
      window.removeEventListener("keydown", esc); document.removeEventListener("fullscreenchange", saiu);
      try { o?.unlock?.(); } catch { /* */ }
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [onFechar]);
  if (!f) return null;
  return (
    <div className="ev-tela" ref={ref} role="dialog" aria-label={`Vídeo: ${e.titulo}`}>
      <button className="ev-tela-x" onClick={onFechar} aria-label="Fechar">×</button>
      {f.tipo === "youtube" ? <iframe src={`https://www.youtube.com/embed/${f.id}?autoplay=1&rel=0&playsinline=1`} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen title={e.titulo} />
        : f.tipo === "drive" ? <iframe src={`https://drive.google.com/file/d/${f.id}/preview`} allow="autoplay; fullscreen" allowFullScreen title={e.titulo} />
        : <video src={f.url} controls autoPlay playsInline />}
    </div>
  );
}

function IconeFoto() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="15" rx="2.5" /><circle cx="12" cy="12.5" r="3.5" /><path d="M8 5l1.5-2h5L16 5" />
    </svg>
  );
}

function IconeVideo() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="6" width="14" height="12" rx="2.5" /><path d="M16 10.5 22 7v10l-6-3.5" />
    </svg>
  );
}

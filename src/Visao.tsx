import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Bell, BriefcaseBusiness, CalendarDays, ChartNoAxesColumn, Check, ChevronDown, CircleHelp, Eye, Handshake, House, Info, LayoutGrid, LogOut, Menu, X, MapPin, Moon, Network, Play, Rocket, Search, Settings, ShieldCheck, Star, Sun, Tag, User, Users, Wrench, Zap, type LucideIcon } from "lucide-react";
import { Sino, pedirAbrir } from "./Sino";
import type { CSSProperties, ReactNode } from "react";
import { supabase } from "./supabase";
import { temaAtual, trocarTema, type Tema } from "./tema";
import { AcaoVaga, CSS_VAGAS, FotosConfirmados, estadoEvento, horario, type AcoesVaga, type VagaInfo } from "./Vagas";

// Novo visual do portal (tema escuro, verde neon), reproduzindo a referência aprovada.
// PortalShell = menu lateral + barra do topo. VisaoGeral = painel inicial do membro.

export const V = {
  fundo: "var(--p-bg)", fundo2: "var(--p-bg)", painel: "var(--p-card)", painel2: "var(--p-card2)", borda: "var(--p-line)", borda2: "var(--p-line2)",
  verde: "var(--p-accent)", verde2: "var(--p-accent-text)", verdeEsc: "var(--p-accent-bg)", texto: "var(--p-text)", suave: "var(--p-muted)", claro: "var(--p-faint)",
};

// Visual estilo Apple: claro ou escuro (tokens em index.css), verde só nos detalhes.
export const CSS_V = `
.pv{ min-height:100vh; background:var(--p-bg); color:var(--p-text); display:grid; grid-template-columns:272px 1fr; text-align:left; line-height:1.4; letter-spacing:-0.01em;
  font-family:"Inter Variable","Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif; width:100%; box-sizing:border-box;
  -webkit-font-smoothing:antialiased }
.pv *{ box-sizing:border-box } .pv h1,.pv h2,.pv h3,.pv p{ line-height:1.15 } .pv svg{ flex:0 0 auto }
.pv h1{ font-weight:600 !important; letter-spacing:-0.025em !important }
.pv-side{ background:var(--p-side); border-right:1px solid var(--p-line); padding:18px 14px; display:flex; flex-direction:column; gap:2px; position:sticky; top:0; height:100vh; overflow-y:auto }
/* Acabamento (02/12/2026): itens compactos, ícone fino e apagado, ativo só com fundo sutil (sem cor), contadores discretos */
.pv-item{ display:flex; align-items:center; gap:12px; height:40px; padding:0 12px; border-radius:10px; color:var(--p-text2); font:inherit; font-size:14.5px; white-space:nowrap; font-weight:500; letter-spacing:-.005em; border:0; background:transparent; cursor:pointer; width:100%; text-align:left; transition:background .12s, color .12s }
.pv-item svg{ color:var(--p-muted); transition:color .12s; width:18px; height:18px }
.pv-item:hover{ background:var(--p-hover); color:var(--p-text) }
.pv-item:hover svg{ color:var(--p-text2) }
.pv-item.on{ background:var(--p-accent-bg); color:var(--p-text); font-weight:600; box-shadow:inset 2px 0 0 var(--p-accent) }
.pv-item.on svg{ color:var(--p-accent-text) }
.pv-item:focus-visible{ outline:1.5px solid var(--p-accent); outline-offset:-1.5px }
.pv-n{ margin-left:auto; min-width:20px; height:20px; padding:0 6px; border-radius:6px; font-size:11.5px; font-weight:600; line-height:20px; text-align:center; color:var(--p-muted); background:color-mix(in srgb, var(--p-text) 6%, transparent); font-variant-numeric:tabular-nums }
.pv-n.alerta{ color:var(--p-on-accent); background:var(--p-accent) }
.pv-ponto{ width:6px; height:6px; border-radius:50%; background:var(--p-accent); margin-left:auto }
.pv-ws{ display:flex; align-items:center; gap:10px; height:44px; padding:0 8px; margin:0 0 8px; border-radius:8px; color:var(--p-text); font-size:15px; font-weight:600; letter-spacing:-.01em }
.pv-ws img{ width:28px; height:28px; border-radius:6px; object-fit:cover }
.pv-ws small{ display:block; font-size:12px; font-weight:500; color:var(--p-muted); letter-spacing:0 }
.pv-item.off{ opacity:.4; cursor:default }
.pv-grupo{ display:flex; flex-direction:column; gap:1px }
.pv-grupo-tit.dentro{ color:var(--p-text) } .pv-grupo-tit.dentro > svg{ color:var(--p-text2) }
.pv-seta{ display:inline-flex; margin-left:auto; transition:transform .18s; color:var(--p-faint); opacity:0 } .pv-grupo-tit:hover .pv-seta, .pv-grupo.aberto .pv-seta{ opacity:1 } .pv-grupo.aberto .pv-seta{ transform:rotate(180deg) }
.pv-subs{ display:none; flex-direction:column; gap:1px; margin:1px 0 6px }
.pv-grupo.aberto .pv-subs{ display:flex }
.pv-sub{ height:36px; padding-left:42px; font-size:14px; color:var(--p-text2) } .pv-sub.on{ color:var(--p-text); box-shadow:inset 2px 0 0 var(--p-accent) }
.pv-acao-topo{ display:inline-flex; align-items:center; gap:10px; height:44px; padding:0 22px 0 18px; border-radius:8px; border:1px solid color-mix(in srgb, var(--on-media) 8%, transparent); background:var(--surface-card); color:var(--text-primary); font:inherit; font-size:15px; font-weight:500; letter-spacing:-.01em; cursor:pointer; white-space:nowrap; flex:none; transition:transform .15s, box-shadow .15s }
.pv-acao-topo:hover{ border-color:var(--border-strong) }
.pv-acao-topo:focus-visible{ outline:2px solid var(--p-accent); outline-offset:2px }
@media (max-width:640px){ .pv-acao-topo span{ display:none } .pv-acao-topo{ padding:9px 11px } }
.pv-modo{ display:flex; background:color-mix(in srgb, var(--p-text) 5%, transparent); border-radius:8px; padding:2px; margin:0 0 12px }
.pv-modo button{ flex:1; height:26px; border:0; background:none; font:inherit; font-size:12.5px; font-weight:500; color:var(--p-muted); border-radius:6px; cursor:pointer; display:inline-flex; justify-content:center; align-items:center; gap:6px }
.pv-modo button.on{ background:var(--p-card); color:var(--p-text); box-shadow:0 0 0 1px var(--border) inset }
.pv-modo-n{ width:6px; height:6px; border-radius:50%; background:var(--p-accent) }
.pv-secao{ font-size:11.5px; font-weight:500; color:var(--p-faint); padding:14px 9px 4px }
.pv-main{ min-width:0; display:flex; flex-direction:column }
.pv-promo{ margin-top:auto; display:flex; align-items:center; gap:10px; width:100%; text-align:left; padding:10px; border-radius:10px; border:1px solid var(--p-line); background:var(--p-card); color:var(--p-text); font:inherit; cursor:pointer; transition:border-color .15s }
.pv-promo:hover{ border-color:var(--p-line2) }
.pv-promo b{ display:block; font-size:12.5px; font-weight:600 } .pv-promo small{ display:block; font-size:11.5px; color:var(--p-muted); margin-top:1px }
.pv-promo-play{ width:28px; height:28px; flex:none; border-radius:50%; display:flex; align-items:center; justify-content:center; background:var(--p-accent); color:var(--p-on-accent) }
.pv-top{ height:52px; display:flex; align-items:center; gap:12px; padding:0 24px; border-bottom:1px solid var(--p-line); background:var(--p-top); backdrop-filter:saturate(180%) blur(20px); -webkit-backdrop-filter:saturate(180%) blur(20px); position:sticky; top:0; z-index:20 }
.pv-busca{ flex:0 1 420px; margin:0 auto; display:flex; align-items:center; gap:8px; height:30px; border-radius:7px; background:color-mix(in srgb, var(--p-text) 4%, transparent); border:1px solid var(--p-line); padding:0 10px; color:var(--p-faint); font-size:13px; transition:border-color .15s, background .15s }
.pv-busca:focus-within{ border-color:var(--p-accent); background:var(--p-card) }
.pv-busca input{ flex:1; background:transparent; border:0; outline:0; color:var(--p-text); font:inherit; font-size:13px }
.pv-kbd{ font-size:10.5px; border:1px solid var(--p-line2); border-radius:4px; padding:0 5px; color:var(--p-faint); line-height:16px }
.pv-conteudo{ padding:28px 32px 48px; display:flex; flex-direction:column; gap:24px; max-width:1400px; width:100%; margin:0 auto }
.pv-card{ background:var(--surface-card); border:1px solid var(--border); border-radius:var(--radius-md); box-shadow:none; transition:border-color .15s }
.pv-glow{ border-color:var(--p-line) }
.pv-ops > .pv-card:hover, .op-grid > .pv-card:hover, .pv-kpi[role=button]:hover{ border-color:var(--border-strong) }
.pv-kpis{ display:grid; grid-template-columns:repeat(4,1fr); gap:16px }
.pv-meio{ display:grid; grid-template-columns:1fr 330px; gap:20px }
.pv-destaque{ position:relative; overflow:hidden; padding:var(--card-pad); display:flex; flex-direction:column; justify-content:center }
.pv-destaque-fundo{ display:none }
.pv-destaque-corpo{ position:relative; display:flex; gap:24px; align-items:center; flex-wrap:wrap }
.pv-destaque-olho{ font-size:12px; font-weight:600; letter-spacing:.14em; text-transform:uppercase; color:var(--p-accent-text) }
.pv-destaque-cta{ }
.pv-destaque-ok{ display:inline-flex; align-items:center; gap:8px; height:var(--control-md); padding:0 18px; border-radius:6px; background:var(--p-accent-bg); color:var(--p-accent-text); font-weight:600; font-size:14px }
.pv-destaque-data{ flex:0 0 auto; width:150px; text-align:center; padding:18px 10px 16px; border-radius:var(--radius-md); background:var(--surface-raised); border:1px solid var(--border) }
.pv-destaque-dia{ font-size:54px; font-weight:600; line-height:1; letter-spacing:-2px; color:var(--p-text) }
.pv-destaque-mes{ font-size:14px; font-weight:600; letter-spacing:.2em; color:var(--p-accent-text); margin-top:4px }
.pv-destaque-falta{ margin-top:12px; font-size:13px; color:var(--p-text2); padding-top:10px; border-top:1px solid var(--p-line) }
.pv-destaque-falta strong{ color:var(--p-text); font-size:15px }
.pv-destaque-arte{ flex:0 0 auto; width:300px; display:flex; flex-direction:column; gap:10px }
.pv-destaque-arte img{ display:block; width:100%; max-height:300px; object-fit:contain; border-radius:var(--radius-md); background:var(--surface-raised); border:1px solid var(--border); box-sizing:border-box }
.pv-destaque-arte-data{ display:flex; justify-content:space-between; align-items:baseline; font-size:13px; color:var(--p-text2) }
.pv-destaque-arte-data b{ font-size:15px; color:var(--p-text); letter-spacing:.04em }
@media (max-width:640px){ .pv-destaque-arte{ width:100% } }
@media (max-width:640px){ .pv-destaque-data{ width:100%; display:flex; align-items:baseline; justify-content:center; gap:10px; padding:12px } .pv-destaque-dia{ font-size:36px } .pv-destaque-falta{ margin:0; padding:0; border:0 } }
.pv-ops{ display:grid; grid-template-columns:repeat(3,1fr); gap:16px }
/* Button do Design System: pv-btn = primary (no máximo 1 por página), pv-btn2 = secondary. */
.pv-btn{ display:inline-flex; align-items:center; justify-content:center; gap:4px; height:var(--control-md); padding:0 16px; border-radius:var(--radius-sm); border:1px solid var(--accent); background:var(--accent); color:var(--text-on-accent); font:inherit; font-weight:500; font-size:14px; cursor:pointer; transition:background-color .15s, border-color .15s }
.pv-btn:hover{ background:var(--accent-hover); border-color:var(--accent-hover); filter:none }
.pv-btn2{ display:inline-flex; align-items:center; justify-content:center; gap:4px; height:var(--control-md); padding:0 16px; border-radius:var(--radius-sm); border:1px solid var(--border-strong); background:transparent; color:var(--text-primary); font:inherit; font-size:14px; font-weight:500; cursor:pointer; transition:border-color .15s }
.pv-btn2:hover{ border-color:var(--text-secondary); filter:none }
.pv-btn2.sm{ height:var(--control-sm); padding:0 12px; font-size:13px }
.pv-link{ color:var(--p-accent-text); font-size:13px; font-weight:600; background:none; border:0; cursor:pointer; font-family:inherit; display:inline-flex; gap:4px; align-items:center }
.pv-seg{ display:flex; gap:2px; background:var(--p-hover); border:0; border-radius:10px; padding:3px }
.pv-seg button{ border:0; background:transparent; color:var(--p-text2); font:inherit; font-size:12.5px; font-weight:500; padding:6px 14px; border-radius:8px; cursor:pointer; white-space:nowrap }
.pv-seg button.on{ background:var(--p-card); color:var(--p-text); font-weight:600; box-shadow:0 0 0 1px var(--border) inset }
.pv-chip{ display:inline-flex; align-items:center; gap:5px; font-size:11px; font-weight:600; color:var(--p-accent-text); background:var(--p-accent-bg); border:0; border-radius:4px; padding:3px 9px }
.pv-logo-led{ display:block; border-radius:50%; box-shadow:0 0 0 1.5px var(--accent), 0 0 10px 2px color-mix(in srgb, var(--accent) 75%, transparent), 0 0 26px 6px color-mix(in srgb, var(--accent) 32%, transparent); animation:pv-led 3.2s ease-in-out infinite }
@keyframes pv-led{ 0%,100%{ box-shadow:0 0 0 1.5px var(--accent), 0 0 10px 2px color-mix(in srgb, var(--accent) 75%, transparent), 0 0 26px 6px color-mix(in srgb, var(--accent) 32%, transparent) } 50%{ box-shadow:0 0 0 1.5px var(--accent), 0 0 14px 3px color-mix(in srgb, var(--accent) 95%, transparent), 0 0 34px 10px color-mix(in srgb, var(--accent) 45%, transparent) } }
@media (prefers-reduced-motion: reduce){ .pv-logo-led{ animation:none } }
.pv-marca{ display:inline-block; text-transform:uppercase; color:var(--p-text) }
.pv-marca1{ font-size:12.5px; font-weight:600; letter-spacing:.42em; margin-right:-.42em; line-height:1.3 }
.pv-marca2{ font-size:17px; font-weight:600; letter-spacing:.04em; line-height:1.15 }
.pv-tema{ width:36px; height:36px; border-radius:50%; border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); display:inline-flex; align-items:center; justify-content:center; cursor:pointer }
.pv-tema:hover{ background:var(--p-hover) }
@media (max-width:1180px){ .pv-meio{ grid-template-columns:1fr } .pv-ops{ grid-template-columns:repeat(2,1fr) } }
.pv-barra, .pv-folha-fundo{ display:none }
@media (max-width:900px){
  .pv-side{ display:none !important }
  .pv-barra{ display:flex; position:fixed; left:0; right:0; bottom:0; z-index:60; height:calc(60px + env(safe-area-inset-bottom)); padding:0 4px env(safe-area-inset-bottom); background:var(--surface-card); border-top:1px solid var(--border) }
  .pv-barra button{ flex:1 1 0; min-width:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px; border:0; background:none; font:inherit; color:var(--text-secondary); cursor:pointer; padding:0 2px; -webkit-tap-highlight-color:transparent }
  .pv-barra button.on{ color:var(--accent-text, var(--p-accent-text)) }
  .pv-barra-ic{ position:relative; display:flex }
  .pv-barra-n{ position:absolute; top:-5px; left:14px; min-width:16px; height:16px; padding:0 4px; box-sizing:border-box; border-radius:999px; background:var(--accent); color:var(--text-on-accent); font-size:10px; font-weight:600; line-height:16px; text-align:center }
  .pv-barra-t{ font-size:11px; line-height:14px; font-weight:500; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
  .pv-folha-fundo{ display:block; position:fixed; inset:0; z-index:80; background:color-mix(in srgb, #000 45%, transparent) }
  .pv-folha{ position:absolute; left:0; right:0; bottom:0; max-height:82dvh; overflow-y:auto; background:var(--surface-card); border-top:1px solid var(--border); border-radius:var(--radius-md) var(--radius-md) 0 0; padding:8px 12px calc(16px + env(safe-area-inset-bottom)) }
  .pv-folha-topo{ display:flex; align-items:center; justify-content:space-between; padding:6px 4px 10px; font-size:16px }
  .pv-folha-topo b{ font-weight:600 }
  .pv-folha-x{ width:40px; height:40px; display:inline-flex; align-items:center; justify-content:center; border:0; border-radius:var(--radius-sm); background:none; color:var(--text-secondary); cursor:pointer }
  .pv-folha-grupo{ padding:2px 0 }
  .pv-folha-tit{ font-size:12px; line-height:16px; font-weight:500; color:var(--text-secondary); padding:10px 8px 4px }
  .pv-folha .pv-item{ height:44px; font-size:15px; width:100% }
  .pv-folha .pv-modo{ margin:0 0 8px } .pv-folha .pv-modo button{ height:36px; font-size:14px }
  .pv-conteudo{ padding-bottom:calc(84px + env(safe-area-inset-bottom)) !important }
  .sc-bolha{ bottom:calc(72px + env(safe-area-inset-bottom)) !important } .sc-painel{ bottom:calc(72px + env(safe-area-inset-bottom)) !important; height:min(620px, calc(100dvh - 140px)) !important }
}
@media (max-width:900px){
  .pv{ grid-template-columns:1fr; grid-template-rows:auto 1fr } .pv-side{ position:static; height:auto; flex-direction:row; overflow-x:auto; padding:10px }
  .pv-side > div:not(.pv-logo):not(.pv-promo){ display:contents !important } .pv-side .pv-logo, .pv-side .pv-promo, .pv-kbd{ display:none !important } .pv-side{ flex-wrap:nowrap; gap:4px } .pv-grafico{ grid-template-columns:1fr !important }
  .pv-side .pv-logo, .pv-side .pv-promo{ display:none } .pv-item{ width:auto; white-space:nowrap }
  /* Menu do celular: no topo, como abas (traço embaixo da aba atual), no padrão novo. */
  .pv-side{ gap:2px !important; padding:4px 10px 0 !important; border-right:0; border-bottom:1px solid var(--p-line); background:var(--p-card); box-shadow:none; scrollbar-width:none;
    -webkit-mask-image:linear-gradient(90deg,var(--media-bg) 0,var(--media-bg) calc(100% - 28px),transparent 100%); mask-image:linear-gradient(90deg,var(--media-bg) 0,var(--media-bg) calc(100% - 28px),transparent 100%) }
  .pv-side::-webkit-scrollbar{ display:none }
  .pv-side::after{ content:""; flex:0 0 24px }
  .pv-side .pv-item{ flex:0 0 auto; height:auto; padding:13px 12px 12px; border-radius:0; border:0; border-bottom:2px solid transparent; background:transparent; color:var(--p-muted); font-size:14.5px; font-weight:600; box-shadow:none !important }
  .pv-side .pv-item svg{ color:var(--p-muted) }
  .pv-side .pv-item.on{ background:transparent; border-bottom-color:var(--p-accent); color:var(--p-text) }
  .pv-side .pv-item.on svg{ color:var(--p-accent-text) }
  .pv-side .pv-item.off{ display:none }
  .pv-side .pv-grupo, .pv-side .pv-subs{ display:contents !important } .pv-side .pv-grupo-tit, .pv-side .pv-secao{ display:none !important }
  .pv-side .pv-sub{ padding:13px 12px 12px; font-size:14.5px }
  .pv-kpis{ grid-template-columns:repeat(2,1fr) } .pv-ops{ grid-template-columns:1fr } .pv-top{ padding:0 14px } .pv-conteudo{ padding:18px 14px 28px }
  .pv-quem-txt{ display:none !important }
  .pv-busca{ min-width:0; flex:1 1 auto } .pv-busca input{ min-width:0; width:100% } .pv-kbd{ display:none !important } .pv-top{ gap:10px } .pv-seg{ max-width:100%; overflow-x:auto } .pv-meio > *, .pv > * { min-width:0 }
}`;

export type IconeV = "casa" | "aperto" | "pessoas" | "rede" | "cal" | "dados" | "ferramenta" | "eu" | "engrenagem" | "ajuda" | "sino" | "busca" | "grafico" | "raio" | "estrela" | "pino" | "maleta" | "info" | "foguete" | "seta" | "check" | "escudo" | "play" | "seta-baixo" | "tag" | "sair" | "sol" | "lua" | "olho" | "menu" | "fechar";
// Ícones (02/12/2026): família profissional Lucide, todos na mesma grade e espessura (como no Linear).
const ICONES: Record<IconeV, LucideIcon> = {
  casa: House, aperto: Handshake, pessoas: Users, rede: Network, cal: CalendarDays, dados: LayoutGrid, ferramenta: Wrench, eu: User,
  olho: Eye, engrenagem: Settings, ajuda: CircleHelp, sino: Bell, busca: Search, grafico: ChartNoAxesColumn, raio: Zap, estrela: Star,
  pino: MapPin, maleta: BriefcaseBusiness, info: Info, foguete: Rocket, seta: ArrowRight, check: Check, escudo: ShieldCheck, play: Play,
  "seta-baixo": ChevronDown, tag: Tag, sair: LogOut, sol: Sun, lua: Moon, menu: Menu, fechar: X,
};
export function Ic({ n, t = 18 }: { n: IconeV; t?: number }) {
  const C = ICONES[n] || Info;
  return <C size={t} strokeWidth={1.6} absoluteStrokeWidth={false} aria-hidden="true" />;
}

// Marca "M" verde (reprodução da referência).
export function LogoM({ t = 44 }: { t?: number }) {
  return (
    <svg width={t * 1.25} height={t} viewBox="0 0 60 48" aria-hidden="true">
      <defs><linearGradient id="lgm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--success)" /><stop offset="1" stopColor="var(--success)" /></linearGradient></defs>
      <path d="M2 46 L16 6 L30 30 L44 6 L58 46 H46 L42 30 L30 46 L18 30 L14 46 Z" fill="url(#lgm)" />
      <path d="M16 6 L22 24 L30 30 Z" fill="var(--p-accent-bg)" opacity=".55" />
      <path d="M44 6 L38 24 L30 30 Z" fill="var(--p-accent-bg)" opacity=".55" />
    </svg>
  );
}

// Foto ou logo; se a imagem não carregar (link quebrado), mostra a inicial no lugar.
export function Avatar({ src, nome, tam = 54, raio = 12 }: { src?: string | null; nome: string; tam?: number; raio?: number | string }) {
  const [falhou, setFalhou] = useState(false);
  useEffect(() => { setFalhou(false); }, [src]);
  const base: CSSProperties = { width: tam, height: tam, borderRadius: raio, flex: "0 0 auto" };
  if (src && !falhou) return <img src={src} alt="" loading="lazy" onError={() => setFalhou(true)} style={{ ...base, objectFit: "cover", background: "var(--p-card2)", border: "1px solid var(--p-line)" }} />;
  return <span style={{ ...base, background: "var(--p-accent-bg)", color: "var(--p-accent-text)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: Math.round(tam * 0.4), fontWeight: 600 }}>{(nome || "?").trim().charAt(0).toUpperCase()}</span>;
}

export type ItemMenu = { id: string; titulo: string; icone: IconeV; badge?: number; badgeCor?: string; pronto?: boolean };
// Menu agrupado (Fase 2 · Etapa 2, 28/11/2026): grupos com submenu. Grupo de um item só vira item direto.
// "secao": rótulo pequeno antes do grupo (ex.: EQUIPE), separando a área da equipe da área do membro.
export type GrupoMenu = { titulo: string; icone: IconeV; itens: ItemMenu[]; secao?: string; chave?: string };

// "modo": quem é da equipe troca a barra lateral entre o portal do membro e a área da equipe (01/12/2026),
// para os dois menus não se misturarem (nomes repetidos como Membros, Eventos e Conteúdo).
export type ModoMenu = { atual: "portal" | "equipe"; onTrocar: (m: "portal" | "equipe") => void; avisoEquipe?: number };
// "acaoTopo": botão de destaque no topo, visível em todas as telas (ex.: "Agendar reunião", 02/12/2026).
export function PortalShell({ itens, ativo, onIr, nome, papel, foto, onSair, busca, onBusca, modo, acaoTopo, principais, children }: {
  principais?: string[]; // celular: os 4 itens da barra inferior (o resto fica em "Mais")
  itens: GrupoMenu[]; ativo: string; onIr: (id: string) => void; nome: string; papel: string; foto?: string | null; modo?: ModoMenu; acaoTopo?: { rotulo: string; onClick: () => void };
  onSair: () => void; busca?: string; onBusca?: (t: string) => void; children: ReactNode;
}) {
  const [menuUser, setMenuUser] = useState(false);
  // Grupos abertos: o grupo da página atual abre sozinho; os outros abrem e fecham no clique.
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const grupoAtivo = (() => { const g = itens.find((g) => g.itens.some((i) => i.id === ativo)); return g ? (g.chave || g.titulo) : undefined; })();
  // Um grupo aberto por vez (02/12/2026): ao navegar, só o grupo da página atual fica aberto e o menu não "desorganiza".
  useEffect(() => { setAbertos(grupoAtivo ? new Set([grupoAtivo]) : new Set()); }, [grupoAtivo]);
  const alternar = (t: string) => setAbertos((a) => a.has(t) ? new Set() : new Set([t]));
  const [tema, setTema] = useState<Tema>(() => temaAtual());
  // No celular o menu corre para o lado: mantém a aba atual sempre à vista.
  useEffect(() => {
    if (window.innerWidth > 900) return;
    document.querySelector(".pv-side .pv-item.on")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [ativo]);
  // Celular (Design System etapa 5, 15/12/2026): barra inferior com 4 itens + "Mais" (o menu completo abre por baixo).
  const [maisAberto, setMaisAberto] = useState(false);
  useEffect(() => { setMaisAberto(false); }, [ativo]);
  useEffect(() => {
    if (!maisAberto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMaisAberto(false); };
    document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc);
  }, [maisAberto]);
  const todos = itens.flatMap((g) => g.itens.filter((i) => i.pronto !== false));
  const barra = [...(principais || []).map((id) => todos.find((i) => i.id === id)).filter((i): i is ItemMenu => !!i), ...todos]
    .filter((i, k, a) => a.findIndex((x) => x.id === i.id) === k).slice(0, 4);
  const naBarra = barra.some((i) => i.id === ativo);
  const badgeMais = todos.filter((i) => !barra.includes(i)).reduce((s, i) => s + (i.badge || 0), 0) + (modo && modo.atual !== "equipe" ? modo.avisoEquipe || 0 : 0);
  const curto = (t: string) => t.replace("Cadastro de membros", "Membros").replace("Carteiras e reuniões", "Carteiras").replace("Indicações e Cashback", "Indicações").replace("Oportunidades", "Conexões");
  return (
    <div className="pv">
      <style>{CSS_V}</style>
      <nav className="pv-barra" aria-label="Menu principal">
        {barra.map((it) => (
          <button key={it.id} className={ativo === it.id ? "on" : ""} aria-current={ativo === it.id ? "page" : undefined} onClick={() => onIr(it.id)}>
            <span className="pv-barra-ic"><Ic n={it.icone} t={22} />{!!it.badge && <span className="pv-barra-n">{it.badge > 99 ? "99+" : it.badge}</span>}</span>
            <span className="pv-barra-t">{curto(it.titulo)}</span>
          </button>
        ))}
        <button className={!naBarra || maisAberto ? "on" : ""} aria-expanded={maisAberto} onClick={() => setMaisAberto(!maisAberto)}>
          <span className="pv-barra-ic"><Ic n="menu" t={22} />{badgeMais > 0 && <span className="pv-barra-n">{badgeMais > 99 ? "99+" : badgeMais}</span>}</span>
          <span className="pv-barra-t">Mais</span>
        </button>
      </nav>
      {maisAberto && (
        <div className="pv-folha-fundo" onClick={() => setMaisAberto(false)}>
          <div className="pv-folha" role="dialog" aria-modal="true" aria-label="Menu" onClick={(e) => e.stopPropagation()}>
            <div className="pv-folha-topo">
              <b>Menu</b>
              <button className="pv-folha-x" aria-label="Fechar menu" onClick={() => setMaisAberto(false)}><Ic n="fechar" t={20} /></button>
            </div>
            {modo && (
              <div className="pv-modo" role="tablist" aria-label="Área">
                <button role="tab" aria-selected={modo.atual === "portal"} className={modo.atual === "portal" ? "on" : ""} onClick={() => { modo.onTrocar("portal"); setMaisAberto(false); }}>Portal</button>
                <button role="tab" aria-selected={modo.atual === "equipe"} className={modo.atual === "equipe" ? "on" : ""} onClick={() => { modo.onTrocar("equipe"); setMaisAberto(false); }}>
                  Equipe{!!modo.avisoEquipe && modo.atual !== "equipe" && <span className="pv-modo-n" />}
                </button>
              </div>
            )}
            {itens.map((g, gi) => {
              const vis = g.itens.filter((i) => i.pronto !== false);
              if (!vis.length) return null;
              return (
                <div key={gi} className="pv-folha-grupo">
                  {vis.length > 1 && <div className="pv-folha-tit">{g.titulo}</div>}
                  {vis.map((it) => (
                    <button key={it.id} className={`pv-item${ativo === it.id ? " on" : ""}`} onClick={() => { setMaisAberto(false); onIr(it.id); }}>
                      <Ic n={it.icone} t={18} />
                      <span style={{ flex: 1 }}>{it.titulo}</span>
                      {!!it.badge && <span className={`pv-n${it.badgeCor ? " alerta" : ""}`}>{it.badge}</span>}
                    </button>
                  ))}
                </div>
              );
            })}
            <button className="pv-item" onClick={() => { setMaisAberto(false); onSair(); }}><Ic n="sair" t={18} /><span style={{ flex: 1 }}>Sair</span></button>
          </div>
        </div>
      )}
      <aside className="pv-side">
        <div className="pv-logo" style={{ textAlign: "center", padding: "6px 4px 18px" }}>
          <img src="/logo-ecossistema-redondo.png" alt="Ecossistema Master Business" className="pv-logo-led" style={{ width: 60, height: 60, margin: "4px auto 12px" }} />
          <div className="pv-marca"><div className="pv-marca1">Ecossistema</div><div className="pv-marca2">Master Business</div></div>
          <div style={{ fontSize: 9, color: V.suave, marginTop: 5 }}>Conectando Negócios • Multiplicando Resultados</div>
        </div>
        {modo && (
          <div className="pv-modo" role="tablist" aria-label="Área">
            <button role="tab" aria-selected={modo.atual === "portal"} className={modo.atual === "portal" ? "on" : ""} onClick={() => modo.onTrocar("portal")}>Portal</button>
            <button role="tab" aria-selected={modo.atual === "equipe"} className={modo.atual === "equipe" ? "on" : ""} onClick={() => modo.onTrocar("equipe")}>
              Equipe{!!modo.avisoEquipe && modo.atual !== "equipe" && <span className="pv-modo-n" title={`${modo.avisoEquipe} pendência(s) na área da equipe`} />}
            </button>
          </div>
        )}
        {itens.map((g, gi) => {
          const visiveis = g.itens.filter((i) => i.pronto !== false);
          if (!visiveis.length) return null;
          const botao = (it: ItemMenu, sub: boolean) => (
            <button key={it.id} className={`pv-item${sub ? " pv-sub" : ""}${ativo === it.id ? " on" : ""}`} onClick={() => onIr(it.id)}>
              {!sub && <Ic n={it.icone} t={16} />}
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{it.titulo}</span>
              {!!it.badge && <span className={`pv-n${it.badgeCor ? " alerta" : ""}`}>{it.badge}</span>}
            </button>
          );
          const rotulo = g.secao ? <div className="pv-secao">{g.secao}</div> : null;
          const chave = g.chave || g.titulo;
          if (visiveis.length === 1) return <div key={gi} className="pv-grupo">{rotulo}{botao(visiveis[0], false)}</div>;
          const aberto = abertos.has(chave);
          const badge = visiveis.reduce((s, i) => s + (i.badge || 0), 0);
          return (
            <div key={gi} className={`pv-grupo${aberto ? " aberto" : ""}`}>
              {rotulo}
              <button className={`pv-item pv-grupo-tit${grupoAtivo === chave ? " dentro" : ""}`} aria-expanded={aberto} onClick={() => alternar(chave)}>
                <Ic n={g.icone} t={16} />
                <span style={{ flex: 1 }}>{g.titulo}</span>
                {!aberto && badge > 0 && <span className="pv-n">{badge}</span>}
                <span className="pv-seta"><Ic n="seta-baixo" t={13} /></span>
              </button>
              <div className="pv-subs">{visiveis.map((it) => botao(it, true))}</div>
            </div>
          );
        })}
        <button className="pv-promo" onClick={() => onIr("entregas")}>
          <span className="pv-promo-play"><Ic n="play" t={12} /></span>
          <span style={{ minWidth: 0 }}><b>Juntos somos mais fortes</b><small>Assista ao vídeo do Ecossistema</small></span>
        </button>
      </aside>

      <div className="pv-main">
        <header className="pv-top">
          <label className="pv-busca">
            <Ic n="busca" t={17} />
            <input placeholder="Buscar empresas, membros, oportunidades..." value={busca || ""} onChange={(e) => onBusca?.(e.target.value)} />
            <span className="pv-kbd">Ctrl + K</span>
          </label>
          {acaoTopo && <button className="pv-acao-topo" onClick={acaoTopo.onClick}>
            {/* Ícone de videochamada colorido (no formato da referência do Rodrigo, 02/12/2026), sem logo de outra marca */}
            <svg width="22" height="16" viewBox="0 0 22 16" aria-hidden="true"><defs><linearGradient id="cam" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--accent)" /><stop offset="1" stopColor="var(--accent-hover)" /></linearGradient></defs><rect x="0" y="1" width="15" height="14" rx="3.5" fill="url(#cam)" /><path d="M16 6.2 20.7 3.2c.6-.4 1.3 0 1.3.7v8.2c0 .7-.7 1.1-1.3.7L16 9.8z" fill="var(--success)" /></svg>
            <span>{acaoTopo.rotulo}</span></button>}
          <button className="pv-tema" title={tema === "escuro" ? "Usar tema claro" : "Usar tema escuro"} aria-label="Trocar tema claro/escuro" onClick={() => setTema(trocarTema())}><Ic n={tema === "escuro" ? "sol" : "lua"} t={17} /></button>
          <Sino onIr={onIr} cor={V.texto} />
          <div className="pv-quem" style={{ position: "relative" }}>
            <button onClick={() => setMenuUser(!menuUser)} style={{ display: "flex", alignItems: "center", gap: 10, background: "none", border: 0, color: V.texto, cursor: "pointer", fontFamily: "inherit", padding: 0 }}>
              {foto ? <img src={foto} alt="" style={{ width: 38, height: 38, borderRadius: "50%", objectFit: "cover", border: `2px solid ${V.borda2}` }} />
                : <span style={{ width: 38, height: 38, borderRadius: "50%", background: "var(--p-accent-bg)", color: "var(--p-accent-text)", border: `2px solid ${V.borda2}`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600 }}>{(nome || "?").charAt(0)}</span>}
              <span className="pv-quem-txt" style={{ textAlign: "left" }}><span style={{ display: "block", fontWeight: 600, fontSize: 14 }}>{nome}</span><span style={{ display: "block", fontSize: 11.5, color: V.suave }}>{papel}</span></span>
              <Ic n="seta-baixo" t={16} />
            </button>
            {menuUser && (
              <div className="pv-card" style={{ position: "absolute", right: 0, top: 48, padding: 6, minWidth: 170, zIndex: 30 }}>
                <button className="pv-item" onClick={() => { setMenuUser(false); onSair(); }}><Ic n="sair" />Sair</button>
              </div>
            )}
          </div>
        </header>
        <div className="pv-conteudo">{children}</div>
      </div>
    </div>
  );
}

// ---------- Visão geral ----------
type TipoOp = "cliente" | "ajuda" | "parceria" | "afinidade";
export type Op = { id: string; tipo: TipoOp; motivo: string; forca: number; status: string; gerado_em: string; atualizado_em: string;
  alvo: { nome: string | null; empresa: string | null; segmento: string | null; cidade: string | null; estado: string | null; foto_url: string | null; logo_url: string | null; telefone_whatsapp: string | null } | null };
export type EventoV = { id: string; titulo: string; quando: string; dataOrdenacao: string; trilha: string; diaSemana?: string; local?: string | null; inscrivel?: boolean; vaga?: VagaInfo; horaInicio?: string | null; horaFim?: string | null; arte?: string | null };

const ROT: Record<TipoOp, string> = { cliente: "Cliente potencial", ajuda: "Solução para você", parceria: "Parceria", afinidade: "Afinidade" };
const pct = (f: number) => (f >= 3 ? 95 : f === 2 ? 82 : 64);

function Kpi({ icone, valor, rotulo, serie, onClick }: { icone: IconeV; valor: number; rotulo: string; serie: number[]; onClick?: () => void }) {
  const max = Math.max(1, ...serie);
  const pts = serie.map((v, i) => `${(i / Math.max(1, serie.length - 1)) * 100},${34 - (v / max) * 30}`).join(" ");
  return (
    <div className="pv-card pv-glow pv-kpi" role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} title={onClick ? `Ver ${rotulo.toLowerCase()}` : undefined}
      onClick={onClick} onKeyDown={(e) => { if (onClick && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClick(); } }}
      style={{ padding: "16px 16px 14px", display: "flex", alignItems: "center", gap: 14, position: "relative", overflow: "hidden", minHeight: 76, cursor: onClick ? "pointer" : undefined }}>
      <span style={{ width: 46, height: 46, borderRadius: "50%", background: "var(--surface-raised)", border: "1px solid var(--p-line)", color: V.verde, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic n={icone} t={22} /></span>
      <div style={{ position: "relative", zIndex: 1 }}>
        <div style={{ fontSize: 28, fontWeight: 600, lineHeight: 1 }}>{valor}</div>
        <div style={{ fontSize: 12, color: "var(--p-text2)", marginTop: 6 }}>{rotulo}</div>
      </div>
      <svg viewBox="0 0 100 36" preserveAspectRatio="none" style={{ position: "absolute", right: 12, top: 14, width: 74, height: 30 }} aria-hidden="true">
        <defs><linearGradient id={`k${rotulo.length}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={V.verde} stopOpacity=".35" /><stop offset="1" stopColor={V.verde} stopOpacity="0" /></linearGradient></defs>
        <polygon points={`0,36 ${pts} 100,36`} fill={`url(#k${rotulo.length})`} />
        <polyline points={pts} fill="none" stroke={V.verde} strokeWidth="2" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

// Próximo encontro em destaque na tela inicial (no lugar do gráfico de crescimento), com cara de campanha.
const TRILHA_ROT: Record<string, string> = { imersao: "Imersão", growth: "Growth Session", conselho: "Reunião de Conselho", "business-day": "Business Day", network: "Network Experience", "network-experience": "Network Experience" };
function EventoDestaque({ evento, confirmado, acoes, onIr, olho = "Próximo encontro", principal = true }: { evento?: EventoV; confirmado: boolean; acoes: AcoesVaga; onIr: (id: string) => void; olho?: string; principal?: boolean }) {
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  if (!evento) return (
    <section className="pv-card pv-destaque" style={{ padding: 26 }}>
      <div className="pv-destaque-olho">Próximo encontro</div>
      <div style={{ fontSize: 22, fontWeight: 600, marginTop: 8 }}>Novos encontros em breve</div>
      <div style={{ fontSize: 14, color: "var(--p-text2)", marginTop: 6 }}>Assim que a agenda for publicada, ele aparece aqui.</div>
    </section>
  );
  const d = new Date(`${evento.dataOrdenacao}T00:00:00`);
  const dias = Math.round((d.getTime() - hoje.getTime()) / 86400000);
  const quando = dias <= 0 ? "É hoje!" : dias === 1 ? "É amanhã!" : null;
  const dia = d.toLocaleDateString("pt-BR", { day: "2-digit" });
  const mes = d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "").toUpperCase();
  return (
    <section className="pv-card pv-destaque">
      <style>{CSS_VAGAS}</style>
      {!evento.arte && <svg className="pv-destaque-fundo" viewBox="0 0 600 260" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => <path key={i} d={`M${200 + i * 28} 260 L${250 + i * 24} ${40 + (i % 5) * 14} L${282 + i * 24} 260`} fill="none" stroke="var(--p-accent)" strokeOpacity={0.05 + (i % 3) * 0.035} />)}
      </svg>}
      <div className="pv-destaque-corpo">
        <div style={{ minWidth: 0, flex: "1 1 300px" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="pv-destaque-olho">{olho}</span>
            {TRILHA_ROT[evento.trilha] && <span className="pv-chip">{TRILHA_ROT[evento.trilha]}</span>}
          </div>
          <h2 style={{ margin: "10px 0 0", fontSize: 30, lineHeight: 1.1, fontWeight: 600, letterSpacing: -0.6, color: "var(--p-text)" }}>{evento.titulo}</h2>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 12, fontSize: 14.5, color: "var(--p-text2)" }}>
            <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Ic n="cal" t={16} />{[evento.diaSemana, evento.quando, horario(evento)].filter(Boolean).join(" · ")}</span>
            {evento.local && <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Ic n="pino" t={16} />{evento.local}</span>}
          </div>
          <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <AcaoVaga e={evento} estado={estadoEvento(evento, confirmado)} acoes={acoes} grande botao={principal ? "pv-btn pv-destaque-cta" : "pv-btn2"} botao2="pv-btn2" />
            <FotosConfirmados v={evento.vaga} max={6} />
            <div><button className="pv-btn2" onClick={() => onIr("agenda")}>Ver agenda completa</button></div>
          </div>
        </div>
        {/* Com arte cadastrada no evento: a arte aparece inteira, sem nada escrito por cima; a data vai embaixo dela. */}
        {evento.arte ? (
          <div className="pv-destaque-arte">
            <img src={evento.arte} alt={`Arte do evento ${evento.titulo}`} />
            <div className="pv-destaque-arte-data"><b>{dia} {mes}</b><span>{quando || <>faltam <strong style={{ color: "var(--p-text)" }}>{dias}</strong> dias</>}</span></div>
          </div>
        ) : <div className="pv-destaque-data">
          <div className="pv-destaque-dia">{dia}</div>
          <div className="pv-destaque-mes">{mes}</div>
          <div className="pv-destaque-falta">{quando || <>faltam <strong>{dias}</strong> dias</>}</div>
        </div>}
      </div>
    </section>
  );
}

function abrirWhatsapp(n?: string | null) {
  const t = (n || "").replace(/\D/g, "");
  if (t) window.open(`https://wa.me/${t.startsWith("55") ? t : `55${t}`}`, "_blank", "noopener");
}

type OfertaV = { id: string; tipo: "produto" | "servico"; titulo: string; descricao: string; imagem_url: string | null; created_at: string;
  dono?: { nome: string; empresa: string | null; foto_url: string | null; logo_url: string | null } | null };
// Resumo por frases (o mesmo critério do sino e do aviso no WhatsApp).
function resumo(t: string, n = 110) {
  const s = (t || "").trim().replace(/\s+/g, " ");
  if (s.length <= n) return s;
  let acc = "";
  for (const f of s.match(/[^.!?]+[.!?]+(?=\s|$)/g) || []) { const novo = `${acc} ${f.trim()}`.trim(); if (novo.length > n) break; acc = novo; }
  return acc.length >= n * 0.6 ? acc : s.slice(0, n + 1).replace(/\s+\S*$/, "").replace(/[ ,.;:-]+$/, "") + "…";
}

export function VisaoGeral({ userId, membroId, nome, eventos, confirmacoes, onIr, acoes, demo }: {
  userId: string; membroId?: string; nome: string; eventos: EventoV[]; confirmacoes: Record<string, string>; onIr: (id: string) => void;
  acoes?: AcoesVaga; // sem isso (ex.: "ver como membro"), os botões ficam só para olhar
  demo?: { ops: Op[]; membros: { nome: string; created_at: string }[]; ofertas?: OfertaV[] }; // só para pré-visualização
}) {
  const [ops, setOps] = useState<Op[]>([]);
  const [novos, setNovos] = useState<{ nome: string; created_at: string }[]>([]);
  // Ofertas do grupo (atalho na Visão Geral): as 3 mais recentes que a pessoa pode ver (a regra de quem vê fica no banco).
  const [ofertas, setOfertas] = useState<OfertaV[] | null>(null);
  useEffect(() => {
    if (demo) { setOfertas(demo.ofertas || []); return; }
    supabase.from("ofertas").select("id,tipo,titulo,descricao,imagem_url,created_at,dono:membros(nome,empresa,foto_url,logo_url)")
      .eq("ativo", true).order("created_at", { ascending: false }).limit(3)
      .then(({ data }) => setOfertas(((data || []) as unknown as OfertaV[])), () => setOfertas([]));
  }, [demo]);

  useEffect(() => {
    if (demo) {
      setOps(demo.ops); setNovos(demo.membros.slice(0, 2)); return;
    }
    (async () => {
      const { data: eu } = membroId ? { data: { id: membroId } } : await supabase.from("membros").select("id").eq("auth_user_id", userId).maybeSingle();
      const [{ data: o }, { data: ms }] = await Promise.all([
        eu ? supabase.from("membros_oportunidades")
          .select("id,tipo,motivo,forca,status,gerado_em,atualizado_em,alvo:membros!membros_oportunidades_alvo_id_fkey(nome,empresa,segmento,cidade,estado,foto_url,logo_url,telefone_whatsapp)")
          .eq("membro_id", eu.id) : Promise.resolve({ data: [] }),
        supabase.from("membros").select("nome,created_at").eq("ativo", true).eq("equipe", false).order("created_at", { ascending: false }),
      ]);
      setOps(((o as unknown as Op[]) || []).filter((x) => x.alvo && x.status !== "descartada"));
      const lista = (ms as { nome: string; created_at: string }[]) || [];
      setNovos(lista.slice(0, 3));
    })();
  }, [userId, membroId]);

  const conta = (t: TipoOp) => ops.filter((x) => x.tipo === t).length;
  const top = useMemo(() => [...ops].sort((a, b) => b.forca - a.forca).slice(0, 3), [ops]);
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const futuros = [...eventos].filter((e) => new Date(`${e.dataOrdenacao}T00:00:00`) >= hoje)
    .sort((a, b) => a.dataOrdenacao.localeCompare(b.dataOrdenacao) || (a.horaInicio || "").localeCompare(b.horaInicio || ""));
  const prox = futuros[0];
  // Todos os encontros do mesmo mês do próximo aparecem juntos na frente (Rodrigo, 09/12/2026).
  const doMes = prox ? futuros.filter((e) => e.dataOrdenacao.slice(0, 7) === prox.dataOrdenacao.slice(0, 7)) : [];
  const primeiro = (nome || "").trim().split(/\s+/)[0];

  const atividades: { icone: IconeV; titulo: string; sub: string }[] = [
    ...(ops.length ? [{ icone: "maleta" as IconeV, titulo: "Novas oportunidades encontradas", sub: `${ops.length} conexões para você` }] : []),
    ...ops.filter((x) => x.status === "conversei" || x.status === "fechou").slice(0, 1).map((x) => ({ icone: "aperto" as IconeV, titulo: x.status === "fechou" ? "Negócio fechado" : "Conexão confirmada", sub: x.alvo?.empresa || x.alvo?.nome || "" })),
    ...novos.filter((m) => m.nome !== nome).slice(0, 2).map((m) => ({ icone: "eu" as IconeV, titulo: "Novo membro no ecossistema", sub: m.nome })),
    ...(prox && confirmacoes[prox.id] ? [{ icone: "cal" as IconeV, titulo: "Evento confirmado", sub: prox.titulo }] : []),
  ].slice(0, 4);

  const titulo = (icone: IconeV, t: string, extra?: ReactNode, sub?: string) => (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
      <span style={{ color: V.verde, marginTop: 1 }}><Ic n={icone} t={20} /></span>
      <div style={{ flex: 1 }}><div style={{ fontSize: 15.5, fontWeight: 600 }}>{t}</div>{sub && <div style={{ fontSize: 12, color: V.suave, marginTop: 2 }}>{sub}</div>}</div>
      {extra}
    </div>
  );

  return (
    <>
      {/* Boas-vindas */}
      <section className="pv-card" style={{ padding: "var(--card-pad)" }}>
        <div style={{ position: "relative", display: "flex", justifyContent: "space-between", gap: 20, flexWrap: "wrap", alignItems: "center" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, lineHeight: "32px", fontWeight: 600, color: "var(--text-primary)" }}>Olá, {primeiro}!</h1>
            <div style={{ fontSize: 13, lineHeight: "20px", color: "var(--text-secondary)", marginTop: 2 }}>Que bom ter você de volta ao Ecossistema Master Business.</div>
          </div>
          <div style={{ fontSize: 18, fontWeight: 600, lineHeight: "26px", color: "var(--text-primary)", textAlign: "left" }}>Conexões que<br /><span style={{ color: V.verde }}>transformam negócios</span></div>
        </div>
      </section>

      <PesquisasPendentes onIr={onIr} membroId={membroId} />

      <div className="pv-kpis">
        {/* Cada número abre as Oportunidades já filtradas naquele tipo. */}
        <Kpi icone="pessoas" valor={ops.length} rotulo="Conexões Potenciais" serie={[2, 4, 3, 6, 5, 8, 7, 10]} onClick={() => { onIr("painel"); pedirAbrir("painel/todas"); }} />
        <Kpi icone="aperto" valor={conta("cliente")} rotulo="Clientes Potenciais" serie={[3, 2, 5, 4, 6, 5, 8, 9]} onClick={() => { onIr("painel"); pedirAbrir("painel/cliente"); }} />
        <Kpi icone="grafico" valor={conta("ajuda")} rotulo="Quem pode te ajudar" serie={[1, 3, 2, 4, 6, 5, 7, 9]} onClick={() => { onIr("painel"); pedirAbrir("painel/ajuda"); }} />
        <Kpi icone="estrela" valor={conta("parceria")} rotulo="Parcerias Estratégicas" serie={[2, 3, 3, 5, 4, 6, 8, 9]} onClick={() => { onIr("painel"); pedirAbrir("painel/parceria"); }} />
      </div>

      {/* Ordem aprovada (27/11/2026): agenda, próximos eventos, expanda suas conexões, ofertas, oportunidades, atividade recente. */}
      <div className="pv-meio">
        <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          {doMes.length === 0 && <EventoDestaque confirmado={false} acoes={acoes || {}} onIr={onIr} />}
          {doMes.map((e, i) => (
            <EventoDestaque key={e.id} evento={e} confirmado={!!confirmacoes[e.id]} acoes={acoes || {}} onIr={onIr} principal={i === 0}
              olho={i === 0 ? "Próximo encontro" : `Também em ${new Date(`${e.dataOrdenacao}T00:00:00`).toLocaleDateString("pt-BR", { month: "long" })}`} />
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <section className="pv-card" style={{ padding: 16 }}>
            {titulo("cal", "Próximos Eventos", <button className="pv-link" onClick={() => onIr("agenda")}>Ver calendário <Ic n="seta" t={13} /></button>)}
            {doMes.length ? <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{doMes.map((prox) => { const d = new Date(`${prox.dataOrdenacao}T00:00:00`); return (
              <div key={prox.id} style={{ display: "flex", gap: 12, alignItems: "center", borderRadius: 10, border: `1px solid ${V.borda2}`, padding: 10, background: "var(--p-card2)", position: "relative" }}>
                <div style={{ textAlign: "center", minWidth: 52, borderRight: `1px solid ${V.borda2}`, paddingRight: 10 }}>
                  <div style={{ fontSize: 24, fontWeight: 600, lineHeight: 1 }}>{String(d.getDate()).padStart(2, "0")}</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: V.suave, textTransform: "uppercase", marginTop: 3 }}>{d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}</div>
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  {confirmacoes[prox.id] && <span className="pv-chip" style={{ marginBottom: 4 }}><Ic n="check" t={11} />Confirmado</span>}
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{prox.titulo}</div>
                  <div style={{ fontSize: 11.5, color: V.suave }}>Ecossistema Master Business</div>
                  <div style={{ fontSize: 11.5, color: "var(--p-text2)", marginTop: 2 }}>{prox.quando}</div>
                </div>

              </div>); })}</div> : <div style={{ color: V.suave, fontSize: 13 }}>Nenhum evento agendado.</div>}
          </section>
          <section className="pv-card pv-glow" style={{ padding: 16, display: "flex", gap: 14, alignItems: "center", background: "var(--surface-card)" }}>
            <span style={{ color: V.verde, filter: `drop-shadow(0 0 8px ${V.verde})` }}><Ic n="foguete" t={34} /></span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>Expanda suas conexões</div>
              <div style={{ fontSize: 11.5, color: V.suave, marginTop: 2 }}>Faça parte de uma rede de negócios com grandes oportunidades.</div>
            </div>
            <button className="pv-btn2 sm" onClick={() => onIr("membros")}>Explorar <Ic n="seta" t={13} /></button>
          </section>
        </div>
      </div>

        {/* Ofertas do grupo: atalho para a aba Ofertas (cada card abre a oferta) */}
        {ofertas && (
        <section>
          {titulo("tag", "Ofertas do Grupo", <button className="pv-btn2" onClick={() => onIr("ofertas")}>Ver todas as ofertas <Ic n="seta" t={13} /></button>, "Produtos e serviços que os membros oferecem uns aos outros.")}
          <div className="pv-ops">
            {ofertas.length === 0 && (
              <div className="pv-card" style={{ padding: 20, color: V.suave, gridColumn: "1 / -1", display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ flex: 1, minWidth: 200 }}>Ainda não há ofertas publicadas. Divulgue o seu produto ou serviço para os outros membros.</span>
                <button className="pv-btn2 sm" onClick={() => onIr("ofertas")}>Publicar oferta <Ic n="seta" t={13} /></button>
              </div>
            )}
            {ofertas.map((o) => (
              <article key={o.id} className="pv-card" onClick={() => { onIr("ofertas"); pedirAbrir(`ofertas/${o.id}`); }}
                style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10, cursor: "pointer" }}>
                <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <Avatar src={o.imagem_url || o.dono?.logo_url || o.dono?.foto_url} nome={o.dono?.empresa || o.dono?.nome || o.titulo} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 2 }}><span className="pv-chip"><Ic n="tag" t={11} />{o.tipo === "produto" ? "Produto" : "Serviço"}</span></div>
                    <div style={{ fontWeight: 600, fontSize: 14.5, lineHeight: 1.25, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{o.titulo.replace(/\.$/, "")}</div>
                    <div style={{ fontSize: 11.5, color: V.suave, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 2 }}>{[o.dono?.nome, o.dono?.empresa].filter(Boolean).join(" · ")}</div>
                  </div>
                </div>
                <div style={{ fontSize: 12.5, lineHeight: 1.45, color: "var(--p-text)", minHeight: 36 }}>{resumo(o.descricao, 90)}</div>
                <button className="pv-btn2" style={{ marginTop: "auto" }} onClick={(e) => { e.stopPropagation(); onIr("ofertas"); pedirAbrir(`ofertas/${o.id}`); }}>Ver oferta <Ic n="seta" t={13} /></button>
              </article>
            ))}
          </div>
        </section>
        )}

        <section>
          {titulo("estrela", "Oportunidades Recomendadas", <button className="pv-btn2" onClick={() => onIr("painel")}>Ver todas as oportunidades <Ic n="seta" t={13} /></button>, "Empresas que mais combinam com o seu perfil e objetivos.")}
          <div className="pv-ops">
            {top.length === 0 && <div className="pv-card" style={{ padding: 20, color: V.suave, gridColumn: "1 / -1" }}>Suas oportunidades estão sendo preparadas.</div>}
            {top.map((o) => {
              const a = o.alvo!;
              const img = a.logo_url || a.foto_url;
              return (
                <article key={o.id} className="pv-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                    <Avatar src={img} nome={a.empresa || a.nome || "?"} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 2 }}><span className="pv-chip"><Ic n="escudo" t={11} />Match {pct(o.forca)}%</span></div>
                      <div style={{ fontWeight: 600, fontSize: 14.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.empresa || a.nome}</div>
                      <div style={{ fontSize: 11.5, color: V.suave, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.segmento}</div>
                      {(a.cidade || a.estado) && <div style={{ fontSize: 11.5, color: "var(--p-text2)", display: "flex", gap: 4, alignItems: "center", marginTop: 2 }}><Ic n="pino" t={12} />{[a.cidade, a.estado].filter(Boolean).join(", ")}</div>}
                    </div>
                  </div>
                  <div style={{ fontSize: 12.5, lineHeight: 1.45, color: "var(--p-text)", minHeight: 36 }}>{o.motivo}</div>
                  <div style={{ display: "flex", gap: 12, fontSize: 11.5, color: "var(--p-text2)", flexWrap: "wrap" }}>
                    <span style={{ display: "flex", gap: 5, alignItems: "center" }}><Ic n="grafico" t={13} />Força: {"●".repeat(o.forca)}{"○".repeat(3 - o.forca)}</span>
                    <span style={{ display: "flex", gap: 5, alignItems: "center" }}><Ic n="tag" t={12} />{ROT[o.tipo]}</span>
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: "auto" }}>
                    <button className="pv-btn2" style={{ flex: 1 }} onClick={() => abrirWhatsapp(a.telefone_whatsapp)}><Ic n="aperto" t={16} />Conectar</button>
                    <button onClick={() => onIr("painel")} title="Ver detalhes" style={{ width: 36, height: 36, borderRadius: "50%", border: `1px solid ${V.borda2}`, background: "transparent", color: V.texto, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}><Ic n="info" t={18} /></button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="pv-card" style={{ padding: 18 }}>
          {titulo("raio", "Atividade Recente", <button className="pv-link" onClick={() => onIr("painel")}>Ver todas <Ic n="seta" t={13} /></button>)}
          <div style={{ position: "relative", paddingLeft: 24 }}>
            <div style={{ position: "absolute", left: 5, top: 8, bottom: 8, width: 2, background: V.verdeEsc }} />
            {atividades.length === 0 && <div style={{ color: V.suave, fontSize: 13 }}>Sem atividades ainda.</div>}
            {atividades.map((a, i) => (
              <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", padding: "7px 0", position: "relative" }}>
                <span style={{ position: "absolute", left: -24, width: 12, height: 12, borderRadius: "50%", background: V.verde }} />
                <span style={{ color: "var(--p-text2)" }}><Ic n={a.icone} t={20} /></span>
                <div><div style={{ fontSize: 13, fontWeight: 600 }}>{a.titulo}</div><div style={{ fontSize: 11.5, color: V.suave }}>{a.sub}</div></div>
              </div>
            ))}
          </div>
        </section>
    </>
  );
}

// Pesquisas esperando a resposta do membro (Rodrigo, 14/12/2026): aparecem na Visão geral, logo abaixo do "Olá".
// Tocar em "Responder" abre a pesquisa direto na primeira pergunta. Some quando não há pesquisa aberta para ele.
type PesqPendente = { id: string; titulo: string; descricao: string | null; prazo: string | null; status: string; respondeu_em: string | null; perguntas: number; anonima: boolean };
function PesquisasPendentes({ onIr, membroId }: { onIr: (id: string) => void; membroId?: string }) {
  const [lista, setLista] = useState<PesqPendente[]>([]);
  useEffect(() => {
    // No "Ver como membro" a equipe vê as pesquisas do membro visto (só leitura).
    (membroId ? supabase.rpc("pesquisas_do_membro", { p_membro: membroId }) : supabase.rpc("minhas_pesquisas")).then(({ data }) => setLista(((data as PesqPendente[]) || []).filter((p) => (p.status === "publicada" || p.status === "teste") && !p.respondeu_em)));
  }, [membroId]);
  if (!lista.length) return null;
  const dia = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  return (
    // Destaque em verde (Rodrigo, 14/12/2026): é a ação mais importante da página enquanto houver pesquisa aberta.
    <section className="pv-card" style={{ padding: 0, overflow: "hidden", borderColor: "var(--accent)", borderLeft: "4px solid var(--accent)", background: "color-mix(in srgb, var(--accent) 7%, var(--surface-card))" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 20px", borderBottom: "1px solid color-mix(in srgb, var(--accent) 30%, transparent)", fontSize: 13, lineHeight: "20px", fontWeight: 600, color: "var(--accent-text)" }}>
        <span style={{ width: 8, height: 8, borderRadius: 4, background: "var(--accent)", flex: "none" }} />
        {lista.length === 1 ? "Pesquisa esperando sua resposta" : `${lista.length} pesquisas esperando sua resposta`}
      </div>
      {lista.map((p, i) => (
        <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", minHeight: "var(--row-height)", padding: "10px 20px", borderTop: i ? "1px solid color-mix(in srgb, var(--accent) 30%, transparent)" : 0 }}>
          <div style={{ flex: "1 1 240px", minWidth: 0 }}>
            <div style={{ fontSize: 16, lineHeight: "24px", fontWeight: 600, color: "var(--text-primary)" }}>{p.titulo}{p.status === "teste" ? " · teste" : ""}</div>
            <div style={{ fontSize: 13, lineHeight: "20px", color: "var(--text-secondary)" }}>
              {[`${p.perguntas} pergunta${p.perguntas === 1 ? "" : "s"}`, p.anonima ? "anônima" : null, p.prazo ? `responda até ${dia(p.prazo)}` : null].filter(Boolean).join(" · ")}
            </div>
          </div>
          <button className="pv-btn" disabled={!!membroId} title={membroId ? "Só o membro responde" : undefined} onClick={() => { onIr("pesquisas"); pedirAbrir(`pesquisas/${p.id.slice(0, 8)}`); }}>Responder</button>
        </div>
      ))}
    </section>
  );
}

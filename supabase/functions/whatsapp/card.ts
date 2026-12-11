// Card de oportunidade nova (11/12/2026): imagem no padrão do Ecossistema (modelo do Rodrigo) que vai para o grupo
// dos membros como prévia de link: tocar na imagem abre a oportunidade no portal.
// Desenho com satori (HTML -> SVG) e resvg (SVG -> PNG). Fontes e logo vêm de endereços públicos.
import satori from "npm:satori@0.12.2";
import { initWasm, Resvg } from "npm:@resvg/resvg-wasm@2.6.2";

const W = 1000, H = 860;
let pronto: Promise<void> | null = null;
const cache: Record<string, ArrayBuffer> = {};
async function baixar(url: string): Promise<ArrayBuffer> {
  if (!cache[url]) { const r = await fetch(url); if (!r.ok) throw new Error(`não baixou ${url}`); cache[url] = await r.arrayBuffer(); }
  return cache[url];
}
const FONTE = (p: number) => `https://cdn.jsdelivr.net/npm/@fontsource/inter@5/files/inter-latin-${p}-normal.woff`;
const LOGO = "https://portal.oecossistemabusiness.com/logo-ecossistema-redondo.png";

// deno-lint-ignore no-explicit-any
const el = (type: string, style: Record<string, unknown>, children?: any, extra: Record<string, unknown> = {}) => ({ type, props: { style, children, ...extra } });

export function iniciais(nome: string): string {
  const p = (nome || "").trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "EB";
}

export async function cardOferta(d: { tipo: string; titulo: string; nome: string }): Promise<Uint8Array> {
  if (!pronto) pronto = initWasm(baixar("https://cdn.jsdelivr.net/npm/@resvg/resvg-wasm@2.6.2/index_bg.wasm"));
  await pronto;
  const [f4, f6, f7, f8, logo] = await Promise.all([baixar(FONTE(400)), baixar(FONTE(600)), baixar(FONTE(700)), baixar(FONTE(800)), baixar(LOGO)]);
  const logoSrc = "data:image/png;base64," + btoa(String.fromCharCode(...new Uint8Array(logo)));
  const titulo = d.titulo.length > 90 ? d.titulo.slice(0, 88).replace(/\s+\S*$/, "") + "…" : d.titulo;
  const tam = titulo.length > 70 ? 52 : titulo.length > 48 ? 58 : titulo.length > 30 ? 68 : 78;
  const verde = "#34D27B";
  const arvore = el("div", {
    width: W, height: H, display: "flex", flexDirection: "column", padding: "56px 64px",
    backgroundImage: "radial-gradient(circle at 15% 0%, #1d5a3c 0%, #0f2a1e 45%, #0a1a13 100%)", fontFamily: "Inter", color: "#fff",
  }, [
    // topo: logo + marca + selo
    el("div", { display: "flex", alignItems: "center", justifyContent: "space-between" }, [
      el("div", { display: "flex", alignItems: "center", gap: 22 }, [
        el("img", { width: 96, height: 96, borderRadius: 48, boxShadow: "0 0 30px rgba(52,210,123,.45)" }, undefined, { src: logoSrc, width: 96, height: 96 }),
        el("div", { display: "flex", flexDirection: "column" }, [
          el("div", { fontSize: 22, letterSpacing: 7, color: "#b9c9c0", fontWeight: 400 }, "ECOSSISTEMA"),
          el("div", { fontSize: 34, fontWeight: 800, letterSpacing: 1.5, marginTop: 2 }, "MASTER BUSINESS"),
        ]),
      ]),
      el("div", { display: "flex", alignItems: "center", gap: 12, padding: "14px 24px", borderRadius: 40, border: "2px solid rgba(52,210,123,.45)", background: "rgba(52,210,123,.12)" }, [
        el("div", { width: 13, height: 13, borderRadius: 7, background: verde }),
        el("div", { fontSize: 21, fontWeight: 700, letterSpacing: 2.5, color: "#7fe3a8" }, "NOVA OPORTUNIDADE"),
      ]),
    ]),
    // cartão central
    el("div", { display: "flex", flexDirection: "column", marginTop: 46, padding: "44px 52px", borderRadius: 28, border: "2px solid rgba(255,255,255,.12)", background: "rgba(255,255,255,.05)" }, [
      el("div", { fontSize: 22, fontWeight: 700, letterSpacing: 6, color: verde }, (d.tipo || "Oportunidade").toUpperCase()),
      el("div", { fontSize: tam, fontWeight: 800, lineHeight: 1.08, marginTop: 18, letterSpacing: -1.5 }, titulo),
      el("div", { height: 2, background: "rgba(255,255,255,.12)", marginTop: 36, marginBottom: 30 }),
      el("div", { display: "flex", alignItems: "center", gap: 22 }, [
        el("div", { width: 76, height: 76, borderRadius: 38, background: "#1f8f52", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, fontWeight: 700 }, iniciais(d.nome)),
        el("div", { display: "flex", flexDirection: "column" }, [
          el("div", { fontSize: 21, color: "#b9c9c0" }, "Publicada por"),
          el("div", { fontSize: 29, fontWeight: 700, marginTop: 4 }, d.nome),
        ]),
      ]),
    ]),
    // botão
    el("div", { display: "flex", marginTop: "auto" }, [
      el("div", { display: "flex", padding: "24px 40px", borderRadius: 18, background: "linear-gradient(180deg,#3ad883,#1fae5e)", boxShadow: "0 0 34px rgba(52,210,123,.45)", fontSize: 29, fontWeight: 700, alignItems: "center", gap: 14 }, [
        el("div", {}, "Ver oportunidade"),
        el("svg", { width: 28, height: 28 }, [el("path", {}, undefined, { d: "M4 14h18M15 7l7 7-7 7", stroke: "#fff", "stroke-width": 3.2, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" })], { viewBox: "0 0 28 28", width: 28, height: 28 }),
      ]),
    ]),
  ]);
  const svg = await satori(arvore as never, {
    width: W, height: H,
    fonts: [{ name: "Inter", data: f4, weight: 400 }, { name: "Inter", data: f6, weight: 600 }, { name: "Inter", data: f7, weight: 700 }, { name: "Inter", data: f8, weight: 800 }],
  });
  return new Resvg(svg, { fitTo: { mode: "width", value: W } }).render().asPng();
}

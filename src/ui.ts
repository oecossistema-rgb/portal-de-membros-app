import type { CSSProperties } from "react";

// Estilos compartilhados das telas (visual estilo Apple, claro/escuro conforme o tema).
const CARD = "var(--p-card)";
export const ui: Record<string, CSSProperties> = {
  hero: { background: "transparent", padding: "0 0 18px", marginBottom: 18, borderBottom: "1px solid var(--p-line)" },
  heroInner: { maxWidth: "none", margin: 0, padding: 0 },
  heroEyebrow: { fontSize: 12.5, letterSpacing: 0, textTransform: "none", color: "var(--p-faint)", fontWeight: 500, marginBottom: 6 },
  heroTitle: { fontSize: 30, lineHeight: 1.15, fontWeight: 600, color: "var(--p-text)", margin: "0 0 6px", letterSpacing: "-0.022em" },
  heroSub: { fontSize: 14.5, lineHeight: 1.55, color: "var(--p-muted)", maxWidth: 680, margin: 0 },
  lista: { maxWidth: 980, margin: "12px 0 0", padding: "0 0 24px" },
  largo: { maxWidth: "none", margin: 0, padding: "0 0 24px" },
  // Card do Design System: fundo surface-card, borda 1px, canto radius-md, padding 20px (16px no celular, pela classe global), sem sombra.
  cartao: { background: CARD, border: "1px solid var(--border)", borderRadius: "var(--radius-md)", boxShadow: "none", padding: "var(--card-pad)", marginBottom: 12, color: "var(--text-primary)" },
  label: { fontSize: 12, lineHeight: "16px", fontWeight: 500, color: "var(--text-secondary)", display: "block", marginBottom: 4 },
  // Input do Design System: 40px, canto radius-sm, borda border-strong, fundo surface-raised (textarea cresce com min-height).
  input: { width: "100%", minHeight: "var(--control-md)", padding: "0 12px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-strong)", fontSize: 14, boxSizing: "border-box", outline: "none", fontFamily: "inherit", background: "var(--surface-raised)", color: "var(--text-primary)" },
  // Button do Design System. primary: no máximo 1 por página.
  botao: { background: "var(--accent)", color: "var(--text-on-accent)", border: "1px solid var(--accent)", borderRadius: "var(--radius-sm)", padding: "0 16px", minHeight: "var(--control-md)", fontSize: 14, fontWeight: 500, boxShadow: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4, cursor: "pointer", fontFamily: "inherit", boxSizing: "border-box" },
  botaoSecundario: { background: "transparent", color: "var(--text-primary)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", padding: "0 16px", minHeight: "var(--control-md)", fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4, boxSizing: "border-box" },
  botaoGhost: { background: "transparent", color: "var(--text-secondary)", border: "1px solid transparent", borderRadius: "var(--radius-sm)", padding: "0 16px", minHeight: "var(--control-md)", fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4, boxSizing: "border-box" },
  // secondary de 32px, para dentro de linha de lista.
  botaoLinha: { background: "transparent", color: "var(--text-primary)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", padding: "0 12px", minHeight: "var(--control-sm)", fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4, boxSizing: "border-box", whiteSpace: "nowrap" },
  botaoPerigo: { background: "transparent", color: "var(--danger)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", padding: "0 16px", minHeight: "var(--control-md)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" },
  ok: { background: "color-mix(in srgb, var(--p-accent) 10%, transparent)", border: "1px solid color-mix(in srgb, var(--p-accent) 30%, transparent)", color: "var(--p-accent-text)", borderRadius: 6, padding: "10px 13px", fontSize: 14, fontWeight: 500, marginBottom: 10 },
  erro: { background: "color-mix(in srgb, var(--p-danger) 8%, transparent)", border: "1px solid color-mix(in srgb, var(--p-danger) 30%, transparent)", color: "var(--p-danger)", borderRadius: 6, padding: "10px 13px", fontSize: 14, fontWeight: 500, marginBottom: 10 },
  aviso: { background: CARD, border: "1px solid var(--border)", borderRadius: "var(--radius-md)", padding: "var(--card-pad)", fontSize: 14.5, color: "var(--p-muted)", textAlign: "center" },
};

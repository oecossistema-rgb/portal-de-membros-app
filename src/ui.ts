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
  cartao: { background: CARD, border: "1px solid var(--p-line)", borderRadius: 10, boxShadow: "var(--p-shadow)", padding: "20px 20px", marginBottom: 12, color: "var(--p-text)" },
  label: { fontSize: 12.5, fontWeight: 500, color: "var(--p-muted)", display: "block", marginBottom: 6 },
  input: { width: "100%", padding: "10px 13px", borderRadius: 6, border: "1px solid var(--p-line2)", fontSize: 15, boxSizing: "border-box", outline: "none", fontFamily: "inherit", background: "var(--p-field)", color: "var(--p-text)" },
  botao: { background: "var(--p-accent)", color: "var(--p-on-accent)", border: "none", borderRadius: 6, padding: "0 18px", minHeight: 40, fontSize: 14.5, fontWeight: 600, boxShadow: "0 1px 0 rgba(255,255,255,.16) inset", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer", fontFamily: "inherit" },
  botaoSecundario: { background: "var(--p-card)", color: "var(--p-text)", border: "1px solid var(--p-line2)", borderRadius: 6, padding: "0 16px", minHeight: 36, fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 },
  botaoPerigo: { background: "var(--p-card)", color: "var(--p-danger)", border: "1px solid var(--p-danger-line)", borderRadius: 6, padding: "0 16px", minHeight: 36, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" },
  ok: { background: "color-mix(in srgb, var(--p-accent) 10%, transparent)", border: "1px solid color-mix(in srgb, var(--p-accent) 30%, transparent)", color: "var(--p-accent-text)", borderRadius: 6, padding: "10px 13px", fontSize: 14, fontWeight: 500, marginBottom: 10 },
  erro: { background: "color-mix(in srgb, var(--p-danger) 8%, transparent)", border: "1px solid color-mix(in srgb, var(--p-danger) 30%, transparent)", color: "var(--p-danger)", borderRadius: 6, padding: "10px 13px", fontSize: 14, fontWeight: 500, marginBottom: 10 },
  aviso: { background: CARD, border: "1px solid var(--p-line)", borderRadius: 10, padding: 20, fontSize: 14.5, color: "var(--p-muted)", textAlign: "center" },
};

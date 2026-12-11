// Janela de confirmação própria do portal (no lugar da janelinha cinza do navegador).
import { createRoot } from "react-dom/client";
import { useEffect } from "react";

type Opcoes = { ok?: string; cancelar?: string; perigo?: boolean; so_ok?: boolean };

function Janela({ msg, o, fim }: { msg: string; o: Opcoes; fim: (v: boolean) => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") fim(false); if (e.key === "Enter") fim(true); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [fim]);
  const [titulo, ...resto] = msg.split("\n\n");
  return (
    <div role="presentation" onClick={() => fim(false)} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "var(--overlay)", backdropFilter: "blur(3px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div role="alertdialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}
        style={{ width: "min(440px,100%)", background: "var(--p-card)", color: "var(--p-text)", border: "1px solid var(--p-line2)", borderRadius: 10, boxShadow: "0 24px 60px -20px rgba(0,0,0,.5)", padding: "22px 22px 18px", fontFamily: "inherit" }}>
        <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.4 }}>{titulo}</div>
        {resto.length > 0 && <div style={{ fontSize: 14, color: "var(--p-muted)", lineHeight: 1.55, marginTop: 8, whiteSpace: "pre-line" }}>{resto.join("\n\n")}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
          {!o.so_ok && <button autoFocus={o.perigo} onClick={() => fim(false)} style={{ height: 36, padding: "0 16px", borderRadius: 6, border: "1px solid var(--p-line2)", background: "var(--p-card)", color: "var(--p-text)", font: "inherit", fontSize: 14, fontWeight: 500, cursor: "pointer" }}>{o.cancelar || "Cancelar"}</button>}
          <button autoFocus={!o.perigo} onClick={() => fim(true)} style={{ height: 36, padding: "0 18px", borderRadius: 6, border: 0, background: o.perigo ? "var(--p-danger)" : "var(--p-accent)", color: o.perigo ? "var(--on-media)" : "var(--p-on-accent)", font: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{o.ok || (o.so_ok ? "Entendi" : "Confirmar")}</button>
        </div>
      </div>
    </div>
  );
}

export function confirmar(msg: string, o: Opcoes = {}): Promise<boolean> {
  return new Promise((resolve) => {
    const el = document.createElement("div"); document.body.appendChild(el);
    const raiz = createRoot(el);
    const fim = (v: boolean) => { raiz.unmount(); el.remove(); resolve(v); };
    raiz.render(<Janela msg={msg} o={o} fim={fim} />);
  });
}

export function avisar(msg: string): Promise<boolean> { return confirmar(msg, { so_ok: true }); }

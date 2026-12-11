// Cabeçalho padrão das páginas (visual novo, aprovado em 01/12/2026):
// caminho pequeno ("Equipe › Membros › Contratos"), título forte, uma linha de descrição e um único botão principal à direita.
import { useEffect, useRef, useState, type ReactNode } from "react";

export function Cabecalho({ caminho, titulo, descricao, acao }: { caminho?: string[]; titulo: string; descricao?: string; acao?: ReactNode }) {
  return (
    <header className="cab">
      <style>{CSS_CAB}</style>
      <div className="cab-txt">
        {caminho && caminho.length > 0 && (
          <nav className="cab-caminho" aria-label="Você está em">
            {caminho.map((c, i) => <span key={i}>{i > 0 && <span className="cab-sep">›</span>}{c}</span>)}
          </nav>
        )}
        <h1 className="cab-titulo">{titulo}</h1>
        {descricao && <p className="cab-desc">{descricao}</p>}
      </div>
      {acao && <div className="cab-acao">{acao}</div>}
    </header>
  );
}

// Etiqueta de situação (ex.: "Em revisão"), com fundo suave da mesma cor do texto.
export function Etiqueta({ cor, children }: { cor: string; children: ReactNode }) {
  return <span className="cab-etiqueta" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 6, border: "1px solid", whiteSpace: "nowrap", lineHeight: 1.4, color: cor, background: `color-mix(in srgb, ${cor} 12%, transparent)`, borderColor: `color-mix(in srgb, ${cor} 30%, transparent)` }}>{children}</span>;
}

const CSS_CAB = `
.cab{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:0 0 18px;margin-bottom:18px;border-bottom:1px solid var(--p-line)}
.cab-txt{min-width:0;flex:1 1 320px}
.cab-caminho{font-size:12.5px;font-weight:500;color:var(--p-faint);display:flex;flex-wrap:wrap;gap:0;margin-bottom:6px}
.cab-caminho>span:last-child{color:var(--p-muted)}
.cab-sep{margin:0 8px;opacity:.6}
.cab-titulo{font-size:30px;line-height:1.15;font-weight:600;letter-spacing:-.022em;color:var(--p-text);margin:0}
.cab-desc{font-size:14.5px;line-height:1.5;color:var(--p-muted);margin:4px 0 0;max-width:680px}
.cab-acao{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.cab-etiqueta{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;padding:2px 8px;border-radius:4px;border:1px solid;white-space:nowrap}
.pv-conteudo > .cab{margin-bottom:0}
@media (max-width:700px){.cab-titulo{font-size:24px}.cab{padding-bottom:14px;margin-bottom:14px}}
`;

// Abas internas de uma página (componente Tabs do Design System, revisão de 11/12/2026): botões contornados de 34px;
// a selecionada fica com contorno e brilho no destaque. No celular rolam de lado, com degradê na borda direita enquanto houver mais abas.
export function Abas<T extends string>({ itens, ativa, onTrocar }: { itens: readonly (readonly [T, string, number?])[]; ativa: T; onTrocar: (id: T) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mais, setMais] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const medir = () => setMais(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    medir();
    el.addEventListener("scroll", medir, { passive: true });
    const ro = new ResizeObserver(medir); ro.observe(el);
    return () => { el.removeEventListener("scroll", medir); ro.disconnect(); };
  }, [itens.length]);
  return (
    <div className={`abas-caixa${mais ? " mais" : ""}`}>
      <style>{CSS_ABAS}</style>
      <div className="abas" role="tablist" ref={ref}>
        {itens.map(([id, rotulo, n]) => (
          <button key={id} role="tab" aria-selected={ativa === id} className={`aba${ativa === id ? " on" : ""}`} onClick={() => onTrocar(id)}>
            {rotulo}{n !== undefined && <span className="aba-n">{n}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
const CSS_ABAS = `
.abas-caixa{position:relative;margin:0 0 18px}
.abas-caixa::after{content:"";position:absolute;top:0;right:0;bottom:0;width:48px;pointer-events:none;background:linear-gradient(90deg,transparent,var(--bg-page));opacity:0;transition:opacity .15s}
.abas-caixa.mais::after{opacity:1}
.abas{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:4px 3px}
.abas::-webkit-scrollbar{display:none}
.aba{box-sizing:border-box;height:34px;padding:0 14px;border-radius:8px;background:transparent;border:1px solid var(--border);font:inherit;font-size:13px;line-height:18px;font-weight:500;color:var(--text-secondary);cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:6px;flex:none;transition:border-color .15s,color .15s,box-shadow .15s}
.aba:hover{border-color:var(--border-strong);color:var(--text-primary);filter:none}
.aba.on,.aba:focus-visible{border-color:var(--accent);color:var(--text-primary);box-shadow:0 0 0 3px color-mix(in srgb, var(--accent) 25%, transparent);outline:none}
:root[data-tema="claro"] .aba.on,:root[data-tema="claro"] .aba:focus-visible{border-color:var(--accent-text)}
.aba-n{font-size:12px;font-weight:500;color:var(--text-secondary);opacity:.75;font-variant-numeric:tabular-nums}
`;

// Botão "⋯" com as ações secundárias (visual novo): a tela mostra só a ação principal; o resto fica aqui.
export function MaisAcoes({ itens, rotulo = "Mais ações" }: { itens: { t: string; f: () => void; perigo?: boolean; desligado?: boolean }[]; rotulo?: string }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("click", f); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("click", f); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  if (!itens.length) return null;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <style>{CSS_MAIS}</style>
      <button className="mais-btn" aria-label={rotulo} title={rotulo} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>⋯</button>
      {aberto && (
        <div className="mais-menu" role="menu">
          {itens.map((i) => <button key={i.t} role="menuitem" disabled={i.desligado} className={i.perigo ? "perigo" : ""} onClick={() => { setAberto(false); i.f(); }}>{i.t}</button>)}
        </div>
      )}
    </div>
  );
}
const CSS_MAIS = `
.mais-btn{width:36px;height:36px;border-radius:6px;font-size:17px !important;border:1px solid var(--p-line2);background:var(--p-card);color:var(--p-text);font-size:19px;line-height:1;cursor:pointer;flex:none}
.mais-btn:hover{background:var(--p-card2)}
.mais-menu{position:absolute;right:0;top:42px;min-width:230px;background:var(--p-card);border:1px solid var(--p-line2);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.28);padding:4px;z-index:20;display:flex;flex-direction:column}
.mais-menu button{background:none;border:0;text-align:left;padding:9px 12px;border-radius:4px;font:inherit;font-size:14px;color:var(--p-text);cursor:pointer}
.mais-menu button:hover:not(:disabled){background:var(--p-card2)}
.mais-menu button:disabled{opacity:.5;cursor:default}
.mais-menu button.perigo{color:var(--p-danger)}
`;

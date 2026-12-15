// Cabeçalho padrão das páginas (visual novo, aprovado em 01/12/2026):
// caminho pequeno ("Equipe › Membros › Contratos"), título forte, uma linha de descrição e um único botão principal à direita.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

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
      <div className="cab-acao" id="cab-acao">{acao}</div>
    </header>
  );
}

// Ação da página no topo (Design System: o único botão principal fica no canto direito do PageHeader).
// A tela que tem o botão o coloca aqui de dentro dela; ele aparece no cabeçalho da página.
export function AcaoTopo({ children }: { children: ReactNode }) {
  const [alvo, setAlvo] = useState<HTMLElement | null>(null);
  useEffect(() => { setAlvo(document.getElementById("cab-acao")); }, []);
  return alvo ? createPortal(children, alvo) : null;
}

// Selo de status (StatusBadge do Design System): 22px, borda 1px, ponto de 6px e texto na cor do status. Sempre com texto.
export function Etiqueta({ cor, children }: { cor: string; children: ReactNode }) {
  return <span className="cab-etiqueta" style={{ color: cor }}><i style={{ background: cor }} />{children}</span>;
}

const CSS_CAB = `
.cab{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:0;margin-bottom:var(--space-6)}
.cab-txt{min-width:0;flex:1 1 320px}
.cab-caminho{font-size:13px;line-height:20px;font-weight:400;color:var(--text-secondary);display:flex;flex-wrap:wrap;gap:0;margin-bottom:4px}
.cab-sep{margin:0 8px;opacity:.6}
.cab-titulo{font-size:24px;line-height:32px;font-weight:600;letter-spacing:0;color:var(--text-primary);margin:0}
.cab-desc{font-size:13px;line-height:20px;color:var(--text-secondary);margin:2px 0 0;max-width:680px}
.cab-acao{display:flex;gap:var(--space-2);align-items:center;flex-wrap:wrap}
.cab-acao:empty{display:none}
.cab-etiqueta{display:inline-flex;align-items:center;gap:6px;height:22px;box-sizing:border-box;padding:0 8px;border-radius:var(--radius-sm);border:1px solid var(--border);background:transparent;font-size:12px;line-height:16px;font-weight:500;white-space:nowrap}
.cab-etiqueta i{width:6px;height:6px;border-radius:50%;flex:none}
.pv-conteudo > .cab{margin-bottom:0}
@media (max-width:767px){.cab-acao{flex:1 1 100%}.cab-acao > *{flex:1 1 100%}}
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
export function MaisAcoes({ itens, rotulo = "Mais ações", pequeno, texto }: { itens: { t: string; f: () => void; perigo?: boolean; desligado?: boolean }[]; rotulo?: string; pequeno?: boolean; texto?: string }) {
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
      {texto ? <button className="pv-btn2" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>{texto}</button>
        : <button className={"mais-btn" + (pequeno ? " sm" : "")} aria-label={rotulo} title={rotulo} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>⋯</button>}
      {aberto && (
        <div className="mais-menu" role="menu">
          {itens.map((i) => <button key={i.t} role="menuitem" disabled={i.desligado} className={i.perigo ? "perigo" : ""} onClick={() => { setAberto(false); i.f(); }}>{i.t}</button>)}
        </div>
      )}
    </div>
  );
}
const CSS_MAIS = `
.mais-btn{width:var(--control-md);height:var(--control-md);box-sizing:border-box;border-radius:var(--radius-sm);font-size:17px !important;border:1px solid var(--border-strong);background:transparent;color:var(--text-primary);line-height:1;cursor:pointer;flex:none}
.mais-btn.sm{width:var(--control-sm);height:var(--control-sm);border-color:transparent;color:var(--text-secondary)}
.mais-btn:hover{border-color:var(--text-secondary);filter:none}.mais-btn.sm:hover{background:var(--surface-raised)}
.mais-menu{position:absolute;right:0;top:calc(100% + 4px);min-width:230px;background:var(--p-card);border:1px solid var(--p-line2);border-radius:var(--radius-md);box-shadow:var(--shadow-overlay);padding:4px;z-index:20;display:flex;flex-direction:column}
.mais-menu button{background:none;border:0;text-align:left;padding:9px 12px;border-radius:4px;font:inherit;font-size:14px;color:var(--p-text);cursor:pointer}
.mais-menu button:hover:not(:disabled){background:var(--p-card2)}
.mais-menu button:disabled{opacity:.5;cursor:default}
.mais-menu button.perigo{color:var(--p-danger)}
`;

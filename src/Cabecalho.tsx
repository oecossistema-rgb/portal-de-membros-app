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
  return <span className="cab-etiqueta" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 100, border: "1px solid", whiteSpace: "nowrap", lineHeight: 1.4, color: cor, background: `color-mix(in srgb, ${cor} 12%, transparent)`, borderColor: `color-mix(in srgb, ${cor} 30%, transparent)` }}>{children}</span>;
}

const CSS_CAB = `
.cab{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:0 0 18px;margin-bottom:18px;border-bottom:1px solid var(--p-line)}
.cab-txt{min-width:0;flex:1 1 320px}
.cab-caminho{font-size:12.5px;font-weight:500;color:var(--p-faint);display:flex;flex-wrap:wrap;gap:0;margin-bottom:6px}
.cab-caminho>span:last-child{color:var(--p-muted)}
.cab-sep{margin:0 8px;opacity:.6}
.cab-titulo{font-size:26px;line-height:1.15;font-weight:600;letter-spacing:-.022em;color:var(--p-text);margin:0}
.cab-desc{font-size:14px;line-height:1.5;color:var(--p-muted);margin:4px 0 0;max-width:680px}
.cab-acao{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.cab-etiqueta{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;padding:2px 8px;border-radius:6px;border:1px solid;white-space:nowrap}
.pv-conteudo > .cab{margin-bottom:0}
@media (max-width:700px){.cab-titulo{font-size:24px}.cab{padding-bottom:14px;margin-bottom:14px}}
`;

// Abas internas de uma página (visual novo): sublinhado verde, sem botões em pílula. Rola de lado no celular.
export function Abas<T extends string>({ itens, ativa, onTrocar }: { itens: readonly (readonly [T, string, number?])[]; ativa: T; onTrocar: (id: T) => void }) {
  return (
    <div className="abas" role="tablist">
      <style>{CSS_ABAS}</style>
      {itens.map(([id, rotulo, n]) => (
        <button key={id} role="tab" aria-selected={ativa === id} className={`aba${ativa === id ? " on" : ""}`} onClick={() => onTrocar(id)}>
          {rotulo}{n !== undefined && <span className="aba-n">{n}</span>}
        </button>
      ))}
    </div>
  );
}
const CSS_ABAS = `
.abas{display:flex;gap:4px;border-bottom:1px solid var(--p-line);margin:0 0 18px;overflow-x:auto;scrollbar-width:none}
.abas::-webkit-scrollbar{display:none}
.aba{background:none;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;padding:10px 14px 11px;font:inherit;font-size:14.5px;font-weight:600;color:var(--p-muted);cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:6px}
.aba:hover{color:var(--p-text)}
.aba.on{color:var(--p-text);border-bottom-color:var(--p-accent)}
.aba-n{font-size:11.5px;font-weight:700;background:color-mix(in srgb, var(--p-text) 7%, transparent);color:var(--p-text2);border-radius:100px;padding:1px 8px;font-variant-numeric:tabular-nums}
.aba.on .aba-n{background:var(--p-accent-bg);color:var(--p-accent-text)}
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
.mais-btn{width:30px;height:30px;border-radius:7px;font-size:16px !important;border:1px solid var(--p-line2);background:var(--p-card);color:var(--p-text);font-size:19px;line-height:1;cursor:pointer;flex:none}
.mais-btn:hover{background:var(--p-card2)}
.mais-menu{position:absolute;right:0;top:36px;min-width:220px;background:var(--p-card);border:1px solid var(--p-line2);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.28);padding:4px;z-index:20;display:flex;flex-direction:column}
.mais-menu button{background:none;border:0;text-align:left;padding:7px 10px;border-radius:6px;font:inherit;font-size:13px;color:var(--p-text);cursor:pointer}
.mais-menu button:hover:not(:disabled){background:var(--p-card2)}
.mais-menu button:disabled{opacity:.5;cursor:default}
.mais-menu button.perigo{color:var(--p-danger)}
`;

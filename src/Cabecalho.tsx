// Cabeçalho padrão das páginas (visual novo, aprovado em 01/12/2026):
// caminho pequeno ("Equipe › Membros › Contratos"), título forte, uma linha de descrição e um único botão principal à direita.
import type { ReactNode } from "react";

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
.cab{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:4px 0 20px;margin-bottom:20px;border-bottom:1px solid var(--p-line)}
.cab-txt{min-width:0;flex:1 1 320px}
.cab-caminho{font-size:12.5px;font-weight:600;color:var(--p-muted);display:flex;flex-wrap:wrap;gap:0;margin-bottom:8px;letter-spacing:.01em}
.cab-caminho>span:last-child{color:var(--p-accent-text)}
.cab-sep{margin:0 8px;opacity:.6}
.cab-titulo{font-size:30px;line-height:1.12;font-weight:750;letter-spacing:-.025em;color:var(--p-text);margin:0}
.cab-desc{font-size:15px;line-height:1.5;color:var(--p-muted);margin:6px 0 0;max-width:720px}
.cab-acao{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.cab-etiqueta{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;padding:3px 10px;border-radius:100px;border:1px solid;white-space:nowrap}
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
.aba{background:none;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;padding:10px 14px;font:inherit;font-size:14.5px;font-weight:600;color:var(--p-muted);cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:7px}
.aba:hover{color:var(--p-text)}
.aba.on{color:var(--p-text);border-bottom-color:var(--p-accent)}
.aba-n{font-size:11.5px;font-weight:700;background:var(--p-card2);color:var(--p-text2);border-radius:100px;padding:1px 7px}
.aba.on .aba-n{background:var(--p-accent-bg);color:var(--p-accent-text)}
`;

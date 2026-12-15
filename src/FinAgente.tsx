// Agente do Financeiro (15/12/2026): especialista no Financeiro do portal.
// Mostra o relatório do dia (aula), os pontos que ele encontrou com a explicação de cada um, o que ele resolveu sozinho,
// e o campo "Pergunte ao agente". A equipe marca Resolvido/Ignorar e pode ensinar regras novas.
// O agente nunca envia nada a membro.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { Etiqueta } from "./Cabecalho";

type Achado = { id: string; membro_id: string | null; tipo: string; gravidade: "alta" | "media" | "baixa"; titulo: string; detalhe: string | null; sugestao: string | null; explicacao: string | null; status: string; criado_em: string; resolvido_em: string | null };
type Exec = { rodou_em: string; resumo: string | null; abertos: number | null };
type Conversa = { p: string; r: string };

const GRAV: Record<string, { t: string; cor: string }> = {
  alta: { t: "Prioridade", cor: "var(--danger)" }, media: { t: "Atenção", cor: "var(--warning)" }, baixa: { t: "Acompanhar", cor: "var(--text-secondary)" },
};
const ORDEM = { alta: 0, media: 1, baixa: 2 } as const;
const quando = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Bahia", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const CSS = `
.ag-card{background:var(--surface-card);border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--card-pad,20px);margin:0 0 16px}
.ag-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
.ag-tit{font-size:16px;font-weight:600;margin:0}
.ag-sub{font-size:13px;color:var(--text-secondary);margin:2px 0 0}
.ag-resumo{white-space:pre-wrap;font-size:14px;line-height:22px;margin:12px 0 0;color:var(--text-primary)}
.ag-n{display:flex;gap:16px;flex-wrap:wrap;margin-top:12px;font-size:13px;color:var(--text-secondary)}
.ag-n b{font-size:20px;color:var(--text-primary);font-weight:600;margin-right:4px}
.ag-item{border-top:1px solid var(--border);padding:14px 0;display:flex;flex-direction:column;gap:6px}
.ag-item:first-child{border-top:0}
.ag-item-t{font-size:14px;font-weight:600;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ag-item p{margin:0;font-size:13px;line-height:20px;color:var(--text-secondary)}
.ag-item .ag-exp{color:var(--text-primary)}
.ag-acoes{display:flex;gap:8px;flex-wrap:wrap;margin-top:2px}
.ag-chat{display:flex;flex-direction:column;gap:10px}
.ag-msg{font-size:14px;line-height:22px;white-space:pre-wrap;padding:10px 12px;border-radius:var(--radius-sm)}
.ag-msg.p{background:var(--surface-raised);align-self:flex-end;max-width:85%}
.ag-msg.r{border:1px solid var(--border)}
.ag-filtro{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 8px}
`;

// Cartão curto no topo do Financeiro (primeira dobra): o resumo do dia e quantos pontos estão abertos.
export function AgenteResumo({ onAbrir }: { onAbrir: () => void }) {
  const [ex, setEx] = useState<Exec | null>(null);
  const [n, setN] = useState<{ alta: number; total: number } | null>(null);
  useEffect(() => {
    supabase.from("financeiro_agente_execucoes").select("rodou_em,resumo,abertos").order("rodou_em", { ascending: false }).limit(1)
      .then(({ data }) => setEx(((data || [])[0] as Exec) || null));
    supabase.from("financeiro_agente_achados").select("gravidade").eq("status", "aberto")
      .then(({ data }) => { const l = (data || []) as { gravidade: string }[]; setN({ alta: l.filter((x) => x.gravidade === "alta").length, total: l.length }); });
  }, []);
  if (!ex && !n?.total) return null;
  const linhas = (ex?.resumo || "").split("\n").filter((l) => l.trim()).slice(0, 3).join("\n");
  return (
    <div className="ag-card">
      <style>{CSS}</style>
      <div className="ag-top">
        <div><p className="ag-tit">Agente do Financeiro</p><p className="ag-sub">{ex ? `Relatório de ${quando(ex.rodou_em)}` : "Ainda sem relatório"}</p></div>
        <button style={ui.botaoSecundario} onClick={onAbrir}>Ver tudo e perguntar</button>
      </div>
      {n && <div className="ag-n"><span><b>{n.total}</b>pontos abertos</span><span><b style={{ color: n.alta ? "var(--danger)" : undefined }}>{n.alta}</b>prioridades</span></div>}
      {linhas && <p className="ag-resumo">{linhas}</p>}
    </div>
  );
}

export function AgentePainel({ podeEditar, onAbrirMembro }: { podeEditar: boolean; onAbrirMembro: (membroId: string) => void }) {
  const [ex, setEx] = useState<Exec | null>(null);
  const [itens, setItens] = useState<Achado[] | null>(null);
  const [filtro, setFiltro] = useState<"aberto" | "feito" | "fechado">("aberto");
  const [pergunta, setPergunta] = useState("");
  const [conversa, setConversa] = useState<Conversa[]>([]);
  const [pensando, setPensando] = useState(false);
  const [rodando, setRodando] = useState(false);
  const [ensinar, setEnsinar] = useState<{ titulo: string; texto: string } | null>(null);
  const [msg, setMsg] = useState("");

  async function carregar() {
    const [{ data: e }, { data: a }] = await Promise.all([
      supabase.from("financeiro_agente_execucoes").select("rodou_em,resumo,abertos").order("rodou_em", { ascending: false }).limit(1),
      supabase.from("financeiro_agente_achados").select("id,membro_id,tipo,gravidade,titulo,detalhe,sugestao,explicacao,status,criado_em,resolvido_em").order("atualizado_em", { ascending: false }).limit(300),
    ]);
    setEx(((e || [])[0] as Exec) || null); setItens((a || []) as Achado[]);
  }
  useEffect(() => { carregar(); }, []);

  async function marcar(a: Achado, st: string) {
    await supabase.rpc("financeiro_agente_marcar", { p_id: a.id, p_status: st });
    carregar();
  }
  async function perguntar() {
    const p = pergunta.trim(); if (p.length < 3 || pensando) return;
    setPensando(true); setMsg("");
    const { data, error } = await supabase.functions.invoke("financeiro-agente", { body: { modo: "pergunta", pergunta: p, historico: conversa } });
    setPensando(false);
    const r = data as { resposta?: string; erro?: string } | null;
    if (error || !r?.resposta) return setMsg(r?.erro || "O agente não conseguiu responder agora. Tente de novo.");
    setConversa((c) => [...c, { p, r: r.resposta as string }]); setPergunta("");
  }
  async function rodar() {
    setRodando(true); setMsg("");
    const { data, error } = await supabase.functions.invoke("financeiro-agente", { body: { modo: "rodar" } });
    setRodando(false);
    if (error || !(data as { ok?: boolean })?.ok) return setMsg((data as { erro?: string })?.erro || "Não foi possível rodar agora.");
    carregar();
  }
  async function salvarEnsino() {
    if (!ensinar) return;
    const { data } = await supabase.rpc("financeiro_agente_ensinar", { p_titulo: ensinar.titulo, p_texto: ensinar.texto });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) return setMsg(r?.erro || "Não foi possível salvar.");
    setEnsinar(null); setMsg("Guardado. O agente passa a usar isso nas próximas análises e respostas.");
  }

  const lista = (itens || []).filter((a) => filtro === "aberto" ? a.status === "aberto" && a.tipo !== "feito" : filtro === "feito" ? a.tipo === "feito" : a.status !== "aberto" && a.tipo !== "feito")
    .sort((a, b) => filtro === "aberto" ? ORDEM[a.gravidade] - ORDEM[b.gravidade] || a.titulo.localeCompare(b.titulo) : (b.resolvido_em || b.criado_em).localeCompare(a.resolvido_em || a.criado_em));
  const n = (f: typeof filtro) => (itens || []).filter((a) => f === "aberto" ? a.status === "aberto" && a.tipo !== "feito" : f === "feito" ? a.tipo === "feito" : a.status !== "aberto" && a.tipo !== "feito").length;

  return (
    <div>
      <style>{CSS}</style>
      <div className="ag-card">
        <div className="ag-top">
          <div><p className="ag-tit">Relatório do dia</p><p className="ag-sub">{ex ? `Gerado em ${quando(ex.rodou_em)} · roda sozinho todo dia às 6h30` : "Roda sozinho todo dia às 6h30"}</p></div>
          <div className="ag-acoes">
            {podeEditar && <button style={ui.botaoSecundario} disabled={rodando} onClick={rodar}>{rodando ? "Analisando… (até 1 min)" : "Rodar agora"}</button>}
            {podeEditar && <button style={ui.botaoGhost} onClick={() => setEnsinar({ titulo: "", texto: "" })}>Ensinar o agente</button>}
          </div>
        </div>
        {ex?.resumo ? <p className="ag-resumo">{ex.resumo}</p> : <p className="ag-sub" style={{ marginTop: 12 }}>O primeiro relatório aparece aqui depois da primeira análise.</p>}
        {ensinar && <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
          <input style={ui.input} placeholder="Assunto (ex.: Hospedagem da Imersão)" value={ensinar.titulo} onChange={(e) => setEnsinar({ ...ensinar, titulo: e.target.value })} />
          <textarea style={{ ...ui.input, minHeight: 90, fontFamily: "inherit" }} placeholder="Explique a regra ou o caso como você explicaria para alguém novo na equipe." value={ensinar.texto} onChange={(e) => setEnsinar({ ...ensinar, texto: e.target.value })} />
          <div className="ag-acoes"><button style={ui.botao} onClick={salvarEnsino}>Guardar</button><button style={ui.botaoGhost} onClick={() => setEnsinar(null)}>Cancelar</button></div>
        </div>}
        {msg && <p className="ag-sub" style={{ marginTop: 10 }}>{msg}</p>}
      </div>

      <div className="ag-card">
        <p className="ag-tit">Pergunte ao agente</p>
        <p className="ag-sub">Ex.: "Por que o Adonias está em dia?", "Quanto falta receber da Camila e por quê?", "Como funciona a renovação EXCLUSIVE?"</p>
        <div className="ag-chat" style={{ marginTop: 12 }}>
          {conversa.map((c, i) => <div key={i} className="ag-chat"><div className="ag-msg p">{c.p}</div><div className="ag-msg r">{c.r}</div></div>)}
          <div style={{ display: "flex", gap: 8 }}>
            <input style={{ ...ui.input, flex: 1 }} placeholder="Escreva sua pergunta" value={pergunta} onChange={(e) => setPergunta(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") perguntar(); }} />
            <button style={ui.botao} disabled={pensando || pergunta.trim().length < 3} onClick={perguntar}>{pensando ? "Pensando…" : "Perguntar"}</button>
          </div>
        </div>
      </div>

      <div className="ag-card">
        <div className="ag-filtro">
          {([["aberto", "Pontos abertos"], ["feito", "O que o agente fez"], ["fechado", "Resolvidos e ignorados"]] as const).map(([k, t]) =>
            <button key={k} style={filtro === k ? ui.botaoSecundario : ui.botaoGhost} onClick={() => setFiltro(k)}>{t} · {n(k)}</button>)}
        </div>
        {itens === null ? <p className="ag-sub">Carregando…</p> : !lista.length ? <p className="ag-sub">Nada aqui.</p> : lista.map((a) => (
          <div key={a.id} className="ag-item">
            <div className="ag-item-t">{a.tipo !== "feito" && <Etiqueta cor={GRAV[a.gravidade].cor}>{GRAV[a.gravidade].t}</Etiqueta>}{a.titulo}</div>
            {a.detalhe && <p>{a.detalhe}</p>}
            {a.explicacao && <p className="ag-exp">{a.explicacao}</p>}
            {a.sugestao && a.status === "aberto" && <p><b>O que fazer:</b> {a.sugestao}</p>}
            {a.status !== "aberto" && a.tipo !== "feito" && <p>{a.status === "resolvido" ? "Resolvido" : "Ignorado"}{a.resolvido_em ? ` em ${quando(a.resolvido_em)}` : ""}</p>}
            <div className="ag-acoes">
              {a.membro_id && <button style={ui.botaoSecundario} onClick={() => onAbrirMembro(a.membro_id as string)}>Abrir membro</button>}
              {podeEditar && a.tipo !== "feito" && (a.status === "aberto"
                ? <><button style={ui.botaoGhost} onClick={() => marcar(a, "resolvido")}>Resolvido</button><button style={ui.botaoGhost} onClick={() => marcar(a, "ignorado")}>Ignorar</button></>
                : <button style={ui.botaoGhost} onClick={() => marcar(a, "aberto")}>Reabrir</button>)}
            </div>
          </div>))}
      </div>
    </div>
  );
}

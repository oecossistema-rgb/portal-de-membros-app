// Equipe › Agente (09/12/2026): o agente da Administração, etapa 1 (só consulta).
// Liberado só para a diretoria (portal_config.agente_admin.membros). Conversa por texto;
// para falar, usa-se o microfone do teclado do celular ou do computador (ditado do aparelho).
import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

type Msg = { de: "eu" | "agente"; texto: string; consultou?: string[]; erro?: boolean };
const GUARDA = "portal-agente-admin:conversa";
const SUGESTOES = [
  "Como está o portal hoje?",
  "Quem ainda não acessou o portal?",
  "Como estão as mensagens do próximo evento?",
  "Quem confirmou presença na Growth Session?",
  "O que o chat de ajuda não soube responder?",
  "Contratos parados ou vencendo",
];
const NOMES: Record<string, string> = {
  panorama: "números do portal", membros: "membros", eventos: "eventos", mensagens_programadas: "mensagens programadas",
  disparos_whatsapp: "disparos", chat_suporte: "chat de ajuda", contratos: "contratos", financeiro: "financeiro",
  reunioes: "reuniões", saude_sistema: "saúde do sistema", atividades_equipe: "atividades da equipe", indicacoes: "indicações",
};

export function useAgenteLiberado(ativo: boolean) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!ativo) return;
    supabase.rpc("agente_admin_liberado").then(({ data }) => setOk(data === true), () => setOk(false));
  }, [ativo]);
  return ok;
}

// Negrito (**x**) e listas ("- x") do texto do agente, sem HTML solto.
function Texto({ t }: { t: string }) {
  const linhas = t.split("\n");
  const neg = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => p.startsWith("**") && p.endsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : <span key={i}>{p}</span>);
  const out: JSX.Element[] = [];
  let lista: string[] = [];
  const fecha = () => { if (lista.length) { out.push(<ul key={`u${out.length}`}>{lista.map((l, i) => <li key={i}>{neg(l)}</li>)}</ul>); lista = []; } };
  linhas.forEach((l) => {
    const m = l.match(/^\s*[-•*]\s+(.*)$/);
    if (m) { lista.push(m[1]); return; }
    fecha();
    if (l.trim()) out.push(<p key={`p${out.length}`}>{neg(l.replace(/^#+\s*/, ""))}</p>);
  });
  fecha();
  return <>{out}</>;
}

export function AgenteAdmin() {
  const liberado = useAgenteLiberado(true);
  const [conversa, setConversa] = useState<Msg[]>(() => { try { return JSON.parse(sessionStorage.getItem(GUARDA) || "[]"); } catch { return []; } });
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { try { sessionStorage.setItem(GUARDA, JSON.stringify(conversa.slice(-30))); } catch { /* */ } fim.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [conversa, pensando]);

  async function perguntar(p: string) {
    const pergunta = p.trim();
    if (!pergunta || pensando) return;
    const historico = conversa.filter((m) => !m.erro).slice(-8).map((m) => ({ de: m.de, texto: m.texto }));
    setConversa((c) => [...c, { de: "eu", texto: pergunta }]);
    setTexto(""); setPensando(true);
    const { data, error } = await supabase.functions.invoke("agente-admin", { body: { pergunta, historico } });
    setPensando(false);
    if (error || !data?.resposta) {
      setConversa((c) => [...c, { de: "agente", texto: data?.erro || "Não consegui responder agora. Tente de novo em instantes.", erro: true }]);
    } else {
      setConversa((c) => [...c, { de: "agente", texto: data.resposta, consultou: data.consultou }]);
    }
    campo.current?.focus();
  }

  if (!liberado) return <div className="ag-vazio">O agente está liberado só para a diretoria.</div>;

  return (
    <div className="ag">
      <style>{CSS}</style>
      <div className="ag-aviso">
        <b>Etapa 1: só consulta.</b> O agente lê os dados do portal e responde. Ele ainda não altera nada nem envia mensagens.
        Para falar em vez de digitar, use o microfone do teclado do celular ou do computador.
      </div>

      <div className="ag-conversa">
        {conversa.length === 0 && (
          <div className="ag-inicio">
            <h3>Pergunte sobre o portal</h3>
            <p>Membros, acessos, eventos, mensagens programadas, disparos, chat de ajuda, contratos, financeiro, reuniões e a saúde do sistema.</p>
            <div className="ag-sug">{SUGESTOES.map((s) => <button key={s} onClick={() => perguntar(s)}>{s}</button>)}</div>
          </div>
        )}
        {conversa.map((m, i) => (
          <div key={i} className={`ag-msg ${m.de}${m.erro ? " erro" : ""}`}>
            {m.de === "agente" ? <Texto t={m.texto} /> : <p>{m.texto}</p>}
            {m.consultou && m.consultou.length > 0 && <small>Consultou: {m.consultou.map((c) => NOMES[c] || c).join(", ")}</small>}
          </div>
        ))}
        {pensando && <div className="ag-msg agente pensando"><span /><span /><span /></div>}
        <div ref={fim} />
      </div>

      <form className="ag-campo" onSubmit={(e) => { e.preventDefault(); perguntar(texto); }}>
        <textarea ref={campo} value={texto} rows={1} placeholder="Escreva a sua pergunta…" maxLength={1500}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); perguntar(texto); } }} />
        <button type="submit" disabled={!texto.trim() || pensando}>Perguntar</button>
      </form>
      {conversa.length > 0 && <button className="ag-limpar" onClick={() => setConversa([])}>Começar uma conversa nova</button>}
    </div>
  );
}

const CSS = `
.ag{ max-width:860px; display:flex; flex-direction:column; gap:16px }
.ag-vazio{ color:var(--p-muted); font-size:15px }
.ag-aviso{ background:var(--p-accent-bg); border:1px solid var(--p-line); border-radius:10px; padding:14px 16px; font-size:14px; line-height:1.5; color:var(--p-text) }
.ag-conversa{ display:flex; flex-direction:column; gap:12px; min-height:260px }
.ag-inicio{ background:var(--p-card); border:1px solid var(--p-line); border-radius:10px; padding:22px; box-shadow:var(--p-shadow) }
.ag-inicio h3{ margin:0 0 6px; font-size:19px; color:var(--p-text) }
.ag-inicio p{ margin:0 0 16px; color:var(--p-muted); font-size:14.5px; line-height:1.5 }
.ag-sug{ display:flex; flex-wrap:wrap; gap:8px }
.ag-sug button{ background:var(--p-card); border:1px solid var(--p-line); border-radius:8px; padding:9px 13px; font:inherit; font-size:14px; color:var(--p-text); cursor:pointer }
.ag-sug button:hover{ border-color:var(--p-accent); color:var(--p-accent-text) }
.ag-msg{ max-width:88%; border-radius:10px; padding:12px 16px; font-size:15px; line-height:1.55; color:var(--p-text) }
.ag-msg p{ margin:0 0 6px } .ag-msg p:last-of-type{ margin-bottom:0 }
.ag-msg ul{ margin:4px 0 8px; padding-left:20px } .ag-msg li{ margin:3px 0 }
.ag-msg small{ display:block; margin-top:8px; font-size:12px; color:var(--p-muted) }
.ag-msg.eu{ align-self:flex-end; background:var(--p-accent); color:var(--p-on-accent) }
.ag-msg.agente{ align-self:flex-start; background:var(--p-card); border:1px solid var(--p-line); box-shadow:var(--p-shadow) }
.ag-msg.erro{ border-color:var(--p-danger) }
.ag-msg.pensando{ display:flex; gap:5px; padding:16px }
.ag-msg.pensando span{ width:7px; height:7px; border-radius:50%; background:var(--p-muted); animation:agp 1s infinite ease-in-out }
.ag-msg.pensando span:nth-child(2){ animation-delay:.15s } .ag-msg.pensando span:nth-child(3){ animation-delay:.3s }
@keyframes agp{ 0%,80%,100%{ opacity:.25 } 40%{ opacity:1 } }
.ag-campo{ position:sticky; bottom:12px; display:flex; gap:10px; align-items:flex-end; background:var(--p-card); border:1.5px solid var(--p-line); border-radius:10px; padding:10px; box-shadow:var(--p-shadow) }
.ag-campo:focus-within{ border-color:var(--p-accent) }
.ag-campo textarea{ flex:1; border:0; outline:0; resize:none; background:transparent; font:inherit; font-size:15.5px; color:var(--p-text); padding:8px 6px; max-height:160px; field-sizing:content }
.ag-campo button{ background:var(--p-accent); color:var(--p-on-accent); border:0; border-radius:8px; padding:11px 18px; font:inherit; font-weight:700; font-size:14.5px; cursor:pointer }
.ag-campo button:disabled{ opacity:.45; cursor:default }
.ag-limpar{ align-self:flex-start; background:none; border:0; padding:0; font:inherit; font-size:13.5px; color:var(--p-muted); text-decoration:underline; cursor:pointer }
`;

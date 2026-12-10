// Chat de suporte do membro (aprovado em 09/12/2026), em 3 camadas:
//  1) menu de assuntos e artigos da Central de Ajuda, sem IA (custo zero), com "Me leva lá";
//  2) pergunta livre: a IA responde só com base nos artigos (limite por dia e teto de gasto no mês);
//  3) quando não resolve: "Falar com a equipe" (cai em WhatsApp › Conversas) ou "Agendar uma reunião".
import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { ASSUNTOS, type Artigo } from "./CentralAjuda";
import { Ic } from "./Visao";

type Msg =
  | { de: "bot"; texto: string; artigos?: Artigo[]; saida?: boolean }
  | { de: "eu"; texto: string }
  | { de: "artigo"; artigo: Artigo }
  | { de: "assunto"; id: string };

const ir = (s: string) => window.dispatchEvent(new CustomEvent("portal:ir", { detail: s }));
export const abrirChat = (detail?: { modo?: "equipe"; texto?: string }) => window.dispatchEvent(new CustomEvent("portal:chat", { detail }));

export function SuporteChat({ nome, secao }: { nome: string; secao: string }) {
  const [aberto, setAberto] = useState(false);
  const [artigos, setArtigos] = useState<Artigo[] | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [equipe, setEquipe] = useState<{ texto: string; enviado?: boolean; erro?: string } | null>(null);
  const ultimaPergunta = useRef("");
  const fim = useRef<HTMLDivElement>(null);
  const primeiro = (nome || "").trim().split(/\s+/)[0];

  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent).detail as { modo?: string; texto?: string } | undefined;
      setAberto(true);
      if (d?.modo === "equipe") setEquipe({ texto: d.texto || "" });
    };
    window.addEventListener("portal:chat", f); return () => window.removeEventListener("portal:chat", f);
  }, []);
  useEffect(() => {
    if (!aberto || artigos) return;
    supabase.rpc("central_ajuda").then(({ data }) => setArtigos(((data as { artigos?: Artigo[] })?.artigos || []).filter((a) => a.publico === "membro")), () => setArtigos([]));
  }, [aberto, artigos]);
  useEffect(() => { fim.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, pensando, equipe]);

  const daTela = artigos?.find((a) => a.pagina === secao);
  const add = (m: Msg) => setMsgs((x) => [...x, m]);

  async function perguntar() {
    const p = texto.trim();
    if (p.length < 3 || pensando) return;
    ultimaPergunta.current = p; setTexto(""); add({ de: "eu", texto: p }); setPensando(true);
    const { data, error } = await supabase.functions.invoke("suporte-chat", { body: { pergunta: p } });
    setPensando(false);
    const r = data as { encontrou?: boolean; resposta?: string; artigos?: string[]; encaminhar?: boolean; motivo?: string; erro?: string } | null;
    if (error || !r || r.erro) { add({ de: "bot", texto: "Não consegui responder agora. A equipe pode te ajudar:", saida: true }); return; }
    if (r.encaminhar) {
      add({ de: "bot", saida: true, texto: r.motivo === "limite_dia" ? "Você já fez as perguntas de hoje por aqui. A equipe responde a sua dúvida pelo WhatsApp:" : "Para essa dúvida, a equipe te ajuda direto:" });
      return;
    }
    const arts = (r.artigos || []).map((id) => artigos?.find((a) => a.id === id)).filter(Boolean) as Artigo[];
    add({ de: "bot", texto: r.resposta || "", artigos: arts, saida: !r.encontrou });
  }
  async function enviarEquipe() {
    if (!equipe || !equipe.texto.trim()) return;
    const { data } = await supabase.rpc("chat_falar_equipe", { p_texto: equipe.texto });
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) { setEquipe({ ...equipe, erro: r?.erro || "Não foi possível enviar. Tente de novo." }); return; }
    setEquipe({ ...equipe, enviado: true, erro: undefined });
  }

  const Saida = () => (
    <div className="sc-saida">
      <button className="sc-bt pri" onClick={() => setEquipe({ texto: ultimaPergunta.current })}>Falar com a equipe</button>
      <button className="sc-bt" onClick={() => { ir("reunioes"); setAberto(false); }}>Agendar uma reunião</button>
    </div>
  );
  const ArtigoCard = ({ a }: { a: Artigo }) => (
    <div className="sc-art">
      <b>{a.titulo}</b>
      <ol>{a.passos.map((p, i) => <li key={i}>{p.texto}</li>)}</ol>
      <div className="sc-art-bts">
        {a.pagina && <button className="sc-bt pri" onClick={() => { ir(a.pagina!); setAberto(false); }}>Me leva lá</button>}
        <button className="sc-bt" onClick={() => { try { sessionStorage.setItem("portal-ajuda:abrir", a.id); } catch { /* */ } ir("central"); setAberto(false); }}>Ver com imagens</button>
      </div>
      <div className="sc-res">Resolveu? <button onClick={() => add({ de: "bot", texto: "Que bom! Se precisar, é só chamar." })}>Sim</button>
        <button onClick={() => add({ de: "bot", texto: "Escreva aqui embaixo o que você precisa, com as suas palavras. Ou fale direto com a equipe:", saida: true })}>Não</button></div>
    </div>
  );

  return (
    <>
      <style>{CSS}</style>
      {!aberto && <button className="sc-bolha" onClick={() => setAberto(true)} aria-label="Ajuda"><Ic n="ajuda" t={22} /><span>Ajuda</span></button>}
      {aberto && (
        <section className="sc-painel" role="dialog" aria-label="Ajuda do portal">
          <header><div><b>Ajuda do portal</b><span>Respostas na hora, e a equipe quando precisar</span></div>
            <button className="sc-x" onClick={() => setAberto(false)} aria-label="Fechar">×</button></header>
          <div className="sc-corpo">
            <div className="sc-bot">Oi{primeiro ? `, ${primeiro}` : ""}! Como posso ajudar?</div>
            {daTela && <button className="sc-tela" onClick={() => add({ de: "artigo", artigo: daTela })}>Sobre esta tela: <b>{daTela.titulo}</b></button>}
            {!artigos ? <div className="sc-m">Carregando…</div> : (
              <div className="sc-temas">{ASSUNTOS.filter((s) => artigos.some((a) => a.assunto === s.id)).map((s) => (
                <button key={s.id} onClick={() => add({ de: "assunto", id: s.id })}>{s.titulo}</button>))}
              </div>
            )}
            {msgs.map((m, i) => {
              if (m.de === "eu") return <div key={i} className="sc-eu">{m.texto}</div>;
              if (m.de === "assunto") {
                const s = ASSUNTOS.find((x) => x.id === m.id);
                return <div key={i} className="sc-lista"><span className="sc-m">{s?.titulo}</span>
                  {(artigos || []).filter((a) => a.assunto === m.id).map((a) => <button key={a.id} onClick={() => add({ de: "artigo", artigo: a })}>{a.titulo}<span>›</span></button>)}</div>;
              }
              if (m.de === "artigo") return <ArtigoCard key={i} a={m.artigo} />;
              return <div key={i}><div className="sc-bot">{m.texto}</div>
                {m.artigos?.map((a) => <button key={a.id} className="sc-tela" onClick={() => add({ de: "artigo", artigo: a })}>Passo a passo: <b>{a.titulo}</b></button>)}
                {m.saida && <Saida />}</div>;
            })}
            {pensando && <div className="sc-bot sc-m">Procurando a resposta…</div>}
            {equipe && (
              <div className="sc-equipe">
                {equipe.enviado ? <div className="sc-bot">Pronto! A sua mensagem chegou para a equipe. A resposta vai para o seu WhatsApp.</div> : <>
                  <b>Falar com a equipe</b>
                  <span className="sc-m">Escreva a sua dúvida. A equipe responde no seu WhatsApp.</span>
                  <textarea value={equipe.texto} onChange={(e) => setEquipe({ ...equipe, texto: e.target.value })} placeholder="Ex.: não consigo confirmar presença no Business Day" />
                  {equipe.erro && <span className="sc-erro">{equipe.erro}</span>}
                  <div className="sc-saida"><button className="sc-bt" onClick={() => setEquipe(null)}>Cancelar</button><button className="sc-bt pri" disabled={!equipe.texto.trim()} onClick={enviarEquipe}>Enviar para a equipe</button></div>
                </>}
              </div>
            )}
            <div ref={fim} />
          </div>
          <footer>
            <input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") perguntar(); }} placeholder="Escreva a sua dúvida" maxLength={500} />
            <button className="sc-bt pri" onClick={perguntar} disabled={texto.trim().length < 3 || pensando}>Enviar</button>
          </footer>
        </section>
      )}
    </>
  );
}

const CSS = `
.sc-bolha{ position:fixed; right:20px; bottom:20px; z-index:70; display:flex; align-items:center; gap:8px; background:var(--p-accent); color:var(--p-on-accent); border:0; border-radius:999px; padding:12px 18px 12px 14px; font:inherit; font-size:14.5px; font-weight:700; cursor:pointer; box-shadow:0 10px 30px rgba(0,0,0,.22) }
.sc-painel{ position:fixed; right:20px; bottom:20px; z-index:70; width:min(390px,calc(100vw - 24px)); height:min(620px,calc(100dvh - 40px)); display:flex; flex-direction:column; background:var(--p-card); border:1px solid var(--p-line); border-radius:14px; box-shadow:0 20px 60px rgba(0,0,0,.28); overflow:hidden }
.sc-painel header{ display:flex; justify-content:space-between; align-items:flex-start; gap:10px; padding:14px 16px; background:var(--p-accent); color:var(--p-on-accent) }
.sc-painel header b{ display:block; font-size:15.5px } .sc-painel header span{ font-size:12.5px; opacity:.85 }
.sc-x{ background:none; border:0; color:inherit; font-size:24px; line-height:1; cursor:pointer; padding:0 2px }
.sc-corpo{ flex:1; overflow:auto; padding:14px; display:flex; flex-direction:column; gap:10px; background:var(--p-bg) }
.sc-bot{ align-self:flex-start; max-width:92%; background:var(--p-card); border:1px solid var(--p-line); border-radius:12px 12px 12px 4px; padding:10px 12px; font-size:14px; line-height:1.5; color:var(--p-text); white-space:pre-wrap }
.sc-eu{ align-self:flex-end; max-width:85%; background:var(--p-accent-bg); color:var(--p-accent-text); border-radius:12px 12px 4px 12px; padding:10px 12px; font-size:14px; font-weight:500 }
.sc-m{ font-size:12.5px; color:var(--p-muted) }
.sc-temas{ display:flex; flex-wrap:wrap; gap:6px }
.sc-temas button{ border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); border-radius:8px; padding:7px 10px; font:inherit; font-size:13px; cursor:pointer }
.sc-temas button:hover, .sc-lista button:hover{ border-color:var(--p-accent) }
.sc-tela{ align-self:flex-start; text-align:left; border:1px solid color-mix(in srgb,var(--p-accent) 35%,transparent); background:var(--p-accent-bg); color:var(--p-accent-text); border-radius:8px; padding:8px 10px; font:inherit; font-size:13px; cursor:pointer }
.sc-lista{ display:flex; flex-direction:column; gap:6px }
.sc-lista button{ display:flex; justify-content:space-between; gap:8px; text-align:left; border:1px solid var(--p-line); background:var(--p-card); color:var(--p-text); border-radius:8px; padding:9px 11px; font:inherit; font-size:13.5px; cursor:pointer }
.sc-art{ background:var(--p-card); border:1px solid var(--p-line); border-radius:12px; padding:12px; font-size:13.5px; color:var(--p-text) }
.sc-art ol{ margin:8px 0; padding-left:20px; display:flex; flex-direction:column; gap:5px; line-height:1.45 }
.sc-art-bts, .sc-saida{ display:flex; gap:6px; flex-wrap:wrap }
.sc-res{ margin-top:10px; font-size:12.5px; color:var(--p-muted); display:flex; gap:6px; align-items:center }
.sc-res button{ border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); border-radius:6px; padding:3px 10px; font:inherit; font-size:12.5px; cursor:pointer }
.sc-bt{ min-height:34px; padding:0 12px; border-radius:6px; border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); font:inherit; font-size:13px; font-weight:600; cursor:pointer }
.sc-bt.pri{ background:var(--p-accent); border-color:var(--p-accent); color:var(--p-on-accent) }
.sc-bt:disabled{ opacity:.45; cursor:default }
.sc-equipe{ background:var(--p-card); border:1px solid var(--p-line); border-radius:12px; padding:12px; display:flex; flex-direction:column; gap:6px; font-size:14px }
.sc-equipe textarea{ min-height:80px; border:1px solid var(--p-line2); border-radius:8px; padding:8px 10px; font:inherit; font-size:14px; background:var(--p-card); color:var(--p-text); resize:vertical }
.sc-erro{ color:var(--p-danger); font-size:12.5px }
.sc-painel footer{ display:flex; gap:8px; padding:10px; border-top:1px solid var(--p-line); background:var(--p-card) }
.sc-painel footer input{ flex:1; min-width:0; border:1px solid var(--p-line2); border-radius:8px; padding:0 12px; min-height:38px; font:inherit; font-size:14px; background:var(--p-card); color:var(--p-text) }
@media (max-width:640px){ .sc-bolha{ right:14px; bottom:14px } .sc-painel{ right:12px; left:12px; bottom:12px; width:auto } }
`;

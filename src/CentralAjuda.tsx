// Central de Ajuda (aprovada em 29/11 e 02/12/2026): artigos curtos de passo a passo, com busca e imagens de exemplo.
// O membro lê; a equipe escreve e edita em Equipe › Configurações › Central de Ajuda.
// Cada artigo pode ser ligado a uma página do portal: o botão "?" do topo abre o artigo da página atual.
import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { Cabecalho } from "./Cabecalho";
import { Ic, type IconeV } from "./Visao";
import { abrirChat } from "./SuporteChat";

export type Passo = { texto: string; imagem?: string | null };
export type Artigo = { id: string; publico: "membro" | "equipe"; assunto: string; titulo: string; resumo: string | null; passos: Passo[]; pagina: string | null; ordem: number; publicado: boolean };
export type Assunto = { id: string; titulo: string; icone: IconeV; descricao: string };

// Assuntos no mesmo padrão do menu do Portal.
export const ASSUNTOS: Assunto[] = [
  { id: "primeiros", titulo: "Primeiros passos", icone: "foguete", descricao: "Entrar, criar senha, completar o perfil e o onboarding." },
  { id: "conexoes", titulo: "Conexões e membros", icone: "rede", descricao: "Membros, Oportunidades e Pedir Ajuda." },
  { id: "negocios", titulo: "Negócios", icone: "maleta", descricao: "Ofertas, Indicações e Cashback." },
  { id: "agenda", titulo: "Agenda e reuniões", icone: "cal", descricao: "Eventos, confirmar presença e reuniões com o mentor." },
  { id: "conteudo", titulo: "Conteúdo e meu espaço", icone: "play", descricao: "Vídeos, pesquisas, Meu Perfil e Minha Jornada." },
  { id: "duvidas", titulo: "Perguntas frequentes", icone: "ajuda", descricao: "As dúvidas que mais chegam para a equipe." },
];

const sem = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function CentralAjuda({ abrirPagina, demo }: { abrirPagina?: string | null; demo?: { artigos: Artigo[]; whatsapp?: string } }) {
  const [artigos, setArtigos] = useState<Artigo[] | null>(demo ? demo.artigos : null);
  const [whats, setWhats] = useState<string | null>(demo?.whatsapp || null);
  const [busca, setBusca] = useState("");
  const [assunto, setAssunto] = useState<string | null>(null);
  const [aberto, setAberto] = useState<Artigo | null>(null);
  const [voto, setVoto] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (demo) return;
    supabase.rpc("central_ajuda").then(({ data }) => {
      const d = (data || {}) as { artigos?: Artigo[]; whatsapp?: string | null; meus_votos?: Record<string, boolean> };
      setArtigos(d.artigos || []); setWhats(d.whatsapp || null); setVoto(d.meus_votos || {});
    }, () => setArtigos([]));
  }, [demo]);

  // Abre um artigo pedido: pela página de origem ou pelo chat ("Ver com imagens").
  useEffect(() => {
    if (!artigos) return;
    let id: string | null = null;
    try { id = sessionStorage.getItem("portal-ajuda:abrir"); sessionStorage.removeItem("portal-ajuda:abrir"); } catch { /* */ }
    const a = artigos.find((x) => (id ? x.id === id : !!abrirPagina && x.pagina === abrirPagina));
    if (a) setAberto(a);
  }, [abrirPagina, artigos]);

  const achados = useMemo(() => {
    const q = sem(busca.trim());
    if (!q || !artigos) return [];
    return artigos.filter((a) => sem(`${a.titulo} ${a.resumo || ""} ${a.passos.map((p) => p.texto).join(" ")}`).includes(q));
  }, [busca, artigos]);

  async function votar(a: Artigo, util: boolean) {
    setVoto((v) => ({ ...v, [a.id]: util }));
    if (!demo) await supabase.rpc("votar_ajuda", { p_artigo: a.id, p_util: util });
  }
  // "Falar com a equipe" abre o chat de suporte já na mensagem para a equipe (cai em WhatsApp › Conversas).
  const linkEquipe = (assuntoTxt: string) => demo && whats ? `https://wa.me/${whats}?text=${encodeURIComponent(`Olá! Estou no portal e preciso de ajuda com: ${assuntoTxt}`)}` : `#equipe:${assuntoTxt}`;

  if (!artigos) return <div style={ui.aviso}>Carregando…</div>;

  if (aberto) {
    const as = ASSUNTOS.find((x) => x.id === aberto.assunto);
    const link = linkEquipe(aberto.titulo);
    return (
      <div className="aj">
        <style>{CSS}</style>
        <button className="aj-voltar" onClick={() => setAberto(null)}><i>←</i>{as ? `Voltar para ${as.titulo}` : "Voltar à Central de Ajuda"}</button>
        <article className="aj-artigo">
          <h1>{aberto.titulo}</h1>
          {aberto.resumo && <p className="aj-resumo">{aberto.resumo}</p>}
          <ol className="aj-passos">
            {aberto.passos.map((p, i) => (
              <li key={i}>
                <span className="aj-n">{i + 1}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="aj-passo-txt">{p.texto}</div>
                  {p.imagem && <img src={p.imagem} alt="" loading="lazy" className="aj-img" />}
                </div>
              </li>
            ))}
          </ol>
          <div className="aj-rodape">
            {aberto.id in voto
              ? <span className="aj-obrigado">{voto[aberto.id] ? "Que bom! Obrigado por avisar." : "Obrigado. Vamos melhorar este artigo."}</span>
              : <span className="aj-voto">Isso ajudou? <button onClick={() => votar(aberto, true)}>Sim</button><button onClick={() => votar(aberto, false)}>Não</button></span>}
            {link && <a className="aj-falar" href={link} onClick={(e) => { if (link.startsWith("#")) { e.preventDefault(); abrirChat({ modo: "equipe", texto: `Sobre "${aberto.titulo}": ` }); } }} target="_blank" rel="noopener noreferrer"><Ic n="aperto" t={16} />Falar com a equipe</a>}
          </div>
        </article>
      </div>
    );
  }

  const lista = (itens: Artigo[]) => (
    <div className="aj-lista">
      {itens.map((a) => (
        <button key={a.id} className="aj-item" onClick={() => setAberto(a)}>
          <span style={{ flex: 1, minWidth: 0 }}><b>{a.titulo}</b>{a.resumo && <span>{a.resumo}</span>}</span>
          <span className="aj-seta">›</span>
        </button>
      ))}
    </div>
  );
  const asAtual = ASSUNTOS.find((x) => x.id === assunto);
  const geral = linkEquipe("uma dúvida no portal");

  return (
    <div className="aj">
      <style>{CSS}</style>
      <Cabecalho caminho={["Portal", "Ajuda"]} titulo="Central de Ajuda" descricao="Passo a passo de tudo o que dá para fazer no portal. Busque pelo assunto ou escolha um tema." />
      <label className="aj-busca">
        <Ic n="busca" t={20} />
        <input placeholder="O que você quer fazer? Ex.: criar senha, cashback, agendar reunião" value={busca} onChange={(e) => { setBusca(e.target.value); setAssunto(null); }} />
      </label>

      {busca.trim() ? (
        <>
          <div className="aj-sub">{achados.length ? `${achados.length} artigo(s) encontrado(s)` : "Nada encontrado com essas palavras."}</div>
          {lista(achados)}
        </>
      ) : asAtual ? (
        <>
          <button className="aj-voltar" onClick={() => setAssunto(null)}><i>←</i>Todos os assuntos</button>
          <h2 className="aj-h2">{asAtual.titulo}</h2>
          {lista(artigos.filter((a) => a.assunto === asAtual.id).sort((x, y) => x.ordem - y.ordem))}
        </>
      ) : (
        <div className="aj-grade">
          {ASSUNTOS.map((s) => {
            const n = artigos.filter((a) => a.assunto === s.id).length;
            if (!n) return null;
            return (
              <button key={s.id} className="aj-tema" onClick={() => setAssunto(s.id)}>
                <span className="aj-tema-ic"><Ic n={s.icone} t={22} /></span>
                <b>{s.titulo}</b>
                <span>{s.descricao}</span>
                <small>{n} artigo{n > 1 ? "s" : ""}</small>
              </button>
            );
          })}
        </div>
      )}

      {geral && !aberto && (
        <div className="aj-contato">
          <div><b>Não achou o que procurava?</b><span>Escreva para a equipe pelo chat de ajuda. A resposta chega no seu WhatsApp.</span></div>
          <a className="aj-falar" href={geral} onClick={(e) => { if (geral.startsWith("#")) { e.preventDefault(); abrirChat({ modo: "equipe" }); } }} target="_blank" rel="noopener noreferrer"><Ic n="aperto" t={16} />Falar com a equipe</a>
        </div>
      )}
    </div>
  );
}

const CSS = `
.aj{ max-width:980px }
.aj-busca{ display:flex; align-items:center; gap:12px; background:var(--p-card); border:1px solid var(--p-line2); border-radius:10px; padding:14px 18px; box-shadow:var(--p-shadow); color:var(--p-muted); margin-bottom:22px }
.aj-busca input{ flex:1; border:0; outline:0; background:transparent; font:inherit; font-size:16px; color:var(--p-text) }
.aj-grade{ display:grid; grid-template-columns:repeat(auto-fill,minmax(260px,1fr)); gap:14px }
.aj-tema{ text-align:left; background:var(--p-card); border:1px solid var(--p-line); border-radius:10px; padding:18px; cursor:pointer; font:inherit; color:var(--p-text); display:flex; flex-direction:column; gap:6px; box-shadow:var(--p-shadow); transition:border-color .15s, transform .15s }
.aj-tema:hover{ border-color:var(--p-accent); transform:translateY(-1px) }
.aj-tema-ic{ width:44px; height:44px; border-radius:10px; background:var(--p-accent-bg); color:var(--p-accent-text); display:flex; align-items:center; justify-content:center; margin-bottom:6px }
.aj-tema b{ font-size:16px } .aj-tema span{ font-size:13.5px; color:var(--p-muted); line-height:1.45 } .aj-tema small{ font-size:12px; font-weight:700; color:var(--p-accent-text); margin-top:4px }
.aj-h2{ font-size:22px; font-weight:750; letter-spacing:-.02em; margin:6px 0 14px; color:var(--p-text) }
.aj-sub{ font-size:13.5px; color:var(--p-muted); margin:0 0 10px }
.aj-lista{ background:var(--p-card); border:1px solid var(--p-line); border-radius:10px; overflow:hidden; box-shadow:var(--p-shadow) }
.aj-item{ width:100%; display:flex; align-items:center; gap:12px; text-align:left; background:none; border:0; border-top:1px solid var(--p-line); padding:15px 18px; font:inherit; color:var(--p-text); cursor:pointer }
.aj-item:first-child{ border-top:0 } .aj-item:hover{ background:var(--p-card2) }
.aj-item b{ display:block; font-size:15px } .aj-item span span{ display:block; font-size:13px; color:var(--p-muted); margin-top:2px }
.aj-seta{ font-size:22px; color:var(--p-muted) }
.aj-voltar{ display:inline-flex; align-items:center; gap:10px; background:var(--p-card); border:1.5px solid var(--p-accent); border-radius:10px; padding:10px 16px 10px 12px; font:inherit; font-size:15px; font-weight:700; color:var(--p-accent-text); cursor:pointer; margin-bottom:18px; box-shadow:var(--p-shadow); transition:background .15s }
.aj-voltar:hover{ background:var(--p-accent-bg) }
.aj-voltar i{ font-style:normal; width:28px; height:28px; border-radius:8px; background:var(--p-accent); color:var(--p-on-accent); display:inline-flex; align-items:center; justify-content:center; font-size:17px; line-height:1 }
.aj-artigo{ background:var(--p-card); border:1px solid var(--p-line); border-radius:10px; padding:clamp(20px,4vw,40px); box-shadow:var(--p-shadow) }
.aj-artigo h1{ font-size:28px; line-height:1.15; font-weight:750; letter-spacing:-.025em; margin:0 0 8px; color:var(--p-text) }
.aj-resumo{ font-size:15.5px; color:var(--p-muted); margin:0 0 22px; line-height:1.5 }
.aj-passos{ list-style:none; padding:0; margin:0; display:flex; flex-direction:column; gap:20px }
.aj-passos li{ display:flex; gap:14px }
.aj-n{ flex:none; width:30px; height:30px; border-radius:50%; background:var(--p-accent); color:var(--p-on-accent); font-weight:700; font-size:14px; display:flex; align-items:center; justify-content:center; margin-top:1px }
.aj-passo-txt{ font-size:15.5px; line-height:1.55; color:var(--p-text); white-space:pre-wrap }
.aj-img{ display:block; width:100%; max-width:340px; border-radius:10px; border:1px solid var(--p-line); margin-top:12px }
.aj-rodape{ display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; border-top:1px solid var(--p-line); margin-top:28px; padding-top:18px }
.aj-voto{ font-size:14.5px; font-weight:600; color:var(--p-text2); display:inline-flex; align-items:center; gap:8px }
.aj-voto button{ border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text); border-radius:6px; padding:6px 16px; font:inherit; font-size:13.5px; font-weight:600; cursor:pointer }
.aj-voto button:hover{ border-color:var(--p-accent) }
.aj-obrigado{ font-size:14px; font-weight:600; color:var(--p-accent-text) }
.aj-falar{ display:inline-flex; align-items:center; gap:8px; background:var(--p-accent); color:var(--p-on-accent); border-radius:6px; padding:10px 18px; font-size:14px; font-weight:700; text-decoration:none }
.aj-contato{ margin-top:22px; display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap; background:color-mix(in srgb,var(--p-accent) 6%,var(--p-card)); border:1px solid color-mix(in srgb,var(--p-accent) 25%,transparent); border-radius:10px; padding:16px 18px }
.aj-contato b{ display:block; font-size:15px; color:var(--p-text) } .aj-contato span{ font-size:13.5px; color:var(--p-muted) }
@media (max-width:640px){ .aj-artigo h1{ font-size:23px } .aj-grade{ grid-template-columns:1fr } }
`;

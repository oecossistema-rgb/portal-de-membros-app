// Equipe › Conteúdo do portal › Central de Ajuda (09/12/2026): a equipe escreve e edita os artigos de passo a passo.
// Os mesmos artigos abastecem a Central de Ajuda do membro e o chat de suporte (que só responde com base neles).
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { AcaoTopo, MaisAcoes } from "./Cabecalho";
import { confirmar } from "./confirmar";
import { ASSUNTOS, type Artigo, type Passo } from "./CentralAjuda";

// Telas do portal que um artigo pode abrir ("Me leva lá" no chat).
export const PAGINAS: [string, string][] = [
  ["", "Nenhuma"], ["visao", "Visão geral"], ["membros", "Membros"], ["painel", "Oportunidades"], ["ajuda", "Pedir Ajuda"],
  ["ofertas", "Ofertas"], ["indicacoes", "Indicações e Cashback"], ["agenda", "Eventos"], ["reunioes", "Agendar reunião"],
  ["conteudo", "Conteúdo"], ["pesquisas", "Pesquisas"], ["perfil", "Meu Perfil"], ["jornada", "Minha Jornada"],
  ["entregas", "Nossas Entregas"], ["cultura", "Cultura"], ["regras", "Regras do Grupo"],
];
type Voto = { artigo_id: string; util: boolean };
type Pergunta = { id: string; pergunta: string; criado_em: string; resolvida: boolean };
const novo = (): Artigo => ({ id: "", publico: "membro", assunto: "primeiros", titulo: "", resumo: "", passos: [{ texto: "", imagem: null }], pagina: null, ordem: 99, publicado: true });
const slug = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export function AjudaAdmin() {
  const [artigos, setArtigos] = useState<Artigo[] | null>(null);
  const [votos, setVotos] = useState<Voto[]>([]);
  const [perguntas, setPerguntas] = useState<Pergunta[]>([]);
  const [ed, setEd] = useState<Artigo | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(-1);

  async function carregar() {
    const [a, v, p] = await Promise.all([
      supabase.from("ajuda_artigos").select("*").order("assunto").order("ordem"),
      supabase.from("ajuda_votos").select("artigo_id,util"),
      supabase.from("chat_perguntas").select("id,pergunta,criado_em,resolvida").eq("sem_resposta", true).eq("resolvida", false).order("criado_em", { ascending: false }).limit(30),
    ]);
    setArtigos((a.data as Artigo[]) || []); setVotos((v.data as Voto[]) || []); setPerguntas((p.data as Pergunta[]) || []);
  }
  useEffect(() => { carregar(); }, []);

  async function salvar() {
    if (!ed) return;
    const passos = ed.passos.filter((p) => p.texto.trim());
    if (!ed.titulo.trim() || !passos.length) { setMsg({ tipo: "erro", texto: "Preencha o título e pelo menos um passo." }); return; }
    const id = ed.id || slug(ed.titulo) || `artigo-${Date.now()}`;
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("ajuda_artigos").upsert({ ...ed, id, passos, resumo: ed.resumo?.trim() || null, pagina: ed.pagina || null, atualizado_em: new Date().toISOString(), atualizado_por: u.user?.email || null });
    if (error) { setMsg({ tipo: "erro", texto: "Não foi possível salvar o artigo." }); return; }
    setEd(null); setMsg({ tipo: "ok", texto: "Artigo salvo. Já aparece para os membros e no chat." }); carregar();
  }
  async function excluir(a: Artigo) {
    if (!(await confirmar(`Excluir o artigo "${a.titulo}"?\n\nEle sai da Central de Ajuda e do chat. Essa ação não pode ser desfeita.`, { ok: "Excluir", perigo: true }))) return;
    await supabase.from("ajuda_artigos").delete().eq("id", a.id); setEd(null); carregar();
  }
  async function enviarImagem(i: number, arq: File) {
    if (!ed) return;
    if (arq.size > 5 * 1024 * 1024) { setMsg({ tipo: "erro", texto: "A imagem passa de 5 MB." }); return; }
    setEnviando(i);
    const ext = arq.name.split(".").pop()?.toLowerCase() || "jpg";
    const caminho = `ajuda/${Date.now()}-${i}.${ext}`;
    const { error } = await supabase.storage.from("portal-midia").upload(caminho, arq, { contentType: arq.type, cacheControl: "31536000" });
    setEnviando(-1);
    if (error) { setMsg({ tipo: "erro", texto: "Não foi possível enviar a imagem." }); return; }
    const url = supabase.storage.from("portal-midia").getPublicUrl(caminho).data.publicUrl;
    setEd({ ...ed, passos: ed.passos.map((p, j) => (j === i ? { ...p, imagem: url } : p)) });
  }
  async function marcarResolvida(p: Pergunta) { await supabase.from("chat_perguntas").update({ resolvida: true }).eq("id", p.id); carregar(); }

  if (!artigos) return <div style={ui.aviso}>Carregando…</div>;
  const conta = (id: string) => { const v = votos.filter((x) => x.artigo_id === id); return { sim: v.filter((x) => x.util).length, nao: v.filter((x) => !x.util).length }; };
  const mudarPasso = (i: number, p: Partial<Passo>) => ed && setEd({ ...ed, passos: ed.passos.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const moverPasso = (i: number, d: number) => { if (!ed) return; const ps = [...ed.passos]; const j = i + d; if (j < 0 || j >= ps.length) return; [ps[i], ps[j]] = [ps[j], ps[i]]; setEd({ ...ed, passos: ps }); };

  return (
    <div>
      <style>{CSS}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <span style={{ fontSize: 14, color: "var(--p-text2)" }}>{artigos.length} {artigos.length === 1 ? "artigo" : "artigos"}. O chat de suporte responde só com base neles.</span>
        <AcaoTopo><button style={ui.botao} onClick={() => { setMsg(null); setEd(novo()); }}>Novo artigo</button></AcaoTopo>
      </div>
      {msg && <div style={{ ...(msg.tipo === "ok" ? ui.ok : ui.erro), marginBottom: 12 }}>{msg.texto}</div>}

      {perguntas.length > 0 && (
        <section className="aja-bloco">
          <h3>Perguntas que o chat não soube responder</h3>
          <p className="aja-m">Cada uma pode virar um artigo novo. Depois de escrever, marque como resolvida.</p>
          {perguntas.map((p) => (
            <div key={p.id} className="aja-linha">
              <span style={{ flex: 1, minWidth: 0 }}>{p.pergunta}<span className="aja-m" style={{ display: "block" }}>{new Date(p.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span></span>
              <button style={ui.botaoLinha} onClick={() => { setMsg(null); setEd({ ...novo(), titulo: p.pergunta.slice(0, 80) }); }}>Escrever artigo</button>
              <MaisAcoes pequeno itens={[{ t: "Marcar como resolvida", f: () => marcarResolvida(p) }]} />
            </div>
          ))}
        </section>
      )}

      {ASSUNTOS.map((s) => {
        const lista = artigos.filter((a) => a.assunto === s.id);
        if (!lista.length) return null;
        return (
          <section key={s.id} className="aja-bloco">
            <h3>{s.titulo}</h3>
            {lista.map((a) => { const c = conta(a.id); return (
              <div key={a.id} className="aja-linha">
                <span style={{ flex: 1, minWidth: 0 }}><b>{a.titulo}</b>
                  <span className="aja-m" style={{ display: "block" }}>{a.passos.length} {a.passos.length === 1 ? "passo" : "passos"}{a.pagina ? ` · abre ${PAGINAS.find((p) => p[0] === a.pagina)?.[1] || a.pagina}` : ""}{!a.publicado ? " · rascunho" : ""}{c.sim + c.nao ? ` · ajudou ${c.sim}, não ajudou ${c.nao}` : ""}</span></span>
                <button style={ui.botaoLinha} onClick={() => { setMsg(null); setEd(JSON.parse(JSON.stringify(a))); }}>Editar</button>
              </div>
            ); })}
          </section>
        );
      })}

      {ed && (
        <div className="aja-modal" onClick={(e) => e.target === e.currentTarget && setEd(null)}>
          <div className="aja-form">
            <h2>{ed.id ? "Editar artigo" : "Novo artigo"}</h2>
            <label style={ui.label}>Título</label>
            <input style={ui.input} value={ed.titulo} onChange={(e) => setEd({ ...ed, titulo: e.target.value })} placeholder="Ex.: Agendar reunião com o mentor" />
            <div className="aja-2">
              <div><label style={ui.label}>Assunto</label>
                <select style={ui.input} value={ed.assunto} onChange={(e) => setEd({ ...ed, assunto: e.target.value })}>{ASSUNTOS.map((s) => <option key={s.id} value={s.id}>{s.titulo}</option>)}</select></div>
              <div><label style={ui.label}>Tela que o artigo abre</label>
                <select style={ui.input} value={ed.pagina || ""} onChange={(e) => setEd({ ...ed, pagina: e.target.value || null })}>{PAGINAS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></div>
            </div>
            <label style={ui.label}>Resumo (uma frase)</label>
            <input style={ui.input} value={ed.resumo || ""} onChange={(e) => setEd({ ...ed, resumo: e.target.value })} />
            <label style={ui.label}>Passo a passo</label>
            {ed.passos.map((p, i) => (
              <div key={i} className="aja-passo">
                <span className="aja-n">{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <textarea style={{ ...ui.input, minHeight: 64, fontFamily: "inherit" }} value={p.texto} onChange={(e) => mudarPasso(i, { texto: e.target.value })} />
                  <div className="aja-acoes">
                    {p.imagem ? <><img src={p.imagem} alt="" className="aja-mini" /><button className="aja-lk" onClick={() => mudarPasso(i, { imagem: null })}>Tirar imagem</button></>
                      : <label className="aja-lk">{enviando === i ? "Enviando…" : "+ Imagem"}<input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) enviarImagem(i, f); e.target.value = ""; }} /></label>}
                    <button className="aja-lk" onClick={() => moverPasso(i, -1)} disabled={i === 0}>Subir</button>
                    <button className="aja-lk" onClick={() => moverPasso(i, 1)} disabled={i === ed.passos.length - 1}>Descer</button>
                    {ed.passos.length > 1 && <button className="aja-lk" onClick={() => setEd({ ...ed, passos: ed.passos.filter((_, j) => j !== i) })}>Remover</button>}
                  </div>
                </div>
              </div>
            ))}
            <button style={{ ...ui.botaoSecundario, marginTop: 4 }} onClick={() => setEd({ ...ed, passos: [...ed.passos, { texto: "", imagem: null }] })}>+ Passo</button>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, marginTop: 14 }}>
              <input type="checkbox" checked={ed.publicado} onChange={(e) => setEd({ ...ed, publicado: e.target.checked })} /> Publicado (os membros veem e o chat usa)
            </label>
            <p className="aja-m">Imagens: use telas com dados de exemplo, nunca de membro real.</p>
            {msg?.tipo === "erro" && <div style={ui.erro}>{msg.texto}</div>}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14, flexWrap: "wrap" }}>
              {ed.id && <button style={{ ...ui.botaoSecundario, marginRight: "auto", color: "var(--p-danger)" }} onClick={() => excluir(ed)}>Excluir</button>}
              <button style={ui.botaoSecundario} onClick={() => setEd(null)}>Cancelar</button>
              <button style={ui.botao} onClick={salvar}>Salvar artigo</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const CSS = `
/* Listas no padrão DataList do Design System: um card por assunto, linhas de 56px com divisória. */
.aja-bloco{ background:var(--surface-card); border:1px solid var(--border); border-radius:var(--radius-md); padding:0; margin-bottom:var(--space-4) }
.aja-bloco h3{ margin:0; padding:12px 20px; font-size:12px; line-height:16px; font-weight:500; color:var(--text-secondary); border-bottom:1px solid var(--border) }
.aja-bloco > p.aja-m{ margin:0; padding:8px 20px; border-bottom:1px solid var(--border) }
.aja-linha{ display:flex; gap:var(--space-2); align-items:center; min-height:var(--row-height); box-sizing:border-box; padding:8px 20px; border-top:1px solid var(--border); font-size:14px; transition:background-color .12s }
.aja-linha:hover{ background:var(--surface-raised) }
.aja-linha b{ font-size:15px; line-height:22px; font-weight:600 }
.aja-bloco h3 + .aja-linha, .aja-bloco .aja-m + .aja-linha{ border-top:0 }
.aja-m{ font-size:13px; line-height:20px; color:var(--text-secondary) }
.aja-modal{ position:fixed; inset:0; background:var(--overlay); display:grid; place-items:center; z-index:60; padding:16px }
.aja-form{ background:var(--p-card); border-radius:12px; padding:22px; width:min(760px,100%); max-height:92vh; overflow:auto }
.aja-form h2{ margin:0 0 10px; font-size:19px }
.aja-2{ display:grid; grid-template-columns:1fr 1fr; gap:12px }
.aja-passo{ display:flex; gap:10px; margin-bottom:10px }
.aja-n{ flex:none; width:26px; height:26px; border-radius:50%; background:var(--p-accent); color:var(--p-on-accent); font-size:12.5px; font-weight:700; display:flex; align-items:center; justify-content:center; margin-top:8px }
.aja-acoes{ display:flex; gap:12px; align-items:center; flex-wrap:wrap; margin-top:4px }
.aja-lk{ background:none; border:0; padding:0; font:inherit; font-size:13px; font-weight:600; color:var(--p-accent-text); cursor:pointer }
.aja-lk:disabled{ opacity:.35; cursor:default }
.aja-mini{ height:44px; border-radius:6px; border:1px solid var(--p-line) }
@media (max-width:640px){ .aja-2{ grid-template-columns:1fr } }
`;

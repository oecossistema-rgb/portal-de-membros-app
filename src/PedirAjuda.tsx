// Pedir Ajuda (Fase 2 · Etapa 7 — 29/11/2026). Substitui "Soluções Compatíveis": o membro pede ajuda à comunidade.
// O nome pode ficar fora da LISTA PÚBLICA; quem clica "Posso ajudar" sempre sabe quem pediu e abre a conversa no WhatsApp.
import { useEffect, useMemo, useState } from "react";
import { pegarPedido } from "./Sino";
import { supabase } from "./supabase";
import { ui } from "./ui";

type Pessoa = { id?: string; nome: string; empresa: string | null; foto_url: string | null; whatsapp?: string | null };
type Pedido = { id: string; texto: string; tema: string; status: "aberto" | "resolvido"; criado_em: string; exemplo: boolean; meu: boolean; mostrar_nome: boolean;
  autor: Pessoa | null; ajudas: number; eu_ajudo: boolean; ajudantes: Pessoa[] | null; ajudou: string | null; agradecimento: string | null;
  sugestoes?: (Pessoa & { motivo: string })[] | null; sugerido_para_mim?: string | null };

export const TEMAS: [string, string][] = [["vendas", "Vendas"], ["gestao", "Gestão"], ["pessoas", "Pessoas"], ["juridico", "Jurídico"], ["financas", "Finanças"], ["marketing", "Marketing"], ["tecnologia", "Tecnologia"], ["outro", "Outro"]];
const TEMA = Object.fromEntries(TEMAS);
export async function pedirAjudaLiberada(): Promise<boolean> {
  const { data } = await supabase.rpc("pedir_ajuda_liberada");
  return !!data;
}
const primeiro = (n: string) => (n || "").trim().split(/\s+/)[0] || "";
const wa = (fone: string | null | undefined, texto: string) => {
  const d = (fone || "").replace(/\D/g, "");
  return d ? `https://wa.me/${d.length <= 11 ? "55" : ""}${d}?text=${encodeURIComponent(texto)}` : null;
};
const quando = (iso: string) => {
  const h = (Date.now() - new Date(iso).getTime()) / 36e5;
  if (h < 1) return "agora há pouco";
  if (h < 24) return `há ${Math.floor(h)} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "ontem" : `há ${d} dias`;
};

const CSS = `
.pa h1{ margin:0 0 6px; font-size:34px; line-height:1.1; font-weight:700; letter-spacing:-.025em; color:var(--p-text) }
.pa-topo{ display:flex; gap:16px; align-items:flex-end; justify-content:space-between; flex-wrap:wrap }
.pa-topo p{ margin:0; color:var(--p-muted); font-size:16px; max-width:640px; line-height:1.5 }
.pa-chips{ display:flex; gap:6px; flex-wrap:wrap; margin:18px 0 14px }
.pa-chip{ border:1px solid var(--p-line2); background:var(--p-card); color:var(--p-text2); border-radius:980px; padding:7px 14px; font:inherit; font-size:13.5px; font-weight:600; cursor:pointer }
.pa-chip.on{ background:var(--p-accent-bg); border-color:transparent; color:var(--p-accent-text) }
.pa-lista{ display:grid; grid-template-columns:repeat(2,1fr); gap:16px }
.pa-card{ background:var(--p-card); border:1px solid var(--p-line); border-radius:20px; box-shadow:var(--p-shadow); padding:20px; color:var(--p-text); display:flex; flex-direction:column; gap:12px; transition:box-shadow .2s }
.pa-card.foco{ box-shadow:0 0 0 2px var(--p-accent), var(--p-shadow) }
.pa-quem{ display:flex; gap:10px; align-items:center }
.pa-av{ width:40px; height:40px; border-radius:50%; flex:0 0 auto; background:var(--p-accent-bg); color:var(--p-accent-text); display:flex; align-items:center; justify-content:center; font-weight:700; font-size:14px; object-fit:cover }
.pa-av.anon{ background:var(--p-hover); color:var(--p-muted) }
.pa-tag{ font-size:11.5px; font-weight:700; border-radius:980px; padding:3px 10px; background:color-mix(in srgb, #3B82F6 13%, transparent); color:#2563EB; white-space:nowrap }
.pa-tag.ok{ background:var(--p-accent-bg); color:var(--p-accent-text) }
.pa-texto{ font-size:15.5px; line-height:1.55; color:var(--p-text); white-space:pre-wrap }
.pa-rodape{ display:flex; gap:8px; align-items:center; justify-content:space-between; flex-wrap:wrap; margin-top:auto; padding-top:12px; border-top:1px solid var(--p-line) }
.pa-mini{ font-size:12.5px; color:var(--p-muted) }
.pa-ex{ font-size:10.5px; font-weight:700; color:#B45309; background:color-mix(in srgb, #F59E0B 16%, transparent); border-radius:6px; padding:2px 6px }
.pa-ajudantes{ display:flex; flex-direction:column; gap:8px; background:var(--p-hover); border-radius:14px; padding:12px }
.pa-modal{ position:fixed; inset:0; background:rgba(0,0,0,.45); display:flex; align-items:center; justify-content:center; z-index:60; padding:16px }
.pa-form{ background:var(--p-card); border-radius:22px; padding:24px; width:min(520px,100%); max-height:92vh; overflow:auto; color:var(--p-text) }
.pa-form label.t{ font-size:13px; font-weight:600; color:var(--p-text2); display:block; margin:14px 0 6px }
.pa-check{ display:flex; gap:10px; align-items:flex-start; margin-top:14px; font-size:14px; line-height:1.45; color:var(--p-text2); cursor:pointer }
@media (max-width:900px){ .pa-lista{ grid-template-columns:1fr } }
@media (max-width:640px){ .pa h1{ font-size:28px } .pa-card{ padding:16px } }
`;

function Av({ p }: { p: Pessoa | null }) {
  if (!p) return <span className="pa-av anon">?</span>;
  if (p.foto_url) return <img className="pa-av" src={p.foto_url} alt="" />;
  return <span className="pa-av">{p.nome.split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase()}</span>;
}

export function PedirAjuda({ equipe = false, admin = false, somenteVer = false }: { equipe?: boolean; admin?: boolean; somenteVer?: boolean }) {
  const [lista, setLista] = useState<Pedido[]>([]);
  const [aba, setAba] = useState<"abertos" | "meus" | "resolvidos">("abertos");
  const [form, setForm] = useState<{ texto: string; tema: string; mostrar: boolean } | null>(null);
  const [resolver, setResolver] = useState<{ p: Pedido; ajudou: string; obrigado: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [foco, setFoco] = useState<string | null>(null);
  const [liberada, setLiberada] = useState(true);
  const [confirma, setConfirma] = useState(false);

  async function carregar() {
    const { data } = await supabase.rpc("lista_pedidos_ajuda");
    const l = (data as Pedido[]) || [];
    setLista(l);
    return l;
  }
  useEffect(() => {
    carregar().then((l) => abrirPedido(l));
    if (admin) pedirAjudaLiberada().then(setLiberada);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  function abrirPedido(l: Pedido[]) {
    const id = pegarPedido("ajuda");
    if (!id) return;
    const p = l.find((x) => x.id.startsWith(id));
    if (!p) return;
    setAba(p.meu ? "meus" : p.status === "resolvido" ? "resolvidos" : "abertos");
    setFoco(p.id);
    window.setTimeout(() => document.getElementById(`pa-${p.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
  }
  useEffect(() => {
    const ouvir = () => abrirPedido(lista);
    window.addEventListener("portal:abrir", ouvir);
    return () => window.removeEventListener("portal:abrir", ouvir);
  }, [lista]); // eslint-disable-line react-hooks/exhaustive-deps

  const visiveis = useMemo(() => lista.filter((p) => aba === "meus" ? p.meu : aba === "resolvidos" ? p.status === "resolvido" : p.status === "aberto"), [lista, aba]);
  const conta = { abertos: lista.filter((p) => p.status === "aberto").length, meus: lista.filter((p) => p.meu).length, resolvidos: lista.filter((p) => p.status === "resolvido").length };

  async function pedir() {
    if (!form) return;
    setEnviando(true); setMsg("");
    const { data, error } = await supabase.rpc("pedir_ajuda", { p_texto: form.texto, p_tema: form.tema, p_mostrar_nome: form.mostrar });
    setEnviando(false);
    const r = data as { ok?: boolean; erro?: string } | null;
    if (error || !r?.ok) { setMsg(r?.erro || "Não foi possível enviar agora. Tente de novo em instantes."); return; }
    setForm(null); setOk("Pedido publicado. Os membros foram avisados e quem puder ajudar vai aparecer aqui."); setAba("meus");
    carregar();
  }
  async function possoAjudar(p: Pedido) {
    setMsg("");
    const { data } = await supabase.rpc("posso_ajudar", { p_pedido: p.id });
    const r = data as { ok?: boolean; erro?: string; nome?: string; whatsapp?: string } | null;
    if (!r?.ok) { setOk(""); setMsg(r?.erro || "Não foi possível agora."); return; }
    const link = wa(r.whatsapp, `Oi, ${primeiro(r.nome || "")}! Vi seu pedido de ajuda no portal do Ecossistema e posso ajudar. Vamos conversar?`);
    if (link) window.open(link, "_blank", "noopener");
    else setOk(`Avisamos ${primeiro(r.nome || "")} que você quer ajudar. O WhatsApp dessa pessoa não está no cadastro; a equipe vai conectar vocês.`);
    carregar();
  }
  async function encerrar() {
    if (!resolver) return;
    setEnviando(true);
    const { data } = await supabase.rpc("resolver_pedido_ajuda", { p_pedido: resolver.p.id, p_ajudou: resolver.ajudou || null, p_agradecimento: resolver.obrigado });
    setEnviando(false);
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) { setMsg(r?.erro || "Não foi possível encerrar."); return; }
    setResolver(null); setOk("Pedido marcado como resolvido. Obrigado por compartilhar!"); carregar();
  }
  async function liberar() {
    const { error } = await supabase.from("portal_config").update({ valor: JSON.stringify({ liberada: true }), atualizado_em: new Date().toISOString() }).eq("chave", "pedir_ajuda");
    if (!error) setLiberada(true);
    setConfirma(false);
  }

  return (
    <div className="pa">
      <style>{CSS}</style>
      <div className="pa-topo">
        <div>
          <div style={ui.heroEyebrow}>Conexões</div>
          <h1>Pedir Ajuda</h1>
          <p>Travou em algum desafio? Peça ajuda aos outros membros. Quem já passou por isso se oferece e vocês conversam direto.</p>
        </div>
        {!somenteVer && !equipe && <button style={ui.botao} onClick={() => { setMsg(""); setOk(""); setForm({ texto: "", tema: "outro", mostrar: true }); }}>Pedir ajuda</button>}
      </div>
      {admin && !somenteVer && !liberada && (
        <div style={{ ...ui.cartao, marginTop: 14, display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <span style={{ fontSize: 14, color: "var(--p-text2)" }}>Visível só para a equipe. Pedidos marcados "Exemplo" são dados-modelo e somem no primeiro pedido real.</span>
          {confirma ? <span style={{ display: "flex", gap: 8 }}><button style={ui.botao} onClick={liberar}>Confirmar: liberar para os membros</button><button style={ui.botaoSecundario} onClick={() => setConfirma(false)}>Cancelar</button></span>
            : <button style={ui.botaoSecundario} onClick={() => setConfirma(true)}>Liberar para os membros</button>}
        </div>
      )}
      {ok && <div style={{ ...ui.ok, marginTop: 14 }}>{ok}</div>}
      {msg && !form && !resolver && <div style={{ ...ui.erro, marginTop: 14 }}>{msg}</div>}

      <div className="pa-chips">
        <button className={`pa-chip${aba === "abertos" ? " on" : ""}`} onClick={() => setAba("abertos")}>Pedidos abertos ({conta.abertos})</button>
        {!equipe && <button className={`pa-chip${aba === "meus" ? " on" : ""}`} onClick={() => setAba("meus")}>Meus pedidos ({conta.meus})</button>}
        <button className={`pa-chip${aba === "resolvidos" ? " on" : ""}`} onClick={() => setAba("resolvidos")}>Resolvidos ({conta.resolvidos})</button>
      </div>

      {visiveis.length === 0 && <div style={ui.aviso}>{aba === "meus" ? "Você ainda não pediu ajuda. Quando precisar, é só clicar em Pedir ajuda." : aba === "resolvidos" ? "Nenhum pedido resolvido nos últimos 30 dias." : "Nenhum pedido aberto agora."}</div>}
      <div className="pa-lista">
        {visiveis.map((p) => (
          <article key={p.id} id={`pa-${p.id}`} className={`pa-card${foco === p.id ? " foco" : ""}`}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
              <div className="pa-quem">
                <Av p={p.autor} />
                <div>
                  <strong style={{ fontSize: 14.5 }}>{p.autor ? p.autor.nome : "Um membro do Ecossistema"}</strong>
                  <div className="pa-mini">{[p.autor?.empresa, quando(p.criado_em), !p.mostrar_nome && (p.meu || equipe) ? "nome fora da lista pública" : null].filter(Boolean).join(" · ")}</div>
                </div>
              </div>
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>{p.exemplo && <span className="pa-ex">Exemplo</span>}<span className={`pa-tag${p.status === "resolvido" ? " ok" : ""}`}>{p.status === "resolvido" ? "Resolvido" : TEMA[p.tema] || "Outro"}</span></span>
            </div>
            <div className="pa-texto">{p.texto.replace(/^Exemplo: /, "")}</div>
            {p.status === "resolvido" && (p.ajudou || p.agradecimento) && (
              <div className="pa-mini" style={{ fontSize: 13.5 }}>{p.ajudou ? <>Quem ajudou: <strong style={{ color: "var(--p-text)" }}>{p.ajudou}</strong>. </> : null}{p.agradecimento ? `“${p.agradecimento}”` : ""}</div>
            )}
            {!p.meu && p.status === "aberto" && p.sugerido_para_mim && (
              <div className="pa-ajudantes" style={{ background: "var(--p-accent-bg)" }}>
                <span style={{ fontSize: 13.5, color: "var(--p-accent-text)" }}><strong>O portal lembrou de você:</strong> {p.sugerido_para_mim}</span>
              </div>
            )}
            {(p.meu || equipe) && p.status === "aberto" && !!p.sugestoes?.length && (
              <div className="pa-ajudantes">
                <span className="pa-mini" style={{ fontWeight: 600 }}>Quem pode te ajudar (sugestão do portal)</span>
                {p.sugestoes.map((h) => (
                  <div key={h.id} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <Av p={h} />
                    <span style={{ flex: 1, fontSize: 14 }}><strong>{h.nome}</strong>{h.empresa ? <span className="pa-mini"> · {h.empresa}</span> : null}<br /><span className="pa-mini">{h.motivo}</span></span>
                    {p.meu && wa(h.whatsapp, `Oi, ${primeiro(h.nome)}! O portal do Ecossistema sugeriu você para me ajudar com um desafio. Podemos conversar?`) &&
                      <a style={{ ...ui.botaoSecundario, textDecoration: "none" }} target="_blank" rel="noopener noreferrer" href={wa(h.whatsapp, `Oi, ${primeiro(h.nome)}! O portal do Ecossistema sugeriu você para me ajudar com um desafio. Podemos conversar?`)!}>WhatsApp</a>}
                  </div>
                ))}
              </div>
            )}
            {(p.meu || equipe) && !!p.ajudantes?.length && (
              <div className="pa-ajudantes">
                <span className="pa-mini" style={{ fontWeight: 600 }}>Querem ajudar</span>
                {p.ajudantes.map((h) => (
                  <div key={h.id} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <Av p={h} />
                    <span style={{ flex: 1, fontSize: 14 }}><strong>{h.nome}</strong>{h.empresa ? <span className="pa-mini"> · {h.empresa}</span> : null}</span>
                    {wa(h.whatsapp, `Oi, ${primeiro(h.nome)}! Vi que você se ofereceu para me ajudar no portal do Ecossistema. Obrigado! Vamos conversar?`) &&
                      <a style={{ ...ui.botaoSecundario, textDecoration: "none" }} target="_blank" rel="noopener noreferrer" href={wa(h.whatsapp, `Oi, ${primeiro(h.nome)}! Vi que você se ofereceu para me ajudar no portal do Ecossistema. Obrigado! Vamos conversar?`)!}>WhatsApp</a>}
                  </div>
                ))}
              </div>
            )}
            <div className="pa-rodape">
              <span className="pa-mini">{p.ajudas ? `${p.ajudas} ${p.ajudas === 1 ? "pessoa quer" : "pessoas querem"} ajudar` : p.status === "aberto" ? "Seja o primeiro a ajudar" : ""}</span>
              {!somenteVer && p.status === "aberto" && (p.meu
                ? <button style={ui.botaoSecundario} onClick={() => { setMsg(""); setResolver({ p, ajudou: p.ajudantes?.[0]?.id || "", obrigado: "" }); }}>Marcar como resolvido</button>
                : !equipe && (p.eu_ajudo
                  ? <button style={{ ...ui.botaoSecundario, color: "var(--p-accent-text)" }} onClick={() => possoAjudar(p)}>Você se ofereceu ✓ · abrir WhatsApp</button>
                  : <button style={{ ...ui.botao, padding: "9px 18px", fontSize: 14 }} disabled={p.exemplo} onClick={() => possoAjudar(p)}>Posso ajudar</button>))}
            </div>
          </article>
        ))}
      </div>

      {form && (
        <div className="pa-modal" onClick={() => setForm(null)}>
          <div className="pa-form" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h2 style={{ margin: 0, fontSize: 21 }}>Pedir ajuda</h2>
            <p style={{ margin: "6px 0 0", color: "var(--p-muted)", fontSize: 14, lineHeight: 1.5 }}>Conte o desafio em poucas linhas. Os membros recebem o aviso e quem puder ajudar se oferece.</p>
            <label className="t">Qual é o desafio?</label>
            <textarea style={{ ...ui.input, minHeight: 120, resize: "vertical" }} maxLength={1000} value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} autoFocus
              placeholder="Ex.: preciso estruturar o comercial da empresa e não sei por onde começar." />
            <label className="t">Tema</label>
            <div className="pa-chips" style={{ margin: 0 }}>
              {TEMAS.map(([id, r]) => <button key={id} className={`pa-chip${form.tema === id ? " on" : ""}`} onClick={() => setForm({ ...form, tema: id })}>{r}</button>)}
            </div>
            <label className="pa-check"><input type="checkbox" checked={form.mostrar} onChange={(e) => setForm({ ...form, mostrar: e.target.checked })} style={{ marginTop: 3 }} />
              <span>Mostrar meu nome na lista de pedidos.<br /><span className="pa-mini">Quem se oferecer para ajudar sempre vê seu nome, para vocês conversarem.</span></span></label>
            {msg && <div style={{ ...ui.erro, marginTop: 12 }}>{msg}</div>}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
              <button style={ui.botaoSecundario} onClick={() => setForm(null)}>Cancelar</button>
              <button style={ui.botao} disabled={enviando || form.texto.trim().length < 10} onClick={pedir}>{enviando ? "Enviando…" : "Publicar pedido"}</button>
            </div>
          </div>
        </div>
      )}

      {resolver && (
        <div className="pa-modal" onClick={() => setResolver(null)}>
          <div className="pa-form" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h2 style={{ margin: 0, fontSize: 21 }}>Pedido resolvido</h2>
            {!!resolver.p.ajudantes?.length && (<>
              <label className="t">Quem ajudou?</label>
              <select style={ui.input} value={resolver.ajudou} onChange={(e) => setResolver({ ...resolver, ajudou: e.target.value })}>
                {resolver.p.ajudantes.map((h) => <option key={h.id} value={h.id}>{h.nome}</option>)}
                <option value="">Resolvi de outro jeito</option>
              </select>
            </>)}
            <label className="t">Quer deixar um agradecimento? (opcional)</label>
            <textarea style={{ ...ui.input, minHeight: 80 }} maxLength={300} value={resolver.obrigado} onChange={(e) => setResolver({ ...resolver, obrigado: e.target.value })} />
            {msg && <div style={{ ...ui.erro, marginTop: 12 }}>{msg}</div>}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
              <button style={ui.botaoSecundario} onClick={() => setResolver(null)}>Cancelar</button>
              <button style={ui.botao} disabled={enviando} onClick={encerrar}>Marcar como resolvido</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

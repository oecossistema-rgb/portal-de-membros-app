// Administração › WhatsApp › Programadas (09/12/2026): as mensagens automáticas de cada evento, no fluxo do
// Trello "GESTÃO DE MEMBROS". Mostra quando cada uma sai, para quem e o texto; liga/desliga e ajusta por evento.
import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { confirmar } from "./confirmar";

type Modelo = { id: number; trilha: string; chave: string; ordem: number; titulo: string; gatilho: string; dias: number | null; hora: string | null; publico: "grupo" | "inscritos"; texto: string; ativo: boolean; usa_arte?: boolean };
type Ajuste = { evento_id: string; chave: string; texto: string | null; ativo: boolean; status: string; enviado_em: string | null; enviados: number | null; erro?: string | null; midia_url?: string | null; midia_nome?: string | null; midia_tipo?: string | null; sem_midia?: boolean; aprovada_em?: string | null; aprovada_por?: string | null; publico?: "grupo" | "inscritos" | "ambos" | null; grupo_id?: string | null; grupo_nome?: string | null; individual?: "inscritos" | "todos" | null };
type Grupo = { id: string; nome: string };
type Midia = { url: string; nome: string; tipo: string };
type Evento = { id: string; trilha: string; titulo: string; quando: string; dia_semana: string | null; data_inicio: string; hora_inicio: string | null; hora_fim: string | null; local: string | null; vagas: number | null; vagas_abrem_em: string | null; ativo: boolean; midias?: Midia[] | null };
// Mídia que vai junto da mensagem: a escolhida para este evento; senão, nas mensagens que no Trello levam arte,
// a primeira imagem do evento (sugestão automática). "sem_midia" tira a sugestão.
export function midiaDa(m: Modelo, e: Evento, a?: Ajuste): Midia | null {
  if (a?.sem_midia) return null;
  if (a?.midia_url) return { url: a.midia_url, nome: a.midia_nome || "arquivo", tipo: a.midia_tipo || "" };
  if (m.usa_arte) return (e.midias || []).find((x) => x.tipo.startsWith("image/")) || null;
  return null;
}

const TIPO: Record<string, string> = { growth: "Growth Session", conselho: "Reunião de Conselho", "business-day": "Business Day", imersao: "Imersão", outros: "Outros eventos" };
const PORTAL = "portal.oecossistemabusiness.com/#agenda";
const hh = (t?: string | null) => { if (!t) return ""; const [h, m] = t.slice(0, 5).split(":"); return `${Number(h)}h${m && m !== "00" ? m : ""}`; };
const horario = (e: Evento) => (e.hora_inicio ? (e.hora_fim ? `${hh(e.hora_inicio)} às ${hh(e.hora_fim)}` : hh(e.hora_inicio)) : "");
const diaHora = (d: Date) => d.toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function preencher(texto: string, e: Evento, nome = "Ana") {
  return texto
    .replaceAll("{nome}", nome).replaceAll("{titulo}", e.titulo).replaceAll("{data}", e.quando || "")
    .replaceAll("{dia_semana}", e.dia_semana || "").replaceAll("{horario}", horario(e)).replaceAll("{local}", e.local || "")
    .replaceAll("{vagas}", e.vagas ? String(e.vagas) : "").replaceAll("{link}", PORTAL);
}
function faltando(texto: string, e: Evento) {
  const f: string[] = [];
  if (texto.includes("{local}") && !e.local) f.push("local");
  if (texto.includes("{horario}") && !e.hora_inicio) f.push("horário");
  if (texto.includes("{vagas}") && !e.vagas) f.push("vagas");
  if (/\[Ajuste nesta edição/.test(texto)) f.push("ajuste desta edição");
  return f;
}
function quando(m: Modelo, e: Evento): { texto: string; data: Date | null } {
  const ini = new Date(`${e.data_inicio}T${(m.hora || "09:00").slice(0, 5)}:00-03:00`);
  switch (m.gatilho) {
    case "dias_antes": { const d = new Date(ini.getTime() - (m.dias || 0) * 864e5); return { texto: diaHora(d), data: d }; }
    case "abertura": return e.vagas_abrem_em ? { texto: diaHora(new Date(e.vagas_abrem_em)), data: new Date(e.vagas_abrem_em) } : { texto: "Quando as vagas abrirem (defina a abertura no evento)", data: null };
    case "antes_abertura": if (e.vagas_abrem_em) { const d = new Date(new Date(e.vagas_abrem_em).getTime() - (m.dias || 1) * 864e5); return { texto: diaHora(d), data: d }; } return { texto: "1 dia antes da abertura das vagas (defina a abertura no evento)", data: null };
    case "ultimas_vagas": return { texto: "Quando faltarem 2 vagas", data: null };
    case "encerradas": return { texto: "Quando as vagas acabarem", data: null };
    case "ao_confirmar": return { texto: "Na hora em que cada membro confirma", data: null };
    default: return { texto: "", data: null };
  }
}

const CSS = `
.pg-aviso{background:var(--p-card);border:1px solid var(--p-line);border-left:3px solid var(--p-accent);border-radius:10px;padding:12px 16px;margin-bottom:16px;font-size:13.5px;color:var(--p-text2);line-height:1.5}
.pg-ev{background:var(--p-card);border:1px solid var(--p-line);border-radius:12px;margin-bottom:14px;overflow:hidden}
.pg-ev-cab{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 18px;cursor:pointer}
.pg-ev-cab b{font-size:15.5px}.pg-ev-cab small{display:block;color:var(--p-muted);font-size:12.5px;margin-top:2px}
.pg-tipo{font-size:11.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--p-accent)}
.pg-l{display:grid;grid-template-columns:26px 1.4fr 1.3fr .9fr auto;gap:12px;align-items:center;padding:11px 18px;border-top:1px solid var(--p-line);font-size:13.5px}
.pg-l.off{opacity:.45}
.pg-n{color:var(--p-muted);font-variant-numeric:tabular-nums}
.pg-m{color:var(--p-muted);font-size:12.5px}
.pg-falta{color:#c05621;font-size:12px}
.pg-b{display:flex;gap:6px}
.pg-sw{border:1px solid var(--p-line);background:transparent;border-radius:6px;padding:5px 9px;font:inherit;font-size:12.5px;cursor:pointer;color:var(--p-text)}
.pg-sw.on{border-color:var(--p-accent);color:var(--p-accent)}
.pg-vis{display:flex;gap:4px;margin-bottom:14px;border-bottom:1px solid var(--p-line)}
.pg-vis button{border:0;background:transparent;padding:8px 12px;font:inherit;font-size:14px;cursor:pointer;color:var(--p-muted);border-bottom:2px solid transparent;margin-bottom:-1px}
.pg-vis button.on{color:var(--p-text);border-bottom-color:var(--p-accent);font-weight:600}
.pg-res{display:flex;gap:18px;flex-wrap:wrap;font-size:13.5px;color:var(--p-text2);margin-bottom:12px}
.pg-res b{color:var(--p-text)}
.pg-dia{font-size:12.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--p-muted);margin:18px 0 6px}
.pg-t{display:grid;grid-template-columns:64px 1.5fr 1.2fr .9fr 1fr auto;gap:12px;align-items:center;padding:10px 14px;background:var(--p-card);border:1px solid var(--p-line);border-radius:10px;margin-bottom:6px;font-size:13.5px}
.pg-t.off{opacity:.45}
.pg-cab{background:var(--p-accent);border:0;border-radius:8px;padding:9px 14px;margin:8px 0 4px;font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--p-on-accent)}
.pg-hora{font-variant-numeric:tabular-nums;font-weight:600}
.pg-st{font-size:12.5px;font-weight:600}
.pg-st.aguarda{color:#c05621}.pg-st.ok{color:var(--p-accent)}.pg-st.feita{color:var(--p-muted)}
@media (max-width:860px){.pg-t{grid-template-columns:54px 1fr}.pg-t>*:nth-child(n+3){grid-column:2}}
.pg-prev{white-space:pre-wrap;background:#0b141a;color:#e9edef;border-radius:10px;padding:14px 16px;font-size:13.5px;line-height:1.5;max-height:340px;overflow:auto}
@media (max-width:860px){.pg-l{grid-template-columns:22px 1fr;}.pg-l>*:nth-child(n+3){grid-column:2}}
`;

export function Programadas() {
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [ajustes, setAjustes] = useState<Ajuste[]>([]);
  const [inscritos, setInscritos] = useState<Record<string, number>>({});
  const [envioLigado, setEnvioLigado] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ e: Evento; m: Modelo; texto: string; midia: Midia | null; enviando?: boolean; publico: "grupo" | "inscritos" | "ambos"; grupo: string | null; individual: "inscritos" | "todos" } | null>(null);
  const [equipe, setEquipe] = useState<{ id: string; nome: string; tem: boolean }[]>([]);
  const [teste, setTeste] = useState<{ ids: string[]; numero: string; enviando?: boolean; res?: string }>({ ids: [], numero: "" });
  useEffect(() => {
    supabase.from("membros").select("id,nome,telefone_whatsapp").eq("ativo", true).or("equipe.eq.true,is_admin.eq.true").order("nome")
      .then(({ data }) => setEquipe(((data || []) as { id: string; nome: string; telefone_whatsapp: string | null }[]).map((m) => ({ id: m.id, nome: m.nome, tem: !!m.telefone_whatsapp }))));
  }, []);
  // Teste: manda o texto como vai sair (com a imagem) para quem da equipe for escolhido ou para um número digitado.
  async function enviarTeste() {
    if (!editando) return;
    setTeste({ ...teste, enviando: true, res: undefined });
    const md = editando.midia;
    const { data, error } = await supabase.functions.invoke("whatsapp", { body: {
      acao: "teste_equipe", membro_ids: teste.ids, numero: teste.numero,
      texto: "*[TESTE]*\n\n" + preencher(editando.texto, editando.e, "{nome}"),
      midia_url: md?.url, midia_tipo: md?.tipo, midia_nome: md?.nome,
    } });
    const r = data as { resultado?: { nome: string; ok: boolean; erro?: string }[]; erro?: string } | null;
    const txt = error || !r?.resultado ? (r?.erro || "Não foi possível enviar o teste.") : r.resultado.map((x) => `${x.nome}: ${x.ok ? "enviado" : "falhou"}`).join(" · ");
    setTeste((t) => ({ ...t, enviando: false, res: txt }));
  }
  const [grupos, setGrupos] = useState<Grupo[] | null>(null);
  const [grupoPadrao, setGrupoPadrao] = useState<string | null>(null);
  useEffect(() => {
    supabase.functions.invoke("whatsapp", { body: { acao: "grupos" } }).then(({ data }) => { if (data?.grupos) { setGrupos(data.grupos); setGrupoPadrao(data.padrao || null); } });
  }, []);
  // Para onde vai cada mensagem neste evento: o ajuste do evento ou o que o fluxo do Trello diz.
  const destino = (m: Modelo, a?: Ajuste) => {
    const pub = a?.publico || m.publico;
    const ind = a?.individual === "todos" ? "Todos os membros" : "Inscritos do evento";
    if (pub === "inscritos") return { publico: "inscritos" as const, grupo: null, rotulo: ind };
    const g = a?.grupo_id || grupoPadrao;
    const nome = a?.grupo_nome || grupos?.find((x) => x.id === g)?.nome || "Grupo de membros";
    if (pub === "ambos") return { publico: "ambos" as const, grupo: g, rotulo: `Grupo: ${nome} + ${ind.toLowerCase()}` };
    return { publico: "grupo" as const, grupo: g, rotulo: `Grupo: ${nome}` };
  };
  const abrir = (e: Evento, m: Modelo, texto: string, midia: Midia | null) => { const d = destino(m, ajuste(e.id, m.chave)); setEditando({ e, m, texto, midia, publico: d.publico, grupo: d.grupo, individual: ajuste(e.id, m.chave)?.individual === "todos" ? "todos" : "inscritos" }); };
  async function anexar(arq: File) {
    if (!editando) return;
    if (arq.size > 50 * 1024 * 1024) { alertar("O arquivo passa de 50 MB."); return; }
    setEditando({ ...editando, enviando: true });
    const ext = arq.name.split(".").pop()?.toLowerCase() || "bin";
    const caminho = `mensagens/${editando.e.id}/${editando.m.chave}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("portal-midia").upload(caminho, arq, { contentType: arq.type || "application/octet-stream", cacheControl: "31536000" });
    if (error) { setEditando({ ...editando, enviando: false }); alertar("Não foi possível enviar o arquivo."); return; }
    setEditando({ ...editando, enviando: false, midia: { url: supabase.storage.from("portal-midia").getPublicUrl(caminho).data.publicUrl, nome: arq.name, tipo: arq.type || ext } });
  }
  const [aviso, alertar] = useState("");
  const [carregando, setCarregando] = useState(true);

  async function carregar() {
    const hoje = new Date().toISOString().slice(0, 10);
    const [ev, mo, aj, pr, cfg] = await Promise.all([
      supabase.from("eventos").select("id,trilha,titulo,quando,dia_semana,data_inicio,hora_inicio,hora_fim,local,vagas,vagas_abrem_em,ativo,midias").gte("data_inicio", hoje).eq("ativo", true).order("data_inicio"),
      supabase.from("evento_msg_modelos").select("*").order("ordem"),
      supabase.from("evento_msgs").select("*"),
      supabase.from("presencas").select("evento_id"),
      supabase.from("portal_config").select("valor").eq("chave", "mensagens_programadas").maybeSingle(),
    ]);
    setEventos((ev.data as Evento[]) || []); setModelos((mo.data as Modelo[]) || []); setAjustes((aj.data as Ajuste[]) || []);
    const c: Record<string, number> = {}; for (const p of (pr.data as { evento_id: string }[]) || []) c[p.evento_id] = (c[p.evento_id] || 0) + 1; setInscritos(c);
    const v = cfg.data?.valor; setEnvioLigado(!!(typeof v === "string" ? JSON.parse(v) : v)?.envio);
    setCarregando(false);
    if (!aberto && ev.data?.length) setAberto((ev.data as Evento[])[0].id);
  }
  useEffect(() => { carregar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const ajuste = (e: string, c: string) => ajustes.find((a) => a.evento_id === e && a.chave === c);
  async function salvarAjuste(e: Evento, m: Modelo, campos: Partial<Ajuste>) {
    await supabase.from("evento_msgs").upsert({ evento_id: e.id, chave: m.chave, ...(ajuste(e.id, m.chave) || {}), ...campos, atualizado_em: new Date().toISOString() }, { onConflict: "evento_id,chave" });
    carregar();
  }
  const [visao, setVisao] = useState<"linha" | "evento">("linha");
  const [quem, setQuem] = useState("");
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setQuem(data.user?.email || "")); }, []);
  // Aprovar várias de uma vez (todas as que aguardam aprovação na lista).
  async function aprovarTodas(lista: { e: Evento; m: Modelo }[], onde: string) {
    if (!lista.length) return;
    if (!(await confirmar(`Aprovar ${lista.length} mensagem(ns) ${onde}?\n\nElas passam a sair sozinhas na hora marcada, com o texto e a imagem que estão agora.`, { ok: "Aprovar todas" }))) return;
    const agora = new Date().toISOString();
    await supabase.from("evento_msgs").upsert(lista.map(({ e, m }) => ({ evento_id: e.id, chave: m.chave, ...(ajuste(e.id, m.chave) || {}), aprovada_em: agora, aprovada_por: quem || null, atualizado_em: agora })), { onConflict: "evento_id,chave" });
    carregar();
  }
  async function aprovar(e: Evento, m: Modelo) { await salvarAjuste(e, m, { aprovada_em: new Date().toISOString(), aprovada_por: quem || null }); }
  // Situação de cada mensagem: enviada, pulada, desligada, aprovada (espera a hora) ou aguardando aprovação.
  function situacao(m: Modelo, a?: Ajuste): { txt: string; cls: string } {
    if (a?.enviado_em) return { txt: `Enviada ${diaHora(new Date(a.enviado_em))}`, cls: "feita" };
    if (a?.status === "pulada") return { txt: `Pulada: ${a.erro || ""}`, cls: "feita" };
    if (!((a?.ativo ?? true) && m.ativo)) return { txt: "Desligada", cls: "feita" };
    if (a?.aprovada_em) return { txt: "Aprovada: sai na hora marcada", cls: "ok" };
    return { txt: "Aguardando aprovação", cls: "aguarda" };
  }
  const porTrilha = useMemo(() => { const r: Record<string, Modelo[]> = {}; for (const m of modelos) (r[m.trilha] ||= []).push(m); return r; }, [modelos]);

  if (carregando) return <div style={ui.aviso}>Carregando…</div>;
  return (
    <div>
      <style>{CSS}</style>
      <div className="pg-aviso">
        {envioLigado ? <><b style={{ color: "var(--p-text)" }}>Fluxo do Trello ligado.</b> Cada mensagem só sai depois de aprovada aqui. Mudou o texto ou a imagem, precisa aprovar de novo. Sem a confirmação aprovada, quem se inscreve recebe a confirmação atual.</> : <><b style={{ color: "var(--p-text)" }}>Envio automático: desligado.</b> As mensagens abaixo estão programadas, mas só saem depois de aprovadas e com o envio ligado.</>}{" "}
        Os textos vêm do fluxo do Trello e preenchem sozinhos data, horário, local, vagas, nome e o link de inscrição do portal.
      </div>
      <div className="pg-vis">
        <button className={visao === "linha" ? "on" : ""} onClick={() => setVisao("linha")}>Linha do tempo</button>
        <button className={visao === "evento" ? "on" : ""} onClick={() => setVisao("evento")}>Por evento</button>
      </div>
      {eventos.length === 0 && <div style={ui.aviso}>Nenhum evento futuro cadastrado.</div>}
      {visao === "linha" && (() => {
        // Todas as mensagens de todos os eventos, na ordem em que saem. As que dependem das inscrições ficam no fim.
        const itens = eventos.flatMap((e) => (porTrilha[e.trilha] || []).map((m) => ({ e, m, a: ajuste(e.id, m.chave), q: quando(m, e) })));
        const comData = itens.filter((x) => x.q.data).sort((x, y) => x.q.data!.getTime() - y.q.data!.getTime());
        const semData = itens.filter((x) => !x.q.data);
        const aguardando = itens.filter((x) => situacao(x.m, x.a).cls === "aguarda").length;
        const aprovadas = itens.filter((x) => situacao(x.m, x.a).cls === "ok").length;
        const linha = (x: (typeof itens)[number], mostraHora: boolean) => {
          const texto = x.a?.texto || x.m.texto;
          const midia = midiaDa(x.m, x.e, x.a);
          const falta = faltando(texto, x.e);
          if (x.m.usa_arte && !x.a?.sem_midia && !midia) falta.push("arte do evento");
          const st = situacao(x.m, x.a);
          const ativo = (x.a?.ativo ?? true) && x.m.ativo;
          return (
            <div key={x.e.id + x.m.chave} className={"pg-t" + (ativo ? "" : " off")}>
              <span className="pg-hora">{mostraHora && x.q.data ? x.q.data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—"}</span>
              <div><b>{x.m.titulo}</b><div className="pg-m">{x.e.titulo} · {x.e.quando}</div>{midia && <div className="pg-m">+ {midia.tipo.startsWith("image/") ? "imagem" : "arquivo"}</div>}{falta.length > 0 && <div className="pg-falta">Falta: {falta.join(", ")}</div>}</div>
              <div className="pg-m">{mostraHora ? (destino(x.m, x.a).publico !== "inscritos" || x.a?.individual === "todos" ? destino(x.m, x.a).rotulo : `${inscritos[x.e.id] || 0} inscrito(s)`) : x.q.texto}</div>
              <div className="pg-m">{mostraHora ? "" : destino(x.m, x.a).publico !== "inscritos" ? destino(x.m, x.a).rotulo : "Cada inscrito"}</div>
              <div className={"pg-st " + st.cls}>{st.txt}</div>
              <div className="pg-b">
                <button className="pg-sw" onClick={() => abrir(x.e, x.m, texto, midia)}>Ver texto</button>
                {st.cls === "aguarda" && <button className="pg-sw on" onClick={() => aprovar(x.e, x.m)}>Aprovar</button>}
              </div>
            </div>
          );
        };
        let dia = "";
        return (
          <div>
            <div className="pg-res"><span><b>{aguardando}</b> aguardando aprovação</span><span><b>{aprovadas}</b> aprovadas</span><span><b>{eventos.length}</b> evento(s)</span>
              {aguardando > 0 && <button className="pg-sw on" style={{ marginLeft: "auto" }} onClick={() => aprovarTodas(itens.filter((x) => situacao(x.m, x.a).cls === "aguarda"), "de todos os eventos")}>Aprovar todas ({aguardando})</button>}</div>
            <div className="pg-t pg-cab"><span>Hora</span><span>Mensagem · evento</span><span>Para onde</span><span /><span>Situação</span><span>Ações</span></div>
            {comData.map((x) => {
              const d = x.q.data!.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
              const cab = d !== dia ? <div className="pg-dia">{d}</div> : null; dia = d;
              return <div key={x.e.id + x.m.chave + "w"}>{cab}{linha(x, true)}</div>;
            })}
            {semData.length > 0 && <><div className="pg-dia">Sem data fixa (dependem das inscrições)</div>{semData.map((x) => linha(x, false))}</>}
          </div>
        );
      })()}
      {visao === "evento" && eventos.map((e) => {
        const ms = porTrilha[e.trilha] || [];
        const n = inscritos[e.id] || 0;
        return (
          <section key={e.id} className="pg-ev">
            <div className="pg-ev-cab" onClick={() => setAberto(aberto === e.id ? null : e.id)}>
              <div><span className="pg-tipo">{TIPO[e.trilha] || e.trilha}</span><br /><b>{e.titulo}</b><small>{e.quando}{e.dia_semana ? ` · ${e.dia_semana}` : ""}{horario(e) ? ` · ${horario(e)}` : ""} · {n} inscrito(s){e.vagas ? ` de ${e.vagas} vagas` : ""}</small></div>
              <span className="pg-m" style={{ display: "flex", gap: 10, alignItems: "center" }}>
                {(() => { const pend = ms.filter((m) => situacao(m, ajuste(e.id, m.chave)).cls === "aguarda"); return pend.length > 0 && <button className="pg-sw on" onClick={(ev) => { ev.stopPropagation(); aprovarTodas(pend.map((m) => ({ e, m })), `de ${e.titulo} (${e.quando})`); }}>Aprovar todas ({pend.length})</button>; })()}
                {ms.length} mensagens {aberto === e.id ? "▴" : "▾"}</span>
            </div>
            {aberto === e.id && ms.length > 0 && <div className="pg-l pg-cab" style={{ margin: "0 12px", borderTop: 0 }}><span>#</span><span>Mensagem</span><span>Quando sai · situação</span><span>Para onde</span><span>Ações</span></div>}
            {aberto === e.id && ms.map((m) => {
              const a = ajuste(e.id, m.chave);
              const ativo = (a?.ativo ?? true) && m.ativo;
              const texto = a?.texto || m.texto;
              const q = quando(m, e);
              const falta = faltando(texto, e);
              const midia = midiaDa(m, e, a);
              if (m.usa_arte && !a?.sem_midia && !midia) falta.push("arte do evento (envie no cadastro do evento)");
              const passou = q.data && q.data < new Date() && !a?.enviado_em;
              return (
                <div key={m.chave} className={"pg-l" + (ativo ? "" : " off")}>
                  <span className="pg-n">{m.ordem}</span>
                  <div><b>{m.titulo}</b>{a?.texto && <div className="pg-m">texto ajustado para este evento</div>}{midia && <div className="pg-m">+ {midia.tipo.startsWith("image/") ? "imagem" : "arquivo"}: {midia.nome}{!a?.midia_url && m.usa_arte ? " (arte do evento, como no Trello)" : ""}</div>}{falta.length > 0 && <div className="pg-falta">Falta: {falta.join(", ")}</div>}</div>
                  <div>{q.texto}{a?.status === "pulada" ? <div className="pg-m">pulada: {a.erro}</div> : passou && <div className="pg-m">hora já passou: sai na próxima rodada se ainda fizer sentido (ex.: vagas ainda abertas); se a fase já passou, é pulada</div>}<div className={"pg-st " + situacao(m, a).cls}>{situacao(m, a).txt}</div></div>
                  <div>{destino(m, a).publico !== "inscritos" || a?.individual === "todos" ? destino(m, a).rotulo : `${n} inscrito(s)`}</div>
                  <div className="pg-b">
                    <button className="pg-sw" onClick={() => abrir(e, m, texto, midia)}>Ver texto</button>
                    {situacao(m, a).cls === "aguarda" && <button className="pg-sw on" onClick={() => aprovar(e, m)}>Aprovar</button>}
                    <button className={"pg-sw" + (ativo ? " on" : "")} onClick={() => salvarAjuste(e, m, { ativo: !ativo, status: !ativo ? "programada" : "desligada" })}>{ativo ? "Ligada" : "Desligada"}</button>
                  </div>
                </div>
              );
            })}
            {aberto === e.id && ms.length === 0 && <div className="pg-l"><span /><span className="pg-m">Este tipo de evento ainda não tem fluxo de mensagens.</span></div>}
          </section>
        );
      })}
      {editando && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "grid", placeItems: "center", zIndex: 50 }} onClick={() => setEditando(null)}>
          <div style={{ ...ui.cartao, width: "min(920px, 94vw)", maxHeight: "90vh", overflow: "auto", margin: 0 }} onClick={(ev) => ev.stopPropagation()}>
            <b style={{ fontSize: 16 }}>{editando.m.titulo} · {editando.e.titulo}</b>
            <p className="pg-m" style={{ margin: "4px 0 14px" }}>Ajuste vale só para este evento. Campos automáticos: {"{nome} {titulo} {data} {dia_semana} {horario} {local} {vagas} {link}"}</p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <textarea style={{ ...ui.input, minHeight: 340, fontFamily: "inherit", lineHeight: 1.5 }} value={editando.texto} onChange={(ev) => setEditando({ ...editando, texto: ev.target.value })} />
              <div><div className="pg-m" style={{ marginBottom: 6 }}>Como chega (exemplo com o nome Ana)</div>
                <div className="pg-prev">
                  {editando.midia && (editando.midia.tipo.startsWith("image/")
                    ? <img src={editando.midia.url} alt="" style={{ display: "block", width: "100%", borderRadius: 8, marginBottom: 10 }} />
                    : <div style={{ background: "#1f2c34", borderRadius: 8, padding: "10px 12px", marginBottom: 10 }}>📎 {editando.midia.nome}</div>)}
                  {preencher(editando.texto, editando.e)}
                </div>
              </div>
            </div>
            <div style={{ marginTop: 14, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <b style={{ fontSize: 13.5 }}>Para onde vai:</b>
              {(() => {
                // Dois interruptores separados: grupo e individual. Os dois ligados = sai nos dois.
                const g = editando.publico !== "inscritos", i = editando.publico !== "grupo";
                const mudar = (ng: boolean, ni: boolean) => { if (!ng && !ni) return; setEditando({ ...editando, publico: ng && ni ? "ambos" : ng ? "grupo" : "inscritos", grupo: editando.grupo || grupoPadrao }); };
                return <>
                  <button className={"pg-sw" + (g ? " on" : "")} onClick={() => mudar(!g, i)}>{g ? "✓ " : ""}Grupo</button>
                  <button className={"pg-sw" + (i ? " on" : "")} onClick={() => mudar(g, !i)}>{i ? "✓ " : ""}Individual (no privado)</button>
                  {i && (
                    <select style={{ ...ui.input, width: "auto", padding: "5px 9px", fontSize: 13 }} value={editando.individual} onChange={(ev) => setEditando({ ...editando, individual: ev.target.value as "inscritos" | "todos" })}>
                      <option value="inscritos">Inscritos do evento</option>
                      {editando.m.gatilho !== "ao_confirmar" && <option value="todos">Todos os membros</option>}
                    </select>
                  )}
                </>;
              })()}
              {editando.publico !== "inscritos" && (
                <select style={{ ...ui.input, width: "auto", padding: "5px 9px", fontSize: 13 }} value={editando.grupo || ""} onChange={(ev) => setEditando({ ...editando, grupo: ev.target.value || null })}>
                  <option value="">{grupos === null ? "Carregando grupos…" : "Escolha o grupo…"}</option>
                  {(grupos || []).map((g) => <option key={g.id} value={g.id}>{g.nome}{g.id === grupoPadrao ? " (grupo de membros)" : ""}</option>)}
                </select>
              )}
            </div>
            <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <b style={{ fontSize: 13.5 }}>Imagem ou arquivo junto da mensagem:</b>
              <span className="pg-m">{editando.midia ? editando.midia.nome : "nenhum"}</span>
              {(editando.e.midias || []).filter((x) => x.url !== editando.midia?.url).map((x) => (
                <button key={x.url} className="pg-sw" onClick={() => setEditando({ ...editando, midia: x })}>Usar {x.nome}</button>
              ))}
              <label className="pg-sw">{editando.enviando ? "Enviando..." : "Enviar outro arquivo"}
                <input type="file" hidden onChange={(ev) => { const f = ev.target.files?.[0]; if (f) anexar(f); ev.target.value = ""; }} />
              </label>
              {editando.midia && <button className="pg-sw" onClick={() => setEditando({ ...editando, midia: null })}>Tirar</button>}
              {aviso && <span className="pg-falta">{aviso}</span>}
            </div>
            <div style={{ marginTop: 14, padding: "12px 14px", border: "1px solid var(--p-line)", borderRadius: 10 }}>
              <b style={{ fontSize: 13.5 }}>Enviar teste</b> <span className="pg-m">(chega com "[TESTE]" no topo; ninguém fora da lista recebe)</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "8px 0" }}>
                {equipe.map((p) => (
                  <label key={p.id} className={"pg-sw" + (teste.ids.includes(p.id) ? " on" : "")} style={{ opacity: p.tem ? 1 : 0.45 }} title={p.tem ? "" : "Sem WhatsApp no cadastro"}>
                    <input type="checkbox" hidden disabled={!p.tem} checked={teste.ids.includes(p.id)} onChange={() => setTeste({ ...teste, ids: teste.ids.includes(p.id) ? teste.ids.filter((x) => x !== p.id) : [...teste.ids, p.id] })} />
                    {p.nome.split(/\s+/).slice(0, 2).join(" ")}
                  </label>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input style={{ ...ui.input, width: 280, padding: "6px 10px" }} placeholder="Ou digite um número com DDD" value={teste.numero} onChange={(ev) => setTeste({ ...teste, numero: ev.target.value })} />
                <button className="pg-sw on" disabled={teste.enviando || (!teste.ids.length && teste.numero.replace(/\D/g, "").length < 10)} onClick={enviarTeste}>{teste.enviando ? "Enviando…" : "Enviar teste"}</button>
                {teste.res && <span className="pg-m">{teste.res}</span>}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
              <button style={ui.botaoSecundario} onClick={() => setEditando(null)}>Fechar</button>
              {ajuste(editando.e.id, editando.m.chave)?.texto && <button style={ui.botaoSecundario} onClick={async () => { await salvarAjuste(editando.e, editando.m, { texto: null }); setEditando(null); }}>Voltar ao texto do fluxo</button>}
              <button style={ui.botao} onClick={async () => {
                const sugerida = midiaDa(editando.m, editando.e, undefined);
                const md = editando.midia;
                const igualSugerida = (md?.url || null) === (sugerida?.url || null);
                await salvarAjuste(editando.e, editando.m, {
                  texto: editando.texto === editando.m.texto ? null : editando.texto,
                  midia_url: igualSugerida ? null : md?.url || null, midia_nome: igualSugerida ? null : md?.nome || null, midia_tipo: igualSugerida ? null : md?.tipo || null,
                  sem_midia: !md && !!sugerida,
                  publico: editando.publico === editando.m.publico && (editando.publico === "inscritos" || !editando.grupo || editando.grupo === grupoPadrao) ? null : editando.publico,
                  grupo_id: editando.publico !== "inscritos" && editando.grupo && editando.grupo !== grupoPadrao ? editando.grupo : null,
                  grupo_nome: editando.publico !== "inscritos" && editando.grupo && editando.grupo !== grupoPadrao ? grupos?.find((g) => g.id === editando.grupo)?.nome || null : null,
                  individual: editando.publico !== "grupo" && editando.individual === "todos" ? "todos" : null,
                  aprovada_em: null, aprovada_por: null, // mudou o texto ou a mídia: precisa de nova aprovação
                });
                setEditando(null); alertar("");
              }}>Salvar para este evento</button>
              <button style={ui.botao} onClick={async () => {
                const sugerida = midiaDa(editando.m, editando.e, undefined);
                const md = editando.midia;
                const igualSugerida = (md?.url || null) === (sugerida?.url || null);
                await salvarAjuste(editando.e, editando.m, {
                  texto: editando.texto === editando.m.texto ? null : editando.texto,
                  midia_url: igualSugerida ? null : md?.url || null, midia_nome: igualSugerida ? null : md?.nome || null, midia_tipo: igualSugerida ? null : md?.tipo || null,
                  sem_midia: !md && !!sugerida,
                  publico: editando.publico === editando.m.publico && (editando.publico === "inscritos" || !editando.grupo || editando.grupo === grupoPadrao) ? null : editando.publico,
                  grupo_id: editando.publico !== "inscritos" && editando.grupo && editando.grupo !== grupoPadrao ? editando.grupo : null,
                  grupo_nome: editando.publico !== "inscritos" && editando.grupo && editando.grupo !== grupoPadrao ? grupos?.find((g) => g.id === editando.grupo)?.nome || null : null,
                  individual: editando.publico !== "grupo" && editando.individual === "todos" ? "todos" : null,
                  aprovada_em: new Date().toISOString(), aprovada_por: quem || null,
                });
                setEditando(null); alertar("");
              }}>Aprovar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

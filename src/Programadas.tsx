// Administração › WhatsApp › Programadas (09/12/2026): as mensagens automáticas de cada evento, no fluxo do
// Trello "GESTÃO DE MEMBROS". Mostra quando cada uma sai, para quem e o texto; liga/desliga e ajusta por evento.
import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";

type Modelo = { id: number; trilha: string; chave: string; ordem: number; titulo: string; gatilho: string; dias: number | null; hora: string | null; publico: "grupo" | "inscritos"; texto: string; ativo: boolean; usa_arte?: boolean };
type Ajuste = { evento_id: string; chave: string; texto: string | null; ativo: boolean; status: string; enviado_em: string | null; enviados: number | null; erro?: string | null; midia_url?: string | null; midia_nome?: string | null; midia_tipo?: string | null; sem_midia?: boolean };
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
  const [editando, setEditando] = useState<{ e: Evento; m: Modelo; texto: string; midia: Midia | null; enviando?: boolean } | null>(null);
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
  const porTrilha = useMemo(() => { const r: Record<string, Modelo[]> = {}; for (const m of modelos) (r[m.trilha] ||= []).push(m); return r; }, [modelos]);

  if (carregando) return <div style={ui.aviso}>Carregando…</div>;
  return (
    <div>
      <style>{CSS}</style>
      <div className="pg-aviso">
        {envioLigado ? <b style={{ color: "var(--p-text)" }}>Envio automático: ligado.</b> : <><b style={{ color: "var(--p-text)" }}>Envio automático: desligado.</b> As mensagens abaixo estão programadas, mas só saem depois que os textos forem aprovados e o envio for ligado.</>}{" "}
        Os textos vêm do fluxo do Trello e preenchem sozinhos data, horário, local, vagas, nome e o link de inscrição do portal.
      </div>
      {eventos.length === 0 && <div style={ui.aviso}>Nenhum evento futuro cadastrado.</div>}
      {eventos.map((e) => {
        const ms = porTrilha[e.trilha] || [];
        const n = inscritos[e.id] || 0;
        return (
          <section key={e.id} className="pg-ev">
            <div className="pg-ev-cab" onClick={() => setAberto(aberto === e.id ? null : e.id)}>
              <div><span className="pg-tipo">{TIPO[e.trilha] || e.trilha}</span><br /><b>{e.titulo}</b><small>{e.quando}{e.dia_semana ? ` · ${e.dia_semana}` : ""}{horario(e) ? ` · ${horario(e)}` : ""} · {n} inscrito(s){e.vagas ? ` de ${e.vagas} vagas` : ""}</small></div>
              <span className="pg-m">{ms.length} mensagens {aberto === e.id ? "▴" : "▾"}</span>
            </div>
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
                  <div>{q.texto}{a?.status === "pulada" ? <div className="pg-m">pulada: {a.erro}</div> : passou && <div className="pg-m">hora já passou: sai na próxima rodada se ainda fizer sentido (ex.: vagas ainda abertas); se a fase já passou, é pulada</div>}{a?.enviado_em && <div className="pg-m">enviada em {diaHora(new Date(a.enviado_em))}</div>}</div>
                  <div>{m.publico === "grupo" ? "Grupo de membros" : `${n} inscrito(s)`}</div>
                  <div className="pg-b">
                    <button className="pg-sw" onClick={() => setEditando({ e, m, texto, midia })}>Ver texto</button>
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
                });
                setEditando(null); alertar("");
              }}>Salvar para este evento</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Administração › WhatsApp › Programadas (09/12/2026): as mensagens automáticas de cada evento, no fluxo do
// Trello "GESTÃO DE MEMBROS". Fluxo de cada evento em etapas: quando sai, para onde, texto e imagem; nada sai sem aprovação.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";
import { confirmar } from "./confirmar";
import { MaisAcoes } from "./Cabecalho";

type Modelo = { id: number; trilha: string; chave: string; ordem: number; titulo: string; gatilho: string; dias: number | null; hora: string | null; publico: "grupo" | "inscritos"; texto: string; ativo: boolean; usa_arte?: boolean; evento_id?: string | null };
type Ajuste = { evento_id: string; chave: string; texto: string | null; ativo: boolean; status: string; enviado_em: string | null; enviados: number | null; erro?: string | null; midia_url?: string | null; midia_nome?: string | null; midia_tipo?: string | null; sem_midia?: boolean; aprovada_em?: string | null; aprovada_por?: string | null; publico?: "grupo" | "inscritos" | "ambos" | null; grupo_id?: string | null; grupo_nome?: string | null; individual?: "inscritos" | "todos" | null; reprogramado_para?: string | null; reprogramado_por?: string | null };
type Grupo = { id: string; nome: string };
type Midia = { url: string; nome: string; tipo: string };
type Evento = { id: string; trilha: string; titulo: string; quando: string; dia_semana: string | null; data_inicio: string; hora_inicio: string | null; hora_fim: string | null; local: string | null; vagas: number | null; vagas_abrem_em: string | null; ativo: boolean; midias?: Midia[] | null; fluxo_no_ar_em?: string | null; fluxo_no_ar_por?: string | null };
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
    case "ao_promover": return { texto: "Quando alguém da fila ganha a vaga", data: null };
    default: return { texto: "", data: null };
  }
}

// Organização visual do fluxo (11/12/2026): linha do tempo (antes da abertura, abertura, faltam X dias, véspera, no dia)
// e, separadas, as mensagens que saem por ação do membro (inscrição, fila de espera, vagas).
type GrupoFluxo = { bloco: "tempo" | "membro" | "vagas"; chave: string; titulo: string; sub: string; ordem: number };
function grupoDe(m: Modelo, e: Evento): GrupoFluxo {
  const d = quando(m, e).data;
  switch (m.gatilho) {
    case "antes_abertura": return { bloco: "tempo", chave: "antes", titulo: "Antes da abertura", sub: "", ordem: d ? d.getTime() : 1 };
    case "abertura": return { bloco: "tempo", chave: "abertura", titulo: "Abertura das inscrições", sub: "", ordem: d ? d.getTime() : 2 };
    case "dias_antes": {
      const n = m.dias || 0;
      const t = n === 0 ? "No dia do evento" : n === 1 ? "Véspera · falta 1 dia" : `Faltam ${n} dias`;
      return { bloco: "tempo", chave: "d" + n, titulo: t, sub: "", ordem: d ? d.getTime() : 3 + 100 - n };
    }
    case "ao_confirmar": return { bloco: "membro", chave: "inscricao", titulo: "Ao se inscrever", sub: "sai na hora em que o membro confirma presença", ordem: 1 };
    case "ao_promover": return { bloco: "membro", chave: "fila", titulo: "Ao sair da fila de espera", sub: "alguém cancelou e o 1º da fila ganhou a vaga", ordem: 2 };
    case "ultimas_vagas": return { bloco: "vagas", chave: "ultimas", titulo: "Faltando 2 vagas", sub: "sai uma vez, quando restam 2 vagas", ordem: 1 };
    case "encerradas": return { bloco: "vagas", chave: "lotou", titulo: "Quando lotar", sub: "inscrições fecham; os próximos vão para a fila", ordem: 2 };
    default: return { bloco: "vagas", chave: m.gatilho, titulo: m.gatilho, sub: "", ordem: 9 };
  }
}
// Quanto falta para uma data, em palavras: hoje, amanhã, em 3 dias, já passou.
function falta(d: Date | null): { txt: string; cls: string } {
  if (!d) return { txt: "", cls: "" };
  const z = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const n = Math.round((z(d) - z(new Date())) / 864e5);
  if (d.getTime() < Date.now()) return { txt: "já passou", cls: "foi" };
  if (n === 0) return { txt: "hoje", cls: "hoje" };
  if (n === 1) return { txt: "amanhã", cls: "hoje" };
  return { txt: `em ${n} dias`, cls: "" };
}
const CSS = `
/* blocos do fluxo (11/12/2026): 1 cronologia, 2 por ação do membro, 3 conforme as vagas */
.pb{border:1px solid var(--p-line);border-radius:10px;margin:14px 0;overflow:hidden;background:var(--p-card)}
.pb-cab{display:flex;align-items:center;gap:12px;padding:11px 16px;background:var(--surface-raised);border-bottom:1px solid var(--border)}
.pb-cab .pb-n{width:24px;height:24px;border-radius:var(--radius-sm);background:var(--surface-card);border:1px solid var(--border);color:var(--text-secondary);font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;flex:none}
.pb-cab b{font-size:15px;font-weight:600;color:var(--text-primary)}
.pb-cab span{font-size:13px;color:var(--text-secondary)}
.pb-cab em{margin-left:auto;font-style:normal;font-size:12px;font-weight:500;color:var(--text-secondary);white-space:nowrap}
.pb-vazio{padding:12px 16px;font-size:12.5px;color:var(--p-muted)}
.pb-it{display:grid;grid-template-columns:150px 22px minmax(0,1fr) 160px 470px;gap:12px;align-items:center;padding:12px 16px;position:relative}
.pb-it + .pb-it{border-top:1px solid var(--p-line)}
.pb-quando b{display:block;font-size:13px;font-weight:700;color:var(--p-text);text-transform:capitalize;font-variant-numeric:tabular-nums}
.pb-quando span{font-size:12.5px;color:var(--p-text2);font-variant-numeric:tabular-nums}
.pb-quando small{display:inline-block;margin-top:3px;font-size:11px;font-weight:700;border-radius:999px;padding:1px 7px;background:var(--p-hover);color:var(--p-text2)}
.pb-quando small.hoje{background:color-mix(in srgb, var(--warning) 15%, transparent);color:var(--warning)}.pb-quando small.foi{background:transparent;color:var(--p-muted);padding-left:0}
.pb-gat{font-size:12.5px;font-weight:700;color:var(--p-text2);line-height:1.35}
.pb-trilho{align-self:stretch;position:relative;display:flex;justify-content:center;align-items:center}
.pb-trilho:before{content:"";position:absolute;top:-12px;bottom:-12px;width:2px;background:var(--p-line)}
.pb-it:first-of-type .pb-trilho:before{top:50%}.pb-it:last-of-type .pb-trilho:before{bottom:50%}
.pb-it:only-of-type .pb-trilho:before{display:none}
.pb-dot{width:12px;height:12px;border-radius:50%;border:2px solid var(--text-secondary);background:var(--surface-card);position:relative;z-index:1}
.pb-dot.feita,.pb-dot.ok{background:var(--text-secondary)}
.pb-fase{display:inline-block;font-size:12px;font-weight:500;color:var(--text-secondary);margin-bottom:2px}
.pg-grupo{display:flex;align-items:baseline;gap:10px;padding:14px 0 4px 48px;border-top:1px dashed var(--p-line)}
.pg-grupo:first-of-type{border-top:0}
.pg-grupo b{font-size:13px;color:var(--text-secondary);font-weight:500}
.pg-grupo span{font-size:12.5px;color:var(--p-muted)}
.pg-noar{font-size:13px;font-weight:500;color:var(--warning);white-space:nowrap}.pg-noar.on{color:var(--success)}
.rv-fundo{position:fixed;inset:0;background:var(--overlay);display:grid;place-items:center;z-index:40}
.rv{width:min(1080px,96vw);max-height:94vh;overflow:auto;background:var(--p-card);border-radius:14px;padding:20px 22px}
.rv-cab{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;border-bottom:1px solid var(--p-line);padding-bottom:12px}
.rv-cab h3{margin:2px 0;font-size:19px}
.rv-barra{height:8px;border-radius:8px;background:var(--p-hover);overflow:hidden;margin-top:8px;max-width:360px}.rv-barra i{display:block;height:100%;background:var(--p-accent)}
.rv-corpo{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:20px;margin-top:14px;align-items:start}
.rv-it{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:10px;align-items:center;width:100%;text-align:left;border:1px solid transparent;background:none;border-radius:10px;padding:9px;font:inherit;color:var(--p-text);cursor:pointer}
.rv-it:hover{border-color:var(--p-line)}.rv-it.sel{border-color:var(--p-accent);background:var(--p-accent-bg)}
.rv-it.fora{opacity:.55}
.rv-it small{display:block;color:var(--p-muted);font-size:12.5px}
.rv-tag{font-size:12px;border:1px solid var(--p-line2);border-radius:20px;padding:2px 8px;white-space:nowrap;color:var(--p-muted)}
.rv-tag.ok{color:var(--p-accent-text);border-color:var(--p-accent)}.rv-tag.er{color:var(--p-danger);border-color:var(--p-danger)}
.rv-fone{border-radius:40px;padding:11px;background:var(--media-bg);box-shadow:0 14px 40px rgba(0,0,0,.35),inset 0 0 0 2px var(--border-strong)}
.rv-tela{border-radius:30px;overflow:hidden;background:var(--wa-bg);height:560px;display:flex;flex-direction:column}
.rv-topo{display:flex;align-items:center;gap:10px;padding:14px 14px 10px;background:var(--wa-bar);color:var(--wa-text)}
.rv-av{width:34px;height:34px;border-radius:50%;background:var(--bg-sidebar);display:grid;place-items:center;color:var(--warning);font-weight:700;font-size:13px}
.rv-topo b{display:block;font-size:14.5px}.rv-topo small{color:var(--wa-muted);font-size:12px}
.rv-chat{flex:1;overflow-y:auto;padding:12px 10px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' fill='none' stroke='%23ffffff' stroke-opacity='.035' stroke-width='1.4'%3E%3Ccircle cx='20' cy='22' r='9'/%3E%3Cpath d='M70 14l10 10M80 14L70 24'/%3E%3Crect x='86' y='66' width='18' height='14' rx='3'/%3E%3Cpath d='M18 84c6-8 14-8 20 0M52 60l8 14H44z'/%3E%3Ccircle cx='96' cy='32' r='3'/%3E%3Cpath d='M30 104h22M64 98l12 12'/%3E%3C/svg%3E")}
.rv-dia{text-align:center;margin-bottom:10px}.rv-dia span{background:var(--wa-chip);color:var(--wa-muted);font-size:12px;padding:4px 10px;border-radius:8px}
.rv-bal{background:var(--wa-in);color:var(--wa-text);border-radius:0 10px 10px 10px;padding:6px 8px 8px;max-width:90%;font-size:14px;line-height:1.38;white-space:pre-wrap;overflow-wrap:anywhere}
.rv-bal img{display:block;width:100%;border-radius:7px;margin-bottom:6px}
.rv-pdf{display:flex;gap:10px;align-items:center;background:var(--wa-chip);border-radius:7px;padding:10px;margin-bottom:6px}.rv-pdf i{font-style:normal;background:var(--danger);color:var(--on-media);font-size:11px;font-weight:700;padding:5px;border-radius:4px}
.rv-falta{background:color-mix(in srgb, var(--danger) 25%, transparent);color:var(--danger);border-radius:4px;padding:0 4px}
.rv-para{padding:9px 12px;background:var(--wa-bar);color:var(--wa-muted);font-size:12.5px}
.rv-acoes{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:12px}
.rv-pe{display:flex;gap:10px;justify-content:flex-end;align-items:center;flex-wrap:wrap;border-top:1px solid var(--p-line);margin-top:16px;padding-top:14px}
@media (max-width:860px){.rv-corpo{grid-template-columns:1fr}}
.pg-alvo{ outline:2px solid var(--warning); outline-offset:4px; border-radius:10px; animation:pgAlvo 1.2s ease 3 }
@keyframes pgAlvo{ 50%{ outline-color:transparent } }
.pg-aviso{background:var(--surface-card);border:1px solid var(--border);border-radius:var(--radius-md);padding:12px 16px;margin-bottom:16px;font-size:13.5px;color:var(--p-text2);line-height:1.5}
/* Mesmas abas contornadas do componente Tabs do Design System. */
.pg-vis{display:flex;gap:8px;margin-bottom:16px;overflow-x:auto;scrollbar-width:none;padding:4px 3px}
.pg-vis button{box-sizing:border-box;height:34px;padding:0 14px;border-radius:8px;background:transparent;border:1px solid var(--border);font:inherit;font-size:13px;font-weight:500;color:var(--text-secondary);cursor:pointer;white-space:nowrap;flex:none;transition:border-color .15s,color .15s,box-shadow .15s}
.pg-vis button:hover{border-color:var(--border-strong);color:var(--text-primary);filter:none}
.pg-vis button.on,.pg-vis button:focus-visible{border-color:var(--accent);color:var(--text-primary);box-shadow:0 0 0 3px color-mix(in srgb, var(--accent) 25%, transparent);outline:none}
:root[data-tema="claro"] .pg-vis button.on,:root[data-tema="claro"] .pg-vis button:focus-visible{border-color:var(--accent-text)}
.pg-res{display:flex;gap:20px;flex-wrap:wrap;align-items:center;font-size:13.5px;color:var(--p-text2);margin-bottom:14px}
.pg-res b{color:var(--p-text);font-variant-numeric:tabular-nums}
.pg-res .pg-dir{margin-left:auto;display:flex;gap:8px;align-items:center}
.pg-m{color:var(--p-muted);font-size:12.5px}
.pg-falta{color:var(--p-danger);font-size:12.5px}
.pg-b{display:flex;gap:6px;justify-content:flex-end;align-items:center}
.pg-btn{min-height:var(--control-sm);box-sizing:border-box;padding:0 12px;border-radius:var(--radius-sm);font:inherit;font-size:13px;font-weight:500;cursor:pointer;border:1px solid var(--border-strong);background:transparent;color:var(--text-primary);white-space:nowrap;transition:border-color .15s}
.pg-btn:hover{border-color:var(--text-secondary);filter:none}
.pg-btn.pri{background:var(--accent);border-color:var(--accent);color:var(--text-on-accent)}
.pg-btn.pri:hover{background:var(--accent-hover);border-color:var(--accent-hover)}
.pg-btn:disabled{opacity:.45;cursor:default}
.pg-sw{border:1px solid var(--p-line2);background:var(--p-card);border-radius:6px;min-height:32px;padding:0 10px;font:inherit;font-size:13px;cursor:pointer;color:var(--p-text);display:inline-flex;align-items:center;gap:6px}
.pg-sw.on{border-color:var(--p-accent);color:var(--p-accent-text);background:var(--p-accent-bg)}
/* situação: azul = aguardando, verde = aprovada, cinza = enviada/pulada/pausada, vermelho = falhou (padrão do portal) */
.pg-st{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;white-space:nowrap}
.pg-st i{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.pg-st.aguarda{color:var(--warning)}.pg-st.ok{color:var(--p-accent-text)}.pg-st.feita,.pg-st.pausa{color:var(--p-muted)}.pg-st.erro{color:var(--p-danger)}
.pg-etq{display:inline-block;font-size:11.5px;font-weight:600;border-radius:6px;padding:2px 7px;background:var(--p-hover);color:var(--p-text2);margin:4px 6px 0 0}
.pg-etq.arte{background:var(--p-accent-bg);color:var(--p-accent-text)}
/* fluxo por evento */
.pg-ev{background:var(--p-card);border:1px solid var(--p-line);border-radius:10px;margin-bottom:16px;overflow:hidden}
.pg-ev-cab{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--p-line);cursor:pointer}
.pg-ev-cab h3{margin:2px 0 0;font-size:18px;line-height:26px;font-weight:600}
.pg-ev-cab small{display:block;color:var(--text-secondary);font-size:13px;margin-top:2px}
@media (max-width:767px){.pb-cab{flex-wrap:wrap;row-gap:4px}.pb-cab > span:not(.pb-n){flex:1 1 100%;order:3}.pb-cab em{margin-left:auto}.pg-ev-cab{flex-direction:column;align-items:stretch;padding:16px}.pg-ev-cab > *{min-width:0;width:100%}.pg-ev-cab > div:last-child{justify-content:space-between;flex-wrap:wrap}}
.pg-tipo{font-size:12px;font-weight:500;color:var(--text-secondary)}
.pg-fluxo{padding:8px 20px 12px}
.pg-etapa{display:grid;grid-template-columns:34px minmax(0,1fr) 160px 470px;gap:14px;align-items:center;position:relative;padding:12px 0}
.pg-etapa + .pg-etapa{border-top:1px solid var(--p-line)}
.pg-num{width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12.5px;font-weight:700;border:1.5px solid currentColor;background:var(--p-card);position:relative;z-index:1}
.pg-num.aguarda{color:var(--warning)}.pg-num.ok{color:var(--p-accent)}.pg-num.feita,.pg-num.pausa{color:var(--p-muted)}.pg-num.erro{color:var(--p-danger)}
.pg-num.feita{background:var(--p-hover)}
.pg-fase{font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--p-muted);padding:14px 0 2px 48px}
.pg-nome{font-size:14px;font-weight:600;color:var(--p-text)}
.pg-quando{font-size:13px;color:var(--p-text2);font-variant-numeric:tabular-nums}
/* agenda de envios */
.pg-tab{border:1px solid var(--p-line);border-radius:10px;background:var(--p-card);overflow:hidden}
.pg-tl{display:grid;grid-template-columns:70px minmax(0,1.6fr) minmax(0,1.1fr) 160px 470px;gap:14px;align-items:center;padding:11px 16px;font-size:13.5px}
.pg-tl + .pg-tl{border-top:1px solid var(--p-line)}
.pg-cab{background:transparent;color:var(--text-secondary);font-size:12px;font-weight:500;letter-spacing:0;text-transform:none;border-bottom:1px solid var(--border);padding-top:9px;padding-bottom:9px}
.pg-dia{background:var(--p-hover);font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--p-text2);padding:7px 16px;border-top:1px solid var(--p-line)}
.pg-hora{font-variant-numeric:tabular-nums;font-weight:600}
.pg-um{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pg-prev{white-space:pre-wrap;background:var(--wa-bg) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' fill='none' stroke='%23ffffff' stroke-opacity='.035' stroke-width='1.4'%3E%3Ccircle cx='20' cy='22' r='9'/%3E%3Cpath d='M70 14l10 10M80 14L70 24'/%3E%3Crect x='86' y='66' width='18' height='14' rx='3'/%3E%3Cpath d='M18 84c6-8 14-8 20 0M52 60l8 14H44z'/%3E%3Ccircle cx='96' cy='32' r='3'/%3E%3Cpath d='M30 104h22M64 98l12 12'/%3E%3C/svg%3E");color:var(--wa-text);border-radius:10px;padding:14px 16px;font-size:13.5px;line-height:1.5;max-height:420px;overflow:auto}
.pg-sec{display:grid;grid-template-columns:150px 1fr;gap:12px;align-items:center;padding:12px 0;border-top:1px solid var(--p-line)}
.pg-sec > b{font-size:13.5px}
.pg-linha{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
@media (max-width:900px){.pb-it{grid-template-columns:96px 1fr}.pb-trilho{display:none}.pb-it>*:nth-child(n+4){grid-column:2}.pg-etapa{grid-template-columns:30px 1fr}.pg-etapa>*:nth-child(n+3){grid-column:2}.pg-b{justify-content:flex-start}
 .pg-tl{grid-template-columns:56px 1fr}.pg-tl>*:nth-child(n+3){grid-column:2}.pg-cab{display:none}.pg-sec{grid-template-columns:1fr}}
`;

export function Programadas() {
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [ajustes, setAjustes] = useState<Ajuste[]>([]);
  const [inscritos, setInscritos] = useState<Record<string, number>>({});
  const [envioLigado, setEnvioLigado] = useState(false);
  // Link direto: #admin/whatsapp/programadas/<evento>/<mensagem> abre o evento e destaca a mensagem (10/12/2026).
  const alvo = (() => { const p = window.location.hash.replace("#", "").split("/"); return p[2] === "programadas" ? { evento: decodeURIComponent(p[3] || ""), chave: decodeURIComponent(p[4] || "") } : null; })();
  const [aberto, setAberto] = useState<string | null>(alvo?.evento || null);
  const [editando, setEditando] = useState<{ e: Evento; m: Modelo; texto: string; midia: Midia | null; enviando?: boolean; publico: "grupo" | "inscritos" | "ambos"; grupo: string | null; individual: "inscritos" | "todos"; quando?: string } | null>(null);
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
  const [naFila, setNaFila] = useState<Record<string, number>>({});

  async function carregar() {
    const hoje = new Date().toISOString().slice(0, 10);
    const [ev, mo, aj, pr, cfg, fl] = await Promise.all([
      supabase.from("eventos").select("id,trilha,titulo,quando,dia_semana,data_inicio,hora_inicio,hora_fim,local,vagas,vagas_abrem_em,ativo,midias,fluxo_no_ar_em,fluxo_no_ar_por").gte("data_inicio", hoje).eq("ativo", true).order("data_inicio"),
      supabase.from("evento_msg_modelos").select("*").order("ordem"),
      supabase.from("evento_msgs").select("*"),
      supabase.from("presencas").select("evento_id"),
      supabase.from("portal_config").select("valor").eq("chave", "mensagens_programadas").maybeSingle(),
      supabase.from("eventos_lista").select("evento_id").eq("tipo", "fila"),
    ]);
    const f: Record<string, number> = {}; for (const p of (fl.data as { evento_id: string }[]) || []) f[p.evento_id] = (f[p.evento_id] || 0) + 1; setNaFila(f);
    setEventos((ev.data as Evento[]) || []); setModelos((mo.data as Modelo[]) || []); setAjustes((aj.data as Ajuste[]) || []);
    const c: Record<string, number> = {}; for (const p of (pr.data as { evento_id: string }[]) || []) c[p.evento_id] = (c[p.evento_id] || 0) + 1; setInscritos(c);
    const v = cfg.data?.valor; setEnvioLigado(!!(typeof v === "string" ? JSON.parse(v) : v)?.envio);
    setCarregando(false);
    if (!aberto && ev.data?.length) setAberto((ev.data as Evento[])[0].id);
  }
  useEffect(() => { carregar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (carregando || !alvo?.chave) return;
    setTimeout(() => document.getElementById(`pg-${alvo.evento}-${alvo.chave}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
  }, [carregando]); // eslint-disable-line react-hooks/exhaustive-deps

  const ajuste = (e: string, c: string) => ajustes.find((a) => a.evento_id === e && a.chave === c);
  async function salvarAjuste(e: Evento, m: Modelo, campos: Partial<Ajuste>) {
    await supabase.from("evento_msgs").upsert({ evento_id: e.id, chave: m.chave, ...(ajuste(e.id, m.chave) || {}), ...campos, atualizado_em: new Date().toISOString() }, { onConflict: "evento_id,chave" });
    carregar();
  }
  const [visao, setVisao] = useState<"fluxo" | "agenda">("fluxo");
  const [quem, setQuem] = useState("");
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setQuem(data.user?.email || "")); }, []);
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

  // Situação de cada mensagem. Uma chave só: Aprovar (sai na hora marcada) ou Pausar (não sai).
  type Sit = { txt: string; cls: "aguarda" | "ok" | "feita" | "pausa" | "erro"; detalhe?: string; quando?: string };
  function situacao(m: Modelo, a?: Ajuste): Sit {
    if (a?.enviado_em && a.status === "falhou") return { txt: "Falhou", cls: "erro", detalhe: a.erro || "" };
    if (a?.enviado_em) return { txt: "Enviada", quando: new Date(a.enviado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", " às"), cls: "feita" };
    if (a?.status === "pulada") return { txt: "Pulada", cls: "feita", detalhe: a.erro || "" };
    if (a?.status === "desligada" || a?.ativo === false) return { txt: "Desligada", cls: "pausa" };
    if (a?.status === "pausada" || !m.ativo) return { txt: "Pausada", cls: "pausa" };
    if (a?.aprovada_em) return { txt: "Aprovada", cls: "ok", detalhe: "sai sozinha na hora marcada" };
    return { txt: "Aguardando aprovação", cls: "aguarda" };
  }
  // Tudo o que a linha precisa mostrar sobre uma mensagem de um evento.
  function info(e: Evento, m: Modelo) {
    const a = ajuste(e.id, m.chave);
    const texto = a?.texto || m.texto;
    const midia = midiaDa(m, e, a);
    const falta = faltando(texto, e);
    if (m.usa_arte && !a?.sem_midia && !midia) falta.push("arte do evento");
    const q = quando(m, e);
    const st0 = situacao(m, a);
    // Aprovada, mas o fluxo do evento ainda não foi colocado no ar: não sai (10/12/2026).
    const rp = a?.reprogramado_para && new Date(a.reprogramado_para) > new Date() ? new Date(a.reprogramado_para) : null;
    const st: Sit = rp ? { txt: "Programada", cls: "ok", detalhe: `sai ${rp.toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` } : st0.cls === "ok" && !e.fluxo_no_ar_em ? { txt: "Aprovada", cls: "ok", detalhe: "sai quando o fluxo do evento for colocado no ar" } : st0;
    const passou = !!q.data && q.data < new Date() && (st.cls === "aguarda" || st.cls === "ok");
    const d = destino(m, a);
    const pessoas = m.gatilho === "ao_promover" ? "quem ganhou a vaga" : m.gatilho === "ao_confirmar" ? "quem confirmou" : `${plural(inscritos[e.id] || 0, "inscrito", "inscritos")}`;
    const para = d.publico === "inscritos" ? (a?.individual === "todos" ? "Todos os membros (privado)" : `Privado: ${pessoas}`) : d.publico === "ambos" ? `${d.rotulo.replace(/ \+ .*$/, "")} + privado` : d.rotulo;
    return { a, texto, midia, falta, q, st, passou, para };
  }
  async function aprovar(e: Evento, m: Modelo) { await salvarAjuste(e, m, { aprovada_em: new Date().toISOString(), aprovada_por: quem || null, status: "programada", ativo: true }); }
  // Enviar agora / Reenviar (10/12/2026): para mensagem pulada, que falhou ou que já saiu. Manda na hora, com o texto e o destino atuais.
  const [enviandoAgora, setEnviandoAgora] = useState("");
  async function enviarAgora(e: Evento, m: Modelo, i: ReturnType<typeof info>) {
    const de = i.a?.enviado_em ? "Ela já foi enviada antes; vai sair de novo para todos do destino." : "";
    if (!(await confirmar(`${i.a?.enviado_em ? "Reenviar" : "Enviar agora"} "${m.titulo}" de ${e.titulo} (${e.quando})?\n\nPara: ${i.para}\n\nSai agora, com o texto e a imagem que estão em "Ver e editar". Confira o texto antes. ${de}`, { ok: i.a?.enviado_em ? "Reenviar agora" : "Enviar agora" }))) return;
    setEnviandoAgora(e.id + m.chave);
    const { data, error } = await supabase.functions.invoke("eventos-avisos", { body: { acao: "enviar_agora", evento_id: e.id, chave: m.chave } });
    setEnviandoAgora("");
    const r = data as { ok?: boolean; erro?: string } | null;
    await confirmar(error || !r?.ok ? `Não foi possível enviar: ${r?.erro || "tente de novo em instantes."}` : "Enviada. Mensagens para todos os membros saem pela fila, uma por vez, com intervalo de segurança.", { ok: "Entendi" });
    carregar();
  }
  // Revisão do evento no formato do celular (10/12/2026): aprova uma a uma e coloca o fluxo no ar.
  const [revisando, setRevisando] = useState<{ id: string; sel: number } | null>(null);
  const foraDoFluxo = (m: Modelo, a?: Ajuste) => !!a?.enviado_em || a?.status === "pulada" || a?.status === "desligada" || a?.status === "pausada" || a?.ativo === false || !m.ativo;
  function revisar(e: Evento) {
    const ms = doEvento(e);
    const k = ms.findIndex((m) => !foraDoFluxo(m, ajuste(e.id, m.chave)) && !ajuste(e.id, m.chave)?.aprovada_em);
    setRevisando({ id: e.id, sel: Math.max(0, k) });
  }
  async function colocarNoAr(e: Evento) {
    if (!(await confirmar(`Colocar no ar o fluxo de ${e.titulo} (${e.quando})?\n\nA partir de agora as mensagens saem sozinhas, na hora marcada, exatamente como você viu. Se o evento ou um texto mudar, o fluxo sai do ar e volta para aprovação.`, { ok: "Colocar no ar" }))) return;
    await supabase.from("eventos").update({ fluxo_no_ar_em: new Date().toISOString(), fluxo_no_ar_por: quem || null }).eq("id", e.id);
    carregar();
  }
  async function tirarDoAr(e: Evento) {
    if (!(await confirmar(`Tirar do ar o fluxo de ${e.titulo}? Nenhuma mensagem automática dele sai até ser colocado no ar de novo.`, { ok: "Tirar do ar" }))) return;
    await supabase.from("eventos").update({ fluxo_no_ar_em: null, fluxo_no_ar_por: null }).eq("id", e.id);
    carregar();
  }
  // Excluir uma mensagem do fluxo de um evento: a do padrão sai só deste evento (dá para restaurar); a própria do evento é apagada.
  async function excluir(e: Evento, m: Modelo) {
    const propria = m.evento_id === e.id;
    if (!(await confirmar(`Excluir "${m.titulo}" do fluxo de ${e.titulo}?\n\n${propria ? "Esta mensagem foi criada só para este evento e será apagada." : "Ela sai só deste evento; os outros eventos do mesmo tipo continuam com ela. Dá para restaurar depois."}`, { ok: "Excluir" }))) return;
    if (propria) { await supabase.from("evento_msgs").delete().eq("evento_id", e.id).eq("chave", m.chave); await supabase.from("evento_msg_modelos").delete().eq("id", m.id); carregar(); }
    else await salvarAjuste(e, m, { ativo: false, status: "excluida", aprovada_em: null, aprovada_por: null });
  }
  async function restaurar(e: Evento) {
    const ex = modelos.filter((m) => m.trilha === e.trilha && !m.evento_id && excluida(e, m));
    for (const m of ex) await supabase.from("evento_msgs").upsert({ evento_id: e.id, chave: m.chave, ...(ajuste(e.id, m.chave) || {}), ativo: true, status: "programada", aprovada_em: null, aprovada_por: null, atualizado_em: new Date().toISOString() }, { onConflict: "evento_id,chave" });
    await supabase.from("eventos").update({ fluxo_no_ar_em: null, fluxo_no_ar_por: null }).eq("id", e.id);
    carregar();
  }
  // Nova mensagem só deste evento (fluxos que não seguem o padrão do tipo).
  const [nova, setNova] = useState<{ e: Evento; titulo: string; gatilho: string; dias: number; hora: string; publico: "grupo" | "inscritos"; texto: string; salvando?: boolean } | null>(null);
  async function criarNova() {
    if (!nova || !nova.titulo.trim() || !nova.texto.trim()) return;
    setNova({ ...nova, salvando: true });
    const ordem = Math.max(0, ...doEvento(nova.e).map((m) => m.ordem)) + 1;
    const { error } = await supabase.from("evento_msg_modelos").insert({ trilha: nova.e.trilha, evento_id: nova.e.id, chave: "ev" + Date.now().toString(36), ordem, titulo: nova.titulo.trim(), gatilho: nova.gatilho,
      dias: nova.gatilho === "dias_antes" ? nova.dias : nova.gatilho === "antes_abertura" ? 1 : null, hora: nova.gatilho === "dias_antes" ? nova.hora + ":00" : null,
      publico: ["ao_confirmar"].includes(nova.gatilho) ? "inscritos" : nova.publico, texto: nova.texto.trim(), ativo: true, usa_arte: false });
    if (error) { setNova({ ...nova, salvando: false }); await confirmar("Não foi possível criar a mensagem: " + error.message, { ok: "Entendi" }); return; }
    await supabase.from("eventos").update({ fluxo_no_ar_em: null, fluxo_no_ar_por: null }).eq("id", nova.e.id);
    setNova(null); carregar();
  }
  // Programar data e hora de uma mensagem (11/12/2026): para a que já passou, foi pulada, falhou ou já saiu (reenvio agendado).
  const [programando, setProgramando] = useState<{ e: Evento; m: Modelo; para: string; quando: string; salvando?: boolean } | null>(null);
  const localISO = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  function abrirProgramar(e: Evento, m: Modelo, i: ReturnType<typeof info>) {
    const atual = i.a?.reprogramado_para ? new Date(i.a.reprogramado_para) : new Date(Date.now() + 60 * 60000);
    setProgramando({ e, m, para: i.para, quando: localISO(atual) });
  }
  async function salvarProgramacao(cancelar = false) {
    if (!programando) return;
    const quando = new Date(programando.quando);
    if (!cancelar && (isNaN(quando.getTime()) || quando.getTime() < Date.now() + 60000)) { await confirmar("Escolha uma data e hora no futuro.", { ok: "Entendi" }); return; }
    setProgramando({ ...programando, salvando: true });
    // Programar vale como aprovação desta mensagem; ela sai na hora marcada com o texto e o destino atuais.
    await salvarAjuste(programando.e, programando.m, cancelar ? { reprogramado_para: null, reprogramado_por: null }
      : { reprogramado_para: quando.toISOString(), reprogramado_por: quem || null, aprovada_em: new Date().toISOString(), aprovada_por: quem || null, ativo: true });
    setProgramando(null);
  }
  async function pausar(e: Evento, m: Modelo) { await salvarAjuste(e, m, { aprovada_em: null, aprovada_por: null, status: "pausada" }); }
  // Mensagens de cada evento: as do padrão do tipo (menos as excluídas dele) e as próprias do evento (10/12/2026).
  const excluida = (e: Evento, m: Modelo) => ajuste(e.id, m.chave)?.status === "excluida";
  const doEvento = (e: Evento) => modelos.filter((m) => ((m.trilha === e.trilha && !m.evento_id) || m.evento_id === e.id) && !excluida(e, m));
  const todos = eventos.flatMap((e) => doEvento(e).map((m) => ({ e, m })));
  const cont = (c: string) => todos.filter((x) => info(x.e, x.m).st.cls === c).length;

  const Situacao = ({ st, passou }: { st: Sit; passou?: boolean }) => (
    <div><span className={"pg-st " + st.cls} title={st.detalhe}><i />{st.txt}</span>
      {st.quando && <div className="pg-m">{st.quando}</div>}
      {st.cls === "feita" && st.detalhe && <div className="pg-m pg-um" title={st.detalhe}>{st.detalhe}</div>}
      {passou && <div className="pg-m" title="Sai na próxima rodada se ainda fizer sentido (por exemplo, vagas ainda abertas); se a fase já passou, é pulada.">hora já passou</div>}</div>
  );
  // Uma ação visível por mensagem ("Ver e editar"); o resto fica no menu "⋯" (DataList do Design System).
  const Acoes = ({ e, m, i }: { e: Evento; m: Modelo; i: ReturnType<typeof info> }) => {
    const podeEnviar = i.st.cls === "feita" || i.st.cls === "erro" || i.passou;
    const futura = !!i.a?.reprogramado_para && new Date(i.a.reprogramado_para) > new Date();
    const itens = [
      ...(i.st.cls === "ok" ? [{ t: "Pausar", f: () => pausar(e, m) }] : []),
      ...(podeEnviar ? [{ t: enviandoAgora === e.id + m.chave ? "Enviando…" : i.a?.enviado_em ? "Reenviar agora" : "Enviar agora", f: () => enviarAgora(e, m, i), desligado: i.falta.length > 0 || enviandoAgora === e.id + m.chave }] : []),
      ...(podeEnviar || !!i.a?.reprogramado_para ? [{ t: futura ? "Mudar horário" : "Programar", f: () => abrirProgramar(e, m, i), desligado: i.falta.length > 0 }] : []),
      ...(!i.a?.enviado_em ? [{ t: "Excluir do fluxo deste evento", f: () => excluir(e, m), perigo: true }] : []),
    ];
    return (
      <div className="pg-b">
        <button className="pg-btn" onClick={() => abrir(e, m, i.texto, i.midia)}>Ver e editar</button>
        <MaisAcoes pequeno itens={itens} />
      </div>
    );
  };
  const Detalhes = ({ m, i }: { m: Modelo; i: ReturnType<typeof info> }) => (
    <div>
      {i.midia && <span className="pg-etq arte">{i.midia.tipo.startsWith("image/") ? "com imagem" : "com arquivo"}{!i.a?.midia_url && m.usa_arte ? " (arte do evento)" : ""}</span>}
      {i.a?.texto && <span className="pg-etq">texto ajustado</span>}
      {i.falta.length > 0 && <div className="pg-falta">Falta: {i.falta.join(", ")}</div>}
    </div>
  );
  const FASE: Record<string, string> = { antes_abertura: "Divulgação", abertura: "Divulgação", ultimas_vagas: "Divulgação", encerradas: "Divulgação", ao_confirmar: "Inscritos", ao_promover: "Inscritos", dias_antes: "Lembretes" };

  if (carregando) return <div style={ui.aviso}>Carregando…</div>;
  return (
    <div>
      <style>{CSS}</style>
      <div className="pg-aviso">
        {envioLigado ? <><b style={{ color: "var(--p-text)" }}>Aprovação por evento.</b> Em cada evento, clique em <b>Revisar e aprovar</b>: veja cada mensagem como chega no celular, aprove uma a uma e coloque o fluxo no ar. Só eventos com o fluxo no ar enviam mensagens. Mudou o evento (data, horário, local, vagas) ou um texto: o fluxo sai do ar e volta para aprovação.</> : <><b style={{ color: "var(--p-text)" }}>Envio automático desligado.</b> As mensagens abaixo estão programadas, mas só saem com o envio ligado e depois de aprovadas.</>}{" "}
        Data, horário, local, vagas, nome e link de inscrição entram sozinhos no texto.
      </div>
      <div className="pg-vis">
        <button className={visao === "fluxo" ? "on" : ""} onClick={() => setVisao("fluxo")}>Fluxo por evento</button>
        <button className={visao === "agenda" ? "on" : ""} onClick={() => setVisao("agenda")}>Agenda de envios</button>
      </div>
      {eventos.length === 0 && <div style={ui.aviso}>Nenhum evento futuro cadastrado.</div>}
      {eventos.length > 0 && (
        <div className="pg-res">
          <span><b>{cont("aguarda")}</b> aguardando aprovação</span>
          <span><b>{cont("ok")}</b> {cont("ok") === 1 ? "aprovada" : "aprovadas"}</span>
          <span><b>{cont("feita")}</b> {cont("feita") === 1 ? "enviada ou pulada" : "enviadas ou puladas"}</span>
          <span><b>{eventos.length}</b> {eventos.length === 1 ? "evento" : "eventos"}</span>
        </div>
      )}

      {visao === "fluxo" && eventos.map((e) => {
        const ms = doEvento(e);
        const n = inscritos[e.id] || 0;
        const pend = ms.filter((m) => { const a = ajuste(e.id, m.chave); return !foraDoFluxo(m, a) && !a?.aprovada_em; }).length;
        return (
          <section key={e.id} className="pg-ev">
            <div className="pg-ev-cab" onClick={() => setAberto(aberto === e.id ? null : e.id)}>
              <div style={{ minWidth: 0 }}><span className="pg-tipo">{TIPO[e.trilha] || e.trilha}</span><h3>{e.titulo}</h3>
                <small>{[e.quando, e.dia_semana, horario(e)].filter(Boolean).join(" · ")} · {plural(n, "inscrito", "inscritos")}{e.vagas ? ` de ${e.vagas} vagas` : ""}{naFila[e.id] ? <b style={{ color: "var(--p-warn)" }}> · {naFila[e.id]} na fila de espera</b> : e.vagas ? " · fila vazia" : ""}</small></div>
              <div style={{ display: "flex", gap: 12, alignItems: "center", flex: "none" }}>
                {e.fluxo_no_ar_em ? <span className="pg-noar on">● Fluxo no ar</span> : <span className="pg-noar">{pend ? `Fora do ar · ${pend} para aprovar` : "Fora do ar"}</span>}
                {ms.length > 0 && <button className="pg-btn" onClick={(ev) => { ev.stopPropagation(); revisar(e); }}>{e.fluxo_no_ar_em ? "Ver como chega" : "Revisar e aprovar"}</button>}
                <span className="pg-m">{aberto === e.id ? "▴" : "▾"}</span>
              </div>
            </div>
            {aberto === e.id && (
              <div className="pg-fluxo">
                {ms.length === 0 && <div className="pg-m" style={{ padding: "12px 0" }}>Este evento ainda não tem mensagens. Crie as mensagens do fluxo dele abaixo.</div>}
                {ms.length > 0 && (() => {
                  const gs = ms.map((m) => ({ m, g: grupoDe(m, e), i: info(e, m) }));
                  const bl = (k: GrupoFluxo["bloco"]) => gs.filter((x) => x.g.bloco === k).sort((a, b) => a.g.ordem - b.g.ordem || a.m.ordem - b.m.ordem);
                  const tempo = bl("tempo"), membro = bl("membro"), vagas = bl("vagas");
                  const item = (x: (typeof gs)[number], esq: React.ReactNode, trilho: boolean) => (
                    <div key={x.m.chave} className={"pb-it" + (alvo?.evento === e.id && alvo.chave === x.m.chave ? " pg-alvo" : "")} id={`pg-${e.id}-${x.m.chave}`}>
                      {esq}
                      <div className="pb-trilho" style={trilho ? undefined : { visibility: "hidden" }}><span className={"pb-dot " + x.i.st.cls} /></div>
                      <div style={{ minWidth: 0 }}>
                        {trilho && <span className="pb-fase">{x.g.titulo}</span>}
                        <div className="pg-nome">{x.m.titulo}</div>
                        <div className="pg-quando">{x.i.para}</div>
                        <Detalhes m={x.m} i={x.i} />
                      </div>
                      <Situacao st={x.i.st} passou={x.i.passou} />
                      <Acoes e={e} m={x.m} i={x.i} />
                    </div>
                  );
                  const cab = (n: number, t: string, sub: string, qtd: number) => (
                    <div className="pb-cab"><span className="pb-n">{n}</span><b>{t}</b><span>{sub}</span><em>{plural(qtd, "mensagem", "mensagens")}</em></div>
                  );
                  return <>
                    <div className="pb">
                      {cab(1, "Cronologia", "mensagens com data e hora marcadas, na ordem em que saem", tempo.length)}
                      {tempo.length === 0 && <div className="pb-vazio">Nenhuma mensagem com data marcada.</div>}
                      {tempo.map((x) => {
                        const d = x.i.q.data; const f = falta(d);
                        return item(x, <div className="pb-quando">{d ? <><b>{d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "")}</b><span>{d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span><br /><small className={f.cls}>{f.txt}</small></> : <span>{x.i.q.texto}</span>}</div>, true);
                      })}
                    </div>
                    <div className="pb">
                      {cab(2, "Por ação do membro", "sem data: saem sozinhas quando o membro faz algo", membro.length)}
                      {membro.length === 0 && <div className="pb-vazio">Nenhuma mensagem de confirmação ou de fila neste evento.</div>}
                      {membro.map((x) => item(x, <div className="pb-gat" title={x.g.sub}>{x.g.titulo}<div className="pg-m" style={{ fontWeight: 400 }}>{x.g.sub}</div></div>, false))}
                    </div>
                    {(e.vagas || vagas.length > 0) && <div className="pb">
                      {cab(3, "Conforme as vagas", e.vagas ? `${e.vagas} vagas · ${inscritos[e.id] || 0} inscritos · ${naFila[e.id] || 0} na fila` : "este evento não tem limite de vagas", vagas.length)}
                      {vagas.length === 0 && <div className="pb-vazio">Nenhuma mensagem de últimas vagas ou de lotação.</div>}
                      {vagas.map((x) => item(x, <div className="pb-gat">{x.g.titulo}<div className="pg-m" style={{ fontWeight: 400 }}>{x.g.sub}</div></div>, false))}
                    </div>}
                  </>;
                })()}
                <div className="pg-linha" style={{ padding: "12px 0 4px", borderTop: ms.length ? "1px solid var(--p-line)" : 0 }}>
                  <button className="pg-btn" onClick={() => setNova({ e, titulo: "", gatilho: "dias_antes", dias: 2, hora: "10:00", publico: "inscritos", texto: "" })}>+ Adicionar mensagem a este evento</button>
                  {(() => { const n = modelos.filter((m) => m.trilha === e.trilha && !m.evento_id && excluida(e, m)).length; return n > 0 ? <span className="pg-m">{plural(n, "mensagem do padrão excluída", "mensagens do padrão excluídas")} deste evento · <button className="pg-sw" onClick={() => restaurar(e)}>Restaurar</button></span> : null; })()}
                </div>
              </div>
            )}
          </section>
        );
      })}

      {visao === "agenda" && (() => {
        // Todas as mensagens de todos os eventos, na ordem em que saem. As que dependem das inscrições ficam no fim.
        const itens = todos.map((x) => ({ ...x, i: info(x.e, x.m) }));
        const comData = itens.filter((x) => x.i.q.data).sort((x, y) => x.i.q.data!.getTime() - y.i.q.data!.getTime());
        const semData = itens.filter((x) => !x.i.q.data);
        const linha = (x: (typeof itens)[number], hora: string) => (
          <div key={x.e.id + x.m.chave} className="pg-tl">
            <span className="pg-hora">{hora}</span>
            <div style={{ minWidth: 0 }}><div className="pg-nome pg-um">{x.m.titulo}</div><div className="pg-m pg-um">{x.e.titulo} · {x.e.quando}</div><Detalhes m={x.m} i={x.i} /></div>
            <div className="pg-m" style={{ minWidth: 0 }}>{hora === "—" && <div>{x.i.q.texto}</div>}<div className="pg-um" title={x.i.para}>{x.i.para}</div></div>
            <Situacao st={x.i.st} passou={x.i.passou} />
            <Acoes e={x.e} m={x.m} i={x.i} />
          </div>
        );
        let dia = "";
        return (
          <div className="pg-tab">
            <div className="pg-tl pg-cab"><span>Hora</span><span>Mensagem · evento</span><span>Para onde</span><span>Situação</span><span style={{ textAlign: "right" }}>Ações</span></div>
            {comData.map((x) => {
              const d = x.i.q.data!.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
              const cab = d !== dia ? <div className="pg-dia">{d}</div> : null; dia = d;
              return <div key={x.e.id + x.m.chave + "w"}>{cab}{linha(x, x.i.q.data!.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }))}</div>;
            })}
            {semData.length > 0 && <><div className="pg-dia">Sem data fixa (dependem das inscrições)</div>{semData.map((x) => linha(x, "—"))}</>}
          </div>
        );
      })()}

      {programando && (
        <div style={{ position: "fixed", inset: 0, background: "var(--overlay)", display: "grid", placeItems: "center", zIndex: 50 }} onClick={() => setProgramando(null)}>
          <div style={{ ...ui.cartao, width: "min(480px, 94vw)", margin: 0 }} onClick={(ev) => ev.stopPropagation()}>
            <div className="pg-tipo">{programando.e.titulo} · {programando.e.quando}</div>
            <h3 style={{ margin: "4px 0 2px", fontSize: 17, fontWeight: 600 }}>Programar "{programando.m.titulo}"</h3>
            <div className="pg-m">Para: {programando.para}</div>
            <div className="pg-sec"><b>Data e hora</b><input type="datetime-local" style={ui.input} value={programando.quando} min={localISO(new Date())} onChange={(ev) => setProgramando({ ...programando, quando: ev.target.value })} /></div>
            <div className="pg-m" style={{ marginTop: 10 }}>Sai uma vez, nessa hora, com o texto e a imagem que estão em "Ver e editar". Programar já conta como aprovação desta mensagem.</div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--p-line)" }}>
              {ajuste(programando.e.id, programando.m.chave)?.reprogramado_para && <button style={{ ...ui.botaoSecundario, marginRight: "auto" }} disabled={programando.salvando} onClick={() => salvarProgramacao(true)}>Cancelar programação</button>}
              <button style={ui.botaoSecundario} onClick={() => setProgramando(null)}>Fechar</button>
              <button style={ui.botao} disabled={programando.salvando} onClick={() => salvarProgramacao()}>{programando.salvando ? "Salvando…" : "Programar"}</button>
            </div>
          </div>
        </div>
      )}

      {nova && (
        <div style={{ position: "fixed", inset: 0, background: "var(--overlay)", display: "grid", placeItems: "center", zIndex: 50 }} onClick={() => setNova(null)}>
          <div style={{ ...ui.cartao, width: "min(820px, 94vw)", maxHeight: "92vh", overflow: "auto", margin: 0 }} onClick={(ev) => ev.stopPropagation()}>
            <div className="pg-tipo">{nova.e.titulo} · {nova.e.quando}</div>
            <h3 style={{ margin: "4px 0 2px", fontSize: 17, fontWeight: 600 }}>Nova mensagem só deste evento</h3>
            <div className="pg-m">Ela entra no fluxo deste evento e passa pela revisão antes de ir ao ar.</div>
            <div className="pg-sec"><b>Nome</b><input style={ui.input} placeholder="Ex.: Programação da noite" value={nova.titulo} onChange={(ev) => setNova({ ...nova, titulo: ev.target.value })} /></div>
            <div className="pg-sec"><b>Quando sai</b><div className="pg-linha">
              <select style={{ ...ui.input, width: "auto" }} value={nova.gatilho} onChange={(ev) => setNova({ ...nova, gatilho: ev.target.value })}>
                <option value="dias_antes">Dias antes do evento</option><option value="antes_abertura">1 dia antes da abertura das inscrições</option>
                <option value="abertura">Na abertura das inscrições</option><option value="ao_confirmar">Na hora em que o membro confirma</option>
              </select>
              {nova.gatilho === "dias_antes" && <><input type="number" min={0} max={60} style={{ ...ui.input, width: 80 }} value={nova.dias} onChange={(ev) => setNova({ ...nova, dias: Math.max(0, Number(ev.target.value) || 0) })} /><span className="pg-m">dias antes, às</span>
                <input type="time" style={{ ...ui.input, width: 120 }} value={nova.hora} onChange={(ev) => setNova({ ...nova, hora: ev.target.value || "10:00" })} /></>}
            </div></div>
            {nova.gatilho !== "ao_confirmar" && <div className="pg-sec"><b>Para onde vai</b><div className="pg-linha">
              <button className={"pg-sw" + (nova.publico === "grupo" ? " on" : "")} onClick={() => setNova({ ...nova, publico: "grupo" })}>Grupo de membros</button>
              <button className={"pg-sw" + (nova.publico === "inscritos" ? " on" : "")} onClick={() => setNova({ ...nova, publico: "inscritos" })}>Privado: inscritos do evento</button>
            </div></div>}
            <div className="pg-sec" style={{ alignItems: "start" }}><b>Texto</b><div>
              <textarea style={{ ...ui.input, minHeight: 220, fontFamily: "inherit", lineHeight: 1.5, width: "100%" }} value={nova.texto} onChange={(ev) => setNova({ ...nova, texto: ev.target.value })} placeholder={"Olá, *{nome}!*\n\n..."} />
              <div className="pg-m" style={{ marginTop: 6 }}>Entram sozinhos: {"{nome} {titulo} {data} {dia_semana} {horario} {local} {vagas} {link}"}. Imagem ou arquivo: depois de criar, em "Ver e editar".</div>
            </div></div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--p-line)" }}>
              <button style={ui.botaoSecundario} onClick={() => setNova(null)}>Cancelar</button>
              <button style={ui.botao} disabled={nova.salvando || !nova.titulo.trim() || !nova.texto.trim()} onClick={criarNova}>{nova.salvando ? "Criando…" : "Criar mensagem"}</button>
            </div>
          </div>
        </div>
      )}

      {revisando && (() => {
        const e = eventos.find((x) => x.id === revisando.id); if (!e) return null;
        const ms = doEvento(e);
        const linhas = ms.map((m) => { const a = ajuste(e.id, m.chave); return { m, a, i: info(e, m), fora: foraDoFluxo(m, a) }; });
        const pend = linhas.filter((x) => !x.fora);
        const aprov = pend.filter((x) => !!x.a?.aprovada_em).length;
        const comFalta = pend.filter((x) => x.i.falta.length > 0).length;
        const sel = linhas[revisando.sel] || linhas[0]; if (!sel) return null;
        const ir = (k: number) => setRevisando({ id: e.id, sel: k });
        const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
        // Texto como chega no WhatsApp: *negrito*, _itálico_, e o que falta no cadastro em vermelho.
        const bal = (() => {
          const t = sel.a?.texto || sel.m.texto;
          const f = faltando(t, e);
          let h = esc(preencher(t.replace(/\{local\}/g, e.local ? "{local}" : "\u0001local\u0001").replace(/\{horario\}/g, e.hora_inicio ? "{horario}" : "\u0001horário\u0001").replace(/\{vagas\}/g, e.vagas ? "{vagas}" : "\u0001vagas\u0001"), e));
          h = h.replace(/\u0001([^\u0001]+)\u0001/g, '<span class="rv-falta">falta $1</span>').replace(/\[Ajuste[^\]]*\]/g, (x) => `<span class="rv-falta">${x}</span>`);
          h = h.replace(/\*([^*\n<]+)\*/g, "<b>$1</b>").replace(/(^|[\s(])_([^_\n<]+)_/g, "$1<i>$2</i>");
          return { h, f };
        })();
        const md = sel.i.midia;
        const proxima = (desde: number) => { const k = linhas.findIndex((x, n) => n > desde && !x.fora && !x.a?.aprovada_em); return k >= 0 ? k : linhas.findIndex((x) => !x.fora && !x.a?.aprovada_em); };
        let fase = "";
        return (
          <div className="rv-fundo" onClick={() => setRevisando(null)}>
            <div className="rv" onClick={(ev) => ev.stopPropagation()}>
              <div className="rv-cab">
                <div><div className="pg-tipo">{TIPO[e.trilha] || e.trilha} · revisão do fluxo</div>
                  <h3>{e.titulo} · {e.quando}</h3>
                  <div className="pg-m">{[e.dia_semana, horario(e), e.local, e.vagas ? `${e.vagas} vagas` : ""].filter(Boolean).join(" · ")}</div>
                  <div className="rv-barra"><i style={{ width: `${pend.length ? (aprov / pend.length) * 100 : 0}%` }} /></div>
                  <div className="pg-m" style={{ marginTop: 4 }}>{aprov} de {pend.length} aprovadas{comFalta ? ` · ${comFalta} com informação faltando` : ""}</div></div>
                <div style={{ textAlign: "right" }}>{e.fluxo_no_ar_em ? <span className="pg-noar on">● Fluxo no ar</span> : <span className="pg-noar">Fora do ar</span>}
                  <div style={{ marginTop: 8 }}><button className="pg-btn" onClick={() => setRevisando(null)}>Fechar</button></div></div>
              </div>
              <div className="rv-corpo">
                <div>
                  {linhas.map((x, n) => {
                    const f = FASE[x.m.gatilho] || ""; const cab = f !== fase ? <div className="pg-fase" style={{ paddingLeft: 4 }}>{f}</div> : null; fase = f;
                    const tag = x.a?.enviado_em ? ["já enviada", ""] : x.a?.status === "pulada" ? ["pulada", ""] : x.fora ? ["desligada", ""] : x.i.falta.length ? ["falta: " + x.i.falta[0], "er"] : x.a?.aprovada_em ? ["aprovada", "ok"] : ["a aprovar", ""];
                    return <div key={x.m.chave}>{cab}<button className={"rv-it" + (n === revisando.sel ? " sel" : "") + (x.fora ? " fora" : "")} onClick={() => ir(n)}>
                      <span className={"pg-num " + x.i.st.cls}>{x.a?.aprovada_em && !x.fora ? "✓" : n + 1}</span>
                      <span><b style={{ fontWeight: 600 }}>{x.m.titulo}</b><small>{x.i.q.texto} · {x.i.para}{x.i.midia ? " · " + (x.i.midia.tipo.startsWith("image/") ? "com imagem" : "com arquivo") : ""}</small></span>
                      <span className={"rv-tag " + tag[1]}>{tag[0]}</span></button></div>;
                  })}
                </div>
                <div>
                  <div className="rv-fone"><div className="rv-tela">
                    <div className="rv-topo"><div className="rv-av">EB</div><div><b>{sel.i.para.startsWith("Grupo") ? sel.i.para.replace(/^Grupo: /, "") : "Ana (membro de exemplo)"}</b><small>Ecossistema Business</small></div></div>
                    <div className="rv-chat">
                      <div className="rv-dia"><span>{sel.i.q.texto}</span></div>
                      <div className="rv-bal">
                        {md && (md.tipo.startsWith("image/") ? <img src={md.url} alt="" /> : <div className="rv-pdf"><i>{(md.nome.split(".").pop() || "ARQ").toUpperCase().slice(0, 4)}</i><span>{md.nome}</span></div>)}
                        <span dangerouslySetInnerHTML={{ __html: bal.h }} />
                      </div>
                    </div>
                    <div className="rv-para">Vai para: {sel.i.para}</div>
                  </div></div>
                  <div className="rv-acoes">
                    <button className="pg-btn" disabled={revisando.sel === 0} onClick={() => ir(revisando.sel - 1)}>‹ Anterior</button>
                    <button className="pg-btn" onClick={() => abrir(e, sel.m, sel.i.texto, sel.i.midia)}>Editar</button>
                    {!sel.fora && (sel.a?.aprovada_em
                      ? <button className="pg-btn" onClick={() => salvarAjuste(e, sel.m, { aprovada_em: null, aprovada_por: null })}>Desfazer aprovação</button>
                      : <button className="pg-btn pri" disabled={sel.i.falta.length > 0} title={sel.i.falta.length ? "Complete o que falta antes de aprovar" : ""}
                          onClick={async () => { await aprovar(e, sel.m); const k = proxima(revisando.sel); if (k >= 0) ir(k); }}>{sel.i.falta.length ? `Falta: ${sel.i.falta.join(", ")}` : "Aprovar e ver a próxima"}</button>)}
                  </div>
                </div>
              </div>
              <div className="rv-pe">
                <span className="pg-m" style={{ marginRight: "auto" }}>{e.fluxo_no_ar_em ? "As mensagens saem sozinhas. Se o evento ou um texto mudar, o fluxo sai do ar." : comFalta ? "Complete o cadastro do evento e os textos marcados em vermelho." : aprov === pend.length ? "Tudo aprovado. Um clique e o evento roda sozinho até o fim." : "O fluxo só entra no ar quando todas as mensagens estiverem aprovadas."}</span>
                {e.fluxo_no_ar_em ? <button className="pg-btn" onClick={() => tirarDoAr(e)}>Tirar do ar</button>
                  : <button className="pg-btn pri" disabled={aprov !== pend.length || comFalta > 0 || !pend.length} onClick={() => colocarNoAr(e)}>Colocar o fluxo no ar</button>}
              </div>
            </div>
          </div>
        );
      })()}

      {editando && (() => {
        const a = ajuste(editando.e.id, editando.m.chave);
        const sugerida = midiaDa(editando.m, editando.e, undefined);
        const md = editando.midia;
        const igualSugerida = (md?.url || null) === (sugerida?.url || null);
        const campos: Partial<Ajuste> = {
          texto: editando.texto === editando.m.texto ? null : editando.texto,
          midia_url: igualSugerida ? null : md?.url || null, midia_nome: igualSugerida ? null : md?.nome || null, midia_tipo: igualSugerida ? null : md?.tipo || null,
          sem_midia: !md && !!sugerida,
          publico: editando.publico === editando.m.publico && (editando.publico === "inscritos" || !editando.grupo || editando.grupo === grupoPadrao) ? null : editando.publico,
          grupo_id: editando.publico !== "inscritos" && editando.grupo && editando.grupo !== grupoPadrao ? editando.grupo : null,
          grupo_nome: editando.publico !== "inscritos" && editando.grupo && editando.grupo !== grupoPadrao ? grupos?.find((g) => g.id === editando.grupo)?.nome || null : null,
          individual: editando.publico !== "grupo" && editando.individual === "todos" ? "todos" : null,
        };
        // Só perde a aprovação se algo mudou de verdade.
        const mudou = (Object.keys(campos) as (keyof Ajuste)[]).some((k) => (campos[k] ?? null) !== ((a?.[k] as unknown) ?? (k === "sem_midia" ? false : null)));
        const fechar = () => { setEditando(null); alertar(""); setTeste({ ids: [], numero: "" }); };
        const falta = faltando(editando.texto, editando.e);
        const g = editando.publico !== "inscritos", ind = editando.publico !== "grupo";
        const mudar = (ng: boolean, ni: boolean) => { if (!ng && !ni) return; setEditando({ ...editando, publico: ng && ni ? "ambos" : ng ? "grupo" : "inscritos", grupo: editando.grupo || grupoPadrao }); };
        const podeTodos = !["ao_confirmar", "ao_promover"].includes(editando.m.gatilho);
        return (
          <div style={{ position: "fixed", inset: 0, background: "var(--overlay)", display: "grid", placeItems: "center", zIndex: 50 }} onClick={fechar}>
            <div style={{ ...ui.cartao, width: "min(960px, 94vw)", maxHeight: "92vh", overflow: "auto", margin: 0 }} onClick={(ev) => ev.stopPropagation()}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
                <div><div className="pg-tipo">{TIPO[editando.e.trilha] || editando.e.trilha} · {editando.e.quando}</div>
                  <h3 style={{ margin: "4px 0 2px", fontSize: 17, fontWeight: 600 }}>{editando.m.titulo}</h3>
                  <div className="pg-m">{quando(editando.m, editando.e).texto}. Ajuste vale só para este evento.</div></div>
                <Situacao st={situacao(editando.m, a)} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 14 }}>
                <div>
                  <div className="pg-m" style={{ marginBottom: 6 }}>Texto</div>
                  <textarea style={{ ...ui.input, minHeight: 300, fontFamily: "inherit", lineHeight: 1.5, width: "100%" }} value={editando.texto} onChange={(ev) => setEditando({ ...editando, texto: ev.target.value })} />
                  <div className="pg-m" style={{ marginTop: 6 }}>Entram sozinhos: {"{nome} {titulo} {data} {dia_semana} {horario} {local} {vagas} {link}"}</div>
                  {falta.length > 0 && <div className="pg-falta" style={{ marginTop: 4 }}>Falta no evento: {falta.join(", ")}</div>}
                </div>
                <div><div className="pg-m" style={{ marginBottom: 6 }}>Como chega no WhatsApp (exemplo com o nome Ana)</div>
                  <div className="pg-prev">
                    {md && (md.tipo.startsWith("image/")
                      ? <img src={md.url} alt="" style={{ display: "block", width: "100%", borderRadius: 8, marginBottom: 10 }} />
                      : <div style={{ background: "var(--wa-bar)", borderRadius: 8, padding: "10px 12px", marginBottom: 10 }}>Arquivo: {md.nome}</div>)}
                    {preencher(editando.texto, editando.e)}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 14 }}>
                <div className="pg-sec"><b>Para onde vai</b>
                  <div className="pg-linha">
                    <button className={"pg-sw" + (g ? " on" : "")} onClick={() => mudar(!g, ind)}>{g ? "✓" : "○"} Grupo</button>
                    {g && <select style={{ ...ui.input, width: "auto", minHeight: 32, padding: "0 9px", fontSize: 13 }} value={editando.grupo || ""} onChange={(ev) => setEditando({ ...editando, grupo: ev.target.value || null })}>
                      <option value="">{grupos === null ? "Carregando grupos…" : "Escolha o grupo…"}</option>
                      {(grupos || []).map((x) => <option key={x.id} value={x.id}>{x.nome}{x.id === grupoPadrao ? " (grupo de membros)" : ""}</option>)}
                    </select>}
                    <button className={"pg-sw" + (ind ? " on" : "")} onClick={() => mudar(g, !ind)}>{ind ? "✓" : "○"} Individual (privado)</button>
                    {ind && podeTodos && <select style={{ ...ui.input, width: "auto", minHeight: 32, padding: "0 9px", fontSize: 13 }} value={editando.individual} onChange={(ev) => setEditando({ ...editando, individual: ev.target.value as "inscritos" | "todos" })}>
                      <option value="inscritos">Inscritos do evento</option>
                      <option value="todos">Todos os membros</option>
                    </select>}
                  </div>
                </div>
                <div className="pg-sec"><b>Imagem ou arquivo</b>
                  <div className="pg-linha">
                    <span className="pg-m">{md ? md.nome : "nenhum"}</span>
                    {(editando.e.midias || []).filter((x) => x.url !== md?.url).map((x) => <button key={x.url} className="pg-sw" onClick={() => setEditando({ ...editando, midia: x })}>Usar {x.nome}</button>)}
                    <label className="pg-sw">{editando.enviando ? "Enviando…" : "Enviar arquivo"}<input type="file" hidden onChange={(ev) => { const f = ev.target.files?.[0]; if (f) anexar(f); ev.target.value = ""; }} /></label>
                    {md && <button className="pg-sw" onClick={() => setEditando({ ...editando, midia: null })}>Tirar</button>}
                    {aviso && <span className="pg-falta">{aviso}</span>}
                  </div>
                </div>
                <div className="pg-sec"><b>Enviar teste</b>
                  <div>
                    <div className="pg-linha">
                      {equipe.map((p) => (
                        <label key={p.id} className={"pg-sw" + (teste.ids.includes(p.id) ? " on" : "")} style={{ opacity: p.tem ? 1 : 0.45, cursor: p.tem ? "pointer" : "default" }} title={p.tem ? "" : "Sem WhatsApp no cadastro"}>
                          <input type="checkbox" hidden disabled={!p.tem} checked={teste.ids.includes(p.id)} onChange={() => setTeste({ ...teste, ids: teste.ids.includes(p.id) ? teste.ids.filter((x) => x !== p.id) : [...teste.ids, p.id] })} />
                          {p.nome.split(/\s+/).slice(0, 2).join(" ")}
                        </label>
                      ))}
                    </div>
                    <div className="pg-linha" style={{ marginTop: 8 }}>
                      <input style={{ ...ui.input, width: 240, minHeight: 32, padding: "0 10px", fontSize: 13 }} placeholder="ou um número com DDD" value={teste.numero} onChange={(ev) => setTeste({ ...teste, numero: ev.target.value })} />
                      <button className="pg-btn" disabled={teste.enviando || (!teste.ids.length && teste.numero.replace(/\D/g, "").length < 10)} onClick={enviarTeste}>{teste.enviando ? "Enviando…" : "Enviar teste"}</button>
                      <span className="pg-m">{teste.res || "Chega com [TESTE] no topo. Só quem você marcar recebe."}</span>
                    </div>
                  </div>
                </div>
                <div className="pg-sec"><b>Programar envio</b>
                  <div className="pg-linha">
                    <input type="datetime-local" style={{ ...ui.input, width: 220, minHeight: 32, padding: "0 10px", fontSize: 13 }}
                      value={editando.quando ?? (a?.reprogramado_para && new Date(a.reprogramado_para) > new Date() ? localISO(new Date(a.reprogramado_para)) : "")}
                      onChange={(ev) => setEditando({ ...editando, quando: ev.target.value })} />
                    <button className="pg-btn pri" disabled={falta.length > 0 || !(editando.quando ?? "")} title={falta.length ? `Falta no evento: ${falta.join(", ")}` : ""}
                      onClick={async () => {
                        const q = new Date(editando.quando || "");
                        if (isNaN(q.getTime()) || q.getTime() < Date.now() + 60000) { await confirmar("Escolha uma data e hora no futuro.", { ok: "Entendi" }); return; }
                        if (!(await confirmar(`Programar "${editando.m.titulo}" para ${q.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}?\n\nSai uma vez, nessa hora, com o texto, a imagem e o destino desta tela. Programar já conta como aprovação.`, { ok: "Programar" }))) return;
                        await salvarAjuste(editando.e, editando.m, { ...campos, reprogramado_para: q.toISOString(), reprogramado_por: quem || null, aprovada_em: new Date().toISOString(), aprovada_por: quem || null, ativo: true });
                        fechar();
                      }}>Programar</button>
                    {a?.reprogramado_para && new Date(a.reprogramado_para) > new Date() && <button className="pg-btn" onClick={async () => { await salvarAjuste(editando.e, editando.m, { reprogramado_para: null, reprogramado_por: null }); fechar(); }}>Cancelar programação</button>}
                    <span className="pg-m">{a?.reprogramado_para && new Date(a.reprogramado_para) > new Date() ? `Programada para ${new Date(a.reprogramado_para).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", " às")}.` : "Escolha a data e a hora em que esta mensagem deve sair. Sai uma vez, além do horário automático do fluxo."}</span>
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center", marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--p-line)" }}>
                {a?.texto && <button style={{ ...ui.botaoSecundario, marginRight: "auto" }} onClick={async () => { await salvarAjuste(editando.e, editando.m, { texto: null, aprovada_em: null, aprovada_por: null }); fechar(); }}>Voltar ao texto do Trello</button>}
                <button style={ui.botaoSecundario} onClick={fechar}>Fechar</button>
                <button style={ui.botaoSecundario} disabled={!mudou} onClick={async () => { await salvarAjuste(editando.e, editando.m, { ...campos, aprovada_em: null, aprovada_por: null }); fechar(); }}>Salvar</button>
                {situacao(editando.m, a).cls === "ok" && !mudou ? <button style={ui.botaoSecundario} onClick={async () => { await pausar(editando.e, editando.m); fechar(); }}>Pausar</button> :
                <button style={{ ...ui.botao, opacity: falta.length ? 0.5 : 1 }} disabled={falta.length > 0} title={falta.length ? `Falta no evento: ${falta.join(", ")}` : ""}
                  onClick={async () => { await salvarAjuste(editando.e, editando.m, { ...campos, aprovada_em: new Date().toISOString(), aprovada_por: quem || null, status: "programada", ativo: true }); fechar(); }}>{mudou ? "Salvar e aprovar" : "Aprovar"}</button>}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

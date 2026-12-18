// Financeiro · anular (18/12/2026): acompanhamento ou contrato duplicado, que não faz sentido ou de membro que desistiu.
// Nada é apagado. A anulação fica registrada com motivo e quem fez, e pode ser desfeita (financeiro_anulacoes).
import { useState } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";

export type Anulacao = { id: string; tipo: "acompanhamento" | "contrato"; cobranca_id: string | null; contrato_id: string | null; membro_id: string | null;
  motivo: Motivo; detalhe: string | null; criado_em: string; criado_por: string | null; estado_antes?: { ajustes?: unknown[] } | null };
export type Motivo = "duplicado" | "nao_faz_sentido" | "desistiu" | "outro";
export const MOTIVO: Record<Motivo, string> = { duplicado: "Duplicado", nao_faz_sentido: "Não faz sentido", desistiu: "Membro desistiu", outro: "Outro motivo" };
const brl = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

// Anulações em vigor. Sem a mudança no banco (tabela ainda não criada), devolve lista vazia e semBanco = true.
export async function carregarAnulacoes(): Promise<{ lista: Anulacao[]; semBanco: boolean }> {
  const { data, error } = await supabase.from("financeiro_anulacoes").select("id,tipo,cobranca_id,contrato_id,membro_id,motivo,detalhe,criado_em,criado_por,estado_antes").is("desfeita_em", null).order("criado_em", { ascending: false });
  if (error) return { lista: [], semBanco: true };
  return { lista: (data as Anulacao[]) || [], semBanco: false };
}
export const textoMotivo = (a: Anulacao) => `${MOTIVO[a.motivo] || a.motivo}${a.detalhe ? `: ${a.detalhe}` : ""}`;

export async function desfazerAnulacao(id: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("financeiro_desfazer_anulacao", { p_id: id });
  if (error) return faltaBanco(error.message) ? FALTA : "Não foi possível desfazer.";
  const r = data as { ok?: boolean; erro?: string } | null;
  return r?.ok ? null : r?.erro || "Não foi possível desfazer.";
}
const FALTA = "Falta publicar a mudança no banco para anular. Ela sobe junto com esta tela, depois do seu ok.";
const faltaBanco = (m: string) => /financeiro_anular|financeiro_desfazer|schema cache|does not exist|Could not find/i.test(m);

type ParcelaOpcao = { id: string; vencimento: string; valor: number; status: string };

// Janela de anulação. Para contrato, oferece cancelar também as parcelas do mesmo membro que vencem na vigência dele.
export function JanelaAnular({ tipo, id, titulo, texto, parcelas, onFechar, onFeito }: {
  tipo: "acompanhamento" | "contrato"; id: string; titulo: string; texto: string; parcelas?: ParcelaOpcao[];
  onFechar: () => void; onFeito: () => void | Promise<void>;
}) {
  const [motivo, setMotivo] = useState<Motivo | "">("");
  const [detalhe, setDetalhe] = useState("");
  const abertas = (parcelas || []).filter((p) => !["paga", "paga_equipe", "isenta", "cancelada"].includes(p.status));
  const [comParcelas, setComParcelas] = useState(abertas.length > 0);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function anular() {
    if (!motivo) return setErro("Escolha o motivo.");
    if (motivo === "outro" && detalhe.trim().length < 3) return setErro("Escreva o motivo.");
    setSalvando(true); setErro("");
    const { data, error } = await supabase.rpc("financeiro_anular", { p_tipo: tipo, p_id: id, p_motivo: motivo, p_detalhe: detalhe.trim() || null,
      p_parcelas: tipo === "contrato" && comParcelas ? abertas.map((p) => p.id) : null });
    setSalvando(false);
    if (error) return setErro(faltaBanco(error.message) ? FALTA : "Não foi possível anular.");
    const r = data as { ok?: boolean; erro?: string } | null;
    if (!r?.ok) return setErro(r?.erro || "Não foi possível anular.");
    await onFeito();
  }
  return (
    <div role="presentation" onClick={onFechar} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "var(--overlay)", backdropFilter: "blur(3px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}
        style={{ width: "min(480px,100%)", maxHeight: "90vh", overflowY: "auto", background: "var(--p-card)", color: "var(--p-text)", border: "1px solid var(--p-line2)", borderRadius: 10, boxShadow: "var(--shadow-overlay)", padding: "22px 22px 18px" }}>
        <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.4 }}>{titulo}</div>
        <div style={{ fontSize: 14, color: "var(--p-muted)", lineHeight: 1.55, marginTop: 8 }}>{texto}</div>
        <div style={{ ...ui.label, marginTop: 16 }}>Motivo</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {(Object.keys(MOTIVO) as Motivo[]).map((k) => (
            <label key={k} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, cursor: "pointer" }}>
              <input type="radio" name="motivo-anular" checked={motivo === k} onChange={() => setMotivo(k)} />{MOTIVO[k]}</label>))}
        </div>
        <label style={{ display: "block", marginTop: 12 }}><span style={ui.label}>{motivo === "outro" ? "Qual motivo" : "Observação (opcional)"}</span>
          <textarea style={{ ...ui.input, minHeight: 64, resize: "vertical", paddingTop: 8 }} value={detalhe} maxLength={500} onChange={(e) => setDetalhe(e.target.value)} placeholder="Ex.: contrato repetido, o válido é o de 30/05" /></label>
        {tipo === "contrato" && abertas.length > 0 && (
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14, marginTop: 12, cursor: "pointer" }}>
            <input type="checkbox" checked={comParcelas} onChange={(e) => setComParcelas(e.target.checked)} style={{ marginTop: 3 }} />
            <span>Cancelar também no financeiro as {abertas.length} parcela(s) em aberto deste contrato ({brl(abertas.reduce((t, p) => t + Number(p.valor), 0))}, de {dt(abertas[0].vencimento)} a {dt(abertas[abertas.length - 1].vencimento)})</span></label>)}
        {erro && <div style={{ ...ui.erro, marginTop: 12, marginBottom: 0 }}>{erro}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
          <button style={ui.botaoGhost} onClick={onFechar}>Voltar</button>
          <button style={ui.botao} disabled={salvando} onClick={anular}>{salvando ? "Anulando…" : "Anular"}</button>
        </div>
        <p style={{ fontSize: 12, color: "var(--p-muted)", margin: "12px 0 0" }}>Nada é apagado. Fica registrado com o motivo e dá para desfazer depois.</p>
      </div>
    </div>
  );
}

// Financeiro · conciliação pela parcela do mês (19/12/2026, regra do usuário). Mesma regra de private.conciliacao no banco.
// 1) Pagamento da Greenn só baixa a parcela do mesmo mês, e só com valor compatível (bruto até 5% de diferença, mínimo R$ 1).
//    Pago com atraso ou adiantado: a parcela em aberto mais próxima entre 35 dias antes e 10 dias depois do pagamento.
// 2) Parcela marcada pela equipe (paga, isenta ou cancelada) nunca recebe pagamento da Greenn.
// 3) Nada é empurrado para frente: pagamento da Greenn que não casa fica "sem parcela", para a equipe decidir.
// 4) Recebimento registrado pela equipe (valor) baixa da parcela em aberto mais antiga.
// 5) Vale para pagamentos de 19/12/2026 em diante; antes disso, a regra antiga (da mais antiga para a mais nova), para o passado não mudar.
//    O André Cardoso foi corrigido desde sempre, a pedido do usuário.
export const CONCILIACAO_DESDE = "2026-12-19";
export const DESDE_SEMPRE = new Set(["de50423d-985d-4f5b-9980-6f031fcdce91"]); // André Luiz Andrade Cardoso

type P = { id: string; numero: number; vencimento: string; valor: number; alocado: number; status: string; pago_em: string | null; ajuste?: string | null; extra?: boolean; pago_ref?: string | null };
type G = { data: string; valor: number; ref: string; manual: boolean; vencimento?: string | null };
export type SemParcela = { ref: string; valor: number; data: string };
type C = { id: string; encerrada_em: string | null; parcelas: P[]; pagamentos: G[]; situacao: string; dias_atraso: number; proximo: string | null; em_atraso: number; sem_parcela?: SemParcela[] };

const dias = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5);
const compat = (v: number, parcela: number) => Math.abs(v - parcela) <= Math.max(1, parcela * 0.05);

export function conciliar<T extends C>(c: T, hoje: string, limDias = 15, lembrete = 3): T {
  const elegiveis = c.parcelas.filter((p) => !p.extra && !p.ajuste).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numero - b.numero);
  const aloc = new Map<string, number>(), pagem = new Map<string, string>(), refs = new Map<string, string>();
  const sem: SemParcela[] = [];
  const desde = DESDE_SEMPRE.has(c.id) ? "2000-01-01" : CONCILIACAO_DESDE;
  const pags = c.pagamentos.filter((g) => !g.ref.startsWith("extra:")).sort((a, b) => a.data.localeCompare(b.data) || a.ref.localeCompare(b.ref));
  const fifo = (g: G) => {
    let resto = Number(g.valor);
    for (const p of elegiveis) {
      if (resto <= 0.009) break;
      const a = aloc.get(p.id) || 0;
      if (a < Number(p.valor) - 0.009) {
        const u = Math.min(Number(p.valor) - a, resto); aloc.set(p.id, a + u); resto -= u; refs.set(p.id, g.ref);
        if (a + u >= Number(p.valor) - 0.01) pagem.set(p.id, g.data);
      }
    }
    if (resto > 0.009) sem.push({ ref: g.ref, valor: Math.round(resto * 100) / 100, data: g.data });
  };
  pags.filter((g) => g.data < desde).forEach(fifo);
  for (const g of pags.filter((x) => !x.manual && x.data >= desde)) {
    const livre = (p: P) => !(aloc.get(p.id)) && compat(Number(g.valor), Number(p.valor));
    const perto = (xs: P[]) => xs.sort((a, b) => Math.abs(dias(a.vencimento, g.data)) - Math.abs(dias(b.vencimento, g.data)))[0];
    const best = perto(elegiveis.filter((p) => livre(p) && p.vencimento.slice(0, 7) === g.data.slice(0, 7)))
      || perto(elegiveis.filter((p) => livre(p) && dias(p.vencimento, g.data) >= -35 && dias(p.vencimento, g.data) <= 10));
    if (!best) { sem.push({ ref: g.ref, valor: Number(g.valor), data: g.data }); continue; }
    aloc.set(best.id, Number(best.valor)); pagem.set(best.id, g.data); refs.set(best.id, g.ref);
  }
  // Lançado à mão (Pix, transferência, dinheiro...): quita a parcela escolhida; o que passar vai para a mais antiga em aberto.
  for (const g of pags.filter((x) => x.manual && x.data >= desde)) {
    const alvo = g.vencimento ? elegiveis.find((p) => p.vencimento === g.vencimento && (aloc.get(p.id) || 0) < Number(p.valor) - 0.009) : undefined;
    if (!alvo) { fifo(g); continue; }
    const a0 = aloc.get(alvo.id) || 0, u = Math.min(Number(alvo.valor) - a0, Number(g.valor));
    aloc.set(alvo.id, a0 + u); refs.set(alvo.id, g.ref); if (a0 + u >= Number(alvo.valor) - 0.01) pagem.set(alvo.id, g.data);
    if (Number(g.valor) - u > 0.009) fifo({ ...g, valor: Number(g.valor) - u });
  }

  const parcelas = c.parcelas.map((p) => {
    if (p.extra || p.ajuste) return p;
    const a = Math.round((aloc.get(p.id) || 0) * 100) / 100;
    const status = a >= Number(p.valor) - 0.01 ? "paga" : p.vencimento < hoje ? (a > 0 ? "parcial" : "vencida") : (a > 0 ? "parcial" : "a_vencer");
    return { ...p, alocado: a, status, pago_em: status === "paga" ? pagem.get(p.id) || null : null, pago_ref: refs.get(p.id) || null };
  });
  const abertas = parcelas.filter((p) => !["paga", "paga_equipe", "isenta", "cancelada"].includes(p.status));
  const proximo = abertas.map((p) => p.vencimento).sort()[0] || null;
  const vencAberta = abertas.filter((p) => p.vencimento < hoje).map((p) => p.vencimento).sort()[0] || null;
  const em_atraso = parcelas.filter((p) => p.vencimento < hoje && !p.ajuste).reduce((t, p) => t + Number(p.valor) - Number(p.alocado || 0), 0);
  const d = vencAberta ? dias(hoje, vencAberta) : 0;
  const situacao = c.encerrada_em ? "encerrada" : !parcelas.length ? "sem_plano" : !proximo ? "quitado"
    : vencAberta && d >= limDias ? "inadimplente" : vencAberta ? "vencido" : dias(proximo, hoje) <= lembrete ? "a_vencer" : "em_dia";
  return { ...c, parcelas, proximo, em_atraso: Math.round(em_atraso * 100) / 100, dias_atraso: d, situacao, sem_parcela: sem };
}

// Função "suporte-agente" (17/12/2026): o Agente de Suporte dos chamados.
// A cada mensagem que chega de um membro no WhatsApp: lê a conversa e a situação do membro no portal,
//  - se já existe chamado aberto: atualiza "em que pé está" e o próximo passo, e deixa uma sugestão de resposta para a equipe;
//  - se não existe e é um pedido de ajuda/problema: abre o chamado (assunto, prioridade; o responsável sai da tabela por assunto).
// Responde só com informações do próprio portal (Central de Ajuda e situação do membro), nunca com dados sensíveis.
// Não envia nada ao membro: a resposta sugerida fica no chamado para a equipe enviar (o catálogo automático entra depois de aprovado).
// Modos: { modo: "mensagem", wa_id } (banco, x-portal-interno) · { modo: "resumo", chamado_id } (banco ou equipe)
import postgres from "npm:postgres@3.4.4";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1, idle_timeout: 20, connect_timeout: 10 });
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "Content-Type": "application/json" } });
const MODELO = Deno.env.get("SUPORTE_MODEL") || "claude-haiku-5-5";
// deno-lint-ignore no-explicit-any
type Reg = Record<string, any>;

const PAPEL = `Você é o Agente de Suporte do Portal do Ecossistema Master Business (comunidade de empresários).
Seu trabalho: entender o que o membro precisa, ver a situação dele no portal e organizar o atendimento da equipe.
Regras:
- Use só as informações fornecidas (artigos da Central de Ajuda e situação do membro no portal). Nunca invente telas, prazos, valores ou regras.
- Nunca use nem repita dados sensíveis: valores, contrato, faturamento, respostas do onboarding, dados de outros membros.
- Português do Brasil, direto e cordial.
- Assuntos: acesso (login, senha, cadastro, onboarding), contrato, financeiro (pagamento, boleto, PIX), eventos (inscrição, presença), mentoria (reunião com mentor, acompanhamento), tecnico (erro no portal), outros.
- Prioridade: alta = membro bloqueado/sem acesso, cobrança, reclamação ou urgência; media = dúvida que trava algo; baixa = informação geral.
- Saudação, agradecimento, "ok", figurinha ou conversa social NÃO é chamado.
- Quando há chamado aberto, o assunto dele (título e descrição) é o principal: o "em que pé está" fala do andamento desse assunto.
- "AVISO AUTOMÁTICO" são mensagens de eventos e avisos enviadas pelo portal: não são o assunto do chamado. Só cite se o membro respondeu sobre elas.
Responda SOMENTE com um JSON válido, sem texto antes ou depois:
{"precisa_chamado": true|false, "assunto": "...", "prioridade": "alta|media|baixa", "titulo": "até 80 caracteres",
 "em_que_pe": "até 2 linhas: o que o membro quer e a situação atual", "proximo_passo": "1 linha: o que a equipe deve fazer agora",
 "diagnostico": "o que a situação do membro no portal mostra sobre o caso (1-3 linhas)",
 "resposta_sugerida": "mensagem curta para a equipe enviar ao membro, só com informações do portal; vazio se não couber resposta"}`;

// O modelo pensa por padrão: esforço baixo e folga de tokens para a resposta caber.
async function ia(texto: string) {
  const chamar = (extra: Reg) => fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODELO, max_tokens: 6000, system: PAPEL, messages: [{ role: "user", content: texto }], ...extra }),
  });
  let r = await chamar({ thinking: { type: "adaptive" }, output_config: { effort: "low" } });
  if (r.status === 400) r = await chamar({});
  if (!r.ok) throw new Error(`ia_${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json() as { stop_reason?: string; content: { type: string; text?: string }[] };
  const t = j.content.filter((x) => x.type === "text").map((x) => x.text).join("\n");
  if (!t.includes("{")) throw new Error(`ia_sem_json (${j.stop_reason}; ${j.content.map((x) => x.type).join(",")})`);
  return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)) as Reg;
}

async function situacao(membroId: string) {
  const [m] = await sql`
    select m.nome, m.empresa, m.ativo, m.contrato_pendente, m.auth_user_id is not null tem_login,
      (select o.onboarding_concluido_em is not null from public.membros_onboarding o where o.membro_id = m.id) onboarding_ok,
      (select max(dia) from public.portal_acessos a where a.membro_id = m.id) ultimo_acesso,
      (select k.status from public.contratos k where k.membro_id = m.id order by k.criado_em desc limit 1) contrato_status,
      (select me.nome from public.carteira c join public.membros me on me.id = c.mentor_id where c.membro_id = m.id) mentor
    from public.membros m where m.id = ${membroId}`;
  return m || {};
}

async function conversa(membroId: string) {
  const l = await sql`select direcao, texto, momento, origem from public.wa_mensagens where membro_id = ${membroId} order by momento desc limit 15`;
  return l.reverse().map((x: Reg) => `${x.direcao === "entrada" ? "MEMBRO" : x.origem === "disparo" || x.origem === "portal" ? "AVISO AUTOMÁTICO" : "EQUIPE"} (${new Date(x.momento).toLocaleString("pt-BR", { timeZone: "America/Bahia" })}): ${String(x.texto || "[mídia]").slice(0, 600)}`).join("\n");
}

async function artigos() {
  const l = await sql`select titulo, resumo, passos from public.ajuda_artigos where publicado and publico = 'membro' order by assunto, ordem`;
  return l.map((a: Reg) => `# ${a.titulo}\n${a.resumo || ""}\n${(a.passos || []).map((p: Reg, i: number) => `${i + 1}. ${p.texto}`).join("\n")}`).join("\n\n");
}

async function analisar(membroId: string, chamado: Reg | null) {
  const [sit, conv, arts] = await Promise.all([situacao(membroId), conversa(membroId), artigos()]);
  const hist = chamado ? (await sql`select tipo, left(texto, 400) texto from public.chamado_comentarios where chamado_id = ${chamado.id} order by criado_em desc limit 12`).reverse()
    .map((h: Reg) => `${h.tipo}: ${h.texto}`).join("\n") : "";
  const entrada = `ARTIGOS DA CENTRAL DE AJUDA:\n${arts}\n\nSITUAÇÃO DO MEMBRO NO PORTAL:\n${JSON.stringify({
    nome: sit.nome, ativo: sit.ativo, tem_login: sit.tem_login, preso_na_tela_do_contrato: sit.contrato_pendente, onboarding_concluido: sit.onboarding_ok,
    ultimo_acesso: sit.ultimo_acesso, contrato: sit.contrato_status, mentor: sit.mentor })}\n\n` +
    (chamado ? `CHAMADO ABERTO #${chamado.numero} (${chamado.assunto}, responsável atual: ${chamado.responsavel || "sem responsável"}): ${chamado.titulo}\nDescrição:\n${String(chamado.descricao || "").slice(0, 1500)}\nHistórico (mais recente por último; o responsável atual é o que vale):\n${hist}\n\n` : "SEM CHAMADO ABERTO.\n\n") +
    `CONVERSA NO WHATSAPP (mais recente por último):\n${conv}`;
  return await ia(entrada);
}

async function porMensagem(waId: string) {
  const [w] = await sql`select id, membro_id, direcao from public.wa_mensagens where id = ${waId}`;
  if (!w?.membro_id || w.direcao !== "entrada") return { ok: true, ignorado: "sem membro" };
  const [ch] = await sql`select c.id, c.numero, c.assunto, c.titulo, c.status, c.descricao, (select nome from public.membros where id = c.responsavel_id) responsavel from public.chamados c where c.membro_id = ${w.membro_id} and c.status <> 'resolvido' order by c.atualizado_em desc limit 1`;
  const r = await analisar(w.membro_id, ch || null);
  const ASS = ["acesso", "contrato", "financeiro", "eventos", "mentoria", "tecnico", "outros"];
  const assunto = ASS.includes(r.assunto) ? r.assunto : "outros";
  const prioridade = ["alta", "media", "baixa"].includes(r.prioridade) ? r.prioridade : "media";
  const resumo = `${String(r.em_que_pe || "").trim()}\nPróximo passo: ${String(r.proximo_passo || "").trim()}`.slice(0, 800);
  let chamadoId = ch?.id;
  if (!ch) {
    if (!r.precisa_chamado) return { ok: true, chamado: null };
    const [novo] = await sql`insert into public.chamados (membro_id, assunto, prioridade, titulo, descricao, origem)
      values (${w.membro_id}, ${assunto}, ${prioridade}, ${String(r.titulo || "Pedido pelo WhatsApp").slice(0, 120)},
              ${"Aberto pelo Agente de Suporte a partir de mensagem no WhatsApp."}, 'automatico') returning id`;
    chamadoId = novo.id;
    const [txt] = await sql`select texto from public.wa_mensagens where id = ${waId}`;
    await sql`insert into public.chamado_comentarios (chamado_id, autor_id, tipo, texto) values (${chamadoId}, null, 'entrada', ${String(txt?.texto || "[mídia]")})`;
  }
  await sql`update public.chamados set agente_resumo = ${resumo}, agente_resumo_em = now(), atualizado_em = now() where id = ${chamadoId}`;
  const partes = [r.diagnostico ? `Diagnóstico: ${String(r.diagnostico).trim()}` : "", r.resposta_sugerida ? `Resposta sugerida (enviar pela "Mensagem ao membro" se estiver certa):\n${String(r.resposta_sugerida).trim()}` : ""].filter(Boolean);
  if (partes.length) await sql`insert into public.chamado_comentarios (chamado_id, autor_id, tipo, texto) values (${chamadoId}, null, 'agente', ${partes.join("\n\n").slice(0, 3000)})`;
  return { ok: true, chamado: chamadoId, novo: !ch };
}

async function porChamado(chamadoId: string) {
  const [ch] = await sql`select c.id, c.numero, c.assunto, c.titulo, c.membro_id, c.descricao, (select nome from public.membros where id = c.responsavel_id) responsavel from public.chamados c where c.id = ${chamadoId}`;
  if (!ch?.membro_id) return { ok: false, erro: "chamado sem membro" };
  const r = await analisar(ch.membro_id, ch);
  const resumo = `${String(r.em_que_pe || "").trim()}\nPróximo passo: ${String(r.proximo_passo || "").trim()}`.slice(0, 800);
  await sql`update public.chamados set agente_resumo = ${resumo}, agente_resumo_em = now() where id = ${ch.id}`;
  return { ok: true };
}

Deno.serve(async (req) => {
  try {
    const c = await req.json().catch(() => ({})) as Reg;
    const [v] = await sql`select public.token_interno_valido(${req.headers.get("x-portal-interno") || ""}) as ok`;
    if (v?.ok !== true) return json({ erro: "não autorizado" }, 401);
    if (c.modo === "mensagem" && c.wa_id) return json(await porMensagem(String(c.wa_id)));
    if (c.modo === "resumo" && c.chamado_id) return json(await porChamado(String(c.chamado_id)));
    return json({ erro: "modo inválido" }, 400);
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
  }
});

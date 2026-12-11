import { AdminPesquisas } from "./Pesquisas";
import { confirmar } from "./confirmar";
import { useLembrar } from "./lembrar";
import { AdminIndicacoes } from "./Indicacoes";
import { pedirAbrir, pegarPedido } from "./Sino";
import { AdminWhatsApp } from "./WhatsApp";
import { useEffect, useMemo, useState } from "react";
import { AdminConteudo } from "./Conteudo";
import { AjudaAdmin } from "./AjudaAdmin";
import { AdminContratos } from "./Contratos";
import { AdminFinanceiro } from "./Financeiro";
import type { CSSProperties } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";
import RespostasOnboarding from "./RespostasOnboarding";
import { RevisaoResumo } from "./ResumoPerfil";
import { OportunidadesDoMembro } from "./Painel";
import { baixarPlanilhaOnboarding } from "./planilha";
import Solicitacoes from "./Solicitacoes";
import { PainelAdmin } from "./PainelAdmin";
import { VisaoGeralAdmin } from "./VisaoGeralAdmin";
import { AdminAcessos } from "./Acessos";
import { AdminAcompanhamento } from "./Acompanhamento";
import { Abas, Cabecalho, MaisAcoes } from "./Cabecalho";

type Aba = "visao" | "membros" | "eventos" | "presencas" | "conteudo" | "contratos" | "indicacoes" | "pesquisas" | "whatsapp" | "sistema" | "acessos" | "acompanhamento" | "financeiro" | "ajuda";

type Membro = {
  id: string;
  nome: string | null;
  email: string | null;
  empresa: string | null;
  segmento: string | null;
  telefone_whatsapp: string | null;
  cidade: string | null;
  estado: string | null;
  ativo: boolean | null;
  is_admin: boolean;
  equipe: boolean;
  auth_user_id: string | null;
};

type Evento = {
  id: string;
  local?: string | null;
  trilha: string;
  titulo: string;
  quando: string;
  dia_semana: string | null;
  data_inicio: string;
  inscricoes_abertas: boolean;
  ativo: boolean;
  vagas: number | null;
  vagas_abrem_em: string | null;
  video_url?: string | null;
  video_previa_url?: string | null;
  hora_inicio?: string | null;
  hora_fim?: string | null;
  galeria?: { dias?: unknown[]; itens?: unknown[]; indexado_em?: string; conflitos?: Record<string, number> } | null;
  midias?: Midia[] | null;
};
// Arquivos do evento (arte, PDF, vídeo ou qualquer outro): ficam no portal e podem ir junto das mensagens do WhatsApp.
export type Midia = { url: string; nome: string; tipo: string };

type Presenca = {
  id: number;
  evento_id: string;
  membro: string;
  membro_login: string;
  confirmado_em: string;
};

const TRILHAS: Record<string, string> = {
  imersao: "Imersão",
  "business-day": "Business Day",
  growth: "Growth Session",
  conselho: "Conselho",
  outros: "Outros",
};

const DIAS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

function dataPorExtenso(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  if (!a || !m || !d) return { quando: "", dia: "" };
  const dt = new Date(a, m - 1, d);
  return { quando: `${d} de ${MESES[m - 1]} de ${a}`, dia: DIAS[dt.getDay()] };
}

function dataCurta(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export type AbaAdmin = Aba;
// Menu da Administração (visual novo, aprovado em 01/12/2026): os 12 botões viraram grupos com submenu na barra lateral.
export const MENU_ADMIN: { grupo: string; icone: "grafico" | "pessoas" | "aperto" | "cal" | "play" | "engrenagem" | "foguete"; itens: { aba: Aba; titulo: string; descricao: string }[] }[] = [
  { grupo: "Visão geral", icone: "grafico", itens: [
    { aba: "visao", titulo: "Visão geral", descricao: "O que precisa da equipe hoje: acessos pendentes, contratos, mensagens e números do portal." },
  ] },
  { grupo: "Gestão de membros", icone: "pessoas", itens: [
    { aba: "membros", titulo: "Cadastro de membros", descricao: "Quem tem acesso ao portal, perfis, onboarding e oportunidades de cada membro." },
    { aba: "contratos", titulo: "Contratos", descricao: "Formulário, revisão, assinatura, vigência e renovação dos contratos dos membros." },
    { aba: "acompanhamento", titulo: "Carteiras e reuniões", descricao: "Carteira de cada mentor, reuniões, resumos do Zoom e o termômetro de cada membro." },
  ] },
  { grupo: "Comunicação", icone: "aperto", itens: [
    { aba: "whatsapp", titulo: "WhatsApp", descricao: "Conversas com os membros e disparos pelo WhatsApp do Ecossistema." },
    { aba: "pesquisas", titulo: "Pesquisas", descricao: "Criar, publicar e acompanhar as respostas das pesquisas com os membros." },
  ] },
  { grupo: "Financeiro", icone: "grafico", itens: [
    { aba: "financeiro", titulo: "Financeiro", descricao: "Cobranças dos membros pela assinatura da Greenn: em dia, a vencer, vencido e inadimplente." },
  ] },
  { grupo: "Indicações e Cashback", icone: "foguete", itens: [
    { aba: "indicacoes", titulo: "Indicações e Cashback", descricao: "Indicações dos membros, ligação com o Kommo, pagamentos da Greenn e saldos de cashback." },
  ] },
  { grupo: "Agenda e presenças", icone: "cal", itens: [
    { aba: "eventos", titulo: "Eventos", descricao: "Agenda de encontros do Ecossistema: datas, locais, vagas e textos." },
    { aba: "presencas", titulo: "Presenças", descricao: "Quem confirmou presença em cada evento." },
  ] },
  { grupo: "Conteúdo do portal", icone: "play", itens: [
    { aba: "conteudo", titulo: "Conteúdo do portal", descricao: "Vídeos, podcasts, galeria e materiais que os membros veem no portal." },
    { aba: "ajuda", titulo: "Central de Ajuda", descricao: "Artigos de passo a passo que os membros leem e que o chat de suporte usa para responder." },
  ] },
  { grupo: "Configurações", icone: "engrenagem", itens: [
    { aba: "acessos", titulo: "Acessos da equipe", descricao: "Setores, permissões de cada pessoa da equipe e registro de atividades." },
    { aba: "sistema", titulo: "Saúde do sistema", descricao: "Rotinas automáticas, integrações e erros encontrados pelo vigia, com o que fazer em cada caso." },
  ] },
];
export const ABAS_ADMIN = MENU_ADMIN.flatMap((g) => g.itens.map((i) => i.aba));

// Números que aparecem no menu: mensagens não lidas (WhatsApp) e problemas abertos (Saúde do sistema).
export function useContagensAdmin(ativo: boolean, gatilho: unknown) {
  const [problemas, setProblemas] = useState(0);
  const [naoLidas, setNaoLidas] = useState(0);
  useEffect(() => {
    if (!ativo) return;
    supabase.from("portal_alertas").select("chave", { count: "exact", head: true }).is("resolvido_em", null).then(({ count }) => setProblemas(count || 0));
    supabase.from("wa_mensagens").select("id", { count: "exact", head: true }).eq("direcao", "entrada").eq("lida", false).then(({ count }) => setNaoLidas(count || 0));
  }, [ativo, gatilho]);
  return { problemas, naoLidas };
}

export default function Admin({ aba, onAba, onSolicitacoes }: { aba: Aba; onAba: (a: Aba) => void; onSolicitacoes?: () => void }) {
  const g = MENU_ADMIN.find((x) => x.itens.some((i) => i.aba === aba)) || MENU_ADMIN[0];
  const item = g.itens.find((i) => i.aba === aba) || g.itens[0];
  const caminho = g.itens.length > 1 ? ["Equipe", g.grupo, item.titulo] : ["Equipe", item.titulo];
  return (
    <>
      <Cabecalho caminho={caminho} titulo={item.titulo} descricao={item.descricao} />
      {aba === "visao" && <Solicitacoes onMudou={onSolicitacoes} />}
      {aba === "visao" && <VisaoGeralAdmin onIr={onAba} />}
      {aba === "sistema" && <PainelAdmin onIr={onAba} />}
      {aba === "membros" && <AdminMembros />}
      {aba === "eventos" && <AdminEventos />}
      {aba === "presencas" && <AdminPresencas />}
      {aba === "conteudo" && <AdminConteudo />}
      {aba === "ajuda" && <AjudaAdmin />}
      {aba === "contratos" && <AdminContratos />}
      {aba === "indicacoes" && <AdminIndicacoes />}
      {aba === "pesquisas" && <AdminPesquisas />}
      {aba === "whatsapp" && <AdminWhatsApp onVerPerfil={(id) => { pedirAbrir(`membros/${id}`); onAba("membros"); }} />}
      {aba === "acessos" && <AdminAcessos />}
      {aba === "acompanhamento" && <AdminAcompanhamento />}
      {aba === "financeiro" && <AdminFinanceiro />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* MEMBROS                                                             */
/* ------------------------------------------------------------------ */

const MEMBRO_VAZIO: Omit<Membro, "id" | "auth_user_id"> = {
  nome: "", email: "", empresa: "", segmento: "", telefone_whatsapp: "", cidade: "", estado: "", ativo: true, is_admin: false, equipe: false,
};

function AdminMembros() {
  const [lista, setLista] = useState<Membro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useLembrar<"todos" | "ativos" | "inativos" | "sem-email" | "sem-acesso" | "equipe">("membros-filtro", "ativos");
  const [editando, setEditando] = useState<Partial<Membro> | null>(null);
  // Membro novo: passa pelo contrato antes de entrar (ao criar a senha recebe o formulário; portal liberado após as assinaturas).
  const [enviarContrato, setEnviarContrato] = useState(true);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [onboarding, setOnboarding] = useState<Record<string, string | null>>({}); // membro_id -> concluído em
  const [vendoOnboarding, setVendoOnboarding] = useState<Membro | null>(null);
  const [abaOnb, setAbaOnb] = useState<"resumo" | "respostas" | "oportunidades">("resumo");
  const [resumos, setResumos] = useState<Record<string, string>>({}); // membro_id -> status do resumo
  const [gerandoLote, setGerandoLote] = useState("");

  async function carregar() {
    setCarregando(true);
    const [{ data }, { data: onb }] = await Promise.all([
      supabase
        .from("membros")
        .select("id,nome,email,empresa,segmento,telefone_whatsapp,cidade,estado,ativo,is_admin,equipe,auth_user_id")
        .order("nome"),
      supabase.from("membros_onboarding").select("membro_id,onboarding_concluido_em"),
    ]);
    const { data: res } = await supabase.from("membros_resumo").select("membro_id,status");
    setResumos(Object.fromEntries(((res as { membro_id: string; status: string }[]) || []).map((r) => [r.membro_id, r.status])));
    setLista((data as Membro[]) || []);
    // Veio do "Ver perfil" das Conversas do WhatsApp: abre a ficha desse membro.
    const pedido = pegarPedido("membros");
    if (pedido) { const alvo = ((data as Membro[]) || []).find((m) => m.id === pedido); if (alvo) setVendoOnboarding(alvo); }
    setOnboarding(Object.fromEntries(((onb as { membro_id: string; onboarding_concluido_em: string | null }[]) || []).map((o) => [o.membro_id, o.onboarding_concluido_em])));
    setCarregando(false);
  }
  useEffect(() => { carregar(); }, []);

  const contagem = useMemo(() => ({
    ativos: lista.filter((m) => m.ativo && !m.equipe).length,
    inativos: lista.filter((m) => !m.ativo && !m.equipe).length,
    semEmail: lista.filter((m) => m.ativo && !m.equipe && !m.email).length,
    semAcesso: lista.filter((m) => m.ativo && !m.equipe && m.email && !m.auth_user_id).length,
    equipe: lista.filter((m) => m.equipe).length,
  }), [lista]);

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return lista.filter((m) => {
      // A equipe (administra, mas não é membro) só aparece no filtro "Equipe" e em "Todos".
      if (filtro === "equipe") { if (!m.equipe) return false; }
      else if (filtro !== "todos" && m.equipe) return false;
      if (filtro === "ativos" && !m.ativo) return false;
      if (filtro === "inativos" && m.ativo) return false;
      if (filtro === "sem-email" && (!m.ativo || m.email)) return false;
      if (filtro === "sem-acesso" && (!m.ativo || !m.email || m.auth_user_id)) return false;
      if (!t) return true;
      return [m.nome, m.email, m.empresa, m.segmento].some((v) => (v || "").toLowerCase().includes(t));
    });
  }, [lista, busca, filtro]);

  async function salvar() {
    if (!editando) return;
    const nome = (editando.nome || "").trim();
    if (nome.length < 2) { setMsg({ tipo: "erro", texto: "Informe o nome." }); return; }
    const dados = {
      nome,
      email: (editando.email || "").trim().toLowerCase() || null,
      empresa: (editando.empresa || "").trim() || null,
      segmento: (editando.segmento || "").trim() || null,
      telefone_whatsapp: (editando.telefone_whatsapp || "").replace(/\D/g, "") || null,
      cidade: (editando.cidade || "").trim() || null,
      estado: (editando.estado || "").trim().toUpperCase() || null,
      ativo: !!editando.ativo,
      is_admin: !!editando.is_admin || !!editando.equipe,
      equipe: !!editando.equipe,
    };
    const novoComContrato = !editando.id && enviarContrato && !dados.equipe;
    const { error } = editando.id
      ? await supabase.from("membros").update(dados).eq("id", editando.id)
      : await supabase.from("membros").insert({ ...dados, contrato_pendente: novoComContrato });
    if (error) {
      setMsg({ tipo: "erro", texto: error.message.includes("membros_email_unique") ? "Já existe um membro com esse e-mail." : "Não foi possível salvar." });
      return;
    }
    setEditando(null);
    setMsg({ tipo: "ok", texto: editando.id ? "Membro atualizado."
      : novoComContrato ? `Membro incluído. Quando ${nome.split(" ")[0]} criar a senha no portal, recebe no WhatsApp o link do formulário do contrato.`
      : "Membro incluído. Ele já pode criar a senha em \"Primeiro acesso\"." });
    carregar();
  }

  async function excluir(m: Membro) {
    if (!(await confirmar(`Excluir definitivamente "${m.nome}"?\n\nEssa ação não pode ser desfeita.`, { ok: "Excluir", perigo: true }))) return;
    const { error } = await supabase.from("membros").delete().eq("id", m.id);
    setMsg(error ? { tipo: "erro", texto: "Não foi possível excluir." } : { tipo: "ok", texto: "Membro excluído." });
    carregar();
  }

  // Gera, em lotes, o resumo de todos os membros que concluíram o onboarding e ainda não têm resumo.
  async function gerarPendentes() {
    setMsg(null);
    let feitos = 0, erros = 0;
    for (let volta = 0; volta < 20; volta++) {
      setGerandoLote(`Gerando resumos... ${feitos} prontos`);
      const { data, error } = await supabase.functions.invoke("gerar-resumo", { body: { pendentes: true } });
      if (error) { erros++; break; }
      const lote = (data?.resultados || []) as { ok: boolean }[];
      feitos += lote.filter((x) => x.ok).length; erros += lote.filter((x) => !x.ok).length;
      if (!lote.length || !data?.restantes) break;
    }
    setGerandoLote("");
    setMsg({ tipo: erros ? "erro" : "ok", texto: `${feitos} resumo(s) gerado(s) para aprovação${erros ? `, ${erros} com erro (abra o membro para ver o motivo)` : ""}.` });
    carregar();
  }
  // Monta o painel privado de oportunidades de todos os membros (usa só resumos aprovados dos outros).
  const [baixando, setBaixando] = useState(false);
  async function baixarPlanilha() {
    setBaixando(true); setMsg(null);
    try {
      const n = await baixarPlanilhaOnboarding();
      setMsg({ tipo: "ok", texto: `Planilha baixada com ${n} membros e as 40 respostas do onboarding. Contém dados privados dos membros: guarde em local restrito.` });
    } catch (e) {
      setMsg({ tipo: "erro", texto: `Não foi possível gerar a planilha: ${e instanceof Error ? e.message : e}` });
    }
    setBaixando(false);
  }

  async function gerarOportunidades() {
    setMsg(null);
    let feitos = 0, erros = 0, depois: string | undefined;
    for (let volta = 0; volta < 30; volta++) {
      setGerandoLote(`Cruzando oportunidades... ${feitos} painéis prontos`);
      const { data, error } = await supabase.functions.invoke("gerar-oportunidades", { body: { todos: true, depois_de: depois } });
      if (error) { erros++; break; }
      const lote = (data?.resultados || []) as { ok: boolean }[];
      feitos += lote.filter((x) => x.ok).length; erros += lote.filter((x) => !x.ok).length;
      depois = data?.depois_de;
      if (!lote.length || !data?.restantes) break;
    }
    setGerandoLote("");
    setMsg({ tipo: erros ? "erro" : "ok", texto: `${feitos} painel(is) de oportunidades atualizados${erros ? `, ${erros} com erro` : ""}.` });
  }
  const aAprovar = Object.values(resumos).filter((s) => s === "pendente").length;

  const chips: [typeof filtro, string, number][] = [
    ["ativos", "Ativos", contagem.ativos],
    ["sem-email", "Sem e-mail", contagem.semEmail],
    ["sem-acesso", "Ainda não criaram senha", contagem.semAcesso],
    ["inativos", "Inativos", contagem.inativos],
    ["equipe", "Equipe", contagem.equipe],
    ["todos", "Todos", lista.length],
  ];

  return (
    <main style={ui.largo}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <input style={{ ...ui.input, flex: "1 1 260px" }} placeholder="Buscar por nome, e-mail ou empresa..." value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button className="cta-btn" style={ui.botao} onClick={() => { setMsg(null); setEditando({ ...MEMBRO_VAZIO }); }}>+ Novo membro</button>
        <MaisAcoes itens={[
          { t: gerandoLote || "Gerar resumos pendentes (IA)", f: gerarPendentes, desligado: !!gerandoLote },
          { t: gerandoLote ? "Aguarde..." : "Gerar oportunidades (IA)", f: gerarOportunidades, desligado: !!gerandoLote },
          { t: baixando ? "Gerando planilha..." : "Baixar planilha (Excel)", f: baixarPlanilha, desligado: baixando },
        ]} />
      </div>
      {aAprovar > 0 && <div style={{ ...ui.aviso, textAlign: "left", padding: "12px 16px", marginBottom: 12, borderColor: "var(--p-line)", background: "color-mix(in srgb, var(--warning) 8%, transparent)" }}>
        <strong>{aAprovar}</strong> resumo(s) aguardando sua aprovação. Abra o membro em "Onboarding" para revisar.
      </div>}
      <Abas itens={chips} ativa={filtro} onTrocar={setFiltro} />

      {msg && <div style={msg.tipo === "ok" ? ui.ok : ui.erro}>{msg.texto}</div>}
      {carregando ? <div style={ui.aviso}>Carregando...</div> : visiveis.length === 0 ? <div style={ui.aviso}>Nenhum membro nesta lista.</div> : (
        visiveis.map((m) => (
          <div key={m.id} style={{ ...ui.cartao, padding: "14px 18px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 260px", minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: "var(--p-text)" }}>
                {m.nome || "Sem nome"}
                {m.equipe ? <span style={{ ...chip, background: "var(--accent)", color: "var(--p-text)" }}>Equipe</span>
                  : m.is_admin && <span style={{ ...chip, background: "linear-gradient(180deg,var(--p-accent) 0%,var(--p-accent) 100%)", color: "var(--p-text)" }}>Membro + admin</span>}
                {!m.ativo && <span style={{ ...chip, background: "var(--p-hover)", color: "var(--p-muted)" }}>Inativo</span>}
              </div>
              <div style={{ fontSize: 13, color: "var(--p-muted)", marginTop: 2 }}>
                {[m.empresa, m.email || "sem e-mail"].filter(Boolean).join(" · ")}
              </div>
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: m.auth_user_id ? "var(--p-accent-text)" : "var(--p-faint)" }}>
              {m.auth_user_id ? "✓ Já acessa o portal" : "Ainda sem senha"}
              <div style={{ fontWeight: 600, marginTop: 2, color: onboarding[m.id] ? "var(--p-accent-text)" : m.id in onboarding ? "var(--p-warn)" : "var(--p-faint)" }}>
                {m.equipe || (m.is_admin && !onboarding[m.id]) ? "" : onboarding[m.id] ? "✓ Onboarding concluído" : m.id in onboarding ? "Onboarding em andamento" : "Onboarding não iniciado"}
              </div>
              {resumos[m.id] && !m.equipe && (
                <div style={{ fontWeight: 600, marginTop: 2, color: resumos[m.id] === "aprovado" ? "var(--p-accent-text)" : resumos[m.id] === "erro" ? "var(--p-danger)" : "var(--p-warn)" }}>
                  {resumos[m.id] === "aprovado" ? "✓ Resumo publicado" : resumos[m.id] === "pendente" ? "Resumo aguardando aprovação" : resumos[m.id] === "erro" ? "Resumo com erro" : "Gerando resumo"}
                </div>
              )}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button style={ui.botaoSecundario} onClick={() => { setMsg(null); setEditando({ ...m }); }}>Editar</button>
              <MaisAcoes itens={[
                { t: "Onboarding e resumo do perfil", f: () => { setAbaOnb("resumo"); setVendoOnboarding(m); } },
                { t: "Excluir membro", f: () => excluir(m), perigo: true },
              ]} />
            </div>
          </div>
        ))
      )}

      {editando && (
        <Modal titulo={editando.id ? "Editar membro" : "Novo membro"} onFechar={() => setEditando(null)}>
          {[
            ["nome", "Nome completo"], ["email", "E-mail de acesso"], ["empresa", "Empresa"], ["segmento", "Segmento"],
            ["telefone_whatsapp", "WhatsApp (com DDD)"], ["cidade", "Cidade"], ["estado", "Estado (UF)"],
          ].map(([k, r]) => (
            <div key={k} style={{ marginBottom: 12 }}>
              <label style={ui.label}>{r}</label>
              <input style={ui.input} value={(editando as Record<string, string>)[k] || ""} onChange={(e) => setEditando({ ...editando, [k]: e.target.value })} />
            </div>
          ))}
          <Caixa marcado={!!editando.ativo} onChange={(v) => setEditando({ ...editando, ativo: v })} texto="Ativo (pode acessar o portal)" />
          <div style={{ margin: "12px 0" }}>
            <label style={ui.label}>Tipo de acesso</label>
            <select style={ui.input} value={editando.equipe ? "equipe" : editando.is_admin ? "membro-admin" : "membro"}
              onChange={(e) => { const v = e.target.value; setEditando({ ...editando, equipe: v === "equipe", is_admin: v !== "membro" }); }}>
              <option value="membro">Membro</option>
              <option value="membro-admin">Membro + administrador</option>
              <option value="equipe">Equipe (administra o portal, não é membro)</option>
            </select>
            <div style={{ fontSize: 12.5, color: "var(--p-muted)", marginTop: 6 }}>
              {editando.equipe ? "Acessa a Administração e as telas do portal, mas não aparece na lista de membros, não faz onboarding e não tem resumo nem painel de oportunidades."
                : editando.is_admin ? "É membro normal e também acessa a Administração." : "Acesso de membro ao portal."}
            </div>
          </div>
          {!editando.id && !editando.equipe && (
            <div style={{ background: "var(--p-accent-bg)", borderRadius: 10, padding: "10px 12px", margin: "4px 0 12px" }}>
              <Caixa marcado={enviarContrato} onChange={setEnviarContrato} texto="Membro novo: passa pelo contrato" />
              <div style={{ fontSize: 12.5, color: "var(--p-muted)", marginTop: 4 }}>
                Ao criar a senha, ele recebe no WhatsApp o link do formulário do contrato. O portal só libera depois de todas as assinaturas. Desmarque se for um membro antigo.
              </div>
            </div>
          )}
          {msg?.tipo === "erro" && <div style={ui.erro}>{msg.texto}</div>}
          <button className="cta-btn" style={{ ...ui.botao, width: "100%", marginTop: 8 }} onClick={salvar}>Salvar</button>
        </Modal>
      )}

      {vendoOnboarding && (
        <Modal titulo={`Onboarding · ${vendoOnboarding.nome || "Sem nome"}`} onFechar={() => setVendoOnboarding(null)} largura={abaOnb === "oportunidades" ? 1120 : 720}>
          <Abas itens={[["resumo", "Resumo do perfil (IA)"], ["oportunidades", "Oportunidades"], ["respostas", "Respostas completas"]] as const} ativa={abaOnb} onTrocar={setAbaOnb} />
          {abaOnb === "resumo" ? <RevisaoResumo key={vendoOnboarding.id} membroId={vendoOnboarding.id} nome={vendoOnboarding.nome || ""} onAlterado={carregar} onPublicado={() => { const nome = vendoOnboarding.nome || "membro"; setVendoOnboarding(null); setMsg({ tipo: "ok", texto: `Resumo de ${nome} publicado. Já aparece no perfil em "Membros", no bloco "Sobre a empresa".` }); window.scrollTo({ top: 0, behavior: "smooth" }); }} /> : abaOnb === "oportunidades" ? <div className="pv" style={{ display: "flex", flexDirection: "column", gap: 16 }}><OportunidadesDoMembro membroId={vendoOnboarding.id} nome={vendoOnboarding.nome || ""} /></div> : <RespostasOnboarding membroId={vendoOnboarding.id} />}
        </Modal>
      )}
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* EVENTOS                                                             */
/* ------------------------------------------------------------------ */

const EVENTO_VAZIO: Partial<Evento> = { trilha: "growth", titulo: "", data_inicio: "", quando: "", dia_semana: "", inscricoes_abertas: true, ativo: true, vagas: 5, vagas_abrem_em: null };
// Vagas padrão por tipo de encontro (dá para mudar em cada evento).
const VAGAS_PADRAO: Record<string, number | null> = { growth: 5, conselho: 10 };
// Data e hora no fuso do navegador <-> campo "datetime-local".
const paraCampo = (iso: string | null | undefined) => { if (!iso) return ""; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const doCampo = (v: string) => (v ? new Date(v).toISOString() : null);
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function situacaoVagas(e: Evento, confirmados: number, fila: number): { texto: string; cor: string } | null {
  if (!e.ativo || !e.vagas) return null;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  if (new Date(`${e.data_inicio}T00:00:00`) < hoje) return { texto: `Realizado · ${confirmados}/${e.vagas}`, cor: "var(--p-warn)" };
  if (!e.inscricoes_abertas) return { texto: `Vagas fechadas · ${confirmados}/${e.vagas}`, cor: "var(--p-danger)" };
  if (e.vagas_abrem_em && new Date(e.vagas_abrem_em) > new Date()) return { texto: `Abre ${dataHora(e.vagas_abrem_em)}`, cor: "var(--p-muted)" };
  if (confirmados >= e.vagas) return { texto: `Esgotado${fila ? ` · ${fila} na fila` : ""}`, cor: "var(--p-warn)" };
  return { texto: `Aberto · ${confirmados}/${e.vagas}`, cor: "var(--p-accent)" };
}

function AdminEventos() {
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [totais, setTotais] = useState<Record<string, number>>({});
  const [filas, setFilas] = useState<Record<string, number>>({});
  const [editando, setEditando] = useState<Partial<Evento> | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  async function carregar() {
    const [{ data: ev }, { data: pr }, { data: fl }] = await Promise.all([
      supabase.from("eventos").select("*").order("data_inicio"),
      supabase.from("presencas").select("evento_id"),
      supabase.from("eventos_lista").select("evento_id").eq("tipo", "fila"),
    ]);
    setEventos((ev as Evento[]) || []);
    const t: Record<string, number> = {};
    (pr || []).forEach((p: { evento_id: string }) => { t[p.evento_id] = (t[p.evento_id] || 0) + 1; });
    setTotais(t);
    const f: Record<string, number> = {};
    (fl || []).forEach((p: { evento_id: string }) => { f[p.evento_id] = (f[p.evento_id] || 0) + 1; });
    setFilas(f);
  }
  useEffect(() => { carregar(); }, []);

  function mudarData(iso: string) {
    if (!editando) return;
    const { quando, dia } = dataPorExtenso(iso);
    // A data manda: ao trocar a data, o texto que o membro vê e o dia da semana se atualizam sozinhos (continuam editáveis).
    setEditando({ ...editando, data_inicio: iso, quando: iso ? quando : editando.quando, dia_semana: iso ? dia : editando.dia_semana });
  }

  async function salvar() {
    if (!editando) return;
    if (!editando.titulo?.trim() || !editando.data_inicio || !editando.quando?.trim()) {
      setMsg({ tipo: "erro", texto: "Preencha título, data e o texto da data." });
      return;
    }
    const dados = {
      trilha: editando.trilha,
      titulo: editando.titulo.trim(),
      data_inicio: editando.data_inicio,
      quando: editando.quando.trim(),
      dia_semana: editando.dia_semana?.trim() || null,
      local: editando.local?.trim() || null,
      inscricoes_abertas: !!editando.inscricoes_abertas,
      ativo: !!editando.ativo,
      vagas: editando.vagas && editando.vagas > 0 ? Math.round(editando.vagas) : null,
      vagas_abrem_em: editando.vagas_abrem_em || null,
      hora_inicio: editando.hora_inicio || null,
      hora_fim: editando.hora_fim || null,
      video_url: editando.video_url?.trim() || null,
      video_previa_url: editando.video_previa_url?.trim() || null,
      ...(editando.galeria !== undefined ? { galeria: galeriaParaSalvar(editando.galeria) } : {}),
      midias: editando.midias || [],
    };
    const { error } = editando.id
      ? await supabase.from("eventos").update(dados).eq("id", editando.id)
      : await supabase.from("eventos").insert({ ...dados, id: editando.trilha === "outros"
        ? `outros-${editando.data_inicio}-${(editando.titulo || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30)}`
        : `${editando.trilha}-${editando.data_inicio}` });
    if (error) {
      setMsg({ tipo: "erro", texto: error.code === "23505" ? "Já existe um evento dessa trilha nessa data." : "Não foi possível salvar." });
      return;
    }
    setEditando(null);
    setMsg({ tipo: "ok", texto: "Evento salvo." });
    carregar();
  }

  // Envia um vídeo (.mp4) para o armazenamento do portal e devolve o endereço público.
  const [enviandoVideo, setEnviandoVideo] = useState("");
  async function enviarVideo(arq: File, campo: "video_url" | "video_previa_url") {
    if (!editando) return;
    if (arq.size > 50 * 1024 * 1024) { setMsg({ tipo: "erro", texto: "O arquivo passa de 50 MB. Para o vídeo completo, publique no YouTube e cole o link; aqui envie só o trecho curto." }); return; }
    setEnviandoVideo(campo);
    const caminho = `eventos/${editando.id || "novo"}/${campo === "video_url" ? "video" : "previa"}-${Date.now()}.${arq.name.split(".").pop()?.toLowerCase() || "mp4"}`;
    const { error } = await supabase.storage.from("portal-midia").upload(caminho, arq, { contentType: arq.type || "video/mp4", cacheControl: "31536000" });
    setEnviandoVideo("");
    if (error) { setMsg({ tipo: "erro", texto: "Não foi possível enviar o vídeo." }); return; }
    const { data } = supabase.storage.from("portal-midia").getPublicUrl(caminho);
    setEditando({ ...editando, [campo]: data.publicUrl });
  }

  // Arte e arquivos do evento: qualquer tipo (imagem, PDF, vídeo, apresentação...), até 50 MB cada.
  async function enviarArquivos(lista: FileList) {
    if (!editando) return;
    const novos: Midia[] = [];
    for (const arq of Array.from(lista)) {
      if (arq.size > 50 * 1024 * 1024) { setMsg({ tipo: "erro", texto: `"${arq.name}" passa de 50 MB.` }); continue; }
      setEnviandoVideo("midias");
      const ext = arq.name.split(".").pop()?.toLowerCase() || "bin";
      const caminho = `eventos/${editando.id || "novo"}/arquivo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const { error } = await supabase.storage.from("portal-midia").upload(caminho, arq, { contentType: arq.type || "application/octet-stream", cacheControl: "31536000" });
      if (error) { setMsg({ tipo: "erro", texto: `Não foi possível enviar "${arq.name}".` }); continue; }
      novos.push({ url: supabase.storage.from("portal-midia").getPublicUrl(caminho).data.publicUrl, nome: arq.name, tipo: arq.type || ext });
    }
    setEnviandoVideo("");
    setEditando((ed) => (ed ? { ...ed, midias: [...(ed.midias || []), ...novos] } : ed));
  }

  // Excluir evento (09/12/2026). Com inscritos ou fila não exclui: a exclusão apagaria as presenças junto.
  async function excluirEvento(e: Evento) {
    setMsg(null);
    const n = (totais[e.id] || 0) + (filas[e.id] || 0);
    if (n > 0) { setMsg({ tipo: "erro", texto: `"${e.titulo}" de ${e.quando} tem ${n} membro(s) inscrito(s) ou na fila. Para tirar da agenda sem perder as inscrições, use Editar e desmarque "Visível na agenda".` }); return; }
    if (!(await confirmar(`Excluir o evento "${e.titulo}" de ${e.quando}?\n\nEle sai da agenda e as mensagens programadas dele deixam de existir. Essa ação não pode ser desfeita.`, { ok: "Excluir", perigo: true }))) return;
    const { error } = await supabase.from("eventos").delete().eq("id", e.id);
    if (error) { setMsg({ tipo: "erro", texto: "Não foi possível excluir o evento." }); return; }
    setMsg({ tipo: "ok", texto: "Evento excluído." });
    carregar();
  }

  const [indexando, setIndexando] = useState("");
  async function atualizarGaleria(e: Evento) {
    setIndexando(e.id); setMsg(null);
    const { data, error } = await supabase.functions.invoke("galeria-indexar", { body: { evento_id: e.id } });
    setIndexando("");
    if (error || !data?.total) { setMsg({ tipo: "erro", texto: "Não foi possível ler as pastas do Drive deste evento." }); return; }
    const conf = Object.entries(data.conflitos || {}).map(([k, n]) => `${k} (${n})`).join("; ");
    setMsg({ tipo: "ok", texto: `Galeria atualizada: ${data.fotos} fotos e ${data.videos} vídeos.${conf ? ` Arquivos repetidos em mais de um dia (aparecem uma vez só): ${conf}.` : ""}` });
    carregar();
  }

  async function abrirAgora(e: Evento) {
    const { error } = await supabase.from("eventos").update({ vagas_abrem_em: new Date().toISOString(), inscricoes_abertas: true }).eq("id", e.id);
    setMsg(error ? { tipo: "erro", texto: "Não foi possível abrir as vagas." } : { tipo: "ok", texto: `Vagas de "${e.titulo}" abertas.` });
    carregar();
  }

  return (
    <main style={ui.largo}>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 14 }}>
        <button className="cta-btn" style={ui.botao} onClick={() => { setMsg(null); setEditando({ ...EVENTO_VAZIO }); }}>+ Novo evento</button>
      </div>
      {msg && <div style={msg.tipo === "ok" ? ui.ok : ui.erro}>{msg.texto}</div>}
      {eventos.map((e) => (
        <div key={e.id} style={{ ...ui.cartao, padding: "14px 18px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", opacity: e.ativo ? 1 : 0.55 }}>
          <div style={{ flex: "1 1 260px" }}>
            <div style={{ fontWeight: 700 }}>
              {e.titulo}
              <span style={{ ...chip, background: "color-mix(in srgb, var(--p-accent) 12%, transparent)", color: "var(--p-accent)" }}>{TRILHAS[e.trilha] || e.trilha}</span>
              {!e.ativo && <span style={{ ...chip, background: "var(--p-hover)", color: "var(--p-muted)" }}>Oculto</span>}
              {e.ativo && !e.inscricoes_abertas && <span style={{ ...chip, background: "color-mix(in srgb, var(--p-danger) 10%, transparent)", color: "var(--p-danger)" }}>Inscrições fechadas</span>}
            </div>
            <div style={{ fontSize: 13, color: "var(--p-muted)", marginTop: 2 }}>{e.quando}{e.dia_semana ? ` · ${e.dia_semana}` : ""}{e.hora_inicio ? ` · ${e.hora_inicio.slice(0, 5)}${e.hora_fim ? `–${e.hora_fim.slice(0, 5)}` : ""}` : ""}</div>
          </div>
          {(() => { const st = situacaoVagas(e, totais[e.id] || 0, filas[e.id] || 0); return st
            ? <div style={{ fontSize: 13, fontWeight: 700, color: st.cor }}>{st.texto}</div>
            : <div style={{ fontSize: 13, fontWeight: 700, color: "var(--p-accent)" }}>{totais[e.id] || 0} confirmados</div>; })()}
          {e.ativo && e.vagas && e.vagas_abrem_em && new Date(e.vagas_abrem_em) > new Date() && (
            <button style={ui.botaoSecundario} onClick={() => abrirAgora(e)}>Abrir agora</button>
          )}
          {!!e.galeria?.dias?.length && (
            <button style={ui.botaoSecundario} onClick={() => atualizarGaleria(e)} disabled={!!indexando} title="Lê de novo as pastas do Drive (fotos e vídeos)">
              {indexando === e.id ? "Lendo o Drive..." : "Atualizar galeria"}
            </button>
          )}
          <button style={ui.botaoSecundario} onClick={() => { setMsg(null); setEditando({ ...e }); }}>Editar</button>
          <button style={{ ...ui.botaoSecundario, color: "var(--p-danger)" }} onClick={() => excluirEvento(e)}>Excluir</button>
        </div>
      ))}

      {editando && (
        <Modal titulo={editando.id ? "Editar evento" : "Novo evento"} onFechar={() => setEditando(null)}>
          <label style={ui.label}>Tipo</label>
          <select style={{ ...ui.input, marginBottom: 12 }} value={editando.trilha} disabled={!!editando.id} onChange={(ev) => setEditando({ ...editando, trilha: ev.target.value, vagas: VAGAS_PADRAO[ev.target.value] ?? null })}>
            {Object.entries(TRILHAS).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
          </select>
          <label style={ui.label}>Título</label>
          <input style={{ ...ui.input, marginBottom: 12 }} value={editando.titulo || ""} onChange={(ev) => setEditando({ ...editando, titulo: ev.target.value })} />
          <label style={ui.label}>Data (primeiro dia)</label>
          <input type="date" style={{ ...ui.input, marginBottom: 12 }} value={editando.data_inicio || ""} onChange={(ev) => mudarData(ev.target.value)} />
          <div style={{ display: "flex", gap: 12 }}>
            <div style={{ flex: 1 }}>
              <label style={ui.label}>Começa às</label>
              <input type="time" style={{ ...ui.input, marginBottom: 12 }} value={(editando.hora_inicio || "").slice(0, 5)} onChange={(ev) => setEditando({ ...editando, hora_inicio: ev.target.value || null })} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={ui.label}>Termina às</label>
              <input type="time" style={{ ...ui.input, marginBottom: 12 }} value={(editando.hora_fim || "").slice(0, 5)} onChange={(ev) => setEditando({ ...editando, hora_fim: ev.target.value || null })} />
            </div>
          </div>
          <label style={ui.label}>Como a data aparece para os membros</label>
          <input style={{ ...ui.input, marginBottom: 12 }} placeholder="Ex.: 13 e 14 de Novembro de 2026" value={editando.quando || ""} onChange={(ev) => setEditando({ ...editando, quando: ev.target.value })} />
          <label style={ui.label}>Dia da semana</label>
          <input style={{ ...ui.input, marginBottom: 12 }} placeholder="Ex.: Sexta e Sábado" value={editando.dia_semana || ""} onChange={(ev) => setEditando({ ...editando, dia_semana: ev.target.value })} />
          <label style={ui.label}>Local</label>
          <input style={{ ...ui.input, marginBottom: 12 }} placeholder="Ex.: Escritório do Ecossistema – Hangar Business Park, Torre 7, Sala 208" value={editando.local || ""}
            onChange={(ev) => setEditando({ ...editando, local: ev.target.value })} />
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 120px" }}>
              <label style={ui.label}>Vagas</label>
              <input type="number" min={1} style={{ ...ui.input, marginBottom: 4 }} placeholder="Sem limite" value={editando.vagas ?? ""}
                onChange={(ev) => setEditando({ ...editando, vagas: ev.target.value ? Number(ev.target.value) : null })} />
            </div>
            <div style={{ flex: "2 1 220px" }}>
              <label style={ui.label}>Abertura das vagas</label>
              <input type="datetime-local" style={{ ...ui.input, marginBottom: 4 }} value={paraCampo(editando.vagas_abrem_em)}
                onChange={(ev) => setEditando({ ...editando, vagas_abrem_em: doCampo(ev.target.value) })} />
            </div>
          </div>
          <div style={{ fontSize: 12.5, color: "var(--p-muted)", margin: "0 0 12px", lineHeight: 1.45 }}>
            Vagas em branco = sem limite. Abertura em branco = vagas já abertas. Quando lotar, as vagas fecham sozinhas e os próximos entram na fila de espera;
            se alguém cancelar, o 1º da fila entra automaticamente e recebe aviso no WhatsApp.
          </div>
          <label style={ui.label}>Arte e arquivos do evento (imagem, PDF, vídeo, qualquer arquivo)</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
            {(editando.midias || []).map((m, i) => (
              <div key={m.url} style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid var(--p-line)", borderRadius: 8, padding: "6px 8px", fontSize: 13 }}>
                {m.tipo.startsWith("image/") ? <img src={m.url} alt="" style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 4 }} /> : <span style={{ fontSize: 11, fontWeight: 600, color: "var(--p-muted)" }}>{(m.nome.split(".").pop() || "").toUpperCase()}</span>}
                <a href={m.url} target="_blank" rel="noreferrer" style={{ maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.nome}</a>
                <button type="button" aria-label={`Tirar ${m.nome}`} style={{ border: 0, background: "transparent", cursor: "pointer", color: "var(--p-muted)", fontSize: 16 }}
                  onClick={() => setEditando({ ...editando, midias: (editando.midias || []).filter((_, j) => j !== i) })}>×</button>
              </div>
            ))}
            <label style={{ ...ui.botaoSecundario, display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" }}>
              {enviandoVideo === "midias" ? "Enviando..." : "+ Enviar arquivo"}
              <input type="file" multiple hidden onChange={(ev) => { if (ev.target.files?.length) enviarArquivos(ev.target.files); ev.target.value = ""; }} />
            </label>
          </div>
          <div style={{ fontSize: 12.5, color: "var(--p-muted)", margin: "0 0 12px", lineHeight: 1.45 }}>
            Até 50 MB cada. A primeira imagem vira a arte do evento e já vai sugerida no anúncio do WhatsApp (como no Trello).
          </div>
          <label style={ui.label}>Vídeo do evento (aparece depois que o evento acontece)</label>
          <div style={{ display: "flex", gap: 8, marginBottom: 6 }}>
            <input style={{ ...ui.input, flex: 1 }} placeholder="Link do YouTube, do Drive ou envie o arquivo" value={editando.video_url || ""} onChange={(ev) => setEditando({ ...editando, video_url: ev.target.value })} />
            <label style={{ ...ui.botaoSecundario, display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" }}>
              {enviandoVideo === "video_url" ? "Enviando..." : "Enviar .mp4"}
              <input type="file" accept="video/mp4,video/webm" hidden onChange={(ev) => { const f = ev.target.files?.[0]; if (f) enviarVideo(f, "video_url"); ev.target.value = ""; }} />
            </label>
          </div>
          <label style={ui.label}>Trecho curto que fica rodando no card (opcional)</label>
          <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
            <input style={{ ...ui.input, flex: 1 }} placeholder="Se vazio, usa o próprio vídeo" value={editando.video_previa_url || ""} onChange={(ev) => setEditando({ ...editando, video_previa_url: ev.target.value })} />
            <label style={{ ...ui.botaoSecundario, display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" }}>
              {enviandoVideo === "video_previa_url" ? "Enviando..." : "Enviar .mp4"}
              <input type="file" accept="video/mp4,video/webm" hidden onChange={(ev) => { const f = ev.target.files?.[0]; if (f) enviarVideo(f, "video_previa_url"); ev.target.value = ""; }} />
            </label>
          </div>
          <div style={{ fontSize: 12.5, color: "var(--p-muted)", margin: "0 0 12px", lineHeight: 1.45 }}>
            Arquivo até 50 MB. Para o card ficar leve, o ideal é um trecho de 10 a 20 segundos, sem som.
          </div>
          <EditorGaleria galeria={editando.galeria} onChange={(g) => setEditando({ ...editando, galeria: g })} />
          <Caixa marcado={!!editando.inscricoes_abertas} onChange={(v) => setEditando({ ...editando, inscricoes_abertas: v })} texto="Inscrições abertas (membros podem confirmar presença)" />
          <Caixa marcado={!!editando.ativo} onChange={(v) => setEditando({ ...editando, ativo: v })} texto="Visível na agenda" />
          {msg?.tipo === "erro" && <div style={ui.erro}>{msg.texto}</div>}
          <button className="cta-btn" style={{ ...ui.botao, width: "100%", marginTop: 8 }} onClick={salvar}>Salvar</button>
        </Modal>
      )}
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* PRESENÇAS                                                           */
/* ------------------------------------------------------------------ */

function AdminPresencas() {
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [todas, setTodas] = useState<Presenca[]>([]);
  const [fila, setFila] = useState<{ id: number; evento_id: string; tipo: string; criado_em: string; nome: string }[]>([]);
  const [eventoId, setEventoId] = useState("todos");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  async function carregar() {
    setCarregando(true);
    const [{ data: ev }, { data: pr, error }] = await Promise.all([
      supabase.from("eventos").select("*").order("data_inicio"),
      supabase.from("presencas").select("id,evento_id,membro,membro_login,confirmado_em").order("confirmado_em", { ascending: false }),
    ]);
    setEventos((ev as Evento[]) || []);
    setTodas((pr as Presenca[]) || []);
    setErro(error ? "Não foi possível carregar as presenças." : "");
    const [{ data: fl }, { data: ms }] = await Promise.all([
      supabase.from("eventos_lista").select("id,evento_id,tipo,criado_em,user_id").order("criado_em"),
      supabase.from("membros").select("nome,auth_user_id").not("auth_user_id", "is", null),
    ]);
    const nomes: Record<string, string> = {};
    (ms || []).forEach((m: { nome: string; auth_user_id: string }) => { nomes[m.auth_user_id] = m.nome; });
    setFila((fl || []).map((l: { id: number; evento_id: string; tipo: string; criado_em: string; user_id: string }) => ({ ...l, nome: nomes[l.user_id] || "Membro" })));
    setCarregando(false);
  }
  useEffect(() => { carregar(); }, []);

  const porEvento = useMemo(() => {
    const t: Record<string, number> = {};
    todas.forEach((p) => { t[p.evento_id] = (t[p.evento_id] || 0) + 1; });
    return t;
  }, [todas]);

  const nomeEvento = (id: string) => {
    const e = eventos.find((x) => x.id === id);
    return e ? `${e.titulo} — ${e.quando}` : id;
  };

  const visiveis = eventoId === "todos" ? todas : todas.filter((p) => p.evento_id === eventoId);

  async function remover(p: Presenca) {
    if (!(await confirmar(`Remover a presença de "${p.membro}"?`, { ok: "Remover", perigo: true }))) return;
    await supabase.from("presencas").delete().eq("id", p.id);
    carregar();
  }

  function exportar() {
    const linhas = [["Evento", "Nome", "E-mail", "Confirmado em"], ...visiveis.map((p) => [nomeEvento(p.evento_id), p.membro, p.membro_login, dataCurta(p.confirmado_em)])];
    const csv = "\uFEFF" + linhas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `presencas-${eventoId}.csv`;
    a.click();
  }

  return (
    <main style={ui.largo}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
        <select style={{ ...ui.input, flex: "1 1 320px" }} value={eventoId} onChange={(e) => setEventoId(e.target.value)}>
          <option value="todos">Todos os eventos ({todas.length} confirmações)</option>
          {eventos.map((e) => <option key={e.id} value={e.id}>{e.titulo} — {e.quando} ({porEvento[e.id] || 0})</option>)}
        </select>
        <button style={ui.botaoSecundario} onClick={exportar} disabled={!visiveis.length}>Baixar lista (Excel)</button>
      </div>
      {erro && <div style={ui.erro}>{erro}</div>}
      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--p-accent)", marginBottom: 10 }}>{visiveis.length} presença(s) confirmada(s)</div>
      {carregando ? <div style={ui.aviso}>Carregando...</div> : visiveis.length === 0 ? <div style={ui.aviso}>Ninguém confirmou presença neste evento ainda.</div> : visiveis.map((p) => (
        <div key={p.id} style={{ ...ui.cartao, padding: "12px 18px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 240px" }}>
            <div style={{ fontWeight: 700 }}>{p.membro}</div>
            <div style={{ fontSize: 13, color: "var(--p-muted)" }}>{p.membro_login} · confirmado em {dataCurta(p.confirmado_em)}</div>
            {eventoId === "todos" && <div style={{ fontSize: 12, color: "var(--p-accent)", fontWeight: 700, marginTop: 2 }}>{nomeEvento(p.evento_id)}</div>}
          </div>
          <button style={ui.botaoPerigo} onClick={() => remover(p)}>Remover</button>
        </div>
      ))}
      {eventoId !== "todos" && ["fila", "aviso"].map((tipo) => {
        const lista = fila.filter((l) => l.evento_id === eventoId && l.tipo === tipo);
        // A fila de espera aparece sempre (mesmo vazia) para a equipe ver em que pé está (11/12/2026).
        if (!lista.length && !(tipo === "fila" && eventos.find((x) => x.id === eventoId)?.vagas)) return null;
        return (
          <div key={tipo} style={{ marginTop: 22 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: tipo === "fila" ? "var(--p-warn)" : "var(--p-muted)", marginBottom: 10 }}>
              {tipo === "fila" ? `Fila de espera (${lista.length}) · entram nesta ordem quando abrir vaga` : `Pediram aviso da abertura (${lista.length})`}
            </div>
            {!lista.length && <div style={{ ...ui.cartao, padding: "10px 18px", color: "var(--p-muted)", fontSize: 14 }}>Ninguém na fila. Quando as vagas lotarem, quem tentar confirmar entra aqui, na ordem de chegada.</div>}
            {lista.map((l, i) => (
              <div key={l.id} style={{ ...ui.cartao, padding: "10px 18px", display: "flex", gap: 12, alignItems: "center" }}>
                {tipo === "fila" && <strong style={{ color: "var(--p-warn)" }}>{i + 1}º</strong>}
                <span style={{ fontWeight: 600 }}>{l.nome}</span>
                <span style={{ fontSize: 13, color: "var(--p-muted)", marginLeft: "auto" }}>{dataCurta(l.criado_em)}</span>
              </div>
            ))}
          </div>
        );
      })}
    </main>
  );
}

/* ------------------------------------------------------------------ */

const chip: CSSProperties = { fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6, marginLeft: 8, verticalAlign: "middle" };

function Modal({ titulo, onFechar, children, largura = 460 }: { titulo: string; onFechar: () => void; children: React.ReactNode; largura?: number }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--overlay)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, zIndex: 50 }}>
      <div style={{ background: "linear-gradient(180deg,var(--p-card) 0%,var(--p-card) 100%)", borderRadius: 10, padding: "28px 24px", maxWidth: largura, width: "100%", maxHeight: "90vh", overflowY: "auto", position: "relative" }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <button onClick={onFechar} aria-label="Fechar" style={{ position: "absolute", top: 12, right: 14, border: "none", background: "none", fontSize: 26, color: "var(--p-muted)", cursor: "pointer" }}>×</button>
        <h2 style={{ fontSize: 21, fontWeight: 700, margin: "0 0 18px", color: "var(--p-text)" }}>{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

function Caixa({ marcado, onChange, texto }: { marcado: boolean; onChange: (v: boolean) => void; texto: string }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, color: "var(--p-text)", margin: "6px 0 12px", cursor: "pointer" }}>
      <input type="checkbox" checked={marcado} onChange={(e) => onChange(e.target.checked)} style={{ width: 18, height: 18, accentColor: "var(--p-accent)" }} />
      {texto}
    </label>
  );
}


// ===== Galeria do evento: dias + pastas do Google Drive (fotógrafo/videomaker) =====
type GaleriaEd = NonNullable<Evento["galeria"]>;
type DiaEd = { titulo: string; pastas: { nome: string; id: string }[] };
const idDaPasta = (t: string) => { const m = t.match(/folders\/([A-Za-z0-9_-]{10,})/) || t.match(/[?&]id=([A-Za-z0-9_-]{10,})/); return m ? m[1] : t.trim(); };
function galeriaParaSalvar(g: GaleriaEd | null | undefined) {
  if (!g) return null;
  const dias = ((g.dias || []) as DiaEd[]).map((d) => ({ titulo: d.titulo.trim(), pastas: d.pastas.filter((p) => p.id.trim()).map((p) => ({ nome: p.nome.trim() || "Fotos", id: idDaPasta(p.id) })) })).filter((d) => d.titulo && d.pastas.length);
  return dias.length ? { ...g, dias } : null;
}
function EditorGaleria({ galeria, onChange }: { galeria: GaleriaEd | null | undefined; onChange: (g: GaleriaEd | null) => void }) {
  const dias = ((galeria?.dias || []) as DiaEd[]);
  const set = (d: DiaEd[]) => onChange({ ...(galeria || {}), dias: d });
  const mudaDia = (i: number, f: (d: DiaEd) => DiaEd) => set(dias.map((d, j) => j === i ? f(d) : d));
  return (
    <div style={{ border: "1px solid var(--p-line)", borderRadius: 10, padding: "14px 14px 6px", margin: "4px 0 14px" }}>
      <div style={{ fontWeight: 600, fontSize: 14.5 }}>Galeria de fotos e vídeos</div>
      <div style={{ fontSize: 12.5, color: "var(--p-muted)", margin: "2px 0 12px", lineHeight: 1.45 }}>
        Um bloco por dia do evento. Em cada dia, cole o link da pasta do Google Drive de cada fotógrafo ou videomaker (a pasta precisa estar compartilhada por link). Depois de salvar, use "Atualizar galeria" na lista para o portal ler as fotos.
      </div>
      {dias.map((d, i) => (
        <div key={i} style={{ borderTop: i ? "1px solid var(--p-line)" : 0, paddingTop: i ? 12 : 0, marginBottom: 12 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
            <input aria-label="Nome do dia" style={{ ...ui.input, flex: 1 }} placeholder="Ex.: Dia 1 · Quinta" value={d.titulo} onChange={(e) => mudaDia(i, (x) => ({ ...x, titulo: e.target.value }))} />
            <button type="button" style={{ ...ui.botaoSecundario, minHeight: 32, fontSize: 13 }} onClick={() => set(dias.filter((_, j) => j !== i))}>Remover dia</button>
          </div>
          {d.pastas.map((p, k) => (
            <div key={k} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
              <input aria-label="Quem fotografou" style={{ ...ui.input, flex: "1 1 140px" }} placeholder="Fotógrafo ou videomaker" value={p.nome} onChange={(e) => mudaDia(i, (x) => ({ ...x, pastas: x.pastas.map((q, m) => m === k ? { ...q, nome: e.target.value } : q) }))} />
              <input aria-label="Link da pasta do Drive" style={{ ...ui.input, flex: "2 1 220px" }} placeholder="https://drive.google.com/drive/folders/…" value={p.id} onChange={(e) => mudaDia(i, (x) => ({ ...x, pastas: x.pastas.map((q, m) => m === k ? { ...q, id: e.target.value } : q) }))} />
              <button type="button" aria-label="Remover pasta" style={{ ...ui.botaoSecundario, minHeight: 32, fontSize: 13 }} onClick={() => mudaDia(i, (x) => ({ ...x, pastas: x.pastas.filter((_, m) => m !== k) }))}>Remover</button>
            </div>
          ))}
          <button type="button" style={{ ...ui.botaoSecundario, minHeight: 32, fontSize: 13 }} onClick={() => mudaDia(i, (x) => ({ ...x, pastas: [...x.pastas, { nome: "", id: "" }] }))}>+ Pasta do Drive</button>
        </div>
      ))}
      <button type="button" style={{ ...ui.botaoSecundario, minHeight: 32, fontSize: 13, marginBottom: 8 }} onClick={() => set([...dias, { titulo: `Dia ${dias.length + 1}`, pastas: [{ nome: "", id: "" }] }])}>+ Dia</button>
    </div>
  );
}

// Formulário "Dados do contrato" do membro NOVO, aberto pelo link do WhatsApp (#contrato/<código>), sem login.
// Mesmas perguntas do Google Forms "Dados do Contratante" + nacionalidade, órgão emissor, cidade, estado e sócio.
// As respostas vão para a função "contratos", que gera o contrato para a equipe revisar (e copia para o Google Forms).
import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "./supabase";
import { ui } from "./ui";

export type P = { nome: string; whatsapp: string; email: string; nacionalidade: string; estado_civil: string; profissao: string; rg: string; orgao_emissor: string; documento: string; endereco: string; cidade: string; estado: string; cep: string };
export const VAZIO: P = { nome: "", whatsapp: "", email: "", nacionalidade: "Brasileira", estado_civil: "", profissao: "", rg: "", orgao_emissor: "", documento: "", endereco: "", cidade: "", estado: "", cep: "" };
export const CAMPOS: [keyof P, string, string?][] = [
  ["nome", "Nome completo"], ["whatsapp", "Telefone/WhatsApp", "tel"], ["email", "E-mail", "email"], ["nacionalidade", "Nacionalidade"],
  ["estado_civil", "Estado civil"], ["profissao", "Profissão"], ["rg", "RG"], ["orgao_emissor", "Órgão emissor do RG (ex.: SSP-BA)"],
  ["documento", "CPF ou CNPJ"], ["endereco", "Endereço (rua, número, bairro)"], ["cidade", "Cidade"], ["estado", "Estado"], ["cep", "CEP"],
];
export const PAGAMENTOS: [string, string][] = [
  ["avista", "R$ 28.000 à vista"],
  ["cartao", "12x de R$ 3.084,45 (cartão de crédito)"],
  ["boleto", "R$ 8.000 (adesão) + 12x de R$ 1.835,00 (boleto)"],
];
// Renovação: sem taxa de adesão, só a mensalidade.
export const PAGAMENTOS_RENOVACAO: [string, string][] = [["renovacao", "12x de R$ 1.835,00 (mensalidade no boleto, sem taxa de adesão)"]];

async function chamar(corpo: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("contratos", { body: corpo });
  if (error) {
    try { const j = await (error as { context?: Response }).context?.json(); return { erro: j?.erro || "Não foi possível enviar agora. Tente de novo." }; } catch { return { erro: "Não foi possível enviar agora. Tente de novo." }; }
  }
  return data;
}

// Conferência campo a campo (05/12/2026, pedido do Rodrigo): verde = certo; vermelho = errado ou faltando, com o motivo.
const so = (v: string) => v.replace(/\D/g, "");
function cpfOk(c: string) {
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); return ((s * 10) % 11) % 10; };
  return dv(9) === +c[9] && dv(10) === +c[10];
}
function cnpjOk(c: string) {
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (n: number) => { const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < n; i++) s += +c[i] * w[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === +c[12] && dv(13) === +c[13];
}
/** null = certo; texto = o que está errado ou faltando. */
export function erroCampo(k: keyof P, valor: string): string | null {
  const v = (valor || "").trim();
  if (!v || /_{3,}/.test(v)) return "Falta preencher";
  if (k === "documento") { const d = so(v); return d.length === 11 ? (cpfOk(d) ? null : "CPF inválido: confira os números") : d.length === 14 ? (cnpjOk(d) ? null : "CNPJ inválido: confira os números") : `CPF tem 11 números e CNPJ 14 (aqui tem ${d.length})`; }
  if (k === "email") return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? null : "E-mail inválido";
  if (k === "whatsapp") { const n = so(v).length; return n >= 10 && n <= 13 ? null : "Telefone com DDD (10 ou 11 números)"; }
  if (k === "cep") return so(v).length === 8 ? null : "CEP tem 8 números";
  if (k === "nome") return v.split(/\s+/).length >= 2 ? null : "Nome completo (nome e sobrenome)";
  return null;
}
export const pessoaComErro = (p: P) => CAMPOS.some(([k]) => erroCampo(k, p[k]) !== null);

export function Pessoa({ p, onChange, titulo }: { p: P; onChange: (p: P) => void; titulo?: string }) {
  return (
    <div style={{ ...ui.cartao, padding: "20px 18px" }}>
      {titulo && <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 12 }}>{titulo}</div>}
      {CAMPOS.map(([k, r, tipo]) => {
        const erro = erroCampo(k, p[k]);
        const id = `${titulo || "p1"}-${k}`;
        return (
          <div key={k} style={{ marginBottom: 12 }}>
            <label style={ui.label} htmlFor={id}>{r} *</label>
            <input id={id} style={{ ...ui.input, borderColor: erro ? "var(--danger)" : "var(--success)", boxShadow: `inset 3px 0 0 ${erro ? "var(--danger)" : "var(--success)"}` }}
              type={tipo || "text"} value={p[k]} autoComplete="off" aria-invalid={!!erro} aria-describedby={erro ? `${id}-erro` : undefined}
              onChange={(e) => onChange({ ...p, [k]: e.target.value })} />
            <div id={`${id}-erro`} style={{ fontSize: 12.5, marginTop: 4, fontWeight: 500, color: erro ? "var(--danger)" : "var(--success)" }}>{erro ? erro : "✓ Ok"}</div>
          </div>
        );
      })}
    </div>
  );
}

function Moldura({ children, onSair }: { children: ReactNode; onSair?: () => void }) {
  return (
    <div style={{ minHeight: "100vh", background: "var(--p-bg)", color: "var(--p-text)", textAlign: "left", padding: "28px 16px 60px", boxSizing: "border-box", width: "100%" }}>
      <div style={{ maxWidth: 640, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
          <img src="/icone-192.png" alt="" style={{ width: 40, height: 40, borderRadius: 10 }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
          <div style={{ fontWeight: 700, flex: 1 }}>Ecossistema Master Business</div>
          {onSair && <button style={ui.botaoSecundario} onClick={onSair}>Sair</button>}
        </div>
        {children}
      </div>
    </div>
  );
}

export default function FormularioContrato({ token, onSair, onEnviado }: { token: string; onSair?: () => void; onEnviado?: () => void }) {
  const [estado, setEstado] = useState<"carregando" | "invalido" | "respondido" | "form" | "enviado">("carregando");
  const [p1, setP1] = useState<P>(VAZIO);
  const [p2, setP2] = useState<P>(VAZIO);
  const [socio, setSocio] = useState(false);
  const [pagamento, setPagamento] = useState("");
  const [dia, setDia] = useState("");
  const [renovacao, setRenovacao] = useState(false);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    chamar({ acao: "formulario", token }).then((r) => {
      if (!r || r.erro) { setEstado("invalido"); return; }
      if (r.respondido) { setEstado("respondido"); return; }
      setP1({ ...VAZIO, nome: r.nome || "", email: r.email || "", whatsapp: r.whatsapp || "" });
      if (r.renovacao) { setRenovacao(true); setPagamento("renovacao"); setSocio(!!r.socio); }
      setEstado("form");
    });
  }, [token]);

  async function enviar() {
    setErro("");
    const pessoas = socio ? [p1, p2] : [p1];
    for (const [i, p] of pessoas.entries()) {
      const falta = CAMPOS.find(([k]) => erroCampo(k, p[k]) !== null); // vermelho no formulário = não deixa seguir
      if (falta) { setErro(`Corrija "${falta[1]}" (${erroCampo(falta[0], p[falta[0]])})${socio ? ` do ${i + 1}º participante` : ""}.`); return; }
    }
    if (!pagamento) { setErro("Escolha a forma de pagamento."); return; }
    if ((pagamento === "boleto" || pagamento === "renovacao") && !dia) { setErro("Escolha a melhor data do boleto."); return; }
    setEnviando(true);
    const r = await chamar({ acao: "responder", token, dados: { participantes: pessoas, pagamento, dia_boleto: dia || undefined } });
    setEnviando(false);
    if (r?.erro) { setErro(r.erro); return; }
    setEstado("enviado");
    window.scrollTo(0, 0);
    if (onEnviado) window.setTimeout(onEnviado, 2500); // dentro do portal: volta para a tela do contrato em andamento
  }

  if (estado === "carregando") return <Moldura onSair={onSair}><div style={ui.aviso}>Carregando...</div></Moldura>;
  if (estado === "invalido") return <Moldura onSair={onSair}><div style={ui.aviso}>Este link não é válido ou foi cancelado. Fale com a equipe do Ecossistema.</div></Moldura>;
  if (estado === "respondido" || estado === "enviado") return (
    <Moldura onSair={onSair}>
      <div style={{ ...ui.cartao, textAlign: "center", padding: "34px 22px" }}>
        <div style={{ fontSize: 40, color: "var(--p-accent-text)" }}>✓</div>
        <h1 style={{ fontSize: 24, margin: "8px 0 10px", fontWeight: 700, color: "var(--p-text)", letterSpacing: "-0.01em" }}>{estado === "enviado" ? "Dados recebidos!" : "Você já enviou seus dados."}</h1>
        <p style={{ color: "var(--p-muted)", fontSize: 15.5, lineHeight: 1.55, margin: 0 }}>
          {renovacao
            ? "Nossa equipe vai preparar a renovação do seu contrato. Você recebe no WhatsApp o link para assinar. Seu acesso ao portal continua normal."
            : "Nossa equipe vai preparar o seu contrato. Você recebe no WhatsApp o link para assinar e, depois das assinaturas, o acesso ao portal."}
        </p>
      </div>
    </Moldura>
  );

  return (
    <Moldura onSair={onSair}>
      <h1 style={{ fontSize: 28, lineHeight: 1.15, margin: "0 0 8px", letterSpacing: "-0.02em", fontWeight: 700, color: "var(--p-text)" }}>{renovacao ? "Renovação do contrato" : "Dados do contrato"}</h1>
      <p style={{ color: "var(--p-muted)", fontSize: 15, lineHeight: 1.5, margin: "0 0 18px" }}>
        {renovacao ? "Confirme seus dados para a renovação. Na renovação não há taxa de adesão, só a mensalidade." : "Os dados abaixo serão usados para fazer o seu contrato. Confira tudo antes de enviar."}
      </p>
      <Pessoa p={p1} onChange={setP1} titulo={socio ? "1º participante" : undefined} />

      <div style={{ ...ui.cartao, padding: "16px 18px" }}>
        <label style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 600, cursor: "pointer" }}>
          <input type="checkbox" checked={socio} onChange={(e) => setSocio(e.target.checked)} style={{ width: 20, height: 20 }} />
          Vai entrar com sócio(a)?
        </label>
        <div style={{ fontSize: 13, color: "var(--p-muted)", marginTop: 6 }}>A adesão vale para até 2 participantes da mesma empresa ou casal.</div>
      </div>
      {socio && <Pessoa p={p2} onChange={setP2} titulo="2º participante" />}

      <div style={{ ...ui.cartao, padding: "20px 18px" }}>
        <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 10 }}>Forma de pagamento *</div>
        {(renovacao ? PAGAMENTOS_RENOVACAO : PAGAMENTOS).map(([v, t]) => (
          <label key={v} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", cursor: "pointer", fontSize: 15 }}>
            <input type="radio" name="pagamento" checked={pagamento === v} onChange={() => setPagamento(v)} style={{ width: 19, height: 19 }} /> {t}
          </label>
        ))}
        {pagamento === "cartao" && <div style={{ fontSize: 13, color: "var(--p-muted)", marginTop: 4 }}>No cartão, os juros da operadora já estão no valor das parcelas.</div>}
        {(pagamento === "boleto" || pagamento === "renovacao") && (
          <div style={{ marginTop: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>Melhor data do boleto *</div>
            {["05", "10", "15"].map((d) => (
              <label key={d} style={{ display: "inline-flex", alignItems: "center", gap: 8, marginRight: 18, padding: "6px 0", cursor: "pointer" }}>
                <input type="radio" name="dia" checked={dia === d} onChange={() => setDia(d)} style={{ width: 18, height: 18 }} /> Dia {d}
              </label>
            ))}
          </div>
        )}
      </div>

      {erro && <div style={ui.erro}>{erro}</div>}
      <button className="cta-btn" style={{ ...ui.botao, width: "100%", padding: "15px 22px", fontSize: 16 }} disabled={enviando} onClick={enviar}>
        {enviando ? "Enviando..." : "Enviar dados do contrato"}
      </button>
    </Moldura>
  );
}

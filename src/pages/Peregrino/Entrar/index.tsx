import React from "react";
import { whatsappLink } from "../../../utils/whatsapp";
import { useNavigate } from "react-router-dom";
import { setUserToken } from "../../../utils/auth/userSession";
import { destinoDepoisDoLogin } from "../../../utils/auth/voltar";
import { useAppMode } from "../../../utils/pwa/appMode";
import { peregrinoStyles } from "../peregrino.styles";
import { useFeatureFlags } from "../../../hooks/useFeatureFlags";
import logo from "../../../assets/logo.png";
import PasswordField from "./PasswordField";
import { TERMS_VERSION } from "../../../data/termos";

/**
 * Entrada do peregrino: entrar, criar conta e confirmar o e-mail.
 *
 * Os três passos moram na mesma tela de propósito. Quem cria a conta cai
 * direto na confirmação, e quem tenta entrar sem ter confirmado é levado para
 * lá em vez de bater numa parede — foi o motivo de o login ter um erro próprio
 * para "e-mail não confirmado".
 *
 * Com as inscrições encerradas (flag `enrollment`), ENTRAR e CRIAR CONTA
 * continuam livres (decisões de 17/12 e 23/12/2026): a conta vale o ano todo, e
 * a chave barra só a inscrição numa caminhada, que mora no Meu Caminho. A tela
 * só avisa em cima que as inscrições estão encerradas, sem esconder nada.
 */

/**
 * `forgot` e `reset` (desde 17/12/2026): "Esqueci minha senha" — pede o
 * código por e-mail e, no passo seguinte, código + senha nova numa tela só.
 */
type Step = "login" | "signup" | "confirm" | "forgot" | "reset";

const MIN_PASSWORD_LENGTH = 8;

/**
 * Aviso em cima do formulário: informa, não é erro. Entrar e criar conta
 * funcionam com as inscrições encerradas; só a inscrição espera abrir.
 */
const CLOSED_NOTICE =
  "As inscrições estão encerradas no momento. Você pode criar sua conta e entrar normalmente; a inscrição na caminhada fica disponível no Meu Caminho quando as inscrições abrirem.";

const PASSWORD_MISMATCH_MESSAGE =
  "As senhas não são iguais. Digite a mesma senha nos dois campos.";

const mismatchHint: React.CSSProperties = {
  color: "#b91c1c",
  fontSize: 13,
  margin: "6px 0 0",
};

const infoBox: React.CSSProperties = {
  background: "#eff6ff",
  border: "1px solid #bfdbfe",
  borderRadius: 8,
  padding: 12,
  color: "#1e3a8a",
  fontSize: 14,
  marginBottom: 16,
  lineHeight: 1.5,
};
const termsRow: React.CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 10,
  margin: "4px 0 16px",
  fontSize: 14,
  lineHeight: 1.5,
  cursor: "pointer",
};
const termsLink: React.CSSProperties = { fontWeight: 700, textDecoration: "underline" };
const OTP_LENGTH = 6;

const s = peregrinoStyles;


const PeregrinoEntrar: React.FC = () => {
  const navigate = useNavigate();
  // No app instalado o login é a tela de abertura: margens e logo menores para
  // o formulário inteiro caber sem rolar (pedido de 18/12/2026).
  const appMode = useAppMode();
  // Quem chegou pelo botão "Cadastrar-se" do cabeçalho já entra no passo de
  // criar conta: mostrar o formulário de login a quem disse que não tem conta é
  // fazer a pessoa procurar o link certo na tela.
  const [step, setStep] = React.useState<Step>(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("cadastro") === "1"
      ? "signup"
      : "login"
  );
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [passwordRepeat, setPasswordRepeat] = React.useState("");
  const [acceptsTerms, setAcceptsTerms] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [challengeId, setChallengeId] = React.useState("");
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [isBusy, setIsBusy] = React.useState(false);
  const { isEnabled: isEnrollmentOpen } = useFeatureFlags("enrollment");
  const isClosed = isEnrollmentOpen === false;

  // Quem entra cai na caminhada, não no cadastro: o dashboard é o que a pessoa
  // vem ver. O perfil fica a um clique, no menu da conta.
  //
  // Exceção: `?voltar=/loja` (ou /peregrinos) devolve a pessoa para onde ela
  // estava — quem entrou para fechar o carrinho não pode perder o carrinho.
  // Só caminhos internos da lista de utils/auth/voltar: aceitar qualquer
  // endereço faria do login um redirecionador para site de golpe.
  const goToDashboard = (token: string) => {
    setUserToken(token);
    navigate(destinoDepoisDoLogin(typeof window !== "undefined" ? window.location.search : ""));
  };

  const handleLogin = async () => {
    setIsBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
      };

      if (response.ok && data.token) {
        goToDashboard(data.token);
        return;
      }
      // Conta criada e nunca confirmada: leva para a confirmação em vez de
      // deixar a pessoa presa numa senha certa que não abre nada.
      if (data.error === "email_not_confirmed") {
        setCode("");
        setStep("confirm");
        setError(null);
        return;
      }
      setError("E-mail ou senha incorretos.");
    } catch {
      setError("Falha de conexão. Tente de novo.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleSignup = async () => {
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    if (password !== passwordRepeat) {
      setError(PASSWORD_MISMATCH_MESSAGE);
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          termsVersion: TERMS_VERSION,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(
          data.error === "password_too_short"
              ? `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`
              : "Não foi possível criar a conta. Confira o e-mail e tente de novo."
        );
        return;
      }
      // O servidor responde igual exista a conta ou não — de propósito, para a
      // tela não virar detector de quem já tem cadastro. Então seguimos sempre
      // para a confirmação: quem já tinha conta recebeu um e-mail avisando.
      setCode("");
      setStep("confirm");
    } catch {
      setError("Falha de conexão. Tente de novo.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirm = async () => {
    setIsBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/confirm-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // A senha vai junto (desde 17/12/2026): o servidor só confirma se ela
        // for a mesma do cadastro.
        body: JSON.stringify({ email: email.trim().toLowerCase(), code, password }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
      };

      if (response.ok && data.token) {
        goToDashboard(data.token);
        return;
      }
      setError(
        data.error === "too_many_attempts"
          ? "Muitas tentativas erradas. Comece de novo para receber outro código."
          : data.error === "password_mismatch"
            ? "A senha não é a mesma do cadastro. Confira a senha, ou volte e use “Esqueci minha senha”."
            : "Código inválido ou expirado. Confira os números e a senha."
      );
    } catch {
      setError("Falha de conexão. Tente de novo.");
    } finally {
      setIsBusy(false);
    }
  };

  /**
   * Manda outro código de confirmação. O servidor, ao receber o cadastro de
   * novo para uma conta ainda não confirmada, gera um código novo e MANTÉM a
   * senha gravada no primeiro cadastro (signup.ts) — quem não lembra dela usa
   * "Esqueci minha senha", que também confirma o e-mail.
   */
  const handleResendConfirmation = async () => {
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError("Volte, digite seu e-mail e a senha de novo, e peça outro código.");
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      if (!response.ok) {
        setNotice(null);
        setError("Não foi possível mandar outro código agora. Tente de novo em instantes.");
        return;
      }
      setCode("");
      setNotice(
        "Mandamos outro código, que substitui o anterior. Se você pediu há menos de 1 minuto, use o último que chegou."
      );
    } catch {
      setError("Falha de conexão. Tente de novo.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleForgot = async () => {
    setIsBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        challengeId?: string;
        error?: string;
      };
      if (response.status === 429) {
        setError("Muitos pedidos seguidos. Espere alguns minutos e tente de novo.");
        return;
      }
      if (!response.ok || !data.challengeId) {
        setError("Não foi possível pedir o código. Confira o e-mail e tente de novo.");
        return;
      }
      // A resposta é a mesma exista a conta ou não (de propósito). Por isso a
      // frase diz "se houver conta", e não "enviamos".
      setChallengeId(data.challengeId);
      setCode("");
      setPassword("");
      setStep("reset");
    } catch {
      setError("Falha de conexão. Tente de novo.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleReset = async () => {
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId, code, newPassword: password }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
      };
      if (response.ok && data.token) {
        goToDashboard(data.token);
        return;
      }
      setError(
        data.error === "too_many_attempts"
          ? "Muitas tentativas erradas. Peça um código novo."
          : data.error === "password_too_short"
            ? `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`
            : "Código inválido ou expirado. Confira os números ou peça um código novo."
      );
    } catch {
      setError("Falha de conexão. Tente de novo.");
    } finally {
      setIsBusy(false);
    }
  };

  const emailOk = email.includes("@") && email.includes(".");
  const canLogin = emailOk && password.length > 0;
  const canSignup =
    emailOk &&
    password.length >= MIN_PASSWORD_LENGTH &&
    passwordRepeat.length > 0 &&
    acceptsTerms;
  // A dica "não são iguais" só aparece quando a pessoa já digitou o bastante
  // para comparar: avisar a cada letra do segundo campo seria barulho.
  const showMismatch =
    step === "signup" &&
    passwordRepeat.length > 0 &&
    passwordRepeat.length >= password.length &&
    passwordRepeat !== password;
  const canConfirm = code.length === OTP_LENGTH && password.length > 0;
  const canReset = code.length === OTP_LENGTH && password.length >= MIN_PASSWORD_LENGTH;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isBusy) return;
    if (step === "login" && canLogin) handleLogin();
    if (step === "signup" && canSignup) handleSignup();
    if (step === "confirm" && canConfirm) handleConfirm();
    if (step === "forgot" && emailOk) handleForgot();
    if (step === "reset" && canReset) handleReset();
  };

  const backToLogin = () => {
    setStep("login");
    setError(null);
    setNotice(null);
    setCode("");
    setPassword("");
    setPasswordRepeat("");
  };

  return (
    <div style={appMode ? { ...s.centered, padding: "16px 16px" } : s.centered}>
      <form style={appMode ? { ...s.card, padding: "24px 20px" } : s.card} onSubmit={submit}>
        <img
          src={logo}
          alt="Caminho do Perdão"
          style={appMode ? { ...s.logo, width: 64, marginBottom: 12 } : s.logo}
        />
        {step === "confirm" ? (
          <>
            <h1 style={s.title}>Confirme seu e-mail</h1>
            <p style={s.help}>
              Enviamos um código de 6 dígitos para <strong>{email}</strong>. Ele vale por
              30 minutos. Não achou? Confira o lixo eletrônico.
            </p>
            {error && <div style={s.error}>{error}</div>}
            <div style={s.field}>
              <label style={s.label} htmlFor="otp">
                Código
              </label>
              <input
                id="otp"
                style={s.otpInput}
                value={code}
                onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, OTP_LENGTH))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
              />
            </div>
            <div style={s.field}>
              <label style={s.label} htmlFor="confirm-password">
                Sua senha
              </label>
              <PasswordField
                id="confirm-password"
                value={password}
                onChange={setPassword}
                autoComplete="current-password"
              />
            </div>
            <button
              type="submit"
              style={{ ...s.primaryButton, ...(canConfirm && !isBusy ? {} : s.buttonOff) }}
              disabled={!canConfirm || isBusy}
            >
              {isBusy ? "Confirmando..." : "Confirmar"}
            </button>
            {notice && <p style={s.help}>{notice}</p>}
            <button type="button" style={s.linkButton} onClick={handleResendConfirmation} disabled={isBusy}>
              Não chegou? Mandar outro código
            </button>
            <button type="button" style={s.linkButton} onClick={backToLogin}>
              Voltar
            </button>
          </>
        ) : step === "forgot" ? (
          <>
            <h1 style={s.title}>Esqueci minha senha</h1>
            <p style={s.help}>
              Digite o e-mail da sua conta. Se ele estiver cadastrado, mandamos um código de 6
              dígitos para você criar uma senha nova.
            </p>
            {error && <div style={s.error}>{error}</div>}
            <div style={s.field}>
              <label style={s.label} htmlFor="forgot-email">
                E-mail
              </label>
              <input
                id="forgot-email"
                style={s.input}
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="seu@email.com"
              />
            </div>
            <button
              type="submit"
              style={{ ...s.primaryButton, ...(emailOk && !isBusy ? {} : s.buttonOff) }}
              disabled={!emailOk || isBusy}
            >
              {isBusy ? "Enviando..." : "Mandar código"}
            </button>
            <button type="button" style={s.linkButton} onClick={backToLogin}>
              Voltar
            </button>
          </>
        ) : step === "reset" ? (
          <>
            <h1 style={s.title}>Crie uma senha nova</h1>
            <p style={s.help}>
              Se <strong>{email}</strong> tiver conta, o código chegou por e-mail e vale por 10
              minutos. Não achou? Confira o lixo eletrônico.
            </p>
            {error && <div style={s.error}>{error}</div>}
            <div style={s.field}>
              <label style={s.label} htmlFor="reset-otp">
                Código
              </label>
              <input
                id="reset-otp"
                style={s.otpInput}
                value={code}
                onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, OTP_LENGTH))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
              />
            </div>
            <div style={s.field}>
              <label style={s.label} htmlFor="reset-password">
                Senha nova
              </label>
              <PasswordField
                id="reset-password"
                value={password}
                onChange={setPassword}
                autoComplete="new-password"
                placeholder={`Pelo menos ${MIN_PASSWORD_LENGTH} caracteres`}
              />
            </div>
            <button
              type="submit"
              style={{ ...s.primaryButton, ...(canReset && !isBusy ? {} : s.buttonOff) }}
              disabled={!canReset || isBusy}
            >
              {isBusy ? "Salvando..." : "Salvar senha e entrar"}
            </button>
            <button
              type="button"
              style={s.linkButton}
              onClick={() => {
                setStep("forgot");
                setError(null);
                setCode("");
              }}
            >
              Pedir outro código
            </button>
            <button type="button" style={s.linkButton} onClick={backToLogin}>
              Voltar
            </button>
          </>
        ) : (
          <>
            <h1 style={s.title}>{step === "login" ? "Entrar" : "Criar conta"}</h1>
            {isClosed && (
              <div style={infoBox} role="status">
                {CLOSED_NOTICE}
              </div>
            )}
            {/* No app, com o aviso de inscrições encerradas na tela, esta linha
                repete o aviso e empurra o formulário para baixo da dobra. */}
            {!(appMode && isClosed) && (
              <p style={s.help}>
                {step === "login"
                  ? "Entre para ver sua inscrição, seu histórico e seu credenciamento."
                  : "Sua conta guarda suas inscrições e sua caminhada ao longo dos anos."}
              </p>
            )}
            {error && <div style={s.error}>{error}</div>}

            <div style={s.field}>
              <label style={s.label} htmlFor="email">
                E-mail
              </label>
              <input
                id="email"
                style={s.input}
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="seu@email.com"
              />
            </div>

            <div style={s.field}>
              <label style={s.label} htmlFor="password">
                Senha
              </label>
              <PasswordField
                // `key`: trocar entre entrar e criar conta volta a esconder a senha.
                key={step}
                id="password"
                value={password}
                onChange={value => {
                  setPassword(value);
                  if (error === PASSWORD_MISMATCH_MESSAGE) setError(null);
                }}
                autoComplete={step === "login" ? "current-password" : "new-password"}
                placeholder={
                  step === "login" ? "Sua senha" : `Pelo menos ${MIN_PASSWORD_LENGTH} caracteres`
                }
              />
            </div>

            {/* Confirmar senha (23/12/2026): só no cadastro. Errar uma letra da
                senha no celular deixava a pessoa com uma conta que ela não
                sabia abrir. */}
            {step === "signup" && (
              <div style={s.field}>
                <label style={s.label} htmlFor="password-repeat">
                  Confirmar senha
                </label>
                <PasswordField
                  id="password-repeat"
                  value={passwordRepeat}
                  onChange={value => {
                    setPasswordRepeat(value);
                    if (error === PASSWORD_MISMATCH_MESSAGE) setError(null);
                  }}
                  autoComplete="new-password"
                  placeholder="Digite a senha de novo"
                  invalid={showMismatch}
                  describedBy={showMismatch ? "password-repeat-hint" : undefined}
                />
                {showMismatch && (
                  <p id="password-repeat-hint" style={mismatchHint} role="alert">
                    As senhas não são iguais.
                  </p>
                )}
              </div>
            )}

            {step === "signup" && (
              <label style={termsRow}>
                <input
                  type="checkbox"
                  style={{ width: 20, height: 20, flexShrink: 0, margin: "1px 0 0" }}
                  checked={acceptsTerms}
                  onChange={e => setAcceptsTerms(e.target.checked)}
                />
                <span>
                  Li e aceito os{" "}
                  <a href="/termos" target="_blank" rel="noopener noreferrer" style={termsLink}>
                    Termos de Uso
                  </a>{" "}
                  e li a{" "}
                  <a href="/privacidade" target="_blank" rel="noopener noreferrer" style={termsLink}>
                    Política de Privacidade
                  </a>
                  .
                </span>
              </label>
            )}

            <button
              type="submit"
              style={{
                ...s.primaryButton,
                ...((step === "login" ? canLogin : canSignup) && !isBusy ? {} : s.buttonOff),
              }}
              disabled={(step === "login" ? !canLogin : !canSignup) || isBusy}
            >
              {isBusy
                ? step === "login"
                  ? "Entrando..."
                  : "Criando..."
                : step === "login"
                  ? "Entrar"
                  : "Criar conta"}
            </button>

            <button
              type="button"
              style={s.linkButton}
              onClick={() => {
                setStep(step === "login" ? "signup" : "login");
                setError(null);
                setPassword("");
                setPasswordRepeat("");
              }}
            >
              {step === "login" ? "Não tenho conta — criar agora" : "Já tenho conta — entrar"}
            </button>
            {step === "login" && (
              <button
                type="button"
                style={s.linkButton}
                onClick={() => {
                  setStep("forgot");
                  setError(null);
                  setPassword("");
                }}
              >
                Esqueci minha senha
              </button>
            )}
          </>
        )}
        <p style={{ ...s.help, margin: "18px 0 0", textAlign: "center" }}>
          Não conseguiu entrar?{" "}
          <a
            href={whatsappLink("Olá! Preciso de ajuda para entrar na minha conta no site.")}
            target="_blank"
            rel="noopener noreferrer nofollow"
            style={{ color: "inherit", fontWeight: 700, textDecoration: "underline" }}
          >
            Fale no WhatsApp
          </a>
        </p>
      </form>
    </div>
  );
};

export default PeregrinoEntrar;

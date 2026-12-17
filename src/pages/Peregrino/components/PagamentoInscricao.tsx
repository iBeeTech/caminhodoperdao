import React from "react";
import { theme } from "../../../styles/theme";
import {
  MyRegistration,
  RegistrationPayment,
  SessionExpiredError,
  fetchMyRegistration,
  messageForError,
  requestRegistrationPayment,
} from "../api";

/**
 * O pagamento da inscrição pendente (desde 17/12/2026).
 *
 * O servidor decide o checkout pela env PAYMENT_CHECKOUT; a tela só obedece ao
 * que vem na cobrança:
 * - `pix` → QR code e copia-e-cola da Woovi, na própria tela;
 * - `checkoutUrl` → botão para a página de pagamento do gateway de cartão.
 *
 * Sem cobrança (venceu, ou falhou na hora de gerar) aparece "Gerar pagamento",
 * que pede uma nova. Enquanto há PIX na tela, a inscrição é reconsultada de
 * tempos em tempos: a confirmação chega pelo webhook, e a pessoa vê "Paga" sem
 * precisar recarregar.
 */

const c = theme.colors;

const styles: Record<string, React.CSSProperties> = {
  box: {
    marginTop: 12,
    padding: "14px 16px",
    borderRadius: theme.radius.md,
    border: `1px solid ${c.goldDark}`,
    background: c.goldSoft,
    color: c.text,
    fontSize: 14,
    lineHeight: 1.6,
  },
  title: { margin: "0 0 6px", fontWeight: 700 },
  qr: { display: "block", width: 200, height: 200, margin: "10px auto", background: "#fff" },
  copyRow: { display: "flex", gap: 8, alignItems: "stretch", marginTop: 8, flexWrap: "wrap" },
  copyInput: {
    flex: "1 1 220px",
    minWidth: 0,
    padding: "8px 10px",
    borderRadius: theme.radius.sm,
    border: `1px solid ${c.border}`,
    fontSize: 12,
    fontFamily: "monospace",
  },
  button: {
    padding: "10px 18px",
    borderRadius: theme.radius.pill,
    border: "none",
    background: c.primary,
    color: c.surface,
    fontWeight: 700,
    cursor: "pointer",
    textDecoration: "none",
    display: "inline-block",
  },
  small: { margin: "8px 0 0", fontSize: 12, color: c.muted },
  error: { marginTop: 8, color: c.error, fontSize: 13 },
};

function formatPrice(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** O retorno da página do gateway de cartão (`/dashboard?pagamento=...`). */
function readReturnFromCheckout(): "aprovado" | "pendente" | "recusado" | null {
  const value = new URLSearchParams(window.location.search).get("pagamento");
  return value === "aprovado" || value === "pendente" || value === "recusado" ? value : null;
}

const POLL_MS = 10_000;

interface Props {
  payment: RegistrationPayment | null;
  /** Erro da última tentativa de gerar a cobrança (ex.: valor não configurado). */
  initialError?: string | null;
  onRegistrationChanged: (data: MyRegistration) => void;
  onSessionExpired: () => void;
}

const PagamentoInscricao: React.FC<Props> = ({
  payment,
  initialError,
  onRegistrationChanged,
  onSessionExpired,
}) => {
  const [current, setCurrent] = React.useState<RegistrationPayment | null>(payment);
  const [error, setError] = React.useState<string | null>(
    initialError ? messageForError(new Error(initialError)) : null
  );
  const [isBusy, setIsBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const checkoutReturn = React.useMemo(readReturnFromCheckout, []);

  React.useEffect(() => setCurrent(payment), [payment]);

  // Reconsulta enquanto há cobrança aberta: quando o webhook marcar PAID, o
  // cartão da inscrição troca sozinho para "Paga".
  React.useEffect(() => {
    if (!current) return;
    const id = window.setInterval(async () => {
      try {
        const refreshed = await fetchMyRegistration();
        if (refreshed.registration?.status !== "PENDING") onRegistrationChanged(refreshed);
      } catch (pollError) {
        if (pollError instanceof SessionExpiredError) onSessionExpired();
      }
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [current, onRegistrationChanged, onSessionExpired]);

  const generate = async () => {
    setIsBusy(true);
    setError(null);
    try {
      const result = await requestRegistrationPayment();
      setCurrent(result.payment);
      if (result.paymentError) setError(messageForError(new Error(result.paymentError)));
    } catch (requestError) {
      if (requestError instanceof SessionExpiredError) {
        onSessionExpired();
        return;
      }
      setError(messageForError(requestError));
    } finally {
      setIsBusy(false);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div style={styles.box} role="region" aria-label="Pagamento da inscrição">
      <p style={styles.title}>Sua vaga está reservada. Falta o pagamento.</p>

      {checkoutReturn === "aprovado" && (
        <p style={{ margin: "0 0 8px" }}>
          O pagamento foi aprovado. A confirmação aqui pode levar alguns minutos.
        </p>
      )}
      {checkoutReturn === "pendente" && (
        <p style={{ margin: "0 0 8px" }}>
          O pagamento ainda está sendo processado. Assim que for confirmado, sua inscrição
          aparece como paga.
        </p>
      )}
      {checkoutReturn === "recusado" && (
        <p style={{ margin: "0 0 8px" }}>
          O pagamento não foi aprovado. Você pode tentar de novo, com outro cartão ou outra forma
          de pagamento.
        </p>
      )}

      {current?.pix && (
        <>
          <p style={{ margin: 0 }}>
            Pague <strong>{formatPrice(current.amountCents)}</strong> com PIX. Abra o app do seu
            banco e leia o QR code, ou use o “copia e cola”.
          </p>
          {current.pix.qrCodeImage && (
            <img style={styles.qr} src={current.pix.qrCodeImage} alt="QR code do PIX da inscrição" />
          )}
          <div style={styles.copyRow}>
            <input
              style={styles.copyInput}
              value={current.pix.brcode}
              readOnly
              aria-label="Código PIX copia e cola"
              onFocus={event => event.currentTarget.select()}
            />
            <button type="button" style={styles.button} onClick={() => copy(current.pix!.brcode)}>
              {copied ? "Copiado!" : "Copiar código"}
            </button>
          </div>
          <p style={styles.small}>
            O PIX vale até{" "}
            {new Date(current.pix.expiresAt).toLocaleString("pt-BR", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}
            . Depois disso a vaga volta a ficar livre. A confirmação aparece aqui sozinha, em
            poucos minutos.
          </p>
        </>
      )}

      {current?.checkoutUrl && (
        <>
          <p style={{ margin: "0 0 10px" }}>
            Valor: <strong>{formatPrice(current.amountCents)}</strong>. O pagamento com cartão é
            feito numa página segura de pagamento; o número do cartão não passa pelo nosso site.
          </p>
          <a style={styles.button} href={current.checkoutUrl} rel="noopener noreferrer">
            Ir para o pagamento
          </a>
          <p style={styles.small}>O link vale por 24 horas. Depois disso a vaga volta a ficar livre.</p>
        </>
      )}

      {!current && (
        <>
          <p style={{ margin: "0 0 10px" }}>
            Ainda não há pagamento gerado para a sua inscrição (ou o anterior venceu).
          </p>
          <button type="button" style={styles.button} onClick={generate} disabled={isBusy}>
            {isBusy ? "Gerando..." : "Gerar pagamento"}
          </button>
        </>
      )}

      {error && <div style={styles.error}>{error}</div>}
    </div>
  );
};

export default PagamentoInscricao;

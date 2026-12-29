import React from "react";
import { openingLabel } from "../../../data/walksMerge";
import { theme } from "../../../styles/theme";
import CredencialQr from "./CredencialQr";
import { keepOnlyDependents } from "../../../utils/checkin/myQrCache";
import { emailFromUserToken, getUserToken } from "../../../utils/auth/userSession";
import DependenteFormModal from "./DependenteFormModal";
import { RegistrationPayment, SessionExpiredError } from "../api";
import {
  Dependent,
  DependentForm,
  DependentRegistrationResult,
  EMPTY_DEPENDENT,
  MyDependents,
  cancelDependentRegistration,
  createDependent,
  dependentErrorMessage,
  dependentTransferAction,
  fetchDependents,
  formFromDependent,
  registerDependents,
  removeDependent,
  requestDependentPayment,
  updateDependent,
} from "../dependentesApi";

/**
 * "Inscrever outras pessoas", no Meu Caminho (migration 046).
 *
 * Para quem não consegue se inscrever sozinho — o caso que motivou o pedido
 * são os idosos. Quem tem conta cadastra a pessoa e faz a inscrição por ela,
 * indo junto ou não. A própria inscrição do titular continua no cartão de
 * cima (`InscricaoCard`); este cartão cuida só das outras pessoas.
 *
 * Cada pessoa é uma inscrição inteira: vaga, número, QR code e PIX próprios.
 * Por isso a tela mostra, para cada uma, o mesmo que o titular vê da dele:
 * pagar, ver o QR, cancelar e passar a vaga adiante.
 */

const c = theme.colors;

const styles: Record<string, React.CSSProperties> = {
  card: {
    background: c.surface,
    border: `1px solid ${c.border}`,
    borderRadius: theme.radius.lg,
    padding: "20px 16px",
    marginTop: 22,
    boxShadow: theme.shadows.sm,
    overflowWrap: "anywhere",
  },
  title: { color: c.primary, fontSize: 17, fontWeight: 800, margin: 0 },
  help: { color: c.muted, fontSize: 13, lineHeight: 1.6, margin: "6px 0 0" },
  person: {
    marginTop: 14,
    padding: "14px 14px",
    borderRadius: theme.radius.md,
    border: `1px solid ${c.border}`,
    background: c.background,
  },
  personHead: { display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "baseline" },
  personName: { color: c.text, fontSize: 16, fontWeight: 800, margin: 0 },
  personMeta: { color: c.muted, fontSize: 13, margin: "2px 0 0" },
  status: {
    display: "inline-block",
    padding: "0.2rem 0.7rem",
    borderRadius: 999,
    fontWeight: 800,
    fontSize: 12,
  },
  statusPending: { background: "#fffbeb", color: "#92400e", border: "1px solid #fde68a" },
  statusPaid: { background: "#f0fdf4", color: "#14532d", border: "1px solid #bbf7d0" },
  statusCanceled: { background: "#fef2f2", color: "#7f1d1d", border: "1px solid #fecaca" },
  statusNone: { background: c.surface, color: c.muted, border: `1px solid ${c.border}` },
  minor: {
    display: "inline-block",
    marginLeft: 6,
    padding: "0.05rem 0.5rem",
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 800,
    background: "#eef2ff",
    color: "#3730a3",
    border: "1px solid #c7d2fe",
  },
  links: { display: "flex", gap: 14, flexWrap: "wrap", marginTop: 10 },
  link: {
    background: "none",
    border: "none",
    color: c.secondary,
    textDecoration: "underline",
    fontSize: 14,
    cursor: "pointer",
    padding: "4px 0",
  },
  dangerLink: {
    background: "none",
    border: "none",
    color: "#b91c1c",
    textDecoration: "underline",
    fontSize: 14,
    cursor: "pointer",
    padding: "4px 0",
  },
  pay: {
    marginTop: 12,
    padding: "12px 14px",
    borderRadius: theme.radius.md,
    border: `1px solid ${c.goldDark}`,
    background: c.goldSoft,
    color: c.text,
    fontSize: 14,
    lineHeight: 1.6,
  },
  qr: { display: "block", width: 200, height: 200, maxWidth: "100%", margin: "10px auto", background: "#fff" },
  copyRow: { display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" },
  copyInput: {
    flex: "1 1 200px",
    minWidth: 0,
    padding: "8px 10px",
    borderRadius: theme.radius.sm,
    border: `1px solid ${c.border}`,
    fontSize: 12,
    fontFamily: "monospace",
  },
  smallButton: {
    padding: "10px 16px",
    borderRadius: theme.radius.pill,
    border: "none",
    background: c.primary,
    color: c.surface,
    fontWeight: 700,
    cursor: "pointer",
  },
  primary: {
    marginTop: 16,
    padding: "0.8rem 1.2rem",
    borderRadius: theme.radius.sm,
    border: "none",
    background: `linear-gradient(150deg, ${c.gold} 0%, ${c.goldDark} 100%)`,
    color: "#4a3105",
    fontWeight: 800,
    fontSize: "1rem",
    cursor: "pointer",
    maxWidth: "100%",
  },
  ghost: {
    marginTop: 14,
    padding: "0.7rem 1.1rem",
    borderRadius: theme.radius.sm,
    border: `1px solid ${c.border}`,
    background: c.surface,
    color: c.text,
    fontWeight: 700,
    fontSize: "0.95rem",
    cursor: "pointer",
  },
  off: { opacity: 0.55, cursor: "not-allowed" },
  section: {
    marginTop: 20,
    paddingTop: 16,
    borderTop: `1px solid ${c.border}`,
  },
  sectionTitle: { color: c.primary, fontSize: 15, fontWeight: 800, margin: 0 },
  checkRow: { display: "flex", alignItems: "flex-start", gap: 8, fontSize: 14, color: c.text, lineHeight: 1.5, marginTop: 10 },
  checkbox: { width: 20, height: 20, marginTop: 1, flexShrink: 0 },
  sub: { marginLeft: 28, marginTop: 4, fontSize: 13, color: c.muted, display: "flex", gap: 6, alignItems: "center" },
  summary: {
    marginTop: 14,
    padding: "10px 12px",
    borderRadius: theme.radius.md,
    background: c.background,
    border: `1px solid ${c.border}`,
    fontSize: 14,
    color: c.text,
    lineHeight: 1.6,
  },
  soon: {
    marginTop: 14,
    padding: "12px 14px",
    borderRadius: theme.radius.md,
    background: c.background,
    border: `1px dashed ${c.border}`,
    color: c.muted,
    fontSize: 13,
    lineHeight: 1.6,
  },
  error: {
    marginTop: 12,
    padding: 12,
    borderRadius: theme.radius.sm,
    background: "#fef2f2",
    border: `1px solid ${c.warning}`,
    color: c.warningText,
    fontSize: 14,
  },
  result: { margin: "6px 0 0", fontSize: 14, lineHeight: 1.5 },
  inlineBox: {
    marginTop: 12,
    padding: "12px 14px",
    borderRadius: theme.radius.md,
    background: c.surface,
    border: `1px solid ${c.border}`,
    fontSize: 14,
    lineHeight: 1.6,
  },
  input: {
    width: "100%",
    padding: "0.6rem 0.75rem",
    borderRadius: theme.radius.sm,
    border: `1px solid ${c.border}`,
    fontSize: 16,
    boxSizing: "border-box",
    marginTop: 6,
  },
  code: {
    fontSize: 24,
    fontWeight: 800,
    letterSpacing: 5,
    color: c.primary,
    fontFamily: "monospace",
    margin: "6px 0",
    textAlign: "center",
  },
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Aguardando pagamento",
  PAID: "Inscrição confirmada",
  CANCELED: "Inscrição cancelada",
};

function statusStyle(status: string | null): React.CSSProperties {
  if (status === "PAID") return { ...styles.status, ...styles.statusPaid };
  if (status === "CANCELED") return { ...styles.status, ...styles.statusCanceled };
  if (status === "PENDING") return { ...styles.status, ...styles.statusPending };
  return { ...styles.status, ...styles.statusNone };
}

function formatPrice(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function firstName(name: string): string {
  return name.trim().split(" ")[0] || name;
}

const POLL_MS = 10_000;

/** PIX de uma pessoa: QR, copia-e-cola e validade, ou "Gerar pagamento". */
const PagamentoDependente: React.FC<{
  name: string;
  payment: RegistrationPayment | null;
  onGenerate: () => Promise<void>;
}> = ({ name, payment, onGenerate }) => {
  const [copied, setCopied] = React.useState(false);
  const [isBusy, setIsBusy] = React.useState(false);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  if (!payment) {
    return (
      <div style={styles.pay}>
        <p style={{ margin: "0 0 10px" }}>
          A vaga de {firstName(name)} está reservada, mas ainda não há PIX gerado (ou o anterior venceu).
        </p>
        <button
          type="button"
          style={styles.smallButton}
          disabled={isBusy}
          onClick={async () => {
            setIsBusy(true);
            try {
              await onGenerate();
            } finally {
              setIsBusy(false);
            }
          }}
        >
          {isBusy ? "Gerando..." : "Gerar pagamento"}
        </button>
      </div>
    );
  }

  return (
    <div style={styles.pay} role="region" aria-label={`Pagamento da inscrição de ${name}`}>
      <p style={{ margin: 0 }}>
        Pague <strong>{formatPrice(payment.amountCents)}</strong> com PIX pela inscrição de{" "}
        <strong>{firstName(name)}</strong>.
      </p>
      {payment.pix.qrCodeImage && (
        <img style={styles.qr} src={payment.pix.qrCodeImage} alt={`QR code do PIX da inscrição de ${name}`} />
      )}
      <div style={styles.copyRow}>
        <input
          style={styles.copyInput}
          value={payment.pix.brcode}
          readOnly
          aria-label={`Código PIX copia e cola da inscrição de ${name}`}
          onFocus={event => event.currentTarget.select()}
        />
        <button type="button" style={styles.smallButton} onClick={() => copy(payment.pix.brcode)}>
          {copied ? "Copiado!" : "Copiar código"}
        </button>
      </div>
      <p style={{ margin: "8px 0 0", fontSize: 12, color: c.muted }}>
        Vale até {formatDate(payment.pix.expiresAt)}. Depois disso a vaga volta a ficar livre. A
        confirmação aparece aqui sozinha.
      </p>
    </div>
  );
};

interface Props {
  onSessionExpired: () => void;
}

type FormState = { mode: "new" } | { mode: "edit"; dependent: Dependent } | null;

const DependentesCard: React.FC<Props> = ({ onSessionExpired }) => {
  const [data, setData] = React.useState<MyDependents | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [formState, setFormState] = React.useState<FormState>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [isBusy, setIsBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [selected, setSelected] = React.useState<Record<string, boolean>>({});
  const [sleep, setSleep] = React.useState<Record<string, boolean>>({});
  const [acceptsTerms, setAcceptsTerms] = React.useState(false);
  const [authorized, setAuthorized] = React.useState(false);
  const [results, setResults] = React.useState<DependentRegistrationResult[] | null>(null);

  const [transferFor, setTransferFor] = React.useState<string | null>(null);
  const [toName, setToName] = React.useState("");
  const [isDonation, setIsDonation] = React.useState(false);

  const handleError = React.useCallback(
    (caught: unknown, setter: (message: string) => void) => {
      if (caught instanceof SessionExpiredError) {
        onSessionExpired();
        return;
      }
      setter(dependentErrorMessage(caught));
    },
    [onSessionExpired]
  );

  const reload = React.useCallback(async () => {
    try {
      setData(await fetchDependents());
      setLoadError(null);
    } catch (caught) {
      handleError(caught, () => setLoadError("Não foi possível carregar as pessoas que você inscreve."));
    }
  }, [handleError]);

  React.useEffect(() => {
    reload();
  }, [reload]);

  // Enquanto houver PIX em aberto, reconsulta: o webhook confirma o pagamento
  // e a pessoa vê "confirmada" e o QR sem recarregar a página.
  const hasOpenPix = Boolean(
    data?.dependents.some(dep => dep.registration?.status === "PENDING" && dep.registration.payment)
  );
  React.useEffect(() => {
    if (!hasOpenPix) return;
    const id = window.setInterval(reload, POLL_MS);
    return () => window.clearInterval(id);
  }, [hasOpenPix, reload]);

  // A cópia sem sinal (/meu-qr) de cada dependente só vale enquanto a
  // inscrição dele estiver paga: quem cancelou, transferiu ou saiu da lista e
  // nunca mais abriu /meu-qr com internet não pode aparecer lá com QR velho.
  const paidKey = data
    ? data.dependents
        .filter(dep => dep.registration?.status === "PAID" && dep.registration.checkinToken)
        .map(dep => dep.id)
        .join(",")
    : null;
  React.useEffect(() => {
    if (paidKey === null) return;
    const email = emailFromUserToken(getUserToken());
    if (email) keepOnlyDependents(email, new Set(paidKey ? paidKey.split(",") : []));
  }, [paidKey]);

  if (loadError) {
    return (
      <section style={styles.card}>
        <h2 style={styles.title}>Inscrever outras pessoas</h2>
        <div style={styles.error}>{loadError}</div>
      </section>
    );
  }
  if (!data) return null;

  const edition = `${data.walkLabel} ${data.eventYear}`;
  // Dono das cópias sem sinal dos QRs (ver myQrCache).
  const ownerEmail = emailFromUserToken(getUserToken());
  const isActive = (dep: Dependent) =>
    dep.registration !== null && dep.registration.status !== "CANCELED";
  const eligible = data.dependents.filter(dep => !isActive(dep));
  const chosen = eligible.filter(dep => selected[dep.id]);
  const totalCents = chosen.reduce((sum, dep) => {
    const price = sleep[dep.id] ? data.monasteryPriceCents ?? data.priceCents : data.priceCents;
    return sum + (price ?? 0);
  }, 0);

  const saveForm = async (form: DependentForm, cpf: string, confirmsAuthorization: boolean) => {
    setIsBusy(true);
    setFormError(null);
    try {
      if (formState?.mode === "edit") {
        await updateDependent(formState.dependent.id, form);
      } else {
        await createDependent({ dependent: form, cpf, confirmsAuthorization });
      }
      setFormState(null);
      await reload();
    } catch (caught) {
      handleError(caught, setFormError);
    } finally {
      setIsBusy(false);
    }
  };

  const run = async (action: () => Promise<unknown>) => {
    setIsBusy(true);
    setError(null);
    try {
      await action();
      await reload();
    } catch (caught) {
      handleError(caught, setError);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRemove = (dep: Dependent) => {
    if (!window.confirm(`Remover ${dep.name} da sua lista? Os dados dela serão apagados.`)) return;
    run(() => removeDependent(dep.id));
  };

  const handleCancel = (dep: Dependent) => {
    const paid = dep.registration?.status === "PAID";
    const message = paid
      ? `Cancelar a inscrição de ${dep.name}? A vaga fica livre na hora, e a devolução do valor vai para a chave PIX do SEU cadastro, feita pela organização.`
      : `Cancelar a inscrição de ${dep.name}? O PIX em aberto deixa de valer e a vaga fica livre.`;
    if (!window.confirm(message)) return;
    run(() => cancelDependentRegistration(dep.id));
  };

  const handleRegister = async () => {
    setIsBusy(true);
    setError(null);
    setResults(null);
    try {
      const response = await registerDependents({
        people: chosen.map(dep => ({ dependentId: dep.id, sleepAtMonastery: Boolean(sleep[dep.id]) })),
        acceptsTerms,
        confirmsAuthorization: authorized,
      });
      setResults(response.results);
      setSelected({});
      setSleep({});
      setAcceptsTerms(false);
      setAuthorized(false);
      await reload();
    } catch (caught) {
      handleError(caught, setError);
    } finally {
      setIsBusy(false);
    }
  };

  const startTransfer = (dep: Dependent) => {
    setTransferFor(dep.id);
    setToName("");
    setIsDonation(false);
  };

  const canRegister =
    !isBusy && chosen.length > 0 && acceptsTerms && authorized && chosen.length <= data.spotsLeft;

  return (
    <section style={styles.card} aria-labelledby="dependentes-title">
      <h2 id="dependentes-title" style={styles.title}>
        Inscrever outras pessoas — {edition}
      </h2>
      <p style={styles.help}>
        Para quem não consegue se inscrever sozinho, como pais e avós: cadastre a pessoa aqui e faça
        a inscrição por ela. Você não precisa ir junto. Cada pessoa ocupa uma vaga e recebe número
        e QR code próprios, e cada inscrição tem o seu PIX.
      </p>

      {data.dependents.length === 0 && (
        <div style={styles.soon}>Você ainda não cadastrou ninguém.</div>
      )}

      {data.dependents.map(dep => {
        const reg = dep.registration;
        const transfer = reg?.transfer ?? null;
        return (
          <div key={dep.id} style={styles.person}>
            <div style={styles.personHead}>
              <div style={{ minWidth: 0 }}>
                <p style={styles.personName}>
                  {dep.name}
                  {dep.isMinor && <span style={styles.minor}>menor de idade</span>}
                </p>
                <p style={styles.personMeta}>
                  {dep.age !== null ? `${dep.age} anos` : ""}
                  {dep.cpfMasked ? ` · CPF ${dep.cpfMasked}` : ""}
                </p>
              </div>
              <span style={statusStyle(reg?.status ?? null)}>
                {reg ? STATUS_LABEL[reg.status] ?? reg.status : "Não inscrita"}
              </span>
            </div>

            {reg?.status === "PENDING" && (
              <PagamentoDependente
                name={dep.name}
                payment={reg.payment}
                onGenerate={() =>
                  run(async () => {
                    const result = await requestDependentPayment(dep.id);
                    if (result.paymentError) throw new Error(result.paymentError);
                  })
                }
              />
            )}

            {reg?.status === "PAID" && (
              <>
                {reg.registrationNumber && (
                  <p style={{ ...styles.personMeta, marginTop: 8 }}>
                    Inscrição nº <strong>{reg.registrationNumber}</strong>
                    {reg.sleepAtMonastery ? " · com pernoite" : ""}
                  </p>
                )}
                {reg.checkinToken && (
                  <CredencialQr
                    token={reg.checkinToken}
                    editionLabel={edition}
                    personName={dep.name}
                    fullPageHref={`/meu-qr?pessoa=${encodeURIComponent(dep.id)}`}
                    offlineCopy={
                      ownerEmail
                        ? {
                            email: ownerEmail,
                            personId: dep.id,
                            name: dep.name,
                            registrationNumber: reg.registrationNumber,
                            walk: data.walk,
                            walkLabel: data.walkLabel,
                            eventYear: data.eventYear,
                          }
                        : undefined
                    }
                  />
                )}
              </>
            )}

            {transfer && (
              <div style={styles.inlineBox}>
                {transfer.status === "PENDENTE" ? (
                  <>
                    A vaga vai para <strong>{transfer.toName}</strong>. Libere o código quando o
                    acerto entre vocês estiver feito.
                    <div style={styles.links}>
                      <button
                        type="button"
                        style={styles.link}
                        disabled={isBusy}
                        onClick={() => run(() => dependentTransferAction(dep.id, { action: "release" }))}
                      >
                        Liberar o código
                      </button>
                      <button
                        type="button"
                        style={styles.dangerLink}
                        disabled={isBusy}
                        onClick={() => run(() => dependentTransferAction(dep.id, { action: "cancel" }))}
                      >
                        Desistir da transferência
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    Mande este código para <strong>{transfer.toName}</strong>. A pessoa usa o código
                    na conta dela, e a vaga deixa de ser de {firstName(dep.name)}.
                    <p style={styles.code}>{transfer.code}</p>
                    <button
                      type="button"
                      style={styles.dangerLink}
                      disabled={isBusy}
                      onClick={() => run(() => dependentTransferAction(dep.id, { action: "cancel" }))}
                    >
                      Desistir da transferência
                    </button>
                  </>
                )}
              </div>
            )}

            {transferFor === dep.id && !transfer && (
              <div style={styles.inlineBox}>
                <label>
                  Nome de quem vai receber a vaga de {firstName(dep.name)}
                  <input
                    style={styles.input}
                    value={toName}
                    onChange={event => setToName(event.target.value)}
                    maxLength={120}
                  />
                </label>
                <label style={styles.checkRow}>
                  <input
                    type="checkbox"
                    style={styles.checkbox}
                    checked={isDonation}
                    onChange={event => setIsDonation(event.target.checked)}
                  />
                  <span>É doação (o código sai na hora, sem esperar pagamento)</span>
                </label>
                <div style={styles.links}>
                  <button
                    type="button"
                    style={styles.link}
                    disabled={isBusy || toName.trim().length < 3}
                    onClick={() =>
                      run(async () => {
                        await dependentTransferAction(dep.id, { action: "create", toName, isDonation });
                        setTransferFor(null);
                      })
                    }
                  >
                    Confirmar
                  </button>
                  <button type="button" style={styles.link} onClick={() => setTransferFor(null)}>
                    Voltar
                  </button>
                </div>
              </div>
            )}

            <div style={styles.links}>
              <button
                type="button"
                style={styles.link}
                disabled={isBusy}
                onClick={() => {
                  setFormError(null);
                  setFormState({ mode: "edit", dependent: dep });
                }}
              >
                Editar dados
              </button>
              {isActive(dep) && !transfer && transferFor !== dep.id && (
                <button type="button" style={styles.link} disabled={isBusy} onClick={() => startTransfer(dep)}>
                  Passar a vaga para outra pessoa
                </button>
              )}
              {isActive(dep) && !transfer && (
                <button type="button" style={styles.dangerLink} disabled={isBusy} onClick={() => handleCancel(dep)}>
                  Cancelar inscrição
                </button>
              )}
              {!isActive(dep) && (
                <button type="button" style={styles.dangerLink} disabled={isBusy} onClick={() => handleRemove(dep)}>
                  Remover da lista
                </button>
              )}
            </div>
          </div>
        );
      })}

      {data.dependents.length < data.maxDependents && (
        <button
          type="button"
          style={styles.ghost}
          disabled={isBusy}
          onClick={() => {
            setFormError(null);
            setFormState({ mode: "new" });
          }}
        >
          + Cadastrar uma pessoa
        </button>
      )}

      {error && (
        <div style={styles.error} role="alert">
          {error}
        </div>
      )}

      {results && (
        <div style={styles.summary} role="status">
          {results.map(result => (
            <p key={result.dependentId} style={styles.result}>
              {result.ok
                ? `✅ ${result.name}: vaga reservada. ${
                    result.paymentError
                      ? dependentErrorMessage(new Error(result.paymentError))
                      : "Falta pagar o PIX, logo acima."
                  }`
                : `⚠️ ${result.name ?? "Pessoa"}: ${dependentErrorMessage(new Error(result.error ?? ""))}`}
            </p>
          ))}
        </div>
      )}

      {eligible.length > 0 && (
        <div style={styles.section}>
          <h3 style={styles.sectionTitle}>Fazer a inscrição</h3>
          {data.isClosed ? (
            <div style={styles.soon}>As inscrições desta caminhada já foram encerradas.</div>
          ) : !data.isOpen ? (
            <div style={styles.soon}>
              As inscrições abrem em {openingLabel(data.opensAt)}. Deixe as pessoas cadastradas desde já:
              no dia, é só marcar e inscrever.
            </div>
          ) : (
            <>
              <p style={styles.help}>
                Marque quem vai. Você não precisa estar na lista para inscrever: a sua inscrição é no
                cartão de cima.
              </p>
              {eligible.map(dep => (
                <div key={dep.id}>
                  <label style={styles.checkRow}>
                    <input
                      type="checkbox"
                      style={styles.checkbox}
                      checked={Boolean(selected[dep.id])}
                      onChange={event => setSelected(current => ({ ...current, [dep.id]: event.target.checked }))}
                    />
                    <span>{dep.name}</span>
                  </label>
                  {data.monasteryOffered && selected[dep.id] && (
                    <label style={styles.sub}>
                      <input
                        type="checkbox"
                        checked={Boolean(sleep[dep.id])}
                        onChange={event => setSleep(current => ({ ...current, [dep.id]: event.target.checked }))}
                      />
                      Com pernoite no mosteiro
                    </label>
                  )}
                </div>
              ))}

              {chosen.length > 0 && (
                <div style={styles.summary}>
                  {chosen.length} {chosen.length === 1 ? "pessoa" : "pessoas"}
                  {data.priceCents !== null && totalCents > 0 && (
                    <>
                      {" "}
                      · total de <strong>{formatPrice(totalCents)}</strong>, em{" "}
                      {chosen.length === 1 ? "um PIX" : `${chosen.length} PIX, um por pessoa`}
                    </>
                  )}
                  .
                  {chosen.length > data.spotsLeft && (
                    <>
                      {" "}
                      Só {data.spotsLeft === 1 ? "resta 1 vaga" : `restam ${data.spotsLeft} vagas`}.
                    </>
                  )}
                </div>
              )}

              <label style={styles.checkRow}>
                <input
                  type="checkbox"
                  style={styles.checkbox}
                  checked={acceptsTerms}
                  onChange={event => setAcceptsTerms(event.target.checked)}
                />
                <span>
                  Li o{" "}
                  <a href="/responsabilityTerms" target="_blank" rel="noopener noreferrer">
                    termo de responsabilidade
                  </a>{" "}
                  e o aceito em nome de cada pessoa marcada.
                </span>
              </label>
              <label style={styles.checkRow}>
                <input
                  type="checkbox"
                  style={styles.checkbox}
                  checked={authorized}
                  onChange={event => setAuthorized(event.target.checked)}
                />
                <span>
                  Tenho autorização de cada pessoa marcada para fazer esta inscrição (ou sou o
                  responsável legal, se for menor de idade).
                </span>
              </label>

              <button
                type="button"
                style={{ ...styles.primary, ...(canRegister ? {} : styles.off) }}
                disabled={!canRegister}
                onClick={handleRegister}
              >
                {isBusy
                  ? "Inscrevendo..."
                  : chosen.length > 1
                  ? `Inscrever ${chosen.length} pessoas`
                  : "Inscrever"}
              </button>
            </>
          )}
        </div>
      )}

      {formState && (
        <DependenteFormModal
          isNew={formState.mode === "new"}
          cpfMasked={formState.mode === "edit" ? formState.dependent.cpfMasked : null}
          initial={formState.mode === "edit" ? formFromDependent(formState.dependent) : EMPTY_DEPENDENT}
          ownerName={data.owner.name}
          ownerHasAddress={data.owner.hasAddress}
          isBusy={isBusy}
          error={formError}
          onCancel={() => setFormState(null)}
          onSave={saveForm}
        />
      )}
    </section>
  );
};

export default DependentesCard;

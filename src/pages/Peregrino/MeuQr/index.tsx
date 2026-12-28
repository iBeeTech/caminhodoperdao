import React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Header } from "../../../components";
import { theme } from "../../../styles/theme";
import { WalkKey, getWalk } from "../../../data/walks";
import { drawCheckinQr, qrFileName, useCheckinQrImage } from "../components/CredencialQr";
import {
  Me,
  MyRegistration,
  SessionExpiredError,
  fetchMe,
  fetchMyRegistration,
} from "../api";
import { MyDependents, fetchDependents } from "../dependentesApi";
import { dependentQrs, peopleFrom } from "../../../utils/checkin/qrPeople";
import {
  OWNER_PERSON,
  SavedQr,
  clearMyQr,
  forgetMyQr,
  keepOnlyDependents,
  readMyQrs,
  rememberQrOffline,
} from "../../../utils/checkin/myQrCache";
import { emailFromUserToken, getUserToken } from "../../../utils/auth/userSession";

/**
 * /meu-qr — o QR code de credenciamento em tela cheia.
 *
 * Pedido do organizador (17/12/2026): o QR precisa ser fácil de achar. Esta é a
 * página única do QR, e todos os caminhos levam a ela: "Ver meu QR Code" no
 * menu da foto, o botão no Meu Caminho e o botão no Perfil.
 *
 * Feita para a fila do Mosteiro de Claraval, às 21h, com sinal fraco:
 *
 * - **QR grande e com fundo branco**, para a câmera da equipe ler de primeira;
 *   nome, número da inscrição e caminhada logo abaixo, para conferir de olho.
 * - **Abre sem sinal** se a pessoa já abriu com internet antes: o service
 *   worker devolve a casca do app (ver ROTAS_COM_CASCA_OFFLINE em public/sw.js)
 *   e a página usa a cópia guardada no celular (`myQrCache`). Sair da conta
 *   apaga essa cópia.
 * - **Sem inscrição paga, diz por quê e o que fazer**, em vez de uma tela vazia.
 * - **Escolhe a pessoa** quando a conta inscreveu dependentes (migration 046):
 *   o titular e cada dependente com inscrição paga têm o seu QR, e cada um
 *   fica guardado no celular para abrir sem sinal. `?pessoa=<id>` abre direto
 *   no QR de um dependente (link do cartão dele no Meu Caminho).
 */

const c = theme.colors;

const s: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "var(--cpd-tela-cheia, 100vh)",
    background: `linear-gradient(165deg, ${c.gradientStart} 0%, #0f1836 100%)`,
    padding: "24px 16px 64px",
    boxSizing: "border-box",
  },
  shell: { maxWidth: 480, margin: "0 auto" },
  eyebrow: {
    color: c.goldSoft,
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    margin: "0 0 6px",
  },
  title: {
    color: c.surface,
    fontSize: "clamp(1.5rem, 1.2rem + 1.4vw, 2rem)",
    margin: "0 0 18px",
  },
  card: {
    background: c.surface,
    borderRadius: theme.radius.lg,
    padding: "18px 16px 20px",
    boxShadow: theme.shadows.sm,
    textAlign: "center",
  },
  qrBox: {
    background: "#fff",
    borderRadius: theme.radius.md,
    border: `1px solid ${c.border}`,
    padding: 8,
    width: "100%",
    maxWidth: 360,
    margin: "0 auto",
    boxSizing: "border-box",
  },
  qrImage: { display: "block", width: "100%", height: "auto", aspectRatio: "1 / 1" },
  qrPlaceholder: {
    aspectRatio: "1 / 1",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: c.muted,
    fontSize: 14,
  },
  name: {
    color: c.text,
    fontSize: "1.35rem",
    fontWeight: 900,
    margin: "16px 0 4px",
    overflowWrap: "anywhere",
  },
  number: { color: c.primary, fontSize: "1.05rem", fontWeight: 800, margin: "0 0 4px" },
  walk: { color: c.muted, fontSize: 14, margin: 0 },
  details: {
    textAlign: "left",
    margin: "16px 0 0",
    padding: "12px 14px 12px 30px",
    background: c.background,
    borderRadius: theme.radius.md,
    color: c.text,
    fontSize: 14,
    lineHeight: 1.6,
  },
  tip: { color: c.muted, fontSize: 13, lineHeight: 1.6, margin: "14px 0 0" },
  offline: {
    margin: "0 0 14px",
    padding: "10px 12px",
    borderRadius: theme.radius.sm,
    background: "#fffbeb",
    border: "1px solid #fde68a",
    color: "#92400e",
    fontSize: 13,
    lineHeight: 1.5,
    textAlign: "left",
  },
  button: {
    display: "inline-block",
    marginTop: 14,
    padding: "0.75rem 1.2rem",
    borderRadius: theme.radius.sm,
    background: c.primary,
    color: c.surface,
    fontWeight: 800,
    fontSize: "0.95rem",
    textDecoration: "none",
  },
  link: { color: c.secondary, fontWeight: 700 },
  linkButton: {
    background: "none",
    border: "none",
    padding: 0,
    color: c.secondary,
    fontWeight: 700,
    fontSize: "inherit",
    textDecoration: "underline",
    cursor: "pointer",
  },
  picker: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "center",
    margin: "0 0 16px",
  },
  chip: {
    maxWidth: "100%",
    padding: "0.5rem 0.9rem",
    borderRadius: 999,
    border: `1px solid ${c.border}`,
    background: c.surface,
    color: c.text,
    fontWeight: 700,
    fontSize: 14,
    cursor: "pointer",
    overflowWrap: "anywhere",
  },
  chipOn: {
    maxWidth: "100%",
    padding: "0.5rem 0.9rem",
    borderRadius: 999,
    border: `1px solid ${c.primary}`,
    background: c.primary,
    color: c.surface,
    fontWeight: 800,
    fontSize: 14,
    cursor: "pointer",
    overflowWrap: "anywhere",
  },
  pickerHint: { color: c.muted, fontSize: 13, margin: "0 0 8px" },
  messageTitle: { color: c.primary, fontSize: 18, fontWeight: 800, margin: "0 0 8px" },
  messageText: { color: c.text, fontSize: 15, lineHeight: 1.6, margin: 0 },
  poster: {
    marginTop: 22,
    textAlign: "center",
  },
  posterImage: {
    display: "block",
    width: "100%",
    maxWidth: 320,
    height: "auto",
    margin: "0 auto",
    borderRadius: theme.radius.md,
    boxShadow: theme.shadows.sm,
  },
  posterCaption: { color: c.goldSoft, fontSize: 13, margin: "8px 0 0" },
  back: { display: "block", textAlign: "center", marginTop: 22, color: c.goldSoft, fontWeight: 700 },
};

/** Cartaz da caminhada, quando houver um. */
const POSTERS: Partial<Record<WalkKey, { small: string; full: string; alt: string; note?: string }>> = {
  quaresma: {
    small: "/caminhadas/quaresma-2027-cartaz-384.jpg",
    full: "/caminhadas/quaresma-2027-cartaz.jpg",
    alt: "Cartaz da 1ª Caminhada Quaresmal pela Rota do Caminho do Perdão: 6 de março de 2027, chegada ao Mosteiro de Claraval às 23 horas para credenciamento",
    // Tirar quando o cartaz novo entrar em public/caminhadas.
    note: "Horário atualizado: o credenciamento é às 21h, e não às 23h como está no cartaz.",
  },
};

function isWalkKey(value: string): value is WalkKey {
  return value === "quaresma" || value === "agosto" || value === "advento";
}

/** Por que o QR na tela é a cópia guardada, e não o que o servidor acabou de dizer. */
type CopyReason = "offline" | "session";

type View =
  | { kind: "loading" }
  | {
      kind: "qr";
      /** Titular primeiro, depois os dependentes. Nunca vazio. */
      people: SavedQr[];
      copy: CopyReason | null;
      /** A lista de dependentes ainda não respondeu. */
      depsPending?: boolean;
      /** Dependentes mostrados pela cópia guardada (a lista deles falhou). */
      stale?: string[];
      /** O titular não tem QR agora: por quê, acima dos QRs dos dependentes. */
      ownerNote?: { title: string; action?: { to: string; label: string } };
    }
  | {
      kind: "message";
      title: string;
      text: React.ReactNode;
      action?: { to: string; label: string };
      /** Não apagar a cópia guardada (inscrição paga, falha passageira). */
      keepCopy?: boolean;
    }
  | { kind: "error" };

type OwnerView = Exclude<View, { kind: "qr" | "loading" | "error" }> | { kind: "qr"; qr: SavedQr };

/** O que mostrar a partir da inscrição do titular na caminhada em andamento. */
function viewFor(me: Me, data: MyRegistration): OwnerView {
  const reg = data.registration;
  const edition = `${data.walkLabel} ${data.eventYear}`;
  if (reg?.status === "PAID" && reg.checkinToken) {
    return {
      kind: "qr",
      qr: {
        email: me.email.trim().toLowerCase(),
        personId: OWNER_PERSON,
        imageDataUrl: null,
        token: reg.checkinToken,
        name: me.profile.name || me.email,
        registrationNumber: reg.registrationNumber,
        walk: data.walk,
        walkLabel: data.walkLabel,
        eventYear: data.eventYear,
        savedAt: Date.now(),
      },
    };
  }
  if (reg?.status === "PAID") {
    // Paga, mas o servidor não devolveu o código agora: não é "sem inscrição",
    // e a cópia guardada continua valendo (ver keepCopy no chamador).
    return {
      kind: "message",
      title: "Não foi possível carregar seu QR agora",
      text: "Sua inscrição está paga. Tente abrir esta página de novo em alguns minutos; se continuar assim, fale com a organização.",
      keepCopy: true,
    };
  }
  if (reg?.status === "PENDING") {
    return {
      kind: "message",
      title: "Seu QR aparece quando o pagamento for confirmado",
      text: `Sua inscrição na ${edition} está aguardando o pagamento. Assim que o PIX for confirmado, o QR code de credenciamento aparece aqui.`,
      action: { to: "/dashboard", label: "Ver o pagamento no Meu Caminho" },
    };
  }
  if (reg?.status === "CANCELED") {
    return {
      kind: "message",
      title: "Sua inscrição foi cancelada",
      text: `A inscrição na ${edition} está cancelada, então não há QR code de credenciamento. Se foi engano, fale com a organização.`,
      action: { to: "/dashboard", label: "Ir para o Meu Caminho" },
    };
  }
  return {
    kind: "message",
    title: "Você ainda não tem inscrição",
    text: `O QR code de credenciamento é de quem tem inscrição paga na ${edition}. Faça a sua inscrição no Meu Caminho e, depois do pagamento, o QR aparece aqui.`,
    action: { to: "/dashboard", label: "Ir para o Meu Caminho" },
  };
}

/** Primeiro nome, para o título "QR Code de Maria". */
function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

/** Sinal fraco: depois disto sem resposta, avisa que o QR na tela é o guardado. */
const SLOW_NETWORK_MS = 6_000;

const MeuQr: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Com cópia guardada DESTA conta, o QR aparece NA HORA, sem esperar a
  // internet: na fila do mosteiro, uma requisição pendurada no sinal fraco não
  // pode segurar a tela. Quando a resposta chega, ela substitui a cópia.
  const [view, setView] = React.useState<View>(() => {
    const saved = readMyQrs();
    const owner = emailFromUserToken(getUserToken());
    return saved.length && owner && saved[0].email === owner
      ? { kind: "qr", people: saved, copy: null, depsPending: true }
      : { kind: "loading" };
  });

  React.useEffect(() => {
    let alive = true;
    const token = getUserToken();
    const saved = readMyQrs();

    if (!token) {
      // Sessão vencida (o "Sair" apaga a cópia; o vencimento, não): sem token
      // não dá para perguntar ao servidor, mas os QRs guardados continuam valendo.
      if (saved.length) setView({ kind: "qr", people: saved, copy: "session" });
      else navigate("/entrar?voltar=/meu-qr", { replace: true });
      return;
    }
    const ownerEmail = emailFromUserToken(token);
    const mine = saved.length && saved[0].email === ownerEmail ? saved : [];

    const slow = setTimeout(() => {
      if (!alive) return;
      setView((current) =>
        current.kind === "qr" && current.copy === null ? { ...current, copy: "offline" } : current
      );
    }, SLOW_NETWORK_MS);
    // A lista de dependentes vem à parte: o QR do titular não espera por ela
    // no sinal fraco, e se só ela falhar o QR do titular aparece igual.
    // Sem resposta a tempo conta como falha: na fila, os dependentes guardados
    // aparecem com o aviso de cópia, em vez de "carregando" para sempre.
    const depsPromise: Promise<MyDependents | null> = Promise.race([
      fetchDependents().catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), SLOW_NETWORK_MS)),
    ]);
    (async () => {
      try {
        const [me, data] = await Promise.all([fetchMe(), fetchMyRegistration()]);
        clearTimeout(slow);
        if (!alive) return;
        const owner = viewFor(me, data);
        const email = me.email.trim().toLowerCase();
        // Sem QR válido agora (vaga transferida, cancelada): a cópia velha
        // não pode continuar aparecendo sem sinal. Com QR, a cópia é gravada
        // quando a imagem fica pronta (efeito abaixo).
        if (owner.kind === "message" && !owner.keepCopy) forgetMyQr(OWNER_PERSON);

        const show = (deps: MyDependents | null, depsPending: boolean) => {
          const people = peopleFrom({
            ownerQr: owner.kind === "qr" ? owner.qr : null,
            keepSavedOwner: owner.kind === "message" && Boolean(owner.keepCopy),
            ownerEmail: email,
            deps,
            saved: mine,
          });
          if (!people.length) {
            // Ninguém com QR: a mensagem do titular — depois de saber dos dependentes.
            if (owner.kind !== "message") return;
            if (depsPending) setView({ kind: "loading" });
            else if (deps) setView(owner);
            else
              setView({
                ...owner,
                text: (
                  <>
                    {owner.text} Também não foi possível carregar as pessoas que você inscreveu: se
                    você inscreveu alguém, abra esta página de novo com internet.
                  </>
                ),
              });
            return;
          }
          setView({
            kind: "qr",
            people,
            copy: null,
            depsPending,
            stale: deps ? [] : people.filter((q) => q.personId !== OWNER_PERSON).map((q) => q.personId),
            ownerNote:
              // Só para quem tem inscrição (pendente, cancelada): quem só
              // inscreveu os pais não precisa de aviso sobre a própria.
              owner.kind === "message" &&
              data.registration !== null &&
              !people.some((q) => q.personId === OWNER_PERSON)
                ? { title: owner.title, action: owner.action }
                : undefined,
          });
        };

        show(null, true);
        const deps = await depsPromise;
        if (!alive) return;
        if (deps) {
          keepOnlyDependents(email, new Set(dependentQrs(email, deps).map((q) => q.personId)));
        }
        show(deps, false);
      } catch (error) {
        clearTimeout(slow);
        if (!alive) return;
        if (error instanceof SessionExpiredError) {
          if (mine.length) setView({ kind: "qr", people: mine, copy: "session" });
          else navigate("/entrar?voltar=/meu-qr", { replace: true });
          return;
        }
        // Sem sinal (ou servidor fora): mostra os QRs guardados da última vez.
        setView(mine.length ? { kind: "qr", people: mine, copy: "offline" } : { kind: "error" });
      }
    })();
    return () => {
      alive = false;
      clearTimeout(slow);
    };
  }, [navigate]);

  const people = view.kind === "qr" ? view.people : [];
  const wanted = params.get("pessoa") ?? OWNER_PERSON;
  // Link para o QR de um dependente que não está na lista (nunca foi guardado
  // neste celular, ou a inscrição dele não está paga): NÃO cai no QR de outra
  // pessoa — na fila, o QR errado credencia a pessoa errada.
  const missing = wanted !== OWNER_PERSON && !people.some((q) => q.personId === wanted);
  const qr = missing ? null : people.find((q) => q.personId === wanted) ?? people[0] ?? null;
  const depsPending = view.kind === "qr" && Boolean(view.depsPending) && view.copy === null;
  const staleCopy =
    view.kind === "qr" &&
    qr !== null &&
    (view.copy === "offline" || (!depsPending && Boolean(view.stale?.includes(qr.personId))));
  const isOwner = qr?.personId === OWNER_PERSON;
  const hideNames = view.kind === "qr" && view.copy === "session";
  const choose = (personId: string) =>
    setParams(personId === OWNER_PERSON ? {} : { pessoa: personId }, { replace: true });

  const generated = useCheckinQrImage(qr?.token ?? null);
  // A imagem guardada vale para o MESMO token; sem sinal, a biblioteca que
  // desenha o QR pode não estar no cache, e é ela que salva a fila.
  const dataUrl = generated.dataUrl ?? qr?.imageDataUrl ?? null;
  const failed = generated.failed && !qr?.imageDataUrl;

  // QRs novos do servidor: desenha e grava a cópia de CADA pessoa (não só da
  // que está na tela), e pede ao service worker a casca do app, para a página
  // abrir sem sinal com qualquer um deles.
  const freshPeople = view.kind === "qr" && view.copy === null ? view.people : null;
  React.useEffect(() => {
    if (!freshPeople) return;
    let alive = true;
    freshPeople
      .filter((person) => person.imageDataUrl === null)
      .forEach((person) => {
        drawCheckinQr(person.token)
          .then((imageDataUrl) => {
            if (alive) rememberQrOffline({ ...person, imageDataUrl, savedAt: Date.now() });
          })
          .catch(() => undefined);
      });
    return () => {
      alive = false;
    };
  }, [freshPeople]);
  const walkKey = qr && isWalkKey(qr.walk) ? qr.walk : null;
  const walkInfo = walkKey ? getWalk(walkKey) : null;
  const sameEdition = walkInfo?.next?.year === qr?.eventYear;
  const poster = walkKey ? POSTERS[walkKey] : undefined;
  const editionLabel = qr ? `${qr.walkLabel} ${qr.eventYear}` : "";

  const picker = (
    <>
      <p style={s.pickerHint}>De quem é o QR?</p>
      <div role="group" aria-label="Escolha a pessoa" style={s.picker}>
        {people.map((person, index) => {
          const on = person === qr;
          // Sem sessão, nada de nomes (ver hideNames): o número da inscrição
          // separa um QR do outro sem dizer de quem é.
          const label = hideNames
            ? person.registrationNumber
              ? `Nº ${person.registrationNumber}`
              : `QR ${index + 1}`
            : person.personId === OWNER_PERSON
              ? `${firstName(person.name)} (você)`
              : firstName(person.name);
          return (
            <button
              key={person.personId}
              type="button"
              aria-pressed={on}
              title={hideNames ? undefined : person.name}
              style={on ? s.chipOn : s.chip}
              onClick={() => choose(person.personId)}
            >
              {label}
            </button>
          );
        })}
      </div>
    </>
  );
  const ownerNote = view.kind === "qr" && !hideNames ? view.ownerNote : undefined;

  return (
    <>
      <Header />
      <div style={s.page}>
        <div style={s.shell}>
          <p style={s.eyebrow}>Credenciamento</p>
          <h1 style={s.title}>
            {qr && !isOwner && !hideNames ? `QR Code de ${firstName(qr.name)}` : "Meu QR Code"}
          </h1>

          {view.kind === "loading" && (
            <div style={s.card}>
              <p style={s.messageText} role="status">
                Carregando seu QR code…
              </p>
            </div>
          )}

          {view.kind === "error" && (
            <div style={s.card}>
              <p style={s.messageTitle}>Não foi possível abrir seu QR code</p>
              <p style={s.messageText}>
                Parece que você está sem internet, e este celular ainda não tem uma cópia do seu QR.
                Abra esta página uma vez com sinal: depois ela funciona até sem internet.
              </p>
            </div>
          )}

          {view.kind === "message" && wanted !== OWNER_PERSON && (
            <div style={s.card}>
              <p style={s.messageTitle}>O QR desta pessoa não está disponível</p>
              <p style={s.messageText}>
                Ou a inscrição dela não está paga agora, ou este QR ainda não foi aberto neste celular
                com internet. Confira no Meu Caminho.
              </p>
              <Link to="/dashboard" style={s.button}>
                Ir para o Meu Caminho
              </Link>
            </div>
          )}

          {view.kind === "message" && wanted === OWNER_PERSON && (
            <div style={s.card}>
              <p style={s.messageTitle}>{view.title}</p>
              <p style={s.messageText}>{view.text}</p>
              {view.action && (
                <Link to={view.action.to} style={s.button}>
                  {view.action.label}
                </Link>
              )}
            </div>
          )}

          {ownerNote && (
            <div style={{ ...s.offline, background: c.surface, borderColor: c.border, color: c.text }}>
              <strong>{ownerNote.title}.</strong>{" "}
              {ownerNote.action && (
                <Link to={ownerNote.action.to} style={s.link}>
                  {ownerNote.action.label}
                </Link>
              )}
            </div>
          )}

          {view.kind === "qr" && missing && (
            <div style={s.card}>
              {depsPending ? (
                <p style={s.messageText} role="status">
                  Carregando o QR code…
                </p>
              ) : (
                <>
                  <p style={s.messageTitle}>O QR desta pessoa não está disponível</p>
                  <p style={{ ...s.messageText, marginBottom: people.length ? 16 : 0 }}>
                    Ou a inscrição dela não está paga agora, ou este QR ainda não foi aberto neste
                    celular com internet. Confira no Meu Caminho.
                  </p>
                  {people.length > 0 && picker}
                </>
              )}
            </div>
          )}

          {view.kind === "qr" && qr && (
            <div style={s.card}>
              {people.length > 1 && picker}
              {staleCopy && (
                <p style={s.offline} role="status">
                  Sem resposta da internet: este é o QR guardado neste celular em{" "}
                  {new Date(qr.savedAt).toLocaleDateString("pt-BR")}. Ele continua valendo, a não ser
                  que a vaga tenha sido transferida depois disso.
                </p>
              )}
              {view.copy === "session" && (
                <p style={s.offline} role="status">
                  Sua sessão expirou, mas o QR guardado neste celular em{" "}
                  {new Date(qr.savedAt).toLocaleDateString("pt-BR")} continua valendo.{" "}
                  <Link to="/entrar?voltar=/meu-qr" style={s.link}>
                    Entrar de novo
                  </Link>
                  {" · "}
                  <button
                    type="button"
                    style={s.linkButton}
                    onClick={() => {
                      clearMyQr();
                      navigate("/entrar?voltar=/meu-qr", { replace: true });
                    }}
                  >
                    Não é o seu? Apagar deste celular
                  </button>
                </p>
              )}

              <div style={s.qrBox}>
                {dataUrl ? (
                  <img
                    src={dataUrl}
                    alt={
                      isOwner || hideNames
                        ? "QR code de credenciamento da sua inscrição"
                        : `QR code de credenciamento de ${qr.name}`
                    }
                    style={s.qrImage}
                  />
                ) : (
                  <div style={s.qrPlaceholder} role="status">
                    {failed ? "Não foi possível desenhar o QR code. Recarregue a página." : "Gerando QR code…"}
                  </div>
                )}
              </div>

              {/* Sem sessão, não dá para saber quem está com o celular: o QR
                  fica (é o que a pessoa precisa na fila), mas nome e número não. */}
              {!hideNames && <p style={s.name}>{qr.name}</p>}
              {qr.registrationNumber && (
                <p style={s.number}>Inscrição nº {qr.registrationNumber}</p>
              )}
              <p style={s.walk}>
                {editionLabel}
                {sameEdition && walkInfo?.next?.dateLabel ? ` · ${walkInfo.next.dateLabel}` : ""}
              </p>

              {sameEdition && walkInfo?.next?.details?.length ? (
                <ul style={s.details}>
                  {walkInfo.next.details.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              ) : null}

              <p style={s.tip}>
                Na chegada, mostre esta tela para a equipe, com o brilho no máximo. Vale tirar um print
                ou baixar a imagem: no local o sinal de celular pode ser fraco.
              </p>
              {dataUrl && (
                <a
                  href={dataUrl}
                  download={qrFileName(editionLabel, isOwner || hideNames ? undefined : qr.name)}
                  style={s.button}
                >
                  Baixar imagem do QR code
                </a>
              )}
            </div>
          )}

          {view.kind === "qr" && poster && sameEdition && (
            <figure style={s.poster}>
              <a href={poster.full} target="_blank" rel="noreferrer">
                <img
                  src={poster.small}
                  alt={poster.alt}
                  style={s.posterImage}
                  width={384}
                  height={683}
                  loading="lazy"
                />
              </a>
              <figcaption style={s.posterCaption}>
                {poster.note && (
                  <>
                    <strong>{poster.note}</strong>
                    <br />
                  </>
                )}
                Toque no cartaz para ver em tamanho maior.
              </figcaption>
            </figure>
          )}

          <Link to="/dashboard" style={s.back}>
            Voltar para o Meu Caminho
          </Link>
        </div>
      </div>
    </>
  );
};

export default MeuQr;

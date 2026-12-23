import React from "react";
import { Link } from "react-router-dom";
import { Header } from "../../components";
import { theme } from "../../styles/theme";
import {
  chromeIntentUrl,
  detectPlatform,
  inAppBrowserName,
  isRunningStandalone,
  type PlatformInfo,
} from "../../utils/pwa/platform";
import {
  getInstallPromptState,
  promptInstall,
  subscribeInstallPrompt,
} from "../../utils/pwa/installPrompt";
import {
  AddSquareIcon,
  CheckIcon,
  DotsHorizontalIcon,
  DotsVerticalIcon,
  PhoneIcon,
  ShareIcon,
} from "./Icons";

/**
 * `/instalar` — o link que a organização manda no WhatsApp para os peregrinos
 * instalarem o site como app. Muitos são idosos, então a página:
 *  - descobre sozinha o aparelho e mostra SÓ o caminho que serve para ele;
 *  - usa letra grande, alto contraste, botões grandes e frases curtas;
 *  - avisa quem abriu pelo navegador do WhatsApp (que não instala nada) e
 *    leva para o Chrome/Safari;
 *  - lembra que instalar é opcional: o app é o próprio site.
 */

const c = theme.colors;

const s: Record<string, React.CSSProperties> = {
  page: {
    maxWidth: 640,
    margin: "0 auto",
    padding: "24px 18px 64px",
    color: c.text,
    fontSize: 20,
    lineHeight: 1.5,
  },
  title: {
    margin: "8px 0 8px",
    fontSize: 32,
    lineHeight: 1.2,
    color: c.primary,
  },
  lead: { margin: "0 0 24px", fontSize: 21 },
  primaryButton: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    width: "100%",
    minHeight: 68,
    padding: "14px 20px",
    border: "none",
    borderRadius: theme.radius.md,
    background: c.primary,
    color: "#ffffff",
    fontSize: 24,
    fontWeight: 700,
    textDecoration: "none",
    cursor: "pointer",
    boxShadow: theme.shadows.sm,
  },
  secondaryButton: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    minHeight: 60,
    padding: "12px 20px",
    border: `3px solid ${c.primary}`,
    borderRadius: theme.radius.md,
    background: c.surface,
    color: c.primary,
    fontSize: 21,
    fontWeight: 700,
    textDecoration: "none",
    cursor: "pointer",
  },
  hint: {
    margin: "12px 0 0",
    fontSize: 19,
    color: c.muted,
    textAlign: "center",
  },
  steps: {
    listStyle: "none",
    padding: 0,
    margin: "8px 0 0",
    display: "grid",
    gap: 14,
  },
  step: {
    display: "flex",
    alignItems: "center",
    gap: 16,
    padding: "16px 18px",
    background: c.surface,
    border: `2px solid ${c.border}`,
    borderRadius: theme.radius.md,
  },
  stepNumber: {
    flex: "0 0 auto",
    width: 44,
    height: 44,
    borderRadius: "50%",
    background: c.primary,
    color: "#ffffff",
    fontSize: 24,
    fontWeight: 700,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  stepIcon: { flex: "0 0 auto", color: c.primary, display: "flex" },
  // minWidth 0: sem isso o texto do passo (item de flex) não encolhe abaixo da
  // maior palavra e empurra a página para o lado.
  stepText: { margin: 0, fontSize: 21, minWidth: 0, overflowWrap: "break-word" },
  subTitle: { margin: "28px 0 8px", fontSize: 24, color: c.primary },
  warning: {
    padding: "18px 18px",
    margin: "0 0 20px",
    background: c.goldSoft,
    border: `3px solid ${c.goldDark}`,
    borderRadius: theme.radius.md,
  },
  warningTitle: {
    margin: "0 0 6px",
    fontSize: 26,
    lineHeight: 1.25,
    color: c.logoBrown,
  },
  success: {
    padding: "20px 18px",
    margin: "0 0 20px",
    background: c.successSoft,
    border: `3px solid ${c.success}`,
    borderRadius: theme.radius.md,
    display: "flex",
    gap: 14,
    alignItems: "flex-start",
  },
  address: {
    display: "block",
    margin: "8px 0 12px",
    padding: "12px 14px",
    background: c.surface,
    border: `2px dashed ${c.primary}`,
    borderRadius: theme.radius.sm,
    fontSize: 22,
    fontWeight: 700,
    color: c.primary,
    wordBreak: "break-all",
    textAlign: "center",
  },
  details: { marginTop: 20, fontSize: 20 },
  summary: {
    cursor: "pointer",
    fontWeight: 700,
    color: c.primary,
    padding: "8px 0",
  },
  reminder: {
    marginTop: 36,
    padding: "18px 18px",
    background: c.surface,
    border: `2px solid ${c.border}`,
    borderLeft: `8px solid ${c.gold}`,
    borderRadius: theme.radius.md,
  },
  reminderText: { margin: "0 0 14px", fontSize: 20 },
  quote: { fontWeight: 700 },
};

/** Quanto esperar pelo convite do Chrome antes de mostrar os passos pelo menu. */
const ESPERA_CONVITE_MS = 2500;

/**
 * Celulares de 320px (iPhone SE de 1ª geração, Androids pequenos): com a letra
 * grande desta página, "“Compartilhar”" não cabia ao lado do número e do
 * ícone. Nessas telas o passo fica mais compacto; de 360px para cima, igual.
 */
const TELA_ESTREITA = "(max-width: 359px)";

function useTelaEstreita(): boolean {
  const [estreita, setEstreita] = React.useState(
    () => typeof window !== "undefined" && !!window.matchMedia?.(TELA_ESTREITA).matches
  );
  React.useEffect(() => {
    const mq = window.matchMedia?.(TELA_ESTREITA);
    if (!mq) return;
    const mudou = () => setEstreita(mq.matches);
    mudou();
    // Safari antes do iOS 14 só tem addListener (iPhone SE de 1ª geração).
    if (mq.addEventListener) {
      mq.addEventListener("change", mudou);
      return () => mq.removeEventListener("change", mudou);
    }
    mq.addListener?.(mudou);
    return () => mq.removeListener?.(mudou);
  }, []);
  return estreita;
}

/** Calculado uma vez em Instalar e lido pelos passos. */
const TelaEstreita = React.createContext(false);

const passoEstreito: React.CSSProperties = { gap: 10, padding: "14px 12px" };
const numeroEstreito: React.CSSProperties = { width: 36, height: 36, fontSize: 20 };
const textoEstreito: React.CSSProperties = { fontSize: 19 };

interface StepProps {
  n: number;
  icon?: React.ReactNode;
  children: React.ReactNode;
}

const Step: React.FC<StepProps> = ({ n, icon, children }) => {
  const estreita = React.useContext(TelaEstreita);
  return (
    <li style={estreita ? { ...s.step, ...passoEstreito } : s.step}>
      <span
        style={estreita ? { ...s.stepNumber, ...numeroEstreito } : s.stepNumber}
        aria-hidden="true"
      >
        {n}
      </span>
      {icon && <span style={s.stepIcon}>{icon}</span>}
      <p style={estreita ? { ...s.stepText, ...textoEstreito } : s.stepText}>
        <span style={srOnly}>{`Passo ${n}: `}</span>
        {children}
      </p>
    </li>
  );
};

const srOnly: React.CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: "hidden",
  clip: "rect(0, 0, 0, 0)",
  whiteSpace: "nowrap",
  border: 0,
};

const Q: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span style={s.quote}>“{children}”</span>
);

function pageUrl(): string {
  return `${window.location.origin}/instalar`;
}

const CopyAddress: React.FC = () => {
  const [copied, setCopied] = React.useState<"ok" | "falhou" | null>(null);
  const url = pageUrl();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("ok");
    } catch {
      setCopied("falhou");
    }
  };

  return (
    <>
      <span style={s.address}>{url.replace(/^https?:\/\//, "")}</span>
      <button type="button" style={s.secondaryButton} onClick={copy}>
        Copiar o endereço
      </button>
      <p style={s.hint} role="status" aria-live="polite">
        {copied === "ok" &&
          "Copiado! Agora cole na barra de endereço do navegador."}
        {copied === "falhou" &&
          "Não deu para copiar. Escreva o endereço acima no navegador."}
      </p>
    </>
  );
};

const InAppView: React.FC<{ platform: PlatformInfo }> = ({ platform }) => {
  const appName = inAppBrowserName(platform.inAppBrowser);
  const browser = platform.os === "ios" ? "Safari" : "Chrome";
  const intent = platform.os === "android" ? chromeIntentUrl(pageUrl()) : null;

  return (
    <>
      <div style={s.warning} role="alert">
        <h2 style={s.warningTitle}>Abra no {browser} primeiro</h2>
        <p style={{ margin: 0 }}>
          Você abriu pelo {appName}. Por aqui não dá para instalar.
        </p>
      </div>

      {intent && (
        <>
          <a href={intent} style={s.primaryButton}>
            Abrir no Chrome
          </a>
          <h2 style={s.subTitle}>Se o botão não funcionar</h2>
        </>
      )}

      <ol style={s.steps}>
        <Step
          n={1}
          icon={
            platform.os === "ios" ? (
              <DotsHorizontalIcon />
            ) : (
              <DotsVerticalIcon />
            )
          }
        >
          {platform.os === "ios" ? (
            <>
              Toque nos <Q>três pontinhos</Q> ou no botão <Q>Compartilhar</Q>.
            </>
          ) : (
            <>
              Toque nos <Q>três pontinhos</Q>, no canto de cima da tela.
            </>
          )}
        </Step>
        <Step n={2}>
          Toque em <Q>Abrir no {browser}</Q>
          {platform.os === "ios" ? (
            "."
          ) : (
            <>
              {" "}
              ou <Q>Abrir no navegador</Q>.
            </>
          )}
        </Step>
        <Step n={3}>
          Quando a página abrir no {browser}, siga as instruções que vão
          aparecer.
        </Step>
      </ol>

      <h2 style={s.subTitle}>Ou copie o endereço</h2>
      <p style={{ margin: 0 }}>Copie e cole no {browser}:</p>
      <CopyAddress />
    </>
  );
};

const IosView: React.FC<{ platform: PlatformInfo }> = ({ platform }) => (
  <>
    <h2 style={s.subTitle}>Siga estes passos no iPhone</h2>
    <ol style={s.steps}>
      <Step n={1} icon={<ShareIcon />}>
        Toque no botão <Q>Compartilhar</Q>.{" "}
        {platform.iosNotSafari
          ? "Neste navegador, ele pode ficar em cima, ao lado do endereço, ou no menu."
          : "Não achou? Toque antes nos três pontinhos, embaixo."}
      </Step>
      <Step n={2} icon={<AddSquareIcon />}>
        Desça a lista e toque em <Q>Adicionar à Tela de Início</Q>.
      </Step>
      <Step n={3} icon={<CheckIcon />}>
        Toque em <Q>Adicionar</Q>, no canto de cima.
      </Step>
    </ol>
    <p style={s.hint}>
      Pronto: vai aparecer o ícone <Q>Caminho</Q> na tela do iPhone.
    </p>
    {platform.iosNotSafari && (
      <p style={s.hint}>
        Se não aparecer a opção, abra este link no Safari e tente de novo.
      </p>
    )}
    {!platform.iosNotSafari && <IosProfileOption />}
  </>
);

/**
 * Outro jeito no iPhone: baixar o perfil com o atalho (public/iphone.mobileconfig,
 * gerado por scripts/gerar-perfil-iphone.py). Só no Safari, que é o único que
 * abre o perfil. É um <a> comum (não <Link>) para o Safari baixar o arquivo.
 */
const IosProfileOption: React.FC = () => (
  <section aria-labelledby="instalar-perfil">
    <h2 id="instalar-perfil" style={s.subTitle}>
      Ou baixe o atalho
    </h2>
    <a href="/iphone.mobileconfig" style={s.secondaryButton}>
      Baixar o atalho do Caminho
    </a>
    <ol style={s.steps}>
      <Step n={1} icon={<CheckIcon />}>
        Toque em <Q>Permitir</Q> e depois em <Q>Fechar</Q>.
      </Step>
      <Step n={2} icon={<PhoneIcon />}>
        Abra <Q>Ajustes</Q> e toque em <Q>Perfil Baixado</Q>, logo no começo.
      </Step>
      <Step n={3} icon={<AddSquareIcon />}>
        Toque em <Q>Instalar</Q>. Se pedir, digite o código de desbloqueio e
        toque em <Q>Instalar</Q> de novo.
      </Step>
    </ol>
    <p style={s.hint}>
      O iPhone avisa que o perfil é <Q>Não verificado</Q>. É normal: ele só põe
      o ícone na tela e pode ser apagado quando quiser.
    </p>
  </section>
);

const MenuSteps: React.FC = () => (
  <>
    <ol style={s.steps}>
      <Step n={1} icon={<DotsVerticalIcon />}>
        Toque nos <Q>três pontinhos</Q>, no canto de cima do Chrome.
      </Step>
      <Step n={2} icon={<AddSquareIcon />}>
        Toque em <Q>Instalar app</Q> ou <Q>Adicionar à tela inicial</Q>.
      </Step>
      <Step n={3} icon={<CheckIcon />}>
        Toque em <Q>Instalar</Q> para confirmar.
      </Step>
    </ol>
    <p style={s.hint}>
      Se aparecer <Q>Abrir app</Q>, ele já está instalado. Se não achar{" "}
      <Q>Instalar app</Q>, toque antes em <Q>Abrir no Chrome</Q>, no mesmo menu.
    </p>
  </>
);

const InstallButton: React.FC<{ label: string; onDeclined?: () => void }> = ({
  label,
  onDeclined,
}) => {
  const [busy, setBusy] = React.useState(false);

  const install = async () => {
    setBusy(true);
    const outcome = await promptInstall();
    setBusy(false);
    // Recusado ou sem convite: o botão some (o convite só vale uma vez) e a
    // tela de quem chamou mostra os passos pelo menu.
    if (outcome !== "accepted") onDeclined?.();
  };

  return (
    <>
      <button
        type="button"
        style={s.primaryButton}
        onClick={install}
        disabled={busy}
      >
        <PhoneIcon size={34} />
        {label}
      </button>
      <p style={s.hint}>
        Depois, toque em <Q>Instalar</Q> na janela que aparecer.
      </p>
    </>
  );
};

/** Android em Samsung Internet, Firefox etc.: cada um tem um menu diferente. */
const OtherAndroidBrowserView: React.FC = () => {
  const intent = chromeIntentUrl(pageUrl());
  return (
    <>
      <div style={s.warning}>
        <h2 style={s.warningTitle}>Instale pelo Chrome</h2>
        <p style={{ margin: 0 }}>
          O jeito mais fácil é abrir esta página no Chrome.
        </p>
      </div>
      {intent && (
        <a href={intent} style={s.primaryButton}>
          Abrir no Chrome
        </a>
      )}
      <p style={s.hint}>
        Ou, no menu deste navegador, procure <Q>Instalar</Q> ou{" "}
        <Q>Adicionar à tela inicial</Q>.
      </p>
    </>
  );
};

const AndroidView: React.FC<{ canPrompt: boolean; notChrome: boolean }> = ({
  canPrompt,
  notChrome,
}) => {
  const [waited, setWaited] = React.useState(false);
  const [declined, setDeclined] = React.useState(false);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), ESPERA_CONVITE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // O Chrome só oferece o convite depois que a pessoa toca na página e fica
  // nela uns 30 segundos. Se os passos já estavam na tela quando ele chegou,
  // eles continuam abertos e o botão aparece em cima, como atalho: a tela não
  // troca de repente debaixo do dedo de quem já está seguindo os passos.
  const stepsShown = React.useRef(false);
  if (canPrompt && stepsShown.current && !notChrome) {
    return (
      <>
        <InstallButton
          label="Instalar o app"
          onDeclined={() => setDeclined(true)}
        />
        <h2 style={s.subTitle}>Ou siga estes passos no Chrome</h2>
        <MenuSteps />
      </>
    );
  }

  if (canPrompt) {
    return (
      <>
        <InstallButton
          label="Instalar o app"
          onDeclined={() => setDeclined(true)}
        />
        <details style={s.details}>
          <summary style={s.summary}>
            Não apareceu nada? Instale pelo menu
          </summary>
          <MenuSteps />
        </details>
      </>
    );
  }

  if (!waited && !declined) {
    return (
      <p style={s.hint} role="status" aria-live="polite">
        Um momento...
      </p>
    );
  }

  stepsShown.current = true;
  if (notChrome) return <OtherAndroidBrowserView />;

  return (
    <>
      {declined && (
        <p
          style={{ ...s.hint, textAlign: "left", marginBottom: 8 }}
          role="status"
        >
          Tudo bem. Se mudar de ideia, siga os passos abaixo.
        </p>
      )}
      <h2 style={s.subTitle}>Siga estes passos no Chrome</h2>
      <MenuSteps />
    </>
  );
};

const DesktopView: React.FC<{ canPrompt: boolean }> = ({ canPrompt }) => (
  <>
    <div style={s.warning}>
      <h2 style={s.warningTitle}>Abra esta página no celular</h2>
      <p style={{ margin: 0 }}>
        O app é para usar no celular. Abra este endereço lá:
      </p>
    </div>
    <CopyAddress />
    {canPrompt && (
      <>
        <h2 style={s.subTitle}>Quer instalar neste computador?</h2>
        <InstallButton label="Instalar no computador" />
      </>
    )}
  </>
);

const InstalledView: React.FC<{ alreadyInApp: boolean }> = ({
  alreadyInApp,
}) => (
  <>
    <div style={s.success} role="status">
      <span style={{ color: "#065f46", display: "flex" }}>
        <CheckIcon size={44} />
      </span>
      <div>
        <h2 style={{ ...s.warningTitle, color: "#065f46" }}>
          {alreadyInApp
            ? "O app já está instalado"
            : "Pronto! O app foi instalado"}
        </h2>
        <p style={{ margin: 0 }}>
          {alreadyInApp ? (
            "Você já está usando o app do Caminho do Perdão."
          ) : (
            <>
              Procure na tela do celular o ícone <Q>Caminho</Q>.
            </>
          )}
        </p>
      </div>
    </div>
    <Link to="/" style={s.primaryButton}>
      Abrir o site
    </Link>
  </>
);

const Instalar: React.FC = () => {
  const estreita = useTelaEstreita();
  const platform = React.useMemo(
    () =>
      typeof navigator === "undefined"
        ? detectPlatform({ userAgent: "" })
        : detectPlatform(navigator),
    [],
  );
  const prompt = React.useSyncExternalStore(
    subscribeInstallPrompt,
    getInstallPromptState,
    getInstallPromptState,
  );
  const [standalone] = React.useState(() =>
    typeof window === "undefined" ? false : isRunningStandalone(window),
  );

  let content: React.ReactNode;
  if (standalone || prompt.installed) {
    content = <InstalledView alreadyInApp={standalone} />;
  } else if (platform.inAppBrowser) {
    content = <InAppView platform={platform} />;
  } else if (platform.os === "ios") {
    content = <IosView platform={platform} />;
  } else if (platform.os === "android") {
    content = (
      <AndroidView
        canPrompt={prompt.canPrompt}
        notChrome={platform.androidNotChrome}
      />
    );
  } else {
    content = <DesktopView canPrompt={prompt.canPrompt} />;
  }

  return (
    <TelaEstreita.Provider value={estreita}>
      <Header />
      <main style={estreita ? { ...s.page, padding: "24px 12px 64px" } : s.page}>
        <h1 style={s.title}>Instale o app do Caminho do Perdão</h1>
        {!standalone && !prompt.installed && (
          <p style={s.lead}>
            Assim o Caminho fica na tela do seu celular, como um aplicativo.
          </p>
        )}

        {content}

        {!standalone && !prompt.installed && (
          <section style={s.reminder} aria-labelledby="instalar-opcional">
            <h2 id="instalar-opcional" style={{ ...s.subTitle, marginTop: 0 }}>
              Instalar não é obrigatório
            </h2>
            <p style={s.reminderText}>
              O app é o próprio site. Tudo o que aparece nele aparece também no
              site, aberto pelo navegador do celular.
            </p>
            <Link to="/" style={s.secondaryButton}>
              Abrir o site
            </Link>
          </section>
        )}
      </main>
    </TelaEstreita.Provider>
  );
};

export default Instalar;

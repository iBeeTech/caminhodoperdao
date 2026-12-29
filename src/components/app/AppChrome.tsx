import React from "react";
import { Link, Navigate, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import styled, { createGlobalStyle } from "styled-components";
import { theme } from "../../styles/theme";
import { useAppMode } from "../../utils/pwa/appMode";
import { useUserSession } from "../../utils/auth/useUserSession";
import { destinoDepoisDoLogin, voltarPermitido } from "../../utils/auth/voltar";
import { IconCaminho, IconFotos, IconInfo, IconMais, IconMemorias, IconPeregrinos, IconQr } from "./AppIcons";
import AppTopBar, { TOPBAR_HEIGHT } from "./AppTopBar";

/**
 * O "esqueleto" do modo aplicativo: só existe quando o site foi aberto pelo
 * ícone instalado (ver utils/pwa/appMode). No navegador comum não desenha nada
 * e não muda nada.
 *
 * O app é para quem tem conta (pedido de 18/12/2026): abre no login, e só
 * passa dele quem entrou. Depois do login a tela inicial é "Meu Caminho" (onde
 * também se faz a inscrição); as informações da caminhada ficam na segunda
 * aba. Ver AppGuard.
 *
 * O que ele faz:
 * - Barra do app em cima (título da tela e voltar; ver AppTopBar), em toda
 *   tela que tem abas, inclusive as que no site não têm cabeçalho (/entrar,
 *   álbuns de fotos).
 * - Barra de abas fixa embaixo (Meu Caminho, Informações, Peregrinos, QR,
 *   Memórias, Fotos, Mais), onde o polegar alcança, no lugar do menu hambúrguer do site.
 * - Navega sem recarregar a página: no app instalado, cada recarga pisca a
 *   tela em branco, o que entrega "isto é um site". Links internos passam pelo
 *   roteador do React.
 * - Volta ao topo ao abrir outra tela (sem recarga, a rolagem da tela anterior
 *   ficaria).
 * - Esconde as abas enquanto o teclado está aberto (no Android a barra subia
 *   junto com o teclado e cobria o campo) e enquanto uma janela por cima da
 *   tela está aberta (foto ampliada, avisos, formulários em janela).
 * - Áreas do admin, da equipe e do fotógrafo ficam sem abas: são ferramentas
 *   de trabalho com o menu delas.
 */

export const TABBAR_HEIGHT = 64;

/**
 * Altura de "tela cheia" para as páginas: no navegador, 100vh; no app, só o
 * espaço entre as barras (CSS var definida em AppModeStyle). Toda página que
 * ocupava min-height 100vh usa esta var, senão rolava no app só por causa das
 * barras (pedido de 18/12/2026: sem rolagem que não precisa).
 */
export const TELA_CHEIA = "var(--cpd-tela-cheia, 100vh)";

const SEM_ABAS = [/^\/admin(\/|$)/, /^\/staff(\/|$)/, /^\/upload-fotos(\/|$)/];

export function semAbas(pathname: string): boolean {
  return SEM_ABAS.some(re => re.test(pathname));
}

interface Aba {
  to: string;
  label: string;
  /** Nome para celular: com sete abas, o inteiro só cabe em tela larga. */
  curto?: string;
  icon: React.FC<{ size?: number; filled?: boolean }>;
  /** Telas que acendem esta aba além da própria. */
  ativaEm: RegExp;
  destaque?: boolean;
}

// Sete abas (29/12/2026), com o QR bem no meio.
const ABAS: Aba[] = [
  {
    to: "/dashboard",
    label: "Meu Caminho",
    curto: "Caminho",
    icon: IconCaminho,
    ativaEm: /^\/(dashboard|perfil)(\/|$)/,
  },
  {
    to: "/informacoes",
    label: "Informações",
    curto: "Infos",
    icon: IconInfo,
    ativaEm: /^\/(informacoes|perguntas)(\/|$)/,
  },
  { to: "/peregrinos", label: "Peregrinos", icon: IconPeregrinos, ativaEm: /^\/(peregrinos|loja)(\/|$)/ },
  { to: "/meu-qr", label: "Meu QR", icon: IconQr, ativaEm: /^\/meu-qr(\/|$)/, destaque: true },
  {
    to: "/memorias",
    label: "Memórias",
    icon: IconMemorias,
    ativaEm: /^\/(memorias|depoimentos|testemunhos|medalhas)(\/|$)/,
  },
  { to: "/gallery", label: "Fotos", icon: IconFotos, ativaEm: /^\/gallery(\/|$)/ },
  {
    to: "/mais",
    label: "Mais",
    icon: IconMais,
    ativaEm: /^\/(mais|termos|privacidade|responsabilityTerms|instalar|convite)(\/|$)/,
  },
];

/** É um link deste site que o roteador sabe abrir? */
function rotaInterna(anchor: HTMLAnchorElement): URL | null {
  if (anchor.target && anchor.target !== "_self") return null;
  if (anchor.hasAttribute("download")) return null;
  const href = anchor.getAttribute("href");
  if (!href || href.startsWith("#")) return null;
  let url: URL;
  try {
    url = new URL(anchor.href, window.location.href);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin) return null;
  // API, arquivos (PDF, imagens, offline.html) e o service worker: o navegador abre.
  if (url.pathname.startsWith("/api/") || /\.[a-z0-9]+$/i.test(url.pathname)) return null;
  // Mesma tela, só outra âncora: deixa o navegador rolar.
  if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) {
    return null;
  }
  return url;
}

/** Há uma janela por cima da tela (aria-modal)? */
function temJanelaAberta(): boolean {
  // Só as janelas modais: o aviso de cookies é role=dialog mas não bloqueia a tela.
  return !!document.querySelector('[aria-modal="true"]');
}

/** Telas que o app abre sem conta: o login e o que ele mesmo aponta, e as
 * ferramentas que têm acesso próprio (admin, equipe, fotógrafo, convite). */
const LIVRES_SEM_CONTA = [
  /^\/entrar(\/|$)/,
  // O QR guardado no celular vale mesmo com a sessão vencida e sem sinal (fila
  // do mosteiro); sem QR guardado, a própria tela manda para o login.
  /^\/meu-qr(\/|$)/,
  /^\/(responsabilityTerms|termos|privacidade)(\/|$)/,
  /^\/convite(\/|$)/,
  /^\/instalar(\/|$)/,
  /^\/error(\/|$)/,
  ...SEM_ABAS,
];

/**
 * Porteiro do app instalado (no navegador não faz nada):
 * - "/" não é tela no app: vai para Meu Caminho (ou para o login). Link antigo
 *   para uma seção da home (/#schedule) cai na aba Informações, na mesma seção.
 * - Sem conta, qualquer tela leva ao login, que devolve a pessoa para a tela
 *   que ela queria (?voltar=) quando é uma tela do app.
 * - Com conta, o login não aparece mais: vai para Meu Caminho.
 * O login continua aberto o ano todo; só as inscrições abrem e fecham.
 */
export const AppGuard: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const appMode = useAppMode();
  const { isLoggedIn } = useUserSession();
  const { pathname, search, hash } = useLocation();
  if (!appMode) return children;

  if (pathname === "/") {
    if (!isLoggedIn) return <Navigate to="/entrar" replace />;
    return <Navigate to={hash ? `/informacoes${hash}` : "/dashboard"} replace />;
  }
  if (!isLoggedIn && !LIVRES_SEM_CONTA.some(re => re.test(pathname))) {
    const voltar = voltarPermitido(pathname) ? `?voltar=${encodeURIComponent(pathname)}` : "";
    return <Navigate to={`/entrar${voltar}`} replace />;
  }
  if (isLoggedIn && /^\/entrar(\/|$)/.test(pathname)) {
    return <Navigate to={destinoDepoisDoLogin(search)} replace />;
  }
  return children;
};

/**
 * Barra de cima do app. Vai antes das rotas no App, para ficar no topo de
 * todas as telas; o Header do site não desenha nada no modo app. A tela de
 * login fica sem ela: no app, o login é a tela de abertura.
 */
export const AppTopo: React.FC = () => {
  const appMode = useAppMode();
  const { pathname } = useLocation();
  if (!appMode || semAbas(pathname) || /^\/entrar(\/|$)/.test(pathname)) return null;
  return <AppTopBar />;
};

const AppChrome: React.FC = () => {
  const appMode = useAppMode();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const { isLoggedIn } = useUserSession();
  const [tecladoAberto, setTecladoAberto] = React.useState(false);
  const [janelaAberta, setJanelaAberta] = React.useState(false);
  const comBarras = appMode && !semAbas(location.pathname) && !/^\/entrar(\/|$)/.test(location.pathname);
  // Abas só para quem entrou: sem conta, tudo leva ao login (AppGuard).
  const mostrarAbas = comBarras && isLoggedIn && !tecladoAberto && !janelaAberta;

  // Marca o <html> para o CSS e para os testes saberem que o app está ligado.
  React.useEffect(() => {
    const root = document.documentElement;
    if (appMode) root.dataset.appMode = "app";
    else delete root.dataset.appMode;
    return () => {
      delete root.dataset.appMode;
    };
  }, [appMode]);

  React.useEffect(() => {
    const root = document.documentElement;
    if (comBarras) root.dataset.appBarras = "sim";
    else delete root.dataset.appBarras;
    return () => {
      delete root.dataset.appBarras;
    };
  }, [comBarras]);

  React.useEffect(() => {
    const root = document.documentElement;
    if (mostrarAbas) root.dataset.appAbas = "sim";
    else delete root.dataset.appAbas;
    return () => {
      delete root.dataset.appAbas;
    };
  }, [mostrarAbas]);

  // iPhone com "barra de gestos": deixa o app ocupar até a borda de baixo
  // (as abas descontam a área do gesto com safe-area-inset-bottom). Só nas
  // telas com abas: o admin e a equipe não descontam essa área, e no navegador
  // a página fica como sempre foi.
  React.useEffect(() => {
    if (!comBarras) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) return;
    const original = meta.content;
    if (!/viewport-fit/.test(original)) meta.content = `${original}, viewport-fit=cover`;
    return () => {
      meta.content = original;
    };
  }, [comBarras]);

  // Links internos sem recarregar a página.
  React.useEffect(() => {
    if (!appMode) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const url = rotaInterna(anchor);
      if (!url) return;
      event.preventDefault();
      navigate(`${url.pathname}${url.search}${url.hash}`);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [appMode, navigate]);

  // Tela nova começa do topo; "voltar" (POP) mantém onde a pessoa estava, e
  // link com âncora (/#schedule) deixa a própria tela rolar até a seção.
  React.useEffect(() => {
    if (!appMode || navigationType === "POP" || location.hash) return;
    window.scrollTo(0, 0);
  }, [appMode, location.pathname, location.search, location.hash, navigationType]);

  // Teclado aberto = um campo de texto com foco.
  React.useEffect(() => {
    if (!appMode) return;
    const ehCampo = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
      if (el.tagName !== "INPUT") return false;
      const tipo = (el as HTMLInputElement).type;
      return !["checkbox", "radio", "button", "submit", "reset", "file", "range", "color"].includes(tipo);
    };
    const onFocusIn = (e: FocusEvent) => setTecladoAberto(ehCampo(e.target));
    // De um campo direto para outro o teclado não fecha: sem olhar para onde
    // o foco vai, a barra piscava por cima do teclado entre os dois eventos.
    const onFocusOut = (e: FocusEvent) => setTecladoAberto(ehCampo(e.relatedTarget));
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, [appMode]);

  // Janela por cima da tela (foto ampliada, aviso, formulário em janela): as
  // abas saem, senão ficavam por cima do fundo escuro e um toque nelas trocava
  // de tela com a janela aberta.
  React.useEffect(() => {
    if (!appMode) return;
    setJanelaAberta(temJanelaAberta());
    const observer = new MutationObserver(() => setJanelaAberta(temJanelaAberta()));
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-modal"],
    });
    return () => observer.disconnect();
  }, [appMode]);

  if (!appMode) return null;

  return (
    <>
      <AppModeStyle />
      {mostrarAbas && (
        <TabBar aria-label="Navegação do app">
          {ABAS.map(aba => {
            const ativa = aba.ativaEm.test(location.pathname);
            const Icon = aba.icon;
            return (
              <TabLink
                key={aba.to}
                to={aba.to}
                aria-label={aba.label}
                aria-current={ativa ? "page" : undefined}
                $ativa={ativa}
                $destaque={!!aba.destaque}
              >
                {aba.destaque ? (
                  <QrBolha $ativa={ativa}>
                    <Icon size={26} />
                  </QrBolha>
                ) : (
                  <Icon size={24} filled={ativa} />
                )}
                {aba.curto ? (
                  <TabLabel>
                    <NomeLongo>{aba.label}</NomeLongo>
                    <NomeCurto>{aba.curto}</NomeCurto>
                  </TabLabel>
                ) : (
                  <TabLabel>{aba.label}</TabLabel>
                )}
              </TabLink>
            );
          })}
        </TabBar>
      )}
    </>
  );
};

const c = theme.colors;

/** Estilos que só valem no app instalado (o componente só monta lá). */
const AppModeStyle = createGlobalStyle`
  html {
    -webkit-tap-highlight-color: transparent;
  }

  html[data-app-abas="sim"] body {
    padding-bottom: calc(${TABBAR_HEIGHT}px + env(safe-area-inset-bottom, 0px));
  }

  /* Altura de "tela cheia" no app: o que sobra entre as barras. 100vh primeiro
     para celular sem suporte a dvh; dvh acompanha a barra do navegador. */
  html[data-app-mode="app"] {
    --cpd-tela-cheia: 100vh;
    --cpd-tela-cheia: 100dvh;
  }
  html[data-app-barras="sim"] {
    --cpd-tela-cheia: calc(100vh - ${TOPBAR_HEIGHT}px - env(safe-area-inset-top, 0px));
    --cpd-tela-cheia: calc(100dvh - ${TOPBAR_HEIGHT}px - env(safe-area-inset-top, 0px));
  }
  html[data-app-barras="sim"][data-app-abas="sim"] {
    --cpd-tela-cheia: calc(100vh - ${TOPBAR_HEIGHT}px - ${TABBAR_HEIGHT}px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
    --cpd-tela-cheia: calc(100dvh - ${TOPBAR_HEIGHT}px - ${TABBAR_HEIGHT}px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
  }

  /* A raiz não força 100vh no app: somada à barra de cima e ao espaço das abas,
     ela sozinha fazia toda tela rolar. Quem ocupa a tela são as páginas. */
  html[data-app-mode="app"] #root,
  html[data-app-mode="app"] #root > div {
    min-height: 0;
  }

  /* Botões e abas não selecionam texto no toque longo, como num app. */
  button, [role="tab"], nav a {
    -webkit-user-select: none;
    user-select: none;
  }
`;

const TabBar = styled.nav`
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1200;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  align-items: stretch;
  height: calc(${TABBAR_HEIGHT}px + env(safe-area-inset-bottom, 0px));
  padding-bottom: env(safe-area-inset-bottom, 0px);
  background: rgba(255, 255, 255, 0.97);
  border-top: 1px solid ${c.border};
  box-shadow: 0 -6px 20px rgba(29, 44, 94, 0.08);
  backdrop-filter: saturate(180%) blur(12px);
  -webkit-backdrop-filter: saturate(180%) blur(12px);
`;

const TabLink = styled(Link)<{ $ativa: boolean; $destaque: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  /* Todas embaixo, para os nomes ficarem na mesma linha (a do QR é mais alta). */
  justify-content: flex-end;
  gap: 3px;
  min-width: 0;
  padding: 6px 2px 9px;
  color: ${({ $ativa }) => ($ativa ? c.primary : "#6b7280")};
  font-weight: ${({ $ativa }) => ($ativa ? 700 : 500)};
  text-decoration: none;
  position: relative;

  /* Tracinho dourado em cima da aba ativa. */
  &::before {
    content: "";
    position: absolute;
    top: 0;
    left: 50%;
    width: ${({ $ativa, $destaque }) => ($ativa && !$destaque ? "28px" : "0")};
    height: 3px;
    border-radius: 0 0 3px 3px;
    background: ${c.gold};
    transform: translateX(-50%);
    transition: width 0.2s ease;
  }

  &:active {
    opacity: 0.7;
  }
`;

const TabLabel = styled.span`
  font-size: 0.68rem;
  line-height: 1.1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;

  @media (max-width: 419px) {
    font-size: 0.6rem;
    letter-spacing: -0.02em;
    /* "Peregrinos" em negrito passa 1 ou 2px da aba: melhor que cortar com "…". */
    overflow: visible;
  }

  /* iPhone SE antigo: "Peregrinos" inteiro nos 46px de cada aba. */
  @media (max-width: 349px) {
    font-size: 0.54rem;
    letter-spacing: -0.03em;
  }
`;

const NomeLongo = styled.span`
  @media (max-width: 639px) {
    display: none;
  }
`;

const NomeCurto = styled.span`
  display: none;

  @media (max-width: 639px) {
    display: inline;
  }
`;

/** O QR fica no meio, em destaque: é o que a pessoa abre na fila do mosteiro. */
const QrBolha = styled.span<{ $ativa: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 50px;
  height: 50px;
  margin-top: -22px;
  margin-bottom: 1px;
  border-radius: 50%;
  color: ${({ $ativa }) => ($ativa ? c.primary : "#fff")};
  background: ${({ $ativa }) =>
    $ativa
      ? `linear-gradient(150deg, ${c.goldSoft} 0%, ${c.gold} 100%)`
      : `linear-gradient(150deg, ${c.gradientStart} 0%, ${c.gradientEnd} 100%)`};
  border: 3px solid #fff;
  box-shadow: 0 6px 16px rgba(29, 44, 94, 0.3);
`;

export default AppChrome;

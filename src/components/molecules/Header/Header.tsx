import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAnalytics } from "../../../hooks/useAnalytics";
import {
  HeaderWrapper,
  HeaderContainer,
  HeaderLogo,
  HeaderHomeLink,
  HeaderTitle,
  Navigation,
  NavList,
  NavItem,
  NavLink,
  NavLinkCta,
  NavTrigger,
  NavChevron,
  SubMenu,
  SubMenuLink,
  SubMenuHint,
  HeaderActions,
  MenuToggle,
} from "./Header.styles";
import AccountMenu from "./AccountMenu";
import { useUserSession } from "../../../utils/auth/useUserSession";
import { useAppMode } from "../../../utils/pwa/appMode";

/**
 * Cabeçalho do site.
 *
 * Os itens são AGRUPADOS por assunto, não listados um a um. Com Início,
 * Cronograma, Sobre, Contato, Depoimentos, Testemunhos, Galeria, Medalhas,
 * Tutoriais e Dashboard soltos lado a lado, a barra virava uma parede de texto
 * que não cabia em tela nenhuma:
 *
 * - **Home** — as seções da página inicial (âncoras).
 * - **Memórias** — o que ficou registrado das caminhadas: depoimentos,
 *   testemunhos e fotos.
 * - **FAQ** — as perguntas frequentes, no fim da home. Solto no topo a pedido
 *   do organizador (28/12/2026).
 * - **Meu Caminho** — só para quem está logado.
 *
 * Cada item do menu traz uma LINHA DE EXPLICAÇÃO embaixo. "Conquistas" sozinho
 * não dizia nada: a pessoa tinha de clicar para descobrir o que era. Rótulo de
 * uma palavra só funciona quando todo mundo já sabe o que ele significa — e
 * aqui não sabia. Por isso o item virou "Medalhas e temas", dentro de Memórias,
 * com a explicação embaixo.
 *
 * Três aparências, uma para cada comportamento (pedido de 28/12/2026): grupo que
 * abre submenu tem fundo e setinha; FAQ é link simples; Meu Caminho é botão
 * cheio. Assim dá para ver o que abre e o que leva direto para outro lugar.
 *
 * O grupo abre no PASSAR DO MOUSE e só FIXA no clique. Quem está de passagem vê
 * o conteúdo sem clicar; quem quer ler com calma clica e o menu para de sumir
 * quando o mouse escapa. No celular, onde não existe "passar o mouse", o toque
 * conta como clique e abre do mesmo jeito.
 *
 * "Inscrição" saiu junto com a seção de inscrição da home (a inscrição passa a
 * acontecer dentro da conta) e "Tutoriais" foi removido: os passo a passo de
 * cancelamento não valem mais.
 */

interface HeaderProps {
  title?: string;
  showNavigation?: boolean;
}

interface NavLeaf {
  label: string;
  href: string;
  /** Uma linha dizendo o que a pessoa vai encontrar. */
  hint?: string;
}

interface NavGroup {
  label: string;
  href?: string;
  /** Botão cheio, para o que é da pessoa (Meu Caminho). */
  isHighlighted?: boolean;
  items?: NavLeaf[];
}

/** Setinha do submenu. Gira quando o menu abre. */
const Chevron: React.FC<{ $open: boolean }> = ({ $open }) => (
  <NavChevron $open={$open} aria-hidden="true">
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path
        d="M2.5 4.5 6 8l3.5-3.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </NavChevron>
);

/**
 * No app instalado o cabeçalho do site não aparece: no lugar dele fica a barra
 * do app (título da tela, voltar e a foto da conta), montada uma vez acima das
 * rotas (AppTopo, em components/app/AppChrome), e a navegação vai para as abas
 * de baixo.
 */
const Header: React.FC<HeaderProps> = props => {
  const appMode = useAppMode();
  if (appMode) return null;
  return <SiteHeader {...props} />;
};

const SiteHeader: React.FC<HeaderProps> = ({ title, showNavigation = true }) => {
  const { t } = useTranslation("common");
  const { navigationLinkClicked, navigationMenuToggled } = useAnalytics();
  const { isLoggedIn } = useUserSession();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // Dois estados, não um: `openGroup` é o que está visível agora (pode ter sido
  // só o mouse passando), `pinnedGroup` é o que a pessoa fixou no clique. Com um
  // estado só, tirar o mouse fecharia o que ela acabou de fixar.
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [pinnedGroup, setPinnedGroup] = useState<string | null>(null);

  const navigationId = "primary-navigation";
  const navigationLabel = t("header.navigationLabel", {
    defaultValue: "Navegação principal",
  }) as string;
  const path =
    typeof window !== "undefined" ? window.location.pathname.replace(/\/+$/, "") || "/" : "/";
  // Na home as âncoras são locais (#secao); em qualquer outra página elas
  // precisam apontar para a home (/#secao).
  const isHomePage = path === "/";
  const anchorBase = isHomePage ? "" : "/";
  const appTitle = title ?? (t("app.title") as string);

  const groups: NavGroup[] = [
    {
      label: "Home",
      items: [
        {
          label: t("nav.home") as string,
          href: isHomePage ? "#home" : "/",
          hint: "O começo da página",
        },
        {
          label: t("nav.schedule") as string,
          href: `${anchorBase}#schedule`,
          hint: "Horários e paradas do dia da caminhada",
        },
        {
          label: t("nav.about") as string,
          href: `${anchorBase}#about`,
          hint: "O que é o Caminho do Perdão e a rota",
        },
        {
          label: t("nav.contact") as string,
          href: `${anchorBase}#contact`,
          hint: "Como falar com a organização",
        },
      ],
    },
    {
      label: "Memórias",
      items: [
        {
          label: t("nav.testimonials") as string,
          href: "/depoimentos",
          hint: "O que os peregrinos escreveram sobre a caminhada",
        },
        {
          label: t("nav.testimonies") as string,
          href: "/testemunhos",
          hint: "Graças e milagres contados em áudio",
        },
        {
          label: t("nav.gallery") as string,
          href: "/gallery",
          hint: "As fotos de cada edição",
        },
        {
          // Estava solto no topo como "Conquistas", que ninguém entendia sem
          // clicar. Aqui o nome diz o conteúdo e o grupo dá o contexto.
          label: "Medalhas e temas",
          href: "/medalhas",
          hint: "As medalhas que existem e o tema de cada ano",
        },
      ],
    },
    {
      label: "Peregrinos",
      items: [
        {
          label: "Mapa dos peregrinos",
          href: "/peregrinos",
          hint: "De quais cidades vêm os peregrinos",
        },
        {
          label: "Loja",
          href: "/loja",
          hint: "Produtos do Caminho, com retirada no dia da caminhada",
        },
      ],
    },
    { label: "FAQ", href: `${anchorBase}#faq` },
    // "Meu Caminho" no lugar de "Dashboard": a palavra descreve o que a pessoa
    // vai encontrar (a caminhada dela, ano a ano) em vez do tipo de tela.
    ...(isLoggedIn ? [{ label: "Meu Caminho", href: "/dashboard", isHighlighted: true }] : []),
  ];

  const handleNavClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: string,
    label: string
  ) => {
    const currentPage =
      typeof window !== "undefined"
        ? window.location.pathname === "/gallery"
          ? "gallery"
          : "landing"
        : "landing";
    navigationLinkClicked(currentPage, label, href, "header");
    if (href.startsWith("#")) {
      event.preventDefault();
      document.querySelector(href)?.scrollIntoView({ behavior: "smooth" });
    }
    setIsMenuOpen(false);
    setOpenGroup(null);
    setPinnedGroup(null);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape") return;
    if (openGroup) {
      setOpenGroup(null);
      setPinnedGroup(null);
    } else if (isMenuOpen) {
      setIsMenuOpen(false);
    }
  };

  const openOnHover = (label: string) => {
    if (!pinnedGroup) setOpenGroup(label);
  };

  const closeOnLeave = (label: string) => {
    // Menu fixado ignora a saída do mouse: foi exatamente para isso que a
    // pessoa clicou.
    if (pinnedGroup === label) return;
    setOpenGroup(current => (current === label ? null : current));
  };

  const togglePin = (label: string) => {
    if (pinnedGroup === label) {
      setPinnedGroup(null);
      setOpenGroup(null);
      return;
    }
    setPinnedGroup(label);
    setOpenGroup(label);
  };

  return (
    <HeaderWrapper onKeyDown={handleKeyDown}>
      <HeaderContainer>
        <HeaderLogo>
          <HeaderHomeLink href="/" aria-label={t("nav.home") as string}>
            <HeaderTitle aria-label={appTitle}>{appTitle}</HeaderTitle>
          </HeaderHomeLink>
        </HeaderLogo>

        {showNavigation && (
          <>
            <Navigation $open={isMenuOpen} aria-label={navigationLabel} id={navigationId}>
              <NavList>
                {groups.map(group =>
                  group.items ? (
                    <NavItem
                      key={group.label}
                      onMouseEnter={() => openOnHover(group.label)}
                      onMouseLeave={() => closeOnLeave(group.label)}
                    >
                      <NavTrigger
                        type="button"
                        $open={openGroup === group.label}
                        aria-haspopup="true"
                        aria-expanded={openGroup === group.label}
                        onClick={() => togglePin(group.label)}
                      >
                        {group.label}
                        <Chevron $open={openGroup === group.label} />
                      </NavTrigger>

                      {openGroup === group.label && (
                        <SubMenu role="menu">
                          {group.items.map(item => (
                            <li key={item.href} role="none">
                              <SubMenuLink
                                href={item.href}
                                role="menuitem"
                                onClick={event => handleNavClick(event, item.href, item.label)}
                              >
                                {item.label}
                                {item.hint && <SubMenuHint>{item.hint}</SubMenuHint>}
                              </SubMenuLink>
                            </li>
                          ))}
                        </SubMenu>
                      )}
                    </NavItem>
                  ) : (
                    <NavItem key={group.label}>
                      {React.createElement(
                        group.isHighlighted ? NavLinkCta : NavLink,
                        {
                          href: group.href,
                          onClick: (event: React.MouseEvent<HTMLAnchorElement>) =>
                            handleNavClick(event, group.href as string, group.label),
                        },
                        group.label
                      )}
                    </NavItem>
                  )
                )}
              </NavList>
            </Navigation>

            <HeaderActions>
              <AccountMenu />
            </HeaderActions>

            {/* Depois do avatar no DOM de propósito: no celular a ordem é
                logo → conta → hambúrguer, que é onde o polegar espera cada um. */}
            <MenuToggle
              $open={isMenuOpen}
              aria-label={t("header.menuToggle") as string}
              aria-expanded={isMenuOpen}
              aria-controls={navigationId}
              onClick={() => {
                const nextState = !isMenuOpen;
                setIsMenuOpen(nextState);
                setOpenGroup(null);
                setPinnedGroup(null);
                navigationMenuToggled(nextState ? "open" : "close", "mobile_menu");
              }}
            >
              <span />
              <span />
              <span />
            </MenuToggle>
          </>
        )}
      </HeaderContainer>
    </HeaderWrapper>
  );
};

export default Header;

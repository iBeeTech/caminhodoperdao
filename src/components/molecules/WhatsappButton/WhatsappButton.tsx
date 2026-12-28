import React from "react";
import styled, { css } from "styled-components";
import { useLocation } from "react-router-dom";
import whatsappIcon from "../../../assets/whatsapp.png";
import { useAnalytics } from "../../../hooks/useAnalytics";
import { whatsappLink } from "../../../utils/whatsapp";
import { useAppMode } from "../../../utils/pwa/appMode";

interface WhatsappButtonProps {
  /** De onde veio o toque, para o analytics (ex.: "faq"). */
  origin: string;
  message?: string;
  children?: React.ReactNode;
}

/** Botão "Falar no WhatsApp", para o meio das páginas. */
const WhatsappButton: React.FC<WhatsappButtonProps> = ({
  origin,
  message,
  children = "Falar no WhatsApp",
}) => {
  const { externalLinkClicked } = useAnalytics();
  return (
    <Pill
      href={whatsappLink(message)}
      target="_blank"
      rel="noopener noreferrer nofollow"
      onClick={() => externalLinkClicked("whatsapp", undefined, undefined, origin)}
    >
      <img src={whatsappIcon} alt="" width={20} height={20} />
      {children}
    </Pill>
  );
};

/** Telas de trabalho da equipe: ali o botão só atrapalharia. */
const TEAM_PAGES = /^\/(admin|staff|upload-fotos)(\/|$)/;

/**
 * Botão redondo no canto, em todas as páginas públicas do site. No app
 * instalado não aparece: o canto é das abas, e o WhatsApp fica em "Mais".
 */
export const FloatingWhatsapp: React.FC = () => {
  const appMode = useAppMode();
  const { pathname } = useLocation();
  const { externalLinkClicked } = useAnalytics();
  if (appMode || TEAM_PAGES.test(pathname)) return null;
  return (
    <Floating
      href={whatsappLink()}
      target="_blank"
      rel="noopener noreferrer nofollow"
      aria-label="Falar com a organização no WhatsApp"
      onClick={() => externalLinkClicked("whatsapp", undefined, undefined, "floating")}
    >
      <img src={whatsappIcon} alt="" width={32} height={32} />
    </Floating>
  );
};

const focusRing = css`
  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.gold};
    outline-offset: 3px;
  }
`;

const Pill = styled.a`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 48px;
  padding: 10px 24px;
  border: 1px solid #128c7e;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: #fff;
  color: #0b6b60;
  font-weight: 700;
  text-decoration: none;
  transition: background 0.2s ease;

  &:hover {
    background: #e7f8f3;
  }

  ${focusRing}
`;

const Floating = styled.a`
  position: fixed;
  right: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  /* Abaixo do menu (1000) e do aviso de cookies (9999). */
  z-index: 900;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.28);
  transition: transform 0.2s ease;

  &:hover {
    transform: scale(1.06);
  }

  ${focusRing}

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }

  @media print {
    display: none;
  }
`;

export default WhatsappButton;

import React from "react";

/**
 * Desenhos simples dos botões que a pessoa vai procurar no celular. São
 * desenhos próprios, só parecidos o bastante para a pessoa reconhecer o botão.
 */

type IconProps = { size?: number; color?: string };

/** Botão Compartilhar do iPhone: quadrado aberto em cima com seta para cima. */
export const ShareIcon: React.FC<IconProps> = ({ size = 40, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" focusable="false">
    <path d="M14 16H11a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V18a2 2 0 0 0-2-2h-3" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M20 25V5" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
    <path d="M14 10.5 20 4.5l6 6" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** "Adicionar à Tela de Início": quadrado de cantos redondos com um mais. */
export const AddSquareIcon: React.FC<IconProps> = ({ size = 40, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" focusable="false">
    <rect x="6" y="6" width="28" height="28" rx="7" stroke={color} strokeWidth="2.6" />
    <path d="M20 13v14M13 20h14" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
  </svg>
);

/** Três pontinhos em pé, o menu do Chrome no Android. */
export const DotsVerticalIcon: React.FC<IconProps> = ({ size = 40, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <circle cx="20" cy="9" r="3.4" fill={color} />
    <circle cx="20" cy="20" r="3.4" fill={color} />
    <circle cx="20" cy="31" r="3.4" fill={color} />
  </svg>
);

/** Três pontinhos deitados, o menu "Mais" do Safari mais novo. */
export const DotsHorizontalIcon: React.FC<IconProps> = ({ size = 40, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <circle cx="9" cy="20" r="3.4" fill={color} />
    <circle cx="20" cy="20" r="3.4" fill={color} />
    <circle cx="31" cy="20" r="3.4" fill={color} />
  </svg>
);

/** Celular com um ícone na tela: "instalar no celular". */
export const PhoneIcon: React.FC<IconProps> = ({ size = 40, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" focusable="false">
    <rect x="10" y="3" width="20" height="34" rx="4" stroke={color} strokeWidth="2.6" />
    <rect x="15" y="12" width="10" height="10" rx="2.5" fill={color} />
    <path d="M17 32h6" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
  </svg>
);

/** Visto de "pronto". */
export const CheckIcon: React.FC<IconProps> = ({ size = 40, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" focusable="false">
    <circle cx="20" cy="20" r="16" stroke={color} strokeWidth="2.6" />
    <path d="m13 20.5 5 5 9-10" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

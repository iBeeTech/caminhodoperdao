import React from "react";

/**
 * Ícones do modo aplicativo, em traço (24x24), desenhados aqui para não puxar
 * biblioteca de ícones só por causa de seis desenhos. `currentColor`: a cor vem
 * do texto da aba (azul quando ativa, cinza quando não).
 */

type IconProps = { size?: number; filled?: boolean };

const base = (size: number): React.SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
});

export const IconInicio: React.FC<IconProps> = ({ size = 24, filled }) => (
  <svg {...base(size)}>
    <path d="M3 10.5 12 3l9 7.5" />
    <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.15 : 0} />
  </svg>
);

/** "i" num círculo: aba Informações. */
export const IconInfo: React.FC<IconProps> = ({ size = 24, filled }) => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="9" fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.15 : 0} />
    <path d="M12 11v5.5M12 7.6v.2" strokeWidth={2.4} />
  </svg>
);

/** Pegadas: "Meu Caminho". */
export const IconCaminho: React.FC<IconProps> = ({ size = 24, filled }) => (
  <svg {...base(size)}>
    <path d="M8 3.5c1.7 0 2.6 1.9 2.6 4.3S9.7 12 8 12s-2.6-1.8-2.6-4.2S6.3 3.5 8 3.5Z" fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.15 : 0} />
    <path d="M6 14.5h4v1.8a2 2 0 0 1-4 0Z" />
    <path d="M16 8c1.7 0 2.6 1.9 2.6 4.3S17.7 16.5 16 16.5s-2.6-1.8-2.6-4.2S14.3 8 16 8Z" fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.15 : 0} />
    <path d="M14 19h4v.8a2 2 0 0 1-4 0Z" />
  </svg>
);

export const IconQr: React.FC<IconProps> = ({ size = 24 }) => (
  <svg {...base(size)}>
    <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1" />
    <rect x="14" y="3.5" width="6.5" height="6.5" rx="1" />
    <rect x="3.5" y="14" width="6.5" height="6.5" rx="1" />
    <path d="M14 14h2.5v2.5H14zM18.5 14h2v2M14 18.5h2v2M18.5 18.5h2v2h-2z" />
  </svg>
);

export const IconFotos: React.FC<IconProps> = ({ size = 24, filled }) => (
  <svg {...base(size)}>
    <rect x="3" y="4.5" width="18" height="15" rx="2.5" fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.15 : 0} />
    <circle cx="8.5" cy="9.5" r="1.6" />
    <path d="m21 15.5-5-5-8.5 9" />
  </svg>
);

/** Duas pessoas: aba Peregrinos. */
export const IconPeregrinos: React.FC<IconProps> = ({ size = 24, filled }) => (
  <svg {...base(size)}>
    <circle cx="9" cy="8" r="3.5" fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.15 : 0} />
    <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
    <path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.2 14.6c2 .8 3.3 2.7 3.3 5.4" />
  </svg>
);

/** Medalha: aba Memórias. */
export const IconMemorias: React.FC<IconProps> = ({ size = 24, filled }) => (
  <svg {...base(size)}>
    <path d="M8 3l4 6 4-6" />
    <circle cx="12" cy="15" r="6" fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.15 : 0} />
    <path d="M12 12.6v4.8M9.6 15h4.8" />
  </svg>
);

export const IconMais: React.FC<IconProps> = ({ size = 24, filled }) => (
  <svg {...base(size)}>
    <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.15 : 0} />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
  </svg>
);

export const IconVoltar: React.FC<IconProps> = ({ size = 24 }) => (
  <svg {...base(size)} strokeWidth={2.4}>
    <path d="M15 5 8 12l7 7" />
  </svg>
);

export const IconSeta: React.FC<IconProps> = ({ size = 18 }) => (
  <svg {...base(size)}>
    <path d="m9 5 7 7-7 7" />
  </svg>
);

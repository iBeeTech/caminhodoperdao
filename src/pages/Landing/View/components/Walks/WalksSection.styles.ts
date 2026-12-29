import styled, { css } from "styled-components";
import { SectionContainer, SectionTitle } from "../shared";

export const WalksSectionWrapper = styled.section`
  padding: 72px 0 40px;
  background: ${({ theme }) => theme.colors.surface};
`;

export const Container = styled(SectionContainer)``;

export const Title = styled(SectionTitle)`
  margin-bottom: 1rem;
`;

export const Intro = styled.p`
  max-width: 720px;
  margin: 0 auto 3rem;
  text-align: center;
  font-size: 1.1rem;
  line-height: 1.7;
  color: ${({ theme }) => theme.colors.muted};
`;

export const Grid = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 24px;
  /* Três colunas iguais, cartões da mesma altura; em tela menor, um por linha. */
  grid-template-columns: repeat(3, minmax(0, 1fr));

  @media (max-width: 900px) {
    grid-template-columns: minmax(0, 1fr);
    max-width: 520px;
    margin: 0 auto;
  }
`;

export const Card = styled.li<{ $muted?: boolean; $highlight?: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 28px 24px;
  border-radius: ${({ theme }) => theme.radius.lg};
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme, $muted }) => ($muted ? theme.colors.background : theme.colors.surface)};
  box-shadow: ${({ $muted }) => ($muted ? "none" : "0 8px 24px rgba(29, 44, 94, 0.08)")};

  /* O botão do cronograma alinha no pé dos três cartões. */
  > :last-child {
    margin-top: auto;
  }

  /* Destaque só em cor e sombra: o tamanho fica igual ao dos outros. */
  ${({ $highlight, theme }) =>
    $highlight &&
    css`
      border-color: ${theme.colors.gold};
      box-shadow: 0 0 0 3px ${theme.colors.gold}, 0 18px 40px rgba(29, 44, 94, 0.22);
    `}
`;

export const Season = styled.span`
  font-size: 0.85rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.goldDark};
`;

export const CardTitle = styled.h3`
  margin: 0;
  font-size: 1.5rem;
  color: ${({ theme }) => theme.colors.primary};
`;

export const Tagline = styled.p`
  margin: 0;
  font-weight: 600;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.text};
`;

export const Text = styled.p`
  margin: 0;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.muted};
`;

export const Facts = styled.ul`
  margin: 4px 0 0;
  padding-left: 18px;
  line-height: 1.6;
  color: ${({ theme }) => theme.colors.text};
`;

export const Badge = styled.span<{ $tone: "open" | "soon" | "closed" | "info" }>`
  align-self: flex-start;
  padding: 4px 12px;
  border-radius: ${({ theme }) => theme.radius.pill};
  font-size: 0.85rem;
  font-weight: 700;
  color: ${({ theme, $tone }) => ($tone === "open" ? theme.colors.surface : theme.colors.primary)};
  background: ${({ theme, $tone }) =>
    $tone === "open"
      ? theme.colors.success
      : $tone === "soon"
        ? theme.colors.goldSoft
        : theme.colors.border};
`;

export const Motto = styled.p`
  margin: 0;
  font-style: italic;
  color: ${({ theme }) => theme.colors.secondary};
`;

/** Cartaz no topo do cartão: recorte do alto (logo, cruz e título) que abre o cartaz inteiro. */
export const PosterLink = styled.a`
  display: block;
  margin: -28px -24px 4px;
  border-radius: ${({ theme }) => `${theme.radius.lg} ${theme.radius.lg} 0 0`};
  overflow: hidden;
  position: relative;
  text-decoration: none;

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.secondary};
    outline-offset: -3px;
  }
`;

export const PosterImg = styled.img`
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  object-position: top center;
`;

export const PosterHint = styled.span`
  position: absolute;
  right: 12px;
  bottom: 12px;
  padding: 4px 10px;
  border-radius: ${({ theme }) => theme.radius.pill};
  font-size: 0.8rem;
  font-weight: 700;
  color: #fff;
  background: rgba(29, 20, 60, 0.75);
`;

export const Help = styled.div`
  margin-top: 36px;
  text-align: center;

  p {
    margin: 0 0 12px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text};
  }
`;

/** Capa de quem não tem cartaz, na mesma medida do cartaz. */
export const CoverPlain = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin: -28px -24px 4px;
  aspect-ratio: 4 / 3;
  border-radius: ${({ theme }) => `${theme.radius.lg} ${theme.radius.lg} 0 0`};
  background: linear-gradient(
    150deg,
    ${({ theme }) => theme.colors.gradientStart},
    ${({ theme }) => theme.colors.gradientEnd}
  );

  /* Só o símbolo do logo: o nome, marrom, some no fundo azul. */
  img {
    width: 45%;
    aspect-ratio: 1080 / 890;
    object-fit: cover;
    object-position: top center;
  }
`;

export const CoverDate = styled.span`
  color: #fff;
  font-size: 1.25rem;
  font-weight: 700;
`;

export const NextLabel = styled.span`
  position: absolute;
  z-index: 1;
  top: -16px;
  left: 50%;
  transform: translateX(-50%);
  padding: 6px 18px;
  border-radius: ${({ theme }) => theme.radius.pill};
  font-size: 0.95rem;
  font-weight: 700;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.primary};
  background: ${({ theme }) => theme.colors.gold};
`;

/** Botão do cronograma, sempre no pé do cartão. */
export const CronogramaButton = styled.button<{ $open: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-height: 48px;
  padding: 10px 16px;
  border: 1px solid ${({ theme }) => theme.colors.primary};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme, $open }) => ($open ? theme.colors.primary : "transparent")};
  color: ${({ theme, $open }) => ($open ? "#fff" : theme.colors.primary)};
  font: inherit;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
  /* O menu leva a #schedule; sem isso o cabeçalho fixo cobre o botão. */
  scroll-margin-top: 96px;

  &::after {
    content: "";
    flex-shrink: 0;
    width: 9px;
    height: 9px;
    border: solid currentColor;
    border-width: 0 2.5px 2.5px 0;
    transform: ${({ $open }) =>
      $open ? "translateY(3px) rotate(225deg)" : "translateY(-3px) rotate(45deg)"};
  }

  &:hover:not(:disabled) {
    background: ${({ theme, $open }) => ($open ? theme.colors.secondary : "#eef1fa")};
  }

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.gold};
    outline-offset: 3px;
  }

  &:disabled {
    border-color: ${({ theme }) => theme.colors.border};
    color: #6b7280;
    cursor: not-allowed;
  }

  &:disabled::after {
    display: none;
  }
`;

/** Cronograma aberto: a largura toda, embaixo dos três cartões. */
export const Panel = styled.li`
  order: 1;
  grid-column: 1 / -1;
  padding: 24px 28px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-top: 4px solid ${({ theme }) => theme.colors.gold};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.colors.background};

  /* Os blocos do cronograma lado a lado; o aviso (p) ocupa a linha inteira. */
  > div:last-child {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
    gap: 8px 36px;

    > p {
      grid-column: 1 / -1;
    }

    > div {
      border-bottom: none;
    }
  }

  @media (max-width: 900px) {
    /* No celular fica logo depois do cartão que abriu. */
    order: 0;
    padding: 20px 18px;
  }
`;

export const PanelHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;

  h3 {
    margin: 0;
    font-size: 1.35rem;
    color: ${({ theme }) => theme.colors.primary};
  }
`;

export const PanelClose = styled.button`
  flex-shrink: 0;
  min-height: 44px;
  padding: 8px 18px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.colors.surface};
  color: ${({ theme }) => theme.colors.primary};
  font: inherit;
  font-weight: 700;
  cursor: pointer;
`;

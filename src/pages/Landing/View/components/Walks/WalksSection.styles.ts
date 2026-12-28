import styled from "styled-components";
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
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  /* Cronograma de agosto aberto não estica os outros dois cartões. */
  align-items: start;
`;

export const Card = styled.li<{ $muted?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 28px 24px;
  border-radius: ${({ theme }) => theme.radius.lg};
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme, $muted }) => ($muted ? theme.colors.background : theme.colors.surface)};
  box-shadow: ${({ $muted }) => ($muted ? "none" : "0 8px 24px rgba(29, 44, 94, 0.08)")};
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

/** Correção do que está impresso no cartaz (ex.: horário que mudou). */
export const PosterNote = styled.p`
  margin: 0;
  padding: 10px 12px;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.primary};
  background: ${({ theme }) => theme.colors.goldSoft};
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

import styled, { css } from "styled-components";
import { TELA_CHEIA } from "../../components/app/AppChrome";
import { theme } from "../../styles/theme";

const c = theme.colors;

export const Tela = styled.div`
  min-height: ${TELA_CHEIA};
  background: #f2f3f7;
`;

export const Conteudo = styled.main`
  max-width: 560px;
  margin: 0 auto;
  padding: 16px 16px 24px;
`;

export const Bloco = styled.section`
  scroll-margin-top: 76px;
  margin-bottom: 22px;
`;

export const TituloBloco = styled.h2`
  margin: 0 0 8px 6px;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${c.muted};
`;

export const Lista = styled.div`
  background: #fff;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);

  > * + * {
    border-top: 1px solid #eceef3;
  }
`;

export const Ajuda = styled.div`
  margin-top: 16px;
  text-align: center;
`;

export const Nota = styled.p`
  margin: 12px 6px 0;
  font-size: 0.82rem;
  color: ${c.muted};
`;

export const Linha = styled.a`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 52px;
  padding: 10px 14px 10px 16px;
  color: ${c.text};
  text-decoration: none;
  font-weight: 600;

  > svg {
    flex-shrink: 0;
    color: #9ca3af;
  }

  &:active {
    background: #f3f4f6;
  }
`;

export const Dobra = styled.details`
  &[open] > summary svg {
    transform: rotate(90deg);
  }
`;

export const Resumo = styled.summary`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 52px;
  padding: 12px 14px 12px 16px;
  color: ${c.text};
  font-weight: 600;
  cursor: pointer;
  list-style: none;

  &::-webkit-details-marker {
    display: none;
  }

  > svg {
    flex-shrink: 0;
    color: #9ca3af;
    transition: transform 0.2s ease;
  }
`;

export const Corpo = styled.div`
  padding: 0 16px 16px;
  color: ${c.text};
  font-size: 0.92rem;
  line-height: 1.55;

  > * + * {
    margin-top: 10px;
  }

  /* Só os links diretos: o botão da rota tem estilo próprio. */
  > a {
    color: ${c.secondary};
    font-weight: 700;
    text-decoration: underline;
  }
`;

export const Texto = styled.span`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  line-height: 1.3;
`;

export const Estacao = styled.span`
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${c.goldDark};
  margin-bottom: 2px;
`;

export const Dica = styled.span`
  margin-top: 2px;
  font-size: 0.82rem;
  font-weight: 400;
  color: ${c.muted};
`;

const TONS = {
  open: { fundo: "#dcfce7", texto: "#166534" },
  soon: { fundo: c.goldSoft, texto: "#6b4a06" },
  closed: { fundo: "#fee2e2", texto: "#991b1b" },
  info: { fundo: "#e0e7ff", texto: c.primary },
};

export const Selo = styled.span<{ $tom: keyof typeof TONS }>`
  margin-top: 6px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
  background: ${({ $tom }) => TONS[$tom].fundo};
  color: ${({ $tom }) => TONS[$tom].texto};
`;

export const Fatos = styled.ul`
  margin: 0;
  padding-left: 18px;

  li + li {
    margin-top: 4px;
  }
`;

export const Lema = styled.p`
  font-style: italic;
  color: ${c.secondary};
`;

/** Os três cartões das caminhadas, um embaixo do outro. */
export const Cartoes = styled.div`
  display: grid;
  gap: 14px;
`;

export const Cartao = styled.details<{ $destaque: boolean }>`
  background: #fff;
  border: 1px solid transparent;
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 1px 4px rgba(29, 44, 94, 0.1);

  ${({ $destaque }) =>
    $destaque &&
    css`
      border-color: ${c.gold};
      box-shadow: 0 0 0 2px ${c.gold}, 0 8px 22px rgba(29, 44, 94, 0.14);
    `}

  &[open] > summary svg {
    transform: rotate(-90deg);
  }
`;

export const Topo = styled.summary`
  display: block;
  padding: 16px;
  cursor: pointer;
  list-style: none;

  &::-webkit-details-marker {
    display: none;
  }

  &:focus-visible {
    outline: 3px solid ${c.secondary};
    outline-offset: -3px;
  }
`;

export const Proxima = styled.span`
  display: block;
  margin: -16px -16px 14px;
  padding: 7px 16px;
  font-size: 0.82rem;
  font-weight: 700;
  color: ${c.primary};
  background: ${c.gold};
`;

export const Nome = styled.h3`
  margin: 0;
  font-size: 1.2rem;
  line-height: 1.3;
  color: ${c.primary};
`;

export const Quando = styled.p`
  margin: 4px 0 0;
  font-size: 0.98rem;
  font-weight: 600;
  color: ${c.text};
`;

/** Estado da inscrição à esquerda, "Ver detalhes" à direita. */
export const Pe = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-top: 12px;

  ${Selo} {
    margin-top: 0;
  }
`;

export const Detalhes = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  font-size: 0.88rem;
  font-weight: 700;
  color: ${c.secondary};

  svg {
    transform: rotate(90deg);
    transition: transform 0.2s ease;
  }
`;

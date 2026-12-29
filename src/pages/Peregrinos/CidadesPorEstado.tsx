import React from "react";
import styled from "styled-components";
import { IconSeta } from "../../components/app/AppIcons";
import { MapPoint, pointKey } from "./api";
import { agruparPorEstado } from "./agruparCidades";

interface CidadesPorEstadoProps {
  pontos: MapPoint[];
  /** Tem alguém com foto nesta cidade? Só essas abrem. */
  temFoto: (chave: string) => boolean;
  onAbrir: (chave: string) => void;
}

/** Até aqui a lista cabe aberta e sem busca; acima disso, os estados começam fechados. */
const POUCAS_CIDADES = 12;

/** Lista das cidades, compacta para aguentar centenas (pedido de 29/12/2026). */
const CidadesPorEstado: React.FC<CidadesPorEstadoProps> = ({ pontos, temFoto, onAbrir }) => {
  const [busca, setBusca] = React.useState("");
  const grupos = React.useMemo(() => agruparPorEstado(pontos, busca), [pontos, busca]);
  const comBusca = pontos.length > POUCAS_CIDADES;
  const buscando = busca.trim() !== "";
  const abertos = !comBusca || buscando;

  return (
    <Secao aria-labelledby="cidades-titulo">
      <h2 id="cidades-titulo">Peregrinos por cidade</h2>
      {pontos.some(ponto => temFoto(pointKey(ponto))) && (
        <p>Toque numa cidade sublinhada para ver quem é de lá.</p>
      )}
      {comBusca && (
        <Busca
          type="search"
          value={busca}
          onChange={event => setBusca(event.target.value)}
          placeholder="Buscar cidade ou estado"
          aria-label="Buscar cidade ou estado"
        />
      )}
      {grupos.length === 0 && <p role="status">Nenhuma cidade encontrada.</p>}
      {grupos.map(grupo => (
        // A `key` muda com a busca: os estados achados abrem, e fecham ao limpar.
        <Estado key={`${grupo.uf}-${abertos}`} open={abertos}>
          <summary>
            <strong>{grupo.nome}</strong>
            <small>
              {grupo.pontos.length} {grupo.pontos.length === 1 ? "cidade" : "cidades"}
            </small>
            <Total aria-label={`${grupo.total} ${grupo.total === 1 ? "peregrino" : "peregrinos"}`}>
              {grupo.total.toLocaleString("pt-BR")}
            </Total>
            <IconSeta />
          </summary>
          <ul>
            {grupo.pontos.map(ponto => {
              const chave = pointKey(ponto);
              const conteudo = (
                <>
                  <span>{ponto.approximate ? "Outras cidades" : ponto.city}</span>
                  <b>{ponto.count.toLocaleString("pt-BR")}</b>
                </>
              );
              return (
                <li key={chave}>
                  {temFoto(chave) ? (
                    <Etiqueta as="button" type="button" onClick={() => onAbrir(chave)}>
                      {conteudo}
                    </Etiqueta>
                  ) : (
                    <Etiqueta>{conteudo}</Etiqueta>
                  )}
                </li>
              );
            })}
          </ul>
        </Estado>
      ))}
    </Secao>
  );
};

const Secao = styled.section`
  margin-top: 24px;

  h2 {
    margin: 0 0 4px;
    font-size: 1.15rem;
    color: ${({ theme }) => theme.colors.primary};
  }

  > p {
    margin: 0 0 12px;
    font-size: 0.88rem;
    color: ${({ theme }) => theme.colors.muted};
  }
`;

const Busca = styled.input`
  width: 100%;
  min-height: 46px;
  margin-bottom: 12px;
  padding: 10px 14px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.colors.surface};
  /* 16px: abaixo disso o iPhone dá zoom ao tocar no campo. */
  font: inherit;
  font-size: 1rem;
  box-sizing: border-box;
`;

const Estado = styled.details`
  background: ${({ theme }) => theme.colors.surface};
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};

  & + & {
    margin-top: 8px;
  }

  summary {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 46px;
    padding: 6px 12px 6px 14px;
    cursor: pointer;
    list-style: none;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary svg {
    flex-shrink: 0;
    color: #9ca3af;
    transition: transform 0.2s ease;
  }

  &[open] > summary svg {
    transform: rotate(90deg);
  }

  small {
    color: ${({ theme }) => theme.colors.muted};
  }

  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0;
    padding: 4px 12px 14px;
    list-style: none;
  }
`;

const Total = styled.span`
  margin-left: auto;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.primary};
`;

const Etiqueta = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 4px 12px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.colors.background};
  color: ${({ theme }) => theme.colors.text};
  font: inherit;
  font-size: 0.88rem;

  b {
    color: ${({ theme }) => theme.colors.primary};
  }

  button& {
    cursor: pointer;
  }

  button& > span {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`;

export default CidadesPorEstado;

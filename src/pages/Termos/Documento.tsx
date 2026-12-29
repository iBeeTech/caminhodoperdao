import React from "react";
import styled from "styled-components";
import { Header } from "../../components";
import { TELA_CHEIA } from "../../components/app/AppChrome";
import { ORGANIZACAO, identificacao } from "../../data/organizacao";
import { TERMS_VERSION_LABEL } from "../../data/termos";

/** Moldura dos textos legais: título, data, quem responde e o contato. */
const Documento: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <Pagina>
    <Header />
    <Texto id="main-content">
      <h1>{titulo}</h1>
      <p>
        <small>Versão de {TERMS_VERSION_LABEL}.</small>
      </p>
      {children}
    </Texto>
  </Pagina>
);

export const QuemSomos: React.FC = () => (
  <p>
    <strong>{identificacao() ?? "Organização do Caminho do Perdão"}</strong>
    <br />
    E-mail: <a href={`mailto:${ORGANIZACAO.email}`}>{ORGANIZACAO.email}</a>
    <br />
    Telefone: {ORGANIZACAO.telefone}
  </p>
);

const Pagina = styled.div`
  min-height: ${TELA_CHEIA};
  background: ${({ theme }) => theme.colors.surface};
`;

const Texto = styled.main`
  max-width: 720px;
  margin: 0 auto;
  padding: 24px 18px 56px;
  color: ${({ theme }) => theme.colors.text};
  line-height: 1.65;

  h1,
  h2 {
    color: ${({ theme }) => theme.colors.primary};
    line-height: 1.25;
  }

  h1 {
    margin: 0 0 4px;
    font-size: 1.7rem;
  }

  h2 {
    margin: 28px 0 8px;
    font-size: 1.2rem;
    scroll-margin-top: 90px;
  }

  p {
    margin: 0 0 12px;
  }

  ul {
    margin: 0 0 12px;
    padding-left: 22px;
  }

  li + li {
    margin-top: 6px;
  }

  a {
    color: ${({ theme }) => theme.colors.secondary};
    text-decoration: underline;
    overflow-wrap: anywhere;
  }
`;

export default Documento;

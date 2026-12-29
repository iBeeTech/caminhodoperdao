import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import styled from "styled-components";
import { theme } from "../../styles/theme";
import AccountMenu from "../molecules/Header/AccountMenu";
import { useUserSession } from "../../utils/auth/useUserSession";
import { IconVoltar } from "./AppIcons";

/**
 * Barra de cima do modo aplicativo, no lugar do cabeçalho do site.
 *
 * - Nome da tela em vez do menu do site (a navegação foi para as abas de baixo).
 * Montada uma vez só, acima das rotas (ver AppTopo em AppChrome).
 *
 * - Seta de voltar fora das abas principais: no iPhone o app instalado não tem
 *   botão de voltar nenhum, e sem ela a pessoa ficava presa numa tela interna.
 * - A foto da conta continua à direita, com o mesmo menu (Perfil, QR, mapa, Sair).
 * - Azul da marca, a mesma cor da barra de status do Android (theme_color do
 *   manifesto): as duas viram uma faixa só, como num app.
 */

export const TOPBAR_HEIGHT = 56;

const TITULOS: Array<[RegExp, string]> = [
  [/^\/$/, "Caminho do Perdão"],
  [/^\/dashboard/, "Meu Caminho"],
  [/^\/meu-qr/, "Meu QR"],
  [/^\/gallery\/pedido/, "Pedido de fotos"],
  [/^\/gallery/, "Fotos"],
  [/^\/mais/, "Mais"],
  [/^\/informacoes/, "Informações"],
  [/^\/perguntas/, "Perguntas frequentes"],
  [/^\/perfil/, "Perfil"],
  [/^\/memorias/, "Memórias"],
  [/^\/medalhas/, "Medalhas e temas"],
  [/^\/loja/, "Loja"],
  [/^\/peregrinos/, "Peregrinos"],
  [/^\/depoimentos/, "Depoimentos"],
  [/^\/testemunhos/, "Testemunhos"],
  [/^\/responsabilityTerms/, "Termo de responsabilidade"],
  [/^\/termos/, "Termos de Uso"],
  [/^\/privacidade/, "Privacidade"],
  [/^\/instalar/, "Instalar o app"],
  [/^\/entrar/, "Entrar"],
  [/^\/convite/, "Convite"],
];

/** Telas das abas: são "a raiz" do app, então não têm seta de voltar. */
const RAIZES = /^\/(dashboard|informacoes|peregrinos|meu-qr|memorias|gallery|mais)?\/?$/;

export function tituloDaTela(pathname: string): string {
  return TITULOS.find(([re]) => re.test(pathname))?.[1] ?? "Caminho do Perdão";
}

const AppTopBar: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isLoggedIn } = useUserSession();
  const raiz = RAIZES.test(location.pathname);
  const titulo = tituloDaTela(location.pathname);

  const voltar = () => {
    // O React Router guarda a posição no histórico em `idx`. Zero = esta foi a
    // primeira tela aberta (veio de um link do WhatsApp, por exemplo): não há
    // para onde voltar dentro do app, então vai para a tela inicial, Meu Caminho.
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate("/dashboard", { replace: true });
  };

  return (
    <Barra>
      <Lado>
        {!raiz && (
          <BotaoVoltar type="button" onClick={voltar} aria-label="Voltar">
            <IconVoltar size={24} />
          </BotaoVoltar>
        )}
      </Lado>
      <Titulo $raiz={raiz}>{titulo}</Titulo>
      <Lado $direita>
        {isLoggedIn ? (
          <Conta>
            <AccountMenu />
          </Conta>
        ) : location.pathname.startsWith("/entrar") ? null : (
          // Só "Entrar": "Cadastrar-se" fica dentro da própria tela de entrar,
          // e os dois botões não cabem ao lado do título num celular pequeno.
          <Entrar href="/entrar">Entrar</Entrar>
        )}
      </Lado>
    </Barra>
  );
};

const c = theme.colors;

const Barra = styled.header`
  position: sticky;
  top: 0;
  z-index: 1000;
  display: grid;
  /* Laterais iguais: o título fica no centro da tela, com ou sem seta. */
  grid-template-columns: 1fr minmax(0, auto) 1fr;
  gap: 8px;
  align-items: center;
  min-height: ${TOPBAR_HEIGHT}px;
  padding: env(safe-area-inset-top, 0px) 12px 0 4px;
  background: linear-gradient(135deg, ${c.gradientStart} 0%, ${c.gradientEnd} 100%);
  color: #fff;
  box-shadow: 0 2px 12px rgba(29, 44, 94, 0.25);
`;

const Lado = styled.div<{ $direita?: boolean }>`
  display: flex;
  align-items: center;
  justify-content: ${({ $direita }) => ($direita ? "flex-end" : "flex-start")};
  min-width: 0;
`;

const BotaoVoltar = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: #fff;
  cursor: pointer;

  &:active {
    background: rgba(255, 255, 255, 0.15);
  }
`;

const Titulo = styled.h1<{ $raiz: boolean }>`
  margin: 0;
  font-size: ${({ $raiz }) => ($raiz ? "1.2rem" : "1.05rem")};
  font-weight: 700;
  line-height: 1.2;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
`;

/* O menu da conta foi feito para fundo branco: aqui só a setinha ao lado da
   foto precisa de cor clara (o estilo dela é inline, daí o !important). O
   menu aberto continua branco. */
const Conta = styled.div`
  min-width: 44px;
  display: flex;
  justify-content: flex-end;

  > div > button {
    color: #fff !important;
  }
`;

const Entrar = styled.a`
  display: inline-flex;
  align-items: center;
  height: 34px;
  padding: 0 16px;
  border-radius: 999px;
  background: #fff;
  color: ${c.primary};
  font-weight: 700;
  font-size: 0.9rem;
  text-decoration: none;
  white-space: nowrap;

  &:active {
    opacity: 0.8;
  }
`;

export default AppTopBar;

import React from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useLocation } from "react-router-dom";
import { Header } from "../../components";
import { IconSeta } from "../../components/app/AppIcons";
import { useWalks } from "../../hooks/useWalks";
import { nextWalk } from "../../data/walksMerge";
import { CRONOGRAMA_ID } from "../Landing/View/components/Walks/AgostoCronograma";
import RouteStops from "../../components/molecules/RouteStops";
import CaminhadaCard from "./CaminhadaCard";
import {
  Bloco,
  Cartoes,
  Conteudo,
  Corpo,
  Dica,
  Dobra,
  Linha,
  Lista,
  Nota,
  Resumo,
  Tela,
  Texto,
  TituloBloco,
} from "./Informacoes.styles";

/**
 * Aba "Informações" do app instalado. O que importa aqui são as três
 * caminhadas (pedido de 29/12/2026): um cartão para cada, com a próxima em
 * destaque. O resto ocupa duas linhas:
 *
 * - "O que é o Caminho", que abre no toque;
 * - "Perguntas frequentes", que tem tela própria (/perguntas).
 *
 * Memórias e termo de responsabilidade ficam na aba Mais.
 *
 * Sem botão de inscrição: a inscrição é em Meu Caminho. Os dados das
 * caminhadas vêm do /admin/caminhadas (useWalks), como na home.
 */
const Informacoes: React.FC = () => {
  const walks = useWalks();
  const proxima = nextWalk(walks);
  const { t } = useTranslation("landing");
  const { hash } = useLocation();

  // Link antigo para uma seção da home (/#schedule, /#about) chega aqui pelo
  // porteiro do app, sem a rolagem do navegador: rola até a seção quando as
  // caminhadas já estão na tela.
  React.useEffect(() => {
    if (!hash) return;
    const id = decodeURIComponent(hash.slice(1));
    const timer = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ block: "start" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [hash, walks.length]);

  // As perguntas moravam aqui; link antigo (/#faq, /informacoes#faq) vai para a tela delas.
  if (hash === "#faq") return <Navigate to="/perguntas" replace />;

  return (
    <Tela>
      {/* No app instalado não desenha nada (a barra do app fica em cima). */}
      <Header />
      <Conteudo id="main-content">
        <Bloco>
          <TituloBloco>As caminhadas do ano</TituloBloco>
          <Cartoes>
            {walks.map(walk => (
              <CaminhadaCard
                key={walk.key}
                walk={walk}
                isProxima={walk === proxima}
                // Link antigo /#schedule (cronograma de agosto) chega aqui aberto.
                abertoAoChegar={walk.key === "agosto" && hash === `#${CRONOGRAMA_ID}`}
              />
            ))}
          </Cartoes>
          <Nota>A inscrição é feita em Meu Caminho, enquanto estiver aberta.</Nota>
        </Bloco>

        <Bloco>
          <TituloBloco>Saiba mais</TituloBloco>
          <Lista>
            <Dobra id="about" open={hash === "#about"}>
              <Resumo>
                <span>O que é o Caminho do Perdão</span>
                <IconSeta />
              </Resumo>
              <Corpo>
                <p>{t("about.description")}</p>
                <RouteStops />
              </Corpo>
            </Dobra>
            <Linha href="/perguntas">
              <Texto>
                Perguntas frequentes
                <Dica>Inscrição, pagamento, credenciamento e loja</Dica>
              </Texto>
              <IconSeta />
            </Linha>
          </Lista>
        </Bloco>
      </Conteudo>
    </Tela>
  );
};

export default Informacoes;

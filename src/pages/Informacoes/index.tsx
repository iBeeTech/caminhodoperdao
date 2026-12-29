import React from "react";
import { useTranslation } from "react-i18next";
import styled from "styled-components";
import { Header } from "../../components";
import { TELA_CHEIA } from "../../components/app/AppChrome";
import { IconSeta } from "../../components/app/AppIcons";
import { WalkInfo, shortDate } from "../../data/walks";
import { useWalks } from "../../hooks/useWalks";
import { openingLabel, registrationForecast } from "../../data/walksMerge";
import { CRONOGRAMA_ID } from "../Landing/View/components/Walks/AgostoCronograma";
import WalkCronograma from "../Landing/View/components/Walks/WalkCronograma";
import { statusBadge } from "../Landing/View/components/Walks/WalksSection";
import FaqList from "../../components/molecules/Faq/FaqList";
import RouteStops from "../../components/molecules/RouteStops";
import WhatsappButton from "../../components/molecules/WhatsappButton/WhatsappButton";
import { formatPrice } from "../../components/molecules/Faq/faqItems";
import { theme } from "../../styles/theme";

/**
 * Aba "Informações" do app instalado (pedido de 18/12/2026): o que a home do
 * site conta, em formato de app e por ordem de interesse.
 *
 * 1. As três caminhadas, uma linha cada com o estado da inscrição; o resto
 *    (texto, datas, cronograma de agosto, cartaz) abre no toque.
 * 2. O que é o Caminho, também fechado por padrão.
 * 3. As perguntas frequentes, as mesmas da home.
 * 4. Atalhos para memórias e para o termo de responsabilidade.
 *
 * Sem botão de inscrição: a inscrição é em Meu Caminho. Os dados das
 * caminhadas vêm do /admin/caminhadas (useWalks), como na home.
 */

const Informacoes: React.FC = () => {
  const walks = useWalks();
  const { t } = useTranslation("landing");
  const hash = typeof window !== "undefined" ? window.location.hash : "";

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

  return (
    <Tela>
      {/* No app instalado não desenha nada (a barra do app fica em cima). */}
      <Header />
      <Conteudo id="main-content">
        <Bloco>
          <TituloBloco>As caminhadas do ano</TituloBloco>
          <Lista>
            {walks.map(walk => (
              <CaminhadaItem
                key={walk.key}
                walk={walk}
                // Link antigo /#schedule (cronograma de agosto) chega aqui aberto.
                abertoAoChegar={walk.key === "agosto" && hash === `#${CRONOGRAMA_ID}`}
              />
            ))}
          </Lista>
          <Nota>A inscrição é feita em Meu Caminho, enquanto estiver aberta.</Nota>
        </Bloco>

        <Bloco>
          <TituloBloco>O Caminho</TituloBloco>
          <Lista>
            <Dobra id="about" open={hash === "#about"}>
              <Resumo>
                <span>O que é o Caminho do Perdão</span>
                <Seta />
              </Resumo>
              <Corpo>
                <p>{t("about.description")}</p>
                <RouteStops />
              </Corpo>
            </Dobra>
            <Linha href="/responsabilityTerms">
              <span>Termo de responsabilidade</span>
              <IconSeta />
            </Linha>
          </Lista>
        </Bloco>

        <Bloco id="faq">
          <TituloBloco>Perguntas frequentes</TituloBloco>
          <FaqList />
          <Ajuda>
            <WhatsappButton origin="informacoes" />
          </Ajuda>
        </Bloco>

        <Bloco>
          <TituloBloco>Memórias</TituloBloco>
          <Lista>
            <Linha href="/depoimentos">
              <Texto>
                Depoimentos
                <Dica>O que os peregrinos escreveram</Dica>
              </Texto>
              <IconSeta />
            </Linha>
            <Linha href="/testemunhos">
              <Texto>
                Testemunhos
                <Dica>Graças e milagres contados em áudio</Dica>
              </Texto>
              <IconSeta />
            </Linha>
            <Linha href="/medalhas">
              <Texto>
                Medalhas e temas
                <Dica>As medalhas e o tema de cada ano</Dica>
              </Texto>
              <IconSeta />
            </Linha>
          </Lista>
        </Bloco>
      </Conteudo>
    </Tela>
  );
};

const CaminhadaItem: React.FC<{ walk: WalkInfo; abertoAoChegar: boolean }> = ({
  walk,
  abertoAoChegar,
}) => {
  const badge = statusBadge(walk);
  const registration = walk.next?.registration;
  const forecast = registrationForecast(walk);
  const titulo = `${walk.next?.editionLabel && walk.key === "quaresma" ? `${walk.next.editionLabel} ` : ""}${walk.name}`;

  return (
    <Dobra open={abertoAoChegar}>
      <Resumo>
        <Texto>
          <Estacao>{walk.season}</Estacao>
          {titulo}
          {walk.next?.dateLabel && <Dica>{walk.next.dateLabel}</Dica>}
          {badge && <Selo $tom={badge.tone}>{badge.label}</Selo>}
        </Texto>
        <Seta />
      </Resumo>
      <Corpo>
        {walk.tagline && <strong>{walk.tagline}</strong>}
        <p>{walk.description}</p>
        {walk.next && (walk.next.details.length > 0 || registration || forecast) && (
          <Fatos>
            {forecast && <li>{forecast}</li>}
            {walk.next.details.map(detail => (
              <li key={detail}>{detail}</li>
            ))}
            {registration && (
              <li>
                Inscrições: de {openingLabel(registration.opensAt)} até{" "}
                {shortDate(registration.closesAt)}
                {registration.spots ? `, ${registration.spots} vagas` : ""}
              </li>
            )}
            {registration?.priceCents && <li>Valor da inscrição: {formatPrice(registration.priceCents)}</li>}
          </Fatos>
        )}
        {walk.motto && <Lema>“{walk.motto}”</Lema>}
        {walk.poster && (
          <a href={walk.poster.src} target="_blank" rel="noopener noreferrer">
            Ver o cartaz
          </a>
        )}
        <WalkCronograma walk={walk} />
      </Corpo>
    </Dobra>
  );
};

const c = theme.colors;

const Tela = styled.div`
  min-height: ${TELA_CHEIA};
  background: #f2f3f7;
`;

const Conteudo = styled.main`
  max-width: 560px;
  margin: 0 auto;
  padding: 16px 16px 24px;
`;

const Bloco = styled.section`
  scroll-margin-top: 76px;
  margin-bottom: 22px;
`;

const TituloBloco = styled.h2`
  margin: 0 0 8px 6px;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${c.muted};
`;

const Lista = styled.div`
  background: #fff;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);

  > * + * {
    border-top: 1px solid #eceef3;
  }
`;

const Ajuda = styled.div`
  margin-top: 16px;
  text-align: center;
`;

const Nota = styled.p`
  margin: 8px 6px 0;
  font-size: 0.82rem;
  color: ${c.muted};
`;

const Linha = styled.a`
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

const Dobra = styled.details`
  &[open] > summary svg {
    transform: rotate(90deg);
  }
`;

const Resumo = styled.summary`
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

const Seta: React.FC = () => <IconSeta />;

const Corpo = styled.div`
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

const Texto = styled.span`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  line-height: 1.3;
`;

const Estacao = styled.span`
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${c.goldDark};
  margin-bottom: 2px;
`;

const Dica = styled.span`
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

const Selo = styled.span<{ $tom: keyof typeof TONS }>`
  margin-top: 6px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
  background: ${({ $tom }) => TONS[$tom].fundo};
  color: ${({ $tom }) => TONS[$tom].texto};
`;

const Fatos = styled.ul`
  margin: 0;
  padding-left: 18px;

  li + li {
    margin-top: 4px;
  }
`;

const Lema = styled.p`
  font-style: italic;
  color: ${c.secondary};
`;

export default Informacoes;

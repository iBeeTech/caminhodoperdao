import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import RouteStops from "../../../../../components/molecules/RouteStops";
import WhatsappButton from "../../../../../components/molecules/WhatsappButton/WhatsappButton";
import { SectionContainer, SectionTitle } from "../shared";

/**
 * O que vale para todas as caminhadas: o que é, desde quando, por onde passa.
 * Data, horário e valor de cada uma ficam nos cartões logo abaixo.
 */
const AboutSection: React.FC = () => {
  const { t } = useTranslation("landing");
  const facts = t("about.facts", { returnObjects: true }) as { title: string; text: string }[];

  return (
    <Wrapper id="about">
      <SectionContainer>
        <Title>{t("about.title")}</Title>
        <Columns>
          <div>
            <Lead>{t("about.description")}</Lead>
            <Facts>
              {facts.map(fact => (
                <div key={fact.title}>
                  <dt>{fact.title}</dt>
                  <dd>{fact.text}</dd>
                </div>
              ))}
            </Facts>
            <WhatsappButton origin="about" />
          </div>
          <RouteStops />
        </Columns>
      </SectionContainer>
    </Wrapper>
  );
};

const Wrapper = styled.section`
  padding: 72px 0;
  background: ${({ theme }) => theme.colors.background};
  scroll-margin-top: 60px;
`;

const Title = styled(SectionTitle)`
  margin-bottom: 2.5rem;
`;

const Columns = styled.div`
  display: grid;
  gap: 40px;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  align-items: start;

  @media (max-width: 900px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const Lead = styled.p`
  margin: 0 0 24px;
  font-size: 1.1rem;
  line-height: 1.8;
  color: ${({ theme }) => theme.colors.muted};
`;

const Facts = styled.dl`
  margin: 0 0 28px;
  display: grid;
  gap: 18px;

  dt {
    font-weight: 700;
    color: ${({ theme }) => theme.colors.primary};
  }

  dd {
    margin: 4px 0 0;
    line-height: 1.6;
    color: ${({ theme }) => theme.colors.muted};
  }
`;

export default AboutSection;

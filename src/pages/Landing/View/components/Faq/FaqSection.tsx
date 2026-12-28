import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import FaqList from "../../../../../components/molecules/Faq/FaqList";
import WhatsappButton from "../../../../../components/molecules/WhatsappButton/WhatsappButton";
import { SectionContainer, SectionTitle } from "../shared";

/** Perguntas frequentes (28/12/2026), no lugar da janela "Antes de começar". */
const FaqSection: React.FC = () => {
  const { t } = useTranslation("common");
  return (
    <Wrapper id="faq">
      <SectionContainer>
        <Title>{t("faq.title")}</Title>
        <Narrow>
          <FaqList />
          <Help>
            <p>{t("faq.stillInDoubt")}</p>
            <WhatsappButton origin="faq" message={t("faq.whatsappMessage") as string} />
          </Help>
        </Narrow>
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

const Narrow = styled.div`
  max-width: 780px;
  margin: 0 auto;
`;

const Help = styled.div`
  margin-top: 36px;
  text-align: center;

  p {
    margin: 0 0 14px;
    font-size: 1.1rem;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text};
  }
`;

export default FaqSection;

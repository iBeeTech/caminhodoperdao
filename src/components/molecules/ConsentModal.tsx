import React from "react";
import { useTranslation } from "react-i18next";
import styled from "styled-components";
import { CONSENT_CHANGE_EVENT, hasStoredConsent, saveConsent } from "../../utils/consent";
import { useAppMode } from "../../utils/pwa/appMode";

/**
 * Aviso de cookies do site. Os necessários não dependem de permissão; os de
 * estatística, sim, e recusar precisa ser tão fácil quanto aceitar (LGPD e guia
 * de cookies da ANPD). Por isso ninguém é obrigado a aceitar para usar o site.
 *
 * No app instalado ele não aparece: sem escolha, a estatística fica desligada.
 * Quem quiser liga na tela de aceite dos termos ou em /privacidade.
 */
const ConsentModal: React.FC = () => {
  const appMode = useAppMode();
  const { t } = useTranslation("common");
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    // A escolha também pode ser feita na tela de aceite e em /privacidade.
    const reler = () => setOpen(!hasStoredConsent());
    reler();
    window.addEventListener(CONSENT_CHANGE_EVENT, reler);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, reler);
  }, []);

  const handleChoice = (analytics: boolean) => {
    saveConsent(analytics);
    setOpen(false);
  };

  if (!open || appMode) return null;

  return (
    <BannerContainer>
      <Dialog role="dialog" aria-live="polite" aria-labelledby="consent-title">
        <Title id="consent-title">{t("consent.title")}</Title>
        <Description>
          {t("consent.description")} <a href="/privacidade#cookies">{t("consent.more")}</a>
        </Description>
        <Actions>
          <ChoiceButton type="button" onClick={() => handleChoice(false)}>
            {t("consent.refuse")}
          </ChoiceButton>
          <ChoiceButton type="button" onClick={() => handleChoice(true)}>
            {t("consent.accept")}
          </ChoiceButton>
        </Actions>
      </Dialog>
    </BannerContainer>
  );
};

const BannerContainer = styled.div`
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 9999;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 10px;
  pointer-events: none;
`;

const Dialog = styled.div`
  width: 100%;
  max-width: 640px;
  background: #ffffff;
  border-radius: 12px;
  padding: 12px 14px;
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.16);
  pointer-events: auto;
  border: 1px solid #e5e7eb;
`;

const Title = styled.h2`
  margin: 0 0 8px;
  color: #111827;
  font-size: 1rem;
`;

const Description = styled.p`
  margin: 0;
  color: #374151;
  line-height: 1.35;
  font-size: 0.88rem;

  a {
    font-weight: 700;
    text-decoration: underline;
  }
`;

const Actions = styled.div`
  margin-top: 10px;
  display: flex;
  gap: 8px;
  justify-content: flex-end;

  @media (max-width: 560px) {
    flex-direction: column;
  }
`;

const Button = styled.button`
  border: none;
  border-radius: 999px;
  padding: 7px 12px;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
`;

/** Os dois botões são iguais de propósito: nenhuma opção é empurrada. */
const ChoiceButton = styled(Button)`
  min-height: 44px;
  background: ${({ theme }) => theme.colors.primary};
  color: #ffffff;
`;

export default ConsentModal;

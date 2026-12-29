import React from "react";
import styled from "styled-components";
import { CONSENT_CHANGE_EVENT, canTrackAnalytics, saveConsent } from "../../utils/consent";

/** Mudar de ideia sobre os cookies tem de ser tão fácil quanto aceitar (LGPD, art. 8º, § 5º). */
const EscolhaCookies: React.FC = () => {
  const [ligado, setLigado] = React.useState(canTrackAnalytics);

  React.useEffect(() => {
    const reler = () => setLigado(canTrackAnalytics());
    window.addEventListener(CONSENT_CHANGE_EVENT, reler);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, reler);
  }, []);

  const mudar = (novo: boolean) => {
    saveConsent(novo);
    // A estatística que já estava rodando nesta página só para ao recarregar.
    if (!novo) window.location.reload();
  };

  return (
    <Caixa>
      <input type="checkbox" checked={ligado} onChange={e => mudar(e.target.checked)} />
      <span>
        <strong>Permitir cookies de estatística neste aparelho</strong>
        <br />
        {ligado ? "Ligado. Desmarque para desligar." : "Desligado."}
      </span>
    </Caixa>
  );
};

const Caixa = styled.label`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.colors.background};
  cursor: pointer;

  input {
    flex-shrink: 0;
    width: 22px;
    height: 22px;
    margin: 2px 0 0;
  }
`;

export default EscolhaCookies;

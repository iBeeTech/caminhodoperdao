import React from "react";
import { useTranslation } from "react-i18next";
import styled from "styled-components";
import { useWalks } from "../../../hooks/useWalks";
import { useRegistrationInfo } from "../../../hooks/useRegistrationInfo";
import { ROUTE_MAP_URL } from "../../../data/route";
import { buildFaq } from "./faqItems";

/** As perguntas frequentes, por assunto; cada resposta abre no toque. */
const FaqList: React.FC = () => {
  const { t } = useTranslation("common");
  const info = useRegistrationInfo();
  const quaresma = useWalks().find(walk => walk.key === "quaresma");

  return (
    <Groups>
      {buildFaq(t, info, quaresma).map(group => (
        <div key={group.key}>
          <GroupTitle>{group.title}</GroupTitle>
          <Box>
            {group.entries.map(entry => (
              <details key={entry.key}>
                <summary>{entry.question}</summary>
                <p>
                  {entry.answer}
                  {entry.key === "route" && (
                    <>
                      {" "}
                      <a href={ROUTE_MAP_URL} target="_blank" rel="noopener noreferrer">
                        Ver a rota no Google Maps
                      </a>
                    </>
                  )}
                </p>
              </details>
            ))}
          </Box>
        </div>
      ))}
    </Groups>
  );
};

const Groups = styled.div`
  display: grid;
  gap: 28px;
`;

const GroupTitle = styled.h3`
  margin: 0 0 10px;
  font-size: 1.05rem;
  color: ${({ theme }) => theme.colors.primary};
`;

const Box = styled.div`
  background: ${({ theme }) => theme.colors.surface};
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  overflow: hidden;

  details + details {
    border-top: 1px solid ${({ theme }) => theme.colors.border};
  }

  summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 52px;
    padding: 12px 18px;
    font-weight: 600;
    line-height: 1.4;
    color: ${({ theme }) => theme.colors.text};
    cursor: pointer;
    list-style: none;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary::after {
    content: "+";
    flex-shrink: 0;
    font-size: 1.4rem;
    line-height: 1;
    color: ${({ theme }) => theme.colors.secondary};
  }

  details[open] > summary::after {
    content: "−";
  }

  summary:hover {
    background: ${({ theme }) => theme.colors.background};
  }

  summary:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.secondary};
    outline-offset: -3px;
  }

  p {
    margin: 0;
    padding: 0 18px 18px;
    line-height: 1.6;
    color: ${({ theme }) => theme.colors.muted};
  }

  a {
    color: ${({ theme }) => theme.colors.secondary};
    font-weight: 700;
  }
`;

export default FaqList;

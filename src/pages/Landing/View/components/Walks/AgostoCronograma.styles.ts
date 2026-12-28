import styled from "styled-components";

export const Details = styled.details`
  border-top: 1px solid ${({ theme }) => theme.colors.border};
  padding-top: 12px;
  /* O menu leva a #schedule; sem isso o cabeçalho fixo cobre o título. */
  scroll-margin-top: 96px;
`;

export const Summary = styled.summary`
  cursor: pointer;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.primary};

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.secondary};
    outline-offset: 2px;
  }
`;

export const Body = styled.div`
  display: grid;
  gap: 4px;
  margin-top: 12px;
  /* Linhas longas do cronograma quebram dentro do cartão, sem rolagem lateral. */
  overflow-wrap: anywhere;
`;

export const ScheduleNote = styled.p`
  margin: 0;
  color: #b45309;
  background: #fff7ed;
  border: 1px solid #fed7aa;
  padding: 12px 14px;
  border-radius: 12px;
  font-weight: 600;
  line-height: 1.5;
`;

export const NoteContent = styled.span`
  display: flex;
  align-items: flex-start;
  gap: 10px;
`;

export const NoteIcon = styled.img`
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  margin-top: 2px;
`;

export const ScheduleBlock = styled.div`
  padding: 12px 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border};

  &:last-of-type {
    border-bottom: none;
  }

  p {
    margin: 0;
    color: ${({ theme }) => theme.colors.muted};
    line-height: 1.6;
  }
`;

export const BlockTitle = styled.h4`
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 8px 0;
  color: #1f2937;
  font-size: 1.1rem;
`;

export const BlockSubtitle = styled.h4`
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 8px 0;
  color: #1f2937;
  font-size: 1rem;
`;

export const TitleIcon = styled.img`
  width: 22px;
  height: 22px;
  flex-shrink: 0;
`;

export const ScheduleList = styled.ul`
  list-style: none;
  margin: 0;
  padding-left: 0;
  display: grid;
  gap: 6px;
  color: ${({ theme }) => theme.colors.muted};
  line-height: 1.5;
`;

/** Cronograma que ainda não existe: mesma linha dos outros cartões, apagada. */
export const DisabledSummary = styled.div`
  border-top: 1px solid ${({ theme }) => theme.colors.border};
  padding-top: 12px;
  font-weight: 700;
  color: #6b7280;
  cursor: not-allowed;

  &::before {
    content: "▸";
    margin-right: 8px;
  }
`;

import React from "react";
import { useTranslation } from "react-i18next";
import { ROUTE_STOPS } from "../../../../../data/route";
import type { WalkInfo } from "../../../../../data/walks";
import AgostoCronograma from "./AgostoCronograma";
import {
  BlockSubtitle,
  Body,
  Details,
  DisabledSummary,
  ScheduleBlock,
  ScheduleList,
  Summary,
} from "./AgostoCronograma.styles";

/**
 * "Ver o cronograma do Caminho" em todos os cartões (28/12/2026).
 *
 * - Agosto tem o cronograma completo.
 * - Caminhada com data mostra as linhas do cronograma do admin; enquanto não
 *   houver, as do cartão (credenciamento e saída). Assim não existe um segundo
 *   lugar com horário escrito à mão, que ficaria velho.
 * - Sem data (Advento), aparece desabilitado.
 */
const WalkCronograma: React.FC<{ walk: WalkInfo }> = ({ walk }) => {
  const { t } = useTranslation("landing");
  const next = walk.next;

  if (walk.key === "agosto") return <AgostoCronograma schedule={next?.schedule} />;

  const items = next?.schedule?.walkItems.length ? next.schedule.walkItems : next?.details ?? [];
  if (!next || items.length === 0) {
    return <DisabledSummary aria-disabled="true">{t("schedule.toggle")} (em breve)</DisabledSummary>;
  }

  const routeItems = next.schedule?.routeItems?.length
    ? next.schedule.routeItems
    : [`25 km a pé: ${ROUTE_STOPS.map(stop => stop.name).join(", ")}.`];

  return (
    <Details>
      <Summary>{t("schedule.toggle")}</Summary>
      <Body>
        <ScheduleBlock>
          <BlockSubtitle>{next.dateLabel ?? walk.name}</BlockSubtitle>
          <ScheduleList>
            {items.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ScheduleList>
        </ScheduleBlock>
        <ScheduleBlock>
          <BlockSubtitle>Percurso</BlockSubtitle>
          <ScheduleList>
            {routeItems.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ScheduleList>
        </ScheduleBlock>
      </Body>
    </Details>
  );
};

export default WalkCronograma;

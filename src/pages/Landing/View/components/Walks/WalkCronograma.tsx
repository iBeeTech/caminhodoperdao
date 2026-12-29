import React from "react";
import { useTranslation } from "react-i18next";
import { ROUTE_STOPS } from "../../../../../data/route";
import type { WalkInfo } from "../../../../../data/walks";
import AgostoCronograma, { AgostoConteudo } from "./AgostoCronograma";
import {
  BlockSubtitle,
  Body,
  Details,
  DisabledSummary,
  ScheduleBlock,
  ScheduleList,
  Summary,
} from "./AgostoCronograma.styles";

/** Linhas da caminhada: as do admin; senão, as do cartão (credenciamento e saída). */
function walkItems(walk: WalkInfo): string[] {
  const next = walk.next;
  return next?.schedule?.walkItems.length ? next.schedule.walkItems : next?.details ?? [];
}

export function hasCronograma(walk: WalkInfo): boolean {
  return walk.key === "agosto" ? walk.next !== null : walkItems(walk).length > 0;
}

/** O cronograma em si, sem o botão que abre. */
export const CronogramaConteudo: React.FC<{ walk: WalkInfo }> = ({ walk }) => {
  const next = walk.next;
  if (walk.key === "agosto") return <AgostoConteudo schedule={next?.schedule} />;
  const routeItems = next?.schedule?.routeItems?.length
    ? next.schedule.routeItems
    : [`25 km a pé: ${ROUTE_STOPS.map(stop => stop.name).join(", ")}.`];

  return (
    <Body>
      <ScheduleBlock>
        <BlockSubtitle>{next?.dateLabel ?? walk.name}</BlockSubtitle>
        <ScheduleList>
          {walkItems(walk).map(item => (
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
  );
};

/**
 * "Ver o cronograma do Caminho" em todas as caminhadas (28/12/2026). Esta é a
 * versão que abre no próprio lugar (/informacoes); a home usa o painel largo.
 *
 * - Agosto tem o cronograma completo.
 * - Caminhada com data mostra as linhas do cronograma do admin; enquanto não
 *   houver, as do cartão. Assim não existe um segundo lugar com horário
 *   escrito à mão, que ficaria velho.
 * - Sem data (Advento), aparece desabilitado.
 */
const WalkCronograma: React.FC<{ walk: WalkInfo }> = ({ walk }) => {
  const { t } = useTranslation("landing");
  if (!hasCronograma(walk)) {
    return <DisabledSummary aria-disabled="true">{t("schedule.toggle")} (em breve)</DisabledSummary>;
  }
  if (walk.key === "agosto") return <AgostoCronograma schedule={walk.next?.schedule} />;
  return (
    <Details>
      <Summary>{t("schedule.toggle")}</Summary>
      <CronogramaConteudo walk={walk} />
    </Details>
  );
};

export default WalkCronograma;

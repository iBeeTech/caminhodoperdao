import React from "react";
import { useTranslation } from "react-i18next";
import warningIcon from "../../../../../assets/warning.png";
import scheduleIcon from "../../../../../assets/schedule.png";
import bedIcon from "../../../../../assets/bed.png";
import walkingIcon from "../../../../../assets/walking.png";
import infoIcon from "../../../../../assets/info.png";
import type { WalkInfo } from "../../../../../data/walks";
import { scheduleDate } from "../../../../../data/walksMerge";
import TrackSection from "../../../../../components/analytics/TrackSection";
import { LANDING_SECTIONS } from "../../../../../utils/analytics/catalog/sections";
import {
  BlockSubtitle,
  BlockTitle,
  Body,
  Details,
  NoteContent,
  NoteIcon,
  ScheduleBlock,
  ScheduleList,
  ScheduleNote,
  Summary,
  TitleIcon,
} from "./AgostoCronograma.styles";

/**
 * Cronograma do Caminho do Perdão de AGOSTO (pernoite no mosteiro em 01/08,
 * saída às 4h de 02/08). Até 17/12/2026 era uma seção solta da home, e com as
 * três caminhadas parecia valer para todas — a da Quaresma, por exemplo, não
 * tem pernoite e sai à meia-noite. Por isso agora mora dentro do cartão de
 * agosto, fechado por padrão. Na home o conteúdo abre num painel largo embaixo
 * dos três cartões (WalksSection); em /informacoes, no próprio lugar.
 *
 * O menu "Cronograma" aponta para #schedule: quem tem esse id se abre sozinho
 * quando a página chega (ou navega) até ele.
 */
export const CRONOGRAMA_ID = "schedule";

type WalkSchedule = NonNullable<NonNullable<WalkInfo["next"]>["schedule"]>;

interface AgostoCronogramaProps {
  /** Datas e horários do `/admin/caminhadas`. Sem eles, vale o `landing.json`. */
  schedule?: WalkSchedule;
}

/**
 * Chama `onOpen` quando a página chega em #schedule ou alguém clica num link
 * para lá. O menu da home não muda o hash (só rola até a seção), por isso
 * também escuta o clique, na fase de captura, antes da rolagem.
 */
export function useCronogramaLink(onOpen: () => void): void {
  React.useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash !== `#${CRONOGRAMA_ID}`) return;
      onOpen();
      document.getElementById(CRONOGRAMA_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    const openFromLink = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      const href = link?.getAttribute("href") ?? "";
      if (href === `#${CRONOGRAMA_ID}` || href === `/#${CRONOGRAMA_ID}`) onOpen();
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    document.addEventListener("click", openFromLink, true);
    return () => {
      window.removeEventListener("hashchange", openFromHash);
      document.removeEventListener("click", openFromLink, true);
    };
  }, [onOpen]);
}

/**
 * Mesmo registro de visualização ("schedule") da antiga seção solta, para os
 * painéis do Amplitude não zerarem com a mudança de lugar.
 */
export const CronogramaTrack: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <TrackSection
    pageName="landing"
    sectionId={LANDING_SECTIONS.SCHEDULE.id}
    sectionName={LANDING_SECTIONS.SCHEDULE.name}
    position={LANDING_SECTIONS.SCHEDULE.position}
  >
    {children}
  </TrackSection>
);

export const AgostoConteudo: React.FC<AgostoCronogramaProps> = ({ schedule }) => {
  const { t } = useTranslation("landing");
  const confessionItems = t("schedule.confession.items", {
    returnObjects: true,
  }) as string[];
  const sleepItems = schedule?.arrivalItems.length
    ? schedule.arrivalItems
    : (t("schedule.sleep.items", { returnObjects: true }) as string[]);
  const walkItems = schedule?.walkItems.length
    ? schedule.walkItems
    : (t("schedule.walk.items", { returnObjects: true }) as string[]);
  const sleepTitle = schedule?.arrivalDate
    ? t("schedule.sleep.titleWithDate", { date: scheduleDate(schedule.arrivalDate) })
    : t("schedule.sleep.title");
  const walkTitle = schedule?.eventDate
    ? t("schedule.walk.titleWithDate", { date: scheduleDate(schedule.eventDate) })
    : t("schedule.walk.title");
  const distanceItems = schedule?.routeItems?.length
    ? schedule.routeItems
    : (t("schedule.distance.items", { returnObjects: true }) as string[]);
  const distanceClosingLines = schedule?.closingLines?.length
    ? schedule.closingLines
    : (t("schedule.distance.closingLines", { returnObjects: true }) as string[]);

  return (
    <Body>
      <ScheduleNote>
        <NoteContent>
          <NoteIcon src={warningIcon} alt="" />
          <span>{t("schedule.note")}</span>
        </NoteContent>
      </ScheduleNote>

      <ScheduleBlock>
        <BlockTitle>
          <TitleIcon src={scheduleIcon} alt="" />
          <span>{t("schedule.confession.title")}</span>
        </BlockTitle>
        <ScheduleList>
          {confessionItems.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ScheduleList>
      </ScheduleBlock>

      <ScheduleBlock>
        <BlockSubtitle>
          <TitleIcon src={bedIcon} alt="" />
          <span>{sleepTitle}</span>
        </BlockSubtitle>
        <ScheduleList>
          {sleepItems.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ScheduleList>
      </ScheduleBlock>

      <ScheduleBlock>
        <BlockSubtitle>
          <TitleIcon src={walkingIcon} alt="" />
          <span>{walkTitle}</span>
        </BlockSubtitle>
        <ScheduleList>
          {walkItems.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ScheduleList>
      </ScheduleBlock>

      <ScheduleBlock>
        <BlockSubtitle>
          <TitleIcon src={infoIcon} alt="" />
          <span>{t("schedule.distance.title")}</span>
        </BlockSubtitle>
        {Array.isArray(distanceItems) && distanceItems.length > 0 ? (
          <>
            <ScheduleList>
              {distanceItems.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ScheduleList>
            {Array.isArray(distanceClosingLines) &&
              distanceClosingLines.length > 0 && (
                <div
                  style={{
                    marginTop: "12px",
                    textAlign: "center",
                    color: "#000",
                    fontWeight: 700,
                  }}
                >
                  {distanceClosingLines.map((line, index) => (
                    <div key={index}>{line}</div>
                  ))}
                </div>
              )}
          </>
        ) : (
          <p>{t("schedule.distance.description")}</p>
        )}
      </ScheduleBlock>
    </Body>
  );
};

/** Versão que abre no próprio lugar, usada em /informacoes. */
const AgostoCronograma: React.FC<AgostoCronogramaProps> = ({ schedule }) => {
  const { t } = useTranslation("landing");
  const detailsRef = React.useRef<HTMLDetailsElement>(null);
  const open = React.useCallback(() => {
    if (detailsRef.current) detailsRef.current.open = true;
  }, []);
  useCronogramaLink(open);

  return (
    <CronogramaTrack>
      <Details id={CRONOGRAMA_ID} ref={detailsRef}>
        <Summary>{t("schedule.toggle")}</Summary>
        <AgostoConteudo schedule={schedule} />
      </Details>
    </CronogramaTrack>
  );
};

export default AgostoCronograma;

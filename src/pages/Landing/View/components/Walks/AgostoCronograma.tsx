import React from "react";
import { useTranslation } from "react-i18next";
import warningIcon from "../../../../../assets/warning.png";
import scheduleIcon from "../../../../../assets/schedule.png";
import bedIcon from "../../../../../assets/bed.png";
import walkingIcon from "../../../../../assets/walking.png";
import infoIcon from "../../../../../assets/info.png";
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
 * agosto, fechado por padrão para não esticar a grade dos três cartões.
 *
 * O menu "Cronograma" aponta para #schedule: este bloco usa esse id e se abre
 * sozinho quando a página chega (ou navega) até ele.
 */
export const CRONOGRAMA_ID = "schedule";

const AgostoCronograma: React.FC = () => {
  const { t } = useTranslation("landing");
  const detailsRef = React.useRef<HTMLDetailsElement>(null);
  const confessionItems = t("schedule.confession.items", { returnObjects: true }) as string[];
  const sleepItems = t("schedule.sleep.items", { returnObjects: true }) as string[];
  const walkItems = t("schedule.walk.items", { returnObjects: true }) as string[];
  const distanceItems = t("schedule.distance.items", { returnObjects: true }) as string[];
  const distanceClosingLines = t("schedule.distance.closingLines", { returnObjects: true }) as string[];

  React.useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash !== `#${CRONOGRAMA_ID}`) return;
      const details = detailsRef.current;
      if (!details) return;
      details.open = true;
      details.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);

  return (
    <Details id={CRONOGRAMA_ID} ref={detailsRef}>
      <Summary>{t("schedule.toggle")}</Summary>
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
            <span>{t("schedule.sleep.title")}</span>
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
            <span>{t("schedule.walk.title")}</span>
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
              {Array.isArray(distanceClosingLines) && distanceClosingLines.length > 0 && (
                <div style={{ marginTop: "12px", textAlign: "center", color: "#000", fontWeight: 700 }}>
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
    </Details>
  );
};

export default AgostoCronograma;

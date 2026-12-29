import React from "react";
import { useTranslation } from "react-i18next";
import logo from "../../../../../assets/logo.png";
import { WalkInfo, WalkKey, registrationPhase, shortDate } from "../../../../../data/walks";
import { nextWalk, openingLabel, registrationForecast } from "../../../../../data/walksMerge";
import { useWalks } from "../../../../../hooks/useWalks";
import { formatPrice } from "../../../../../components/molecules/Faq/faqItems";
import WhatsappButton from "../../../../../components/molecules/WhatsappButton/WhatsappButton";
import { CRONOGRAMA_ID, CronogramaTrack, useCronogramaLink } from "./AgostoCronograma";
import { CronogramaConteudo, hasCronograma } from "./WalkCronograma";
import {
  Badge,
  Card,
  CardTitle,
  Container,
  CoverDate,
  CoverPlain,
  CronogramaButton,
  Facts,
  Grid,
  Help,
  Intro,
  Motto,
  NextLabel,
  Panel,
  PanelClose,
  PanelHead,
  PosterHint,
  PosterImg,
  PosterLink,
  Season,
  Tagline,
  Text,
  Title,
  WalksSectionWrapper,
} from "./WalksSection.styles";

/**
 * As três caminhadas do ano (decidido em 17/12/2026). Fica logo abaixo do
 * topo da home: é a primeira coisa que quem chega precisa saber — quando é a
 * próxima e se já dá para se inscrever.
 *
 * Datas, linhas do cartão e inscrição vêm do `/admin/caminhadas` (via
 * `useWalks`), com `src/data/walks.ts` como texto inicial. A palavra final é
 * do servidor: a inscrição dentro da conta usa a janela do admin, com as envs
 * só como padrão.
 *
 * Os três cartões têm o mesmo tamanho, sempre na ordem Quaresma, Oficial e
 * Advento (28/12/2026). O destaque dourado vai para a próxima do calendário e
 * passa sozinho para a seguinte no dia depois da caminhada (`nextWalk`). O
 * cronograma abre num painel largo embaixo dos cartões, sem esticar nenhum; no
 * celular, logo abaixo do cartão dele.
 */

export function statusBadge(walk: WalkInfo): { tone: "open" | "soon" | "closed" | "info"; label: string } | null {
  const registration = walk.next?.registration;
  const phase = registrationPhase(walk);
  if (!walk.next) return { tone: "info", label: "Em preparação" };
  if (!registration) return walk.next.editionLabel ? { tone: "info", label: `${walk.next.editionLabel} edição` } : null;
  if (phase === "soon") return { tone: "soon", label: `Inscrições abrem ${openingLabel(registration.opensAt)}` };
  if (phase === "open") return { tone: "open", label: `Inscrições abertas até ${shortDate(registration.closesAt)}` };
  return { tone: "closed", label: "Inscrições encerradas" };
}

const WalkText: React.FC<{ walk: WalkInfo }> = ({ walk }) => {
  const badge = statusBadge(walk);
  const registration = walk.next?.registration;
  const forecast = registrationForecast(walk);

  return (
    <>
      <Season>{walk.season}</Season>
      <CardTitle id={`walk-${walk.key}`}>
        {walk.next?.editionLabel && walk.key === "quaresma" ? `${walk.next.editionLabel} ` : ""}
        {walk.name}
      </CardTitle>
      {badge && <Badge $tone={badge.tone}>{badge.label}</Badge>}
      <Tagline>{walk.tagline}</Tagline>
      <Text>{walk.description}</Text>

      {walk.next && (walk.next.dateLabel || walk.next.details.length > 0 || registration) && (
        <Facts>
          {walk.next.dateLabel && (
            <li>
              <strong>Data:</strong> {walk.next.dateLabel}
            </li>
          )}
          {forecast && <li>{forecast}</li>}
          {walk.next.details.map(detail => (
            <li key={detail}>{detail}</li>
          ))}
          {registration && (
            <li>
              <strong>Inscrições:</strong> de {openingLabel(registration.opensAt)} até{" "}
              {shortDate(registration.closesAt)}
              {registration.spots ? `, ${registration.spots} vagas` : ""}
            </li>
          )}
          {registration?.priceCents && (
            <li>
              <strong>Valor da inscrição:</strong> {formatPrice(registration.priceCents)}
            </li>
          )}
        </Facts>
      )}

      {walk.motto && <Motto>“{walk.motto}”</Motto>}

      {/* Sem botão de conta ou inscrição nos cartões (pedido de 17/12/2026):
          criar conta fica nos botões "Criar conta" do topo e do fim da home,
          e a inscrição em cada caminhada acontece dentro da conta. */}
    </>
  );
};

/** Topo do cartão: o cartaz ou, sem cartaz, uma capa com a data. */
const WalkCover: React.FC<{ walk: WalkInfo }> = ({ walk }) => {
  if (walk.poster) {
    return (
      <PosterLink href={walk.poster.src} target="_blank" rel="noopener noreferrer">
        <PosterImg
          src={walk.poster.src}
          alt={walk.poster.alt}
          width={768}
          height={1365}
          loading="lazy"
          decoding="async"
        />
        <PosterHint aria-hidden="true">Ver o cartaz inteiro</PosterHint>
      </PosterLink>
    );
  }
  // Decorativa: nome e data já estão escritos no cartão.
  return (
    <CoverPlain aria-hidden="true">
      <img src={logo} alt="" loading="lazy" decoding="async" />
      <CoverDate>{walk.next?.dateLabel ?? "Em breve"}</CoverDate>
    </CoverPlain>
  );
};

interface WalkCardProps {
  walk: WalkInfo;
  isNext: boolean;
  isOpen: boolean;
  onToggle: () => void;
}

const panelId = (walk: WalkInfo) => `cronograma-${walk.key}`;

const WalkCard: React.FC<WalkCardProps> = ({ walk, isNext, isOpen, onToggle }) => {
  const { t } = useTranslation("landing");
  const isAvailable = hasCronograma(walk);
  const button = (
    <CronogramaButton
      type="button"
      // O menu "Cronograma" (#schedule) traz a pessoa até este botão.
      id={walk.key === "agosto" ? CRONOGRAMA_ID : undefined}
      disabled={!isAvailable}
      aria-expanded={isAvailable ? isOpen : undefined}
      aria-controls={isOpen ? panelId(walk) : undefined}
      $open={isOpen}
      onClick={onToggle}
    >
      <span>
        {isOpen ? "Fechar o cronograma" : t("schedule.toggle")}
        {!isAvailable && " (em breve)"}
      </span>
    </CronogramaButton>
  );

  return (
    <Card $muted={!walk.next} $highlight={isNext} aria-labelledby={`walk-${walk.key}`}>
      {isNext && <NextLabel>Próxima caminhada</NextLabel>}
      <WalkCover walk={walk} />
      <WalkText walk={walk} />
      {walk.key === "agosto" ? <CronogramaTrack>{button}</CronogramaTrack> : button}
    </Card>
  );
};

const CronogramaPanel: React.FC<{ walk: WalkInfo; onClose: () => void }> = ({ walk, onClose }) => (
  <Panel id={panelId(walk)} aria-label={`Cronograma: ${walk.name}`}>
    <PanelHead>
      <h3>Cronograma: {walk.name}</h3>
      <PanelClose type="button" onClick={onClose}>
        Fechar
      </PanelClose>
    </PanelHead>
    <CronogramaConteudo walk={walk} />
  </Panel>
);

const WalksSection: React.FC = () => {
  const walks = useWalks();
  const next = nextWalk(walks);
  const [openKey, setOpenKey] = React.useState<WalkKey | null>(null);
  const openAgosto = React.useCallback(() => setOpenKey("agosto"), []);
  useCronogramaLink(openAgosto);

  return (
    <WalksSectionWrapper id="caminhadas">
      <Container>
        <Title>As caminhadas do ano</Title>
        <Intro>
          Pela mesma rota do Caminho do Perdão, caminhamos em três tempos do ano, cada um com a
          sua intenção.
        </Intro>
        <Grid>
          {walks.map(walk => {
            const isOpen = openKey === walk.key && hasCronograma(walk);
            return (
              <React.Fragment key={walk.key}>
                <WalkCard
                  walk={walk}
                  isNext={walk === next}
                  isOpen={isOpen}
                  onToggle={() => setOpenKey(isOpen ? null : walk.key)}
                />
                {isOpen && <CronogramaPanel walk={walk} onClose={() => setOpenKey(null)} />}
              </React.Fragment>
            );
          })}
        </Grid>
        <Help>
          <p>Ficou com dúvida sobre alguma caminhada?</p>
          <WhatsappButton origin="walks" />
        </Help>
      </Container>
    </WalksSectionWrapper>
  );
};

export default WalksSection;

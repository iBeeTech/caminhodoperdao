import React from "react";
import { WALKS, WalkInfo, registrationPhase, shortDate } from "../../../../../data/walks";
import {
  Badge,
  Card,
  CardAction,
  CardTitle,
  Container,
  Facts,
  Grid,
  Intro,
  Motto,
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
 * O estado da inscrição (em breve / aberta / encerrada) sai da data em
 * `src/data/walks.ts`. A palavra final é sempre do servidor: a tela de
 * inscrição dentro da conta lê a janela da env e recusa fora dela.
 */

function statusBadge(walk: WalkInfo): { tone: "open" | "soon" | "closed" | "info"; label: string } | null {
  const registration = walk.next?.registration;
  const phase = registrationPhase(walk);
  if (!walk.next) return { tone: "info", label: "Em preparação" };
  if (!registration) return walk.next.editionLabel ? { tone: "info", label: `${walk.next.editionLabel} edição` } : null;
  if (phase === "soon") return { tone: "soon", label: `Inscrições a partir de ${shortDate(registration.opensAt)}` };
  if (phase === "open") return { tone: "open", label: `Inscrições abertas até ${shortDate(registration.closesAt)}` };
  return { tone: "closed", label: "Inscrições encerradas" };
}

const WalkCard: React.FC<{ walk: WalkInfo }> = ({ walk }) => {
  const badge = statusBadge(walk);
  const registration = walk.next?.registration;
  const phase = registrationPhase(walk);

  return (
    <Card $muted={!walk.next} aria-labelledby={`walk-${walk.key}`}>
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
          {walk.next.details.map(detail => (
            <li key={detail}>{detail}</li>
          ))}
          {registration && (
            <li>
              <strong>Inscrições:</strong> de {shortDate(registration.opensAt)} a{" "}
              {shortDate(registration.closesAt)}
              {registration.spots ? `, ${registration.spots} vagas` : ""}
            </li>
          )}
        </Facts>
      )}

      {walk.motto && <Motto>“{walk.motto}”</Motto>}

      {registration && phase === "open" && (
        <CardAction to="/entrar">
          Quero me inscrever
        </CardAction>
      )}
      {registration && phase === "soon" && (
        <CardAction to="/entrar">
          Criar minha conta
        </CardAction>
      )}
    </Card>
  );
};

const WalksSection: React.FC = () => (
  <WalksSectionWrapper id="caminhadas">
    <Container>
      <Title>As caminhadas do ano</Title>
      <Intro>
        Pela mesma rota do Caminho do Perdão, caminhamos em três tempos do ano, cada um com a
        sua intenção.
      </Intro>
      <Grid>
        {WALKS.map(walk => (
          <WalkCard key={walk.key} walk={walk} />
        ))}
      </Grid>
    </Container>
  </WalksSectionWrapper>
);

export default WalksSection;

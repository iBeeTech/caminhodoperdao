import React from "react";
import { WalkInfo, registrationPhase, shortDate } from "../../../../../data/walks";
import { nextWalk, registrationForecast } from "../../../../../data/walksMerge";
import { useWalks } from "../../../../../hooks/useWalks";
import { formatPrice } from "../../../../../components/molecules/Faq/faqItems";
import WhatsappButton from "../../../../../components/molecules/WhatsappButton/WhatsappButton";
import WalkCronograma from "./WalkCronograma";
import {
  Badge,
  Card,
  CardTitle,
  Container,
  Facts,
  FeaturedBody,
  FeaturedCard,
  FeaturedPoster,
  Grid,
  Help,
  Intro,
  Motto,
  NextLabel,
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
 */

export function statusBadge(walk: WalkInfo): { tone: "open" | "soon" | "closed" | "info"; label: string } | null {
  const registration = walk.next?.registration;
  const phase = registrationPhase(walk);
  if (!walk.next) return { tone: "info", label: "Em preparação" };
  if (!registration) return walk.next.editionLabel ? { tone: "info", label: `${walk.next.editionLabel} edição` } : null;
  if (phase === "soon") return { tone: "soon", label: `Inscrições a partir de ${shortDate(registration.opensAt)}` };
  if (phase === "open") return { tone: "open", label: `Inscrições abertas até ${shortDate(registration.closesAt)}` };
  return { tone: "closed", label: "Inscrições encerradas" };
}

/** O texto do cartão, igual no cartão comum e no da próxima caminhada. */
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
              <strong>Inscrições:</strong> de {shortDate(registration.opensAt)} a{" "}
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

      <WalkCronograma walk={walk} />

      {/* Sem botão de conta ou inscrição nos cartões (pedido de 17/12/2026):
          criar conta fica nos botões "Criar conta" do topo e do fim da home,
          e a inscrição em cada caminhada acontece dentro da conta. */}
    </>
  );
};

const WalkCard: React.FC<{ walk: WalkInfo }> = ({ walk }) => (
  <Card $muted={!walk.next} aria-labelledby={`walk-${walk.key}`}>
    {walk.poster && (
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
    )}
    <WalkText walk={walk} />
  </Card>
);

/** A próxima caminhada do calendário, maior que as outras (28/12/2026). */
const FeaturedWalk: React.FC<{ walk: WalkInfo }> = ({ walk }) => (
  <FeaturedCard $hasPoster={!!walk.poster} aria-labelledby={`walk-${walk.key}`}>
    {walk.poster && (
      <FeaturedPoster href={walk.poster.src} target="_blank" rel="noopener noreferrer">
        <img
          src={walk.poster.src}
          alt={walk.poster.alt}
          width={768}
          height={1365}
          loading="lazy"
          decoding="async"
        />
      </FeaturedPoster>
    )}
    <FeaturedBody>
      <NextLabel>Próxima caminhada</NextLabel>
      <WalkText walk={walk} />
    </FeaturedBody>
  </FeaturedCard>
);

const WalksSection: React.FC = () => {
  const walks = useWalks();
  const featured = nextWalk(walks);
  return (
    <WalksSectionWrapper id="caminhadas">
      <Container>
        <Title>As caminhadas do ano</Title>
        <Intro>
          Pela mesma rota do Caminho do Perdão, caminhamos em três tempos do ano, cada um com a
          sua intenção.
        </Intro>
        {featured && <FeaturedWalk walk={featured} />}
        <Grid>
          {walks.filter(walk => walk !== featured).map(walk => (
            <WalkCard key={walk.key} walk={walk} />
          ))}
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

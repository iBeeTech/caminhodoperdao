import React from "react";
import { IconSeta } from "../../components/app/AppIcons";
import { WalkInfo, shortDate } from "../../data/walks";
import { openingLabel, registrationForecast } from "../../data/walksMerge";
import WalkCronograma from "../Landing/View/components/Walks/WalkCronograma";
import { statusBadge } from "../Landing/View/components/Walks/WalksSection";
import { formatPrice } from "../../components/molecules/Faq/faqItems";
import {
  Cartao,
  Corpo,
  Detalhes,
  Dica,
  Estacao,
  Fatos,
  Lema,
  Nome,
  Pe,
  Proxima,
  Quando,
  Selo,
  Topo,
} from "./Informacoes.styles";

interface CaminhadaCardProps {
  walk: WalkInfo;
  /** A próxima do calendário fica com a faixa e a borda douradas. */
  isProxima: boolean;
  abertoAoChegar: boolean;
}

/** Nome, data e inscrição sempre à vista; o resto abre no toque. */
const CaminhadaCard: React.FC<CaminhadaCardProps> = ({ walk, isProxima, abertoAoChegar }) => {
  const badge = statusBadge(walk);
  const registration = walk.next?.registration;
  const forecast = registrationForecast(walk);
  const titulo = `${walk.next?.editionLabel && walk.key === "quaresma" ? `${walk.next.editionLabel} ` : ""}${walk.name}`;
  const resumo = [
    registration?.priceCents ? formatPrice(registration.priceCents) : null,
    registration?.spots ? `${registration.spots} vagas` : null,
  ].filter(Boolean);

  return (
    <Cartao open={abertoAoChegar} $destaque={isProxima}>
      <Topo>
        {isProxima && <Proxima>Próxima caminhada</Proxima>}
        <Estacao>{walk.season}</Estacao>
        <Nome>{titulo}</Nome>
        <Quando>{walk.next?.dateLabel ?? "Data em breve"}</Quando>
        {(resumo.length > 0 || forecast) && (
          <Dica>{resumo.length > 0 ? resumo.join(" · ") : forecast}</Dica>
        )}
        <Pe>
          {badge && <Selo $tom={badge.tone}>{badge.label}</Selo>}
          <Detalhes>
            Detalhes
            <IconSeta />
          </Detalhes>
        </Pe>
      </Topo>
      <Corpo>
        {walk.tagline && <strong>{walk.tagline}</strong>}
        <p>{walk.description}</p>
        {walk.next && (walk.next.details.length > 0 || registration || forecast) && (
          <Fatos>
            {forecast && <li>{forecast}</li>}
            {walk.next.details.map(detail => (
              <li key={detail}>{detail}</li>
            ))}
            {registration && (
              <li>
                Inscrições: de {openingLabel(registration.opensAt)} até{" "}
                {shortDate(registration.closesAt)}
                {registration.spots ? `, ${registration.spots} vagas` : ""}
              </li>
            )}
            {registration?.priceCents && <li>Valor da inscrição: {formatPrice(registration.priceCents)}</li>}
          </Fatos>
        )}
        {walk.motto && <Lema>“{walk.motto}”</Lema>}
        {walk.poster && (
          <a href={walk.poster.src} target="_blank" rel="noopener noreferrer">
            Ver o cartaz
          </a>
        )}
        <WalkCronograma walk={walk} />
      </Corpo>
    </Cartao>
  );
};

export default CaminhadaCard;

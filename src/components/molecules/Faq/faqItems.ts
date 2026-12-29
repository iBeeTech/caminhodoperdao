import { openingLabel } from "../../../data/walksMerge";
import type { TFunction } from "i18next";
import { shortDate, WalkInfo } from "../../../data/walks";
import type { RegistrationInfo } from "../../../hooks/useRegistrationInfo";

export interface FaqEntry {
  key: string;
  question: string;
  answer: string;
}

export interface FaqGroup {
  key: string;
  title: string;
  entries: FaqEntry[];
}

const DEFAULT_PAYMENT_DEADLINE_HOURS = 24;

const GROUPS = [
  {
    key: "walk",
    items: ["whatIs", "schedule", "route", "whatToBring", "health"],
  },
  {
    key: "registration",
    items: ["accountNeeded", "registrationWindow", "price", "onePerWalk", "transfer", "registrationCancel"],
  },
  {
    key: "payment",
    items: ["paymentDeadline", "paymentReceipt", "checkinQr"],
  },
  {
    key: "shop",
    items: ["shop", "shopCancel"],
  },
] as const;

export function formatPrice(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace(".", ",")}`;
}

/**
 * Perguntas frequentes. Datas, vagas, valor e prazo do PIX vêm do
 * `/admin/caminhadas`; os horários, das linhas do cartão da Quaresmal. Sem o
 * dado, a pergunta some em vez de mostrar um número velho.
 */
export function buildFaq(
  t: TFunction<"common">,
  info: RegistrationInfo | null,
  quaresma: WalkInfo | undefined
): FaqGroup[] {
  const valuesFor = (key: string): Record<string, string | number> | null => {
    switch (key) {
      case "schedule": {
        const next = quaresma?.next;
        if (!next?.dateLabel || next.details.length === 0) return null;
        return { date: next.dateLabel, details: next.details.join(" ") };
      }
      case "registrationWindow":
        // Só com data de fim e enquanto não encerrou: datas antigas confundem.
        if (!info || info.closesAt === null || info.isClosed || !info.spots) return null;
        return {
          walk: info.walkLabel,
          opens: openingLabel(info.opensAt),
          closes: shortDate(new Date(info.closesAt).toISOString()),
          spots: info.spots,
        };
      case "price":
        if (!info || !info.priceCents) return null;
        return { walk: info.walkLabel, price: formatPrice(info.priceCents) };
      case "paymentDeadline":
        return { hours: info?.paymentDeadlineHours ?? DEFAULT_PAYMENT_DEADLINE_HOURS };
      default:
        return {};
    }
  };

  return GROUPS.map(group => ({
    key: group.key,
    title: t(`faq.groups.${group.key}`) as string,
    entries: group.items.flatMap(key => {
      const values = valuesFor(key);
      if (!values) return [];
      return [
        {
          key,
          question: t(`faq.items.${key}.title`, values) as string,
          answer: t(`faq.items.${key}.desc`, values) as string,
        },
      ];
    }),
  }));
}

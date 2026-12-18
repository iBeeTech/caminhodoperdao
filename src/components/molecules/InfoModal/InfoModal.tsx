import React from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import {
  Actions,
  CloseButton,
  Dialog,
  Intro,
  Item,
  ItemBody,
  ItemDesc,
  ItemIcon,
  ItemTitle,
  List,
  Overlay,
  PrimaryButton,
  Title,
  WhatsAppButton,
} from "./InfoModal.styles";

const WA_NUMBER = "5516982221415";

/**
 * O aviso "Antes de começar" da home.
 *
 * Reescrito em 17/12/2026: desde o login a inscrição é feita DENTRO da conta,
 * uma por pessoa em cada caminhada — o texto antigo ("1 inscrição por CPF",
 * "Já me inscrevi", "Visualizar pedidos") descrevia o formulário público que
 * saiu do ar. Prazo do PIX, datas e vagas vêm de `/api/registration/info`, que
 * já reflete o `/admin/caminhadas`; sem resposta, o item das datas some e o
 * prazo fica no padrão de 24h.
 *
 * Revisto de novo em 17/12/2026, depois dos dependentes (migration 046): uma
 * conta inscreve outras pessoas, cada uma com o seu PIX, e o QR do
 * credenciamento fica em /meu-qr. Quando o PIX cai, o site manda um e-mail
 * com o número e o QR (functions/_utils/registrationEmail.ts); o comprovante
 * do PIX em si fica no banco.
 */

const ITEM_KEYS = [
  "accountNeeded",
  "onePerWalk",
  "registrationWindow",
  "paymentDeadline",
  "paymentReceipt",
  "checkinQr",
  "shop",
  "shopCancel",
  "registrationCancel",
] as const;

type ItemKey = (typeof ITEM_KEYS)[number];

// Itens cujo título deve aparecer em destaque (vermelho).
const DANGER_ITEM_KEYS: ReadonlyArray<ItemKey> = ["registrationCancel"];

const DEFAULT_PAYMENT_DEADLINE_HOURS = 24;

interface RegistrationInfo {
  walkLabel: string;
  opensAt: number;
  closesAt: number | null;
  isClosed: boolean;
  spots: number | null;
  paymentDeadlineHours: number;
}

const shortDate = (ms: number) =>
  new Date(ms).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Sao_Paulo",
  });

function useRegistrationInfo(enabled: boolean): RegistrationInfo | null {
  const [info, setInfo] = React.useState<RegistrationInfo | null>(null);
  React.useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetch("/api/registration/info")
      .then(res => (res.ok ? (res.json() as Promise<RegistrationInfo>) : null))
      .then(data => {
        if (active && data) setInfo(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [enabled]);
  return info;
}

const InfoModal: React.FC = () => {
  const { t } = useTranslation("common");
  const location = useLocation();
  const isRootRoute = location.pathname === "/";
  const [open, setOpen] = React.useState(true);
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const info = useRegistrationInfo(open && isRootRoute);

  const close = React.useCallback(() => setOpen(false), []);

  React.useEffect(() => {
    if (!open || !isRootRoute) return;

    dialogRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, isRootRoute, close]);

  if (!open || !isRootRoute) return null;

  const whatsappUrl = `https://api.whatsapp.com/send/?phone=${WA_NUMBER}&text=${encodeURIComponent(
    t("infoModal.whatsappMessage")
  )}&type=phone_number&app_absent=0`;

  const itemText = (key: ItemKey): { title: string; desc: string } | null => {
    const base = `infoModal.items.${key}`;
    if (key === "registrationWindow") {
      // Só com data de fim e enquanto não encerrou: datas antigas confundem.
      if (!info || info.closesAt === null || info.isClosed) return null;
      return {
        title: t(`${base}.title`, { opens: shortDate(info.opensAt), closes: shortDate(info.closesAt) }),
        desc: info.spots
          ? t(`${base}.desc`, { walk: info.walkLabel, spots: info.spots })
          : t(`${base}.descNoSpots`, { walk: info.walkLabel }),
      };
    }
    if (key === "paymentDeadline") {
      const hours = info?.paymentDeadlineHours ?? DEFAULT_PAYMENT_DEADLINE_HOURS;
      return { title: t(`${base}.title`, { hours }), desc: t(`${base}.desc`) };
    }
    return { title: t(`${base}.title`), desc: t(`${base}.desc`) };
  };

  return (
    <Overlay onClick={close}>
      <Dialog
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="info-modal-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <CloseButton type="button" onClick={close} aria-label={t("infoModal.close")}>
          ×
        </CloseButton>

        <Title id="info-modal-title">{t("infoModal.title")}</Title>
        <Intro>{t("infoModal.intro")}</Intro>

        <List>
          {ITEM_KEYS.map((key) => {
            const text = itemText(key);
            if (!text) return null;
            return (
              <Item key={key}>
                <ItemIcon aria-hidden="true">✓</ItemIcon>
                <ItemBody>
                  <ItemTitle $danger={DANGER_ITEM_KEYS.includes(key)}>{text.title}</ItemTitle>
                  <ItemDesc>{text.desc}</ItemDesc>
                </ItemBody>
              </Item>
            );
          })}
        </List>

        <Actions>
          <WhatsAppButton
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("infoModal.whatsapp")}
          </WhatsAppButton>
          <PrimaryButton type="button" onClick={close}>
            {t("infoModal.understood")}
          </PrimaryButton>
        </Actions>
      </Dialog>
    </Overlay>
  );
};

export default InfoModal;

import React from "react";
import { theme } from "../../../styles/theme";
import { checkinQrUrl } from "../../../utils/checkin/qrToken";
import { SavedQr, rememberQrOffline } from "../../../utils/checkin/myQrCache";

/**
 * QR code de credenciamento do peregrino (Planning.md, bloco 4).
 *
 * Aparece só com a inscrição PAGA. Na chegada, a equipe lê este código no
 * celular e a baixa sai na hora — sem procurar nome em lista.
 *
 * O código é desenhado aqui, no navegador, a partir do token que o servidor
 * devolve: nada de imagem hospedada fora, e a biblioteca só é baixada por quem
 * tem inscrição paga (import dinâmico).
 *
 * A orientação de tirar print é de propósito: no mosteiro o sinal é fraco, e
 * quem depende de abrir o site na fila para mostrar o QR atrasa todo mundo.
 */

const c = theme.colors;

const styles: Record<string, React.CSSProperties> = {
  box: {
    marginTop: 16,
    padding: "16px 14px",
    borderRadius: theme.radius.md,
    background: c.background,
    border: `1px solid ${c.border}`,
    textAlign: "center",
  },
  title: { color: c.primary, fontSize: 15, fontWeight: 800, margin: 0 },
  help: { color: c.muted, fontSize: 13, lineHeight: 1.6, margin: "6px 0 0" },
  imageWrap: {
    display: "inline-block",
    marginTop: 12,
    padding: 8,
    background: "#fff",
    borderRadius: theme.radius.sm,
    border: `1px solid ${c.border}`,
  },
  image: { display: "block", width: 240, height: 240, maxWidth: "100%" },
  placeholder: {
    width: 240,
    height: 240,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: c.muted,
    fontSize: 13,
  },
  fullPage: {
    display: "inline-block",
    marginTop: 12,
    padding: "0.7rem 1.1rem",
    borderRadius: theme.radius.sm,
    background: c.primary,
    color: c.surface,
    fontWeight: 800,
    fontSize: 14,
    textDecoration: "none",
  },
  download: {
    display: "inline-block",
    marginTop: 12,
    color: c.primary,
    fontWeight: 700,
    fontSize: 14,
  },
};

type QrModule = {
  toDataURL: (text: string, options?: Record<string, unknown>) => Promise<string>;
};

interface Props {
  /**
   * O que guardar no celular para /meu-qr abrir sem sinal. Quem só olha o QR
   * aqui no Meu Caminho também precisa ter a cópia na fila do mosteiro.
   */
  offlineCopy?: Omit<SavedQr, "token" | "savedAt" | "imageDataUrl">;
  token: string;
  /** "Caminhada Quaresmal 2027" — vai no nome do arquivo baixado. */
  editionLabel: string;
  /**
   * QR de um dependente (migration 046), mostrado na conta de quem o
   * inscreveu: o título e o arquivo levam o nome da pessoa, para não haver
   * dúvida de qual print é de quem.
   */
  personName?: string;
  /** Página do QR em tela cheia; para um dependente, já com a pessoa escolhida. */
  fullPageHref?: string;
}

/** Imagens já desenhadas nesta aba, por token (poucas: uma por pessoa). */
const drawn = new Map<string, Promise<string>>();

/**
 * Desenha o QR do token e devolve a imagem (data URL). Usado aqui e na página
 * /meu-qr, para o código ser igual nos dois lugares.
 */
export function drawCheckinQr(token: string): Promise<string> {
  // O mesmo token desenhado uma vez só: a página /meu-qr desenha o da tela e
  // grava a cópia de cada pessoa, e o celular simples não precisa repetir.
  const cached = drawn.get(token);
  if (cached) return cached;
  const promise = import("qrcode").then((mod) => {
    const lib = ((mod as unknown as { default?: QrModule }).default ?? mod) as QrModule;
    // Correção M (15%): aguenta tela trincada e reflexo sem deixar o
    // código denso demais para câmera de celular simples.
    return lib.toDataURL(checkinQrUrl(token), {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 640,
      color: { dark: "#000000", light: "#ffffff" },
    });
  });
  drawn.set(token, promise);
  promise.catch(() => drawn.delete(token));
  return promise;
}

/** O QR do token desenhado como imagem (data URL), para mostrar na tela. */
export function useCheckinQrImage(token: string | null): { dataUrl: string | null; failed: boolean } {
  const [dataUrl, setDataUrl] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    setDataUrl(null);
    setFailed(false);
    if (!token) return;
    drawCheckinQr(token)
      .then((url) => {
        if (alive) setDataUrl(url);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  return { dataUrl, failed };
}

const slug = (text: string) => text.toLowerCase().replace(/\s+/g, "-");

/**
 * Nome do arquivo baixado: "credenciamento-caminhada-quaresmal-2027.png", ou
 * com o nome da pessoa no meio quando é o QR de um dependente.
 */
export function qrFileName(editionLabel: string, personName?: string): string {
  return personName
    ? `credenciamento-${slug(personName)}-${slug(editionLabel)}.png`
    : `credenciamento-${slug(editionLabel)}.png`;
}

const CredencialQr: React.FC<Props> = ({
  token,
  editionLabel,
  offlineCopy,
  personName,
  fullPageHref = "/meu-qr",
}) => {
  const { dataUrl, failed } = useCheckinQrImage(token);

  const copyKey = offlineCopy ? JSON.stringify(offlineCopy) : null;
  React.useEffect(() => {
    if (!dataUrl || !copyKey) return;
    rememberQrOffline({
      ...(JSON.parse(copyKey) as NonNullable<Props["offlineCopy"]>),
      token,
      imageDataUrl: dataUrl,
      savedAt: Date.now(),
    });
  }, [dataUrl, copyKey, token]);

  const fileName = qrFileName(editionLabel, personName);

  return (
    <section style={styles.box} aria-label="QR code de credenciamento">
      <h3 style={styles.title}>
        {personName ? `QR code de credenciamento de ${personName}` : "Seu QR code de credenciamento"}
      </h3>
      <p style={styles.help}>
        Mostre este código para a equipe na chegada. Tire um print ou baixe a imagem: no local o
        sinal de celular pode ser fraco.
      </p>

      <div style={styles.imageWrap}>
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={
              personName
                ? `QR code de credenciamento de ${personName}`
                : "QR code de credenciamento da sua inscrição"
            }
            style={styles.image}
          />
        ) : (
          <div style={styles.placeholder} role="status">
            {failed ? "Não foi possível gerar o QR code. Recarregue a página." : "Gerando QR code…"}
          </div>
        )}
      </div>

      {dataUrl && (
        <div>
          <a href={dataUrl} download={fileName} style={styles.download}>
            Baixar imagem do QR code
          </a>
        </div>
      )}

      <div>
        <a href={fullPageHref} style={styles.fullPage}>
          {personName ? `Abrir o QR de ${personName} em tela cheia` : "Abrir meu QR Code em tela cheia"}
        </a>
      </div>

      <p style={styles.help}>
        {personName
          ? `Este código é só de ${personName}: mande o print para a pessoa ou leve impresso. Se a vaga for transferida, ele deixa de valer.`
          : "Este código é só seu. Se você transferir a vaga, ele deixa de valer e quem recebe ganha um novo."}
      </p>
    </section>
  );
};

export default CredencialQr;

/// <reference types="@cloudflare/workers-types" />

/**
 * Quando a inscrição abre.
 *
 * Duas coisas separadas de propósito:
 *
 * - `REGISTRATION_OPEN_AT` é a DATA de abertura, que a tela usa para a contagem
 *   regressiva. Muda todo ano e por isso é configuração, não texto em código.
 * - `REGISTRATION_FORCE_OPEN` é uma chave de teste que abre a inscrição antes
 *   da data. Existe porque testar o fluxo inteiro só em 01/06/2027 não é
 *   opção — o primeiro teste de verdade não pode ser o dia da abertura.
 *
 * ⚠️ Hoje a chave está LIGADA (`"true"` no wrangler.toml), a pedido do
 * organizador. **Desligar antes de 2027**, senão a inscrição fica aberta o ano
 * inteiro e a contagem regressiva vira enfeite.
 */

export interface RegistrationWindowEnv {
  /** ISO 8601, ex.: "2027-06-01T00:00:00-03:00". */
  REGISTRATION_OPEN_AT?: string;
  /** "true" abre a inscrição antes da data. Só para teste. */
  REGISTRATION_FORCE_OPEN?: string;
  /**
   * ISO 8601, ex.: "2027-02-05T23:59:59-03:00". Fim das inscrições.
   *
   * Nasceu com a Caminhada Quaresmal (17/12/2026): inscrição de 05/01 a 05/02.
   * Ausente = sem data de fim (o comportamento de antes, em que só o teto de
   * vagas e a flag `enrollment` encerravam).
   */
  REGISTRATION_CLOSE_AT?: string;
}

/** Usada se a env sumir. 01/06/2027, meia-noite no horário de Brasília. */
const FALLBACK_OPEN_AT = "2027-06-01T00:00:00-03:00";

export interface RegistrationWindow {
  /** Epoch ms da abertura. A tela conta o tempo a partir daqui. */
  opensAt: number;
  isOpen: boolean;
  /** true quando está aberta só por causa da chave de teste. */
  isForced: boolean;
  /** Epoch ms do fim das inscrições, ou null sem data de fim. */
  closesAt: number | null;
  /** true depois do fim. A chave de teste NÃO reabre: ela só antecipa. */
  isClosed: boolean;
}

export function getRegistrationWindow(env: RegistrationWindowEnv): RegistrationWindow {
  const raw = env.REGISTRATION_OPEN_AT?.trim() || FALLBACK_OPEN_AT;
  const parsed = Date.parse(raw);
  const opensAt = Number.isNaN(parsed) ? Date.parse(FALLBACK_OPEN_AT) : parsed;

  if (Number.isNaN(parsed)) {
    console.warn(`REGISTRATION_OPEN_AT inválido ("${raw}") — usando ${FALLBACK_OPEN_AT}.`);
  }

  const isForced = env.REGISTRATION_FORCE_OPEN?.trim().toLowerCase() === "true";

  const rawClose = env.REGISTRATION_CLOSE_AT?.trim();
  let closesAt: number | null = null;
  if (rawClose) {
    const parsedClose = Date.parse(rawClose);
    if (Number.isNaN(parsedClose)) {
      // Data de fim ilegível não pode encerrar a inscrição por engano: segue
      // sem fim e avisa no log.
      console.warn(`REGISTRATION_CLOSE_AT inválido ("${rawClose}") — sem data de fim.`);
    } else {
      closesAt = parsedClose;
    }
  }

  const now = Date.now();
  const isClosed = closesAt !== null && now > closesAt;
  return {
    opensAt,
    isOpen: !isClosed && (isForced || now >= opensAt),
    isForced,
    closesAt,
    isClosed,
  };
}

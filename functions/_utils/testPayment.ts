/// <reference types="@cloudflare/workers-types" />
import { RegistrationWindow } from "./registrationWindow";

/**
 * PIX de teste de R$ 1,00 (migration 048, pedido do organizador em 18/12/2026):
 *
 * > "Eu queria implementar um pagamento de 1 real só para meu usuário e
 * > usuários que eu ligar uma flag (switch no /admin) para que eles possam
 * > testar também se o pagamento está dando certo."
 *
 * Quem é testador: um e-mail da lista de exceção (`enrollment_bypass`) com
 * `test_payment = 1`. Só o admin geral liga e desliga, em /admin/sistema. A
 * chave fica na lista de exceção porque testar com as inscrições encerradas já
 * exige estar nela.
 *
 * O que muda para o testador, e só para ele:
 *
 * - **Valor.** Todo PIX de inscrição que ele gera (a dele e a de quem ele
 *   inscreve como dependente) sai por R$ 1,00. Outras cobranças (troca para
 *   pernoite, Loja) seguem o preço normal. O valor da caminhada para os
 *   outros não muda. Quem decide é o e-mail da CONTA que gera o PIX, na hora em
 *   que o PIX é gerado (`chargeRegistration`): desligar a chave vale para o
 *   próximo PIX, não para um já emitido.
 * - **Datas.** Ele se inscreve fora da janela de inscrições (antes de abrir e
 *   depois de fechar), para testar sem adiantar a abertura para todo mundo.
 *   Vagas, CPF único e o resto continuam valendo.
 * - **Número.** A inscrição paga com valor de teste ganha "T-001-2027-Q", numa
 *   sequência à parte (`registrationNumber.ts`): o primeiro peregrino de
 *   verdade continua sendo o 001.
 *
 * ⚠️ Falha de leitura NÃO dá desconto: na dúvida, cobra o valor normal. É o
 * oposto da escolha do `enrollmentGate`, de propósito — aqui o erro barato é
 * cobrar o preço cheio de um testador, não dar R$ 1,00 a um peregrino.
 */

export const TEST_PAYMENT_CENTS = 100;

/** Este e-mail gera PIX de teste? null = não deu para ler. */
export async function readTestPayer(DB: D1Database, email: string | null | undefined): Promise<boolean | null> {
  const normalized = (email ?? "").trim().toLowerCase();
  if (!normalized) return false;
  try {
    const row = await DB.prepare("SELECT test_payment FROM enrollment_bypass WHERE email = ?1")
      .bind(normalized)
      .first<{ test_payment: number | null }>();
    return Number(row?.test_payment) === 1;
  } catch (error) {
    console.error("leitura do PIX de teste falhou:", error);
    return null;
  }
}

/** Este e-mail gera PIX de teste? Falha de leitura = não (valor normal). */
export async function isTestPayer(DB: D1Database, email: string | null | undefined): Promise<boolean> {
  return (await readTestPayer(DB, email)) === true;
}

/** E-mails com o PIX de teste ligado. Sem a 048, lista vazia. */
export async function listTestPayers(DB: D1Database): Promise<string[]> {
  try {
    const result = await DB.prepare(
      "SELECT email FROM enrollment_bypass WHERE test_payment = 1 ORDER BY email"
    ).all<{ email: string }>();
    return (result.results ?? []).map(row => row.email);
  } catch (error) {
    console.error("lista do PIX de teste ilegível (048 aplicada?):", error);
    return [];
  }
}

/**
 * Liga ou desliga o PIX de teste de um e-mail que JÁ está na lista de exceção.
 * Devolve false quando o e-mail não está na lista.
 */
export async function setTestPayment(DB: D1Database, email: string, on: boolean): Promise<boolean> {
  const result = await DB.prepare("UPDATE enrollment_bypass SET test_payment = ?2 WHERE email = ?1")
    .bind(email.trim().toLowerCase(), on ? 1 : 0)
    .run();
  return Boolean(result?.meta?.changes);
}

/**
 * A cobrança desta inscrição foi gerada com o valor de teste? Consulta à parte e
 * tolerante: sem a coluna (048 não aplicada) é "não", e quem chama segue a regra
 * de sempre (confirmar pagamento, numerar) sem quebrar.
 */
export async function isTestRegistration(DB: D1Database, registrationId: string): Promise<boolean> {
  return (await readTestRegistration(DB, registrationId)) === true;
}

/** Como `isTestRegistration`, mas null quando não deu para ler. */
export async function readTestRegistration(DB: D1Database, registrationId: string): Promise<boolean | null> {
  try {
    const row = await DB.prepare("SELECT test_payment FROM registrations WHERE id = ?1")
      .bind(registrationId)
      .first<{ test_payment: number | null }>();
    return Number(row?.test_payment) === 1;
  } catch {
    return null;
  }
}

/**
 * PIX de teste ainda em aberto que este e-mail gerou (a inscrição dele e as de
 * quem ele inscreveu, que guardam o e-mail do titular). Usado ao desligar a
 * chave, para apagar na Woovi os PIX de R$ 1,00 que ainda dariam para pagar.
 */
export async function pendingTestCharges(
  DB: D1Database,
  email: string
): Promise<Array<{ id: string; payment_ref: string }>> {
  const result = await DB.prepare(
    `SELECT id, payment_ref FROM registrations
      WHERE test_payment = 1 AND status = 'PENDING' AND payment_provider = 'woovi'
        AND payment_ref IS NOT NULL AND payment_ref != '' AND lower(email) = ?1`
  )
    .bind(email.trim().toLowerCase())
    .all<{ id: string; payment_ref: string }>();
  return result.results ?? [];
}

/** A janela que o testador vê: aberta, fora das datas. */
export function windowForTester(window: RegistrationWindow): RegistrationWindow {
  return { ...window, isOpen: true, isClosed: false, isForced: true };
}

/** Preço que a tela mostra para quem vai pagar (testador vê R$ 1,00). */
export function displayedPrice(priceCents: number | null, tester: boolean): number | null {
  return tester ? TEST_PAYMENT_CENTS : priceCents;
}

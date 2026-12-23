import type { Page } from "@playwright/test";
import { test, expect, fecharAvisoInicial, ligado, semRolagemLateral } from "./ajuda";

/**
 * Com a SUA conta. Só roda se você passar PW_EMAIL e PW_SENHA.
 *
 * - Sem mais nada: entra, abre o Meu Caminho e o /meu-qr. Só lê.
 * - Com PW_CRIAR_INSCRICAO=sim: faz a inscrição até a tela do PIX e para.
 *   Cria uma inscrição PENDENTE de verdade na caminhada em andamento. Só segue
 *   se a tela mostrar "Modo de teste" e R$ 1,00 (a chave "PIX de teste" ligada
 *   na sua conta em /admin/sistema); senão o teste para antes de enviar. Nunca
 *   paga: pagar o PIX é no app do seu banco. Roda só no Pixel 7, para não criar
 *   três vezes.
 *
 * A senha fica só no seu terminal; não salve em arquivo do projeto. O rastro
 * e o vídeo das falhas ficam desligados aqui, para a senha não ir parar no
 * relatório.
 */

const EMAIL = process.env.PW_EMAIL || "";
const SENHA = process.env.PW_SENHA || "";

test.skip(!EMAIL || !SENHA, "passe PW_EMAIL e PW_SENHA para rodar os testes da conta");

// O rastro (trace) e o vídeo de uma falha guardariam a senha digitada no
// relatório. Aqui ficam desligados; fica só a foto da tela (a senha aparece
// como pontinhos).
test.use({ trace: "off", video: "off" });

async function entrar(page: Page): Promise<void> {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(EMAIL);
  // A senha entra direto no campo, sem o passo "fill": o relatório do
  // Playwright escreve o texto de cada fill nos passos, e a senha iria junto.
  await page.getByLabel("Senha", { exact: true }).evaluate((campo, valor) => {
    const input = campo as HTMLInputElement;
    const definir = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    definir?.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, SENHA);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe("/dashboard");
  await fecharAvisoInicial(page);
}

test("entra e abre o Meu Caminho no celular", async ({ page }) => {
  await entrar(page);
  await expect(page.getByText(/Inscrição — /).first()).toBeVisible({ timeout: 20_000 });
  await semRolagemLateral(page);
});

test("abre o /meu-qr logado", async ({ page }) => {
  await entrar(page);
  const resposta = await page.goto("/meu-qr");
  expect(resposta?.ok()).toBeTruthy();
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await expect(page.locator("body")).not.toBeEmpty();
  await semRolagemLateral(page);
});

test("inscrição de teste até a tela do PIX (R$ 1,00)", async ({ page }, info) => {
  test.skip(!ligado("PW_CRIAR_INSCRICAO"), "ligue PW_CRIAR_INSCRICAO=sim para criar a inscrição de teste");
  test.skip(info.project.name !== "Pixel 7", "cria a inscrição uma vez só, no Pixel 7");

  await entrar(page);

  // Este teste cria dado em produção: falhou, não repete sozinho (a repetição
  // esconderia a falha atrás de um "já tem inscrição").
  test.skip(info.retry > 0, "não repete: este teste cria inscrição em produção");

  // Espera o cartão da SUA inscrição carregar (as de dependentes ficam em outro
  // cartão e não contam aqui).
  await expect(page.getByText(/^Inscrição — /).first()).toBeVisible({ timeout: 20_000 });
  const quero = page.getByRole("button", { name: "Quero me inscrever" });
  const fechadas = page.getByRole("button", { name: /^Inscrições (encerradas|ainda fechadas)$/ });
  const pronto = await quero
    .or(fechadas)
    .first()
    .waitFor({ timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  test.skip(
    pronto && (await fechadas.isVisible()),
    "inscrições fechadas para a sua conta: ligue a chave 'PIX de teste' em /admin/sistema"
  );
  test.skip(!pronto, "sua conta já tem inscrição nesta caminhada: nada a criar");

  // Trava de segurança: este aviso só aparece com a chave "PIX de teste"
  // ligada na conta. Sem ele, não envia nada (seria uma inscrição de valor cheio).
  await expect(
    page.getByText(/Sua conta está liberada para testar/).first(),
    "a chave 'PIX de teste' não está ligada na sua conta (/admin/sistema)"
  ).toBeVisible();

  await quero.click();
  const termo = page.getByLabel(/Li e aceito o/);
  await expect(termo, "a tela pediu dados do perfil antes; complete o perfil e rode de novo").toBeVisible();
  await termo.check();
  await page.getByRole("button", { name: "Confirmar inscrição" }).click();

  const pagamento = page.getByRole("region", { name: "Pagamento da inscrição", exact: true });
  await expect(pagamento).toBeVisible({ timeout: 30_000 });
  await expect(pagamento.getByText(/Pague\s+R\$\s*1,00/)).toBeVisible();
  await expect(pagamento.getByRole("button", { name: /Copiar código/ })).toBeVisible();
  await semRolagemLateral(page);
  // Para aqui. O PIX fica aberto para você pagar no banco ou deixar vencer.
});

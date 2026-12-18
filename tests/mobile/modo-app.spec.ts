import { Page } from "@playwright/test";
import { test, expect, semRolagemLateral, fecharAvisoInicial } from "./ajuda";

/**
 * Modo aplicativo: o visual de app quando o site é aberto pelo ícone
 * instalado. O Playwright não instala o app, então simula o "instalado" do
 * jeito que o iPhone conta para a página (`navigator.standalone`). Só lê o
 * site.
 *
 * Contra uma versão do site que ainda não tem o modo aplicativo, os testes
 * daqui são pulados (não falham).
 */

async function abrirComoApp(page: Page, caminho: string): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "standalone", { get: () => true, configurable: true });
  });
  await page.goto(caminho);
  await fecharAvisoInicial(page);
  const temModoApp = await page
    .waitForFunction(() => document.documentElement.dataset.appMode === "app", null, { timeout: 8_000 })
    .then(() => true)
    .catch(() => false);
  test.skip(!temModoApp, "a versão do site no ar ainda não tem o modo aplicativo");
}

const abas = (page: Page) => page.getByRole("navigation", { name: "Navegação do app" });

test("instalado: abas embaixo, barra do app em cima e sem rodapé de site", async ({ page }) => {
  await abrirComoApp(page, "/");
  await expect(abas(page)).toBeVisible();
  for (const nome of ["Início", "Meu Caminho", "Meu QR", "Fotos", "Mais"]) {
    await expect(abas(page).getByRole("link", { name: nome })).toBeVisible();
  }
  await expect(abas(page).getByRole("link", { name: "Início" })).toHaveAttribute("aria-current", "page");
  // Nada do cabeçalho e do rodapé do site.
  await expect(page.getByRole("button", { name: /menu/i })).toHaveCount(0);
  await expect(page.locator("#contact")).toHaveCount(0);
  await semRolagemLateral(page);
});

test("instalado: a aba Mais lista o menu e o contato, e as telas internas têm voltar", async ({
  page,
}) => {
  await abrirComoApp(page, "/mais");
  await expect(page.getByRole("heading", { name: "Mais", level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Depoimentos/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /E-mail/ })).toBeVisible();
  await semRolagemLateral(page);

  await page.getByRole("link", { name: /Depoimentos/ }).click();
  await expect(page).toHaveURL(/\/depoimentos$/);
  await expect(page.getByRole("heading", { name: "Depoimentos", level: 1, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page).toHaveURL(/\/mais$/);
});

test("instalado: as abas somem com o teclado aberto e não aparecem no admin", async ({ page }) => {
  await abrirComoApp(page, "/depoimentos");
  await expect(abas(page)).toBeVisible();
  await page.locator("input").first().focus();
  await expect(abas(page)).toHaveCount(0);

  await page.goto("/admin");
  await expect(abas(page)).toHaveCount(0);
});

test("no navegador comum o site continua sem abas", async ({ page }) => {
  await page.goto("/");
  await fecharAvisoInicial(page);
  await expect(page.locator("html")).not.toHaveAttribute("data-app-mode", "app");
  await expect(abas(page)).toHaveCount(0);
});

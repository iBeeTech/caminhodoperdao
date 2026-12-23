import { Page } from "@playwright/test";
import { test, expect, semRolagemLateral, fecharAvisoInicial } from "./ajuda";

/**
 * Modo aplicativo: o visual de app quando o site é aberto pelo ícone
 * instalado. O Playwright não instala o app, então simula o "instalado" do
 * jeito que o iPhone conta para a página (`navigator.standalone`). Só lê o
 * site.
 *
 * No app, quem não entrou só vê o login. Os testes de quem entrou rodam com
 * PW_EMAIL e PW_SENHA (a sua conta, como em conta.spec.ts). Contra uma versão
 * do site que ainda não tem o modo aplicativo, os testes daqui são pulados.
 */

const EMAIL = process.env.PW_EMAIL || "";
const SENHA = process.env.PW_SENHA || "";
// Só para servidor local de teste com a API simulada: um token qualquer no
// lugar do login de verdade.
const TOKEN_LOCAL = process.env.PW_TOKEN_LOCAL || "";
const comConta = !!TOKEN_LOCAL || (!!EMAIL && !!SENHA);

// A senha não pode parar no relatório (ver conta.spec.ts).
test.use({ trace: "off", video: "off" });

async function comoAppInstalado(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "standalone", { get: () => true, configurable: true });
  });
}

async function pularSemModoApp(page: Page): Promise<void> {
  const temModoApp = await page
    .waitForFunction(() => document.documentElement.dataset.appMode === "app", null, { timeout: 8_000 })
    .then(() => true)
    .catch(() => false);
  test.skip(!temModoApp, "a versão do site no ar ainda não tem o modo aplicativo");
}

async function entrarNoApp(page: Page): Promise<void> {
  await comoAppInstalado(page);
  if (TOKEN_LOCAL) {
    await page.addInitScript(token => window.localStorage.setItem("peregrino_jwt", token), TOKEN_LOCAL);
    await page.goto("/dashboard");
  } else {
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill(EMAIL);
    await page.getByLabel("Senha", { exact: true }).evaluate((campo, valor) => {
      const input = campo as HTMLInputElement;
      const definir = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      definir?.call(input, valor);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, SENHA);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
  }
  await pularSemModoApp(page);
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe("/dashboard");
}

const abas = (page: Page) => page.getByRole("navigation", { name: "Navegação do app" });

test.describe("app instalado, sem conta", () => {
  test("abre no login, sem abas nem barra do app", async ({ page }) => {
    await comoAppInstalado(page);
    await page.goto("/");
    await pularSemModoApp(page);
    await expect(page).toHaveURL(/\/entrar$/);
    await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
    await expect(abas(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Voltar" })).toHaveCount(0);
    await semRolagemLateral(page);
    // Em celular de tela comum (não o SE), o login cabe inteiro, sem rolar.
    const medidas = await page.evaluate(() => ({
      pagina: document.documentElement.scrollHeight,
      tela: window.innerHeight,
    }));
    if (medidas.tela >= 780) {
      expect(medidas.pagina, `o login tem ${medidas.pagina}px para ${medidas.tela}px de tela`).toBeLessThanOrEqual(
        medidas.tela + 1
      );
    }
  });

  test("outra tela do app leva ao login e volta para ela depois", async ({ page }) => {
    await comoAppInstalado(page);
    await page.goto("/informacoes");
    await pularSemModoApp(page);
    await expect(page).toHaveURL(/\/entrar\?voltar=%2Finformacoes$/);
  });
});

test.describe("app instalado, com conta", () => {
  test.skip(!comConta, "passe PW_EMAIL e PW_SENHA para rodar os testes do app com conta");

  test("abre em Meu Caminho, com as cinco abas e a inscrição", async ({ page }) => {
    await entrarNoApp(page);
    await expect(abas(page)).toBeVisible();
    for (const nome of ["Meu Caminho", "Informações", "Meu QR", "Fotos", "Mais"]) {
      await expect(abas(page).getByRole("link", { name: nome })).toBeVisible();
    }
    await expect(abas(page).getByRole("link", { name: "Meu Caminho" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText(/Inscrição — /).first()).toBeVisible({ timeout: 20_000 });
    // Nada do cabeçalho e do rodapé do site.
    await expect(page.getByRole("button", { name: "Abrir menu" })).toHaveCount(0);
    await semRolagemLateral(page);
  });

  test("Informações lista as caminhadas e as telas internas têm voltar", async ({ page }) => {
    await entrarNoApp(page);
    await abas(page).getByRole("link", { name: "Informações" }).click();
    await expect(page.getByRole("heading", { name: "Informações", level: 1, exact: true })).toBeVisible();
    await expect(page.getByText("As caminhadas do ano")).toBeVisible();
    await semRolagemLateral(page);

    await page.getByRole("link", { name: /Depoimentos/ }).click();
    await expect(page).toHaveURL(/\/depoimentos$/);
    await page.getByRole("button", { name: "Voltar" }).click();
    await expect(page).toHaveURL(/\/informacoes$/);
  });

  test("as abas somem com o teclado aberto e não aparecem no admin", async ({ page }) => {
    await entrarNoApp(page);
    await page.goto("/depoimentos");
    await expect(abas(page)).toBeVisible();
    await page.locator("input").first().focus();
    await expect(abas(page)).toHaveCount(0);

    await page.goto("/admin");
    await expect(abas(page)).toHaveCount(0);
  });
});

test("no navegador comum o site continua com a página inicial e sem abas", async ({ page }) => {
  await page.goto("/");
  await fecharAvisoInicial(page);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).not.toHaveAttribute("data-app-mode", "app");
  await expect(abas(page)).toHaveCount(0);
});

import { test, expect, fecharAvisoInicial, semRolagemLateral } from "./ajuda";

/**
 * O que qualquer visitante vê, sem conta. Só lê o site.
 */

test.describe("página inicial", () => {
  test("abre com o aviso, as caminhadas e o botão de criar conta", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Caminho do Perd/);

    await fecharAvisoInicial(page);

    await expect(page.getByRole("heading", { name: "As caminhadas do ano" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Caminhada Quaresmal/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Criar conta" }).first()).toBeVisible();
    await semRolagemLateral(page);
  });

  test("o cartaz da Quaresma abre", async ({ page }) => {
    await page.goto("/");
    await fecharAvisoInicial(page);
    const cartaz = page.getByRole("link", { name: /Cartaz da 1ª Caminhada Quaresmal/ });
    await expect(cartaz).toBeVisible();
    const href = await cartaz.getAttribute("href");
    expect(href).toBeTruthy();
    const resposta = await page.request.get(href!);
    expect(resposta.ok()).toBeTruthy();
    expect(resposta.headers()["content-type"]).toContain("image");
  });

  test("Criar conta leva ao cadastro", async ({ page }) => {
    await page.goto("/");
    await fecharAvisoInicial(page);
    await page.getByRole("button", { name: "Criar conta" }).first().click();
    // Com as inscrições encerradas abre o aviso "As inscrições estão
    // encerradas" em vez do cadastro: os dois valem, nada acontecer não.
    const avisoEncerradas = page.getByRole("dialog", { name: "As inscrições estão encerradas" });
    await expect
      .poll(async () => page.url().includes("/entrar") || (await avisoEncerradas.isVisible()))
      .toBe(true);
  });
});

const PAGINAS = [
  { caminho: "/entrar", titulo: "login" },
  { caminho: "/entrar?cadastro=1", titulo: "cadastro" },
  { caminho: "/instalar", titulo: "instalar o app" },
  { caminho: "/loja", titulo: "loja" },
  { caminho: "/peregrinos", titulo: "mapa de peregrinos" },
  { caminho: "/gallery", titulo: "fotos" },
  { caminho: "/responsabilityTerms", titulo: "termo de responsabilidade" },
];

for (const { caminho, titulo } of PAGINAS) {
  test(`abre ${titulo} (${caminho}) sem erro e sem rolagem lateral`, async ({ page }) => {
    const resposta = await page.goto(caminho);
    expect(resposta?.ok(), `HTTP ${resposta?.status()}`).toBeTruthy();
    await page.waitForLoadState("networkidle").catch(() => undefined);
    // O site manda rota desconhecida para /error.
    expect(new URL(page.url()).pathname).not.toBe("/error");
    await expect(page.locator("body")).not.toBeEmpty();
    await semRolagemLateral(page);
  });
}

test("login: os campos aparecem e o botão só libera preenchido", async ({ page }) => {
  await page.goto("/entrar");
  const email = page.getByLabel("E-mail");
  const senha = page.getByLabel("Senha");
  await expect(email).toBeVisible();
  await expect(senha).toBeVisible();

  const entrar = page.getByRole("button", { name: "Entrar", exact: true });
  await expect(entrar).toBeDisabled();
  await email.fill("alguem@exemplo.com");
  await senha.fill("uma-senha-qualquer");
  await expect(entrar).toBeEnabled();
  // Não envia: este teste não entra em conta nenhuma.
});

for (const caminho of ["/dashboard", "/meu-qr"]) {
  test(`${caminho} manda para o login quem não entrou`, async ({ page }) => {
    await page.goto(caminho);
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe("/entrar");
    await expect(page.getByLabel("E-mail")).toBeVisible();
  });
}

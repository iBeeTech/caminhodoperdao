import { test, expect } from "./ajuda";

/**
 * O site como app (PWA): manifesto, ícones, service worker, a checagem de
 * "pode instalar" do próprio Chrome e a página sem conexão. Só lê o site.
 *
 * Instalar DE VERDADE na tela do celular (o botão "Instalar" do Chrome, o
 * "Adicionar à Tela de Início" do Safari) não dá para automatizar: isso fica
 * no roteiro de testes, no seu celular.
 */

test("manifesto do app completo, com ícones que abrem", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href, "a página precisa apontar o manifesto").toBeTruthy();

  const resposta = await request.get(href!);
  expect(resposta.ok()).toBeTruthy();
  const manifesto = await resposta.json();

  expect(manifesto.name).toBe("Caminho do Perdão");
  expect(manifesto.short_name).toBeTruthy();
  expect(manifesto.start_url).toMatch(/^\//);
  expect(["standalone", "fullscreen", "minimal-ui"]).toContain(manifesto.display);

  const icones: Array<{ src: string; sizes: string }> = manifesto.icons ?? [];
  for (const tamanho of ["192x192", "512x512"]) {
    expect(icones.some(i => i.sizes === tamanho), `ícone ${tamanho}`).toBeTruthy();
  }
  for (const icone of icones) {
    const r = await request.get(icone.src);
    expect(r.ok(), `ícone ${icone.src}`).toBeTruthy();
    expect(r.headers()["content-type"]).toContain("image/png");
  }
});

test("iPhone: ícone da tela de início e nome do app", async ({ page, request }) => {
  await page.goto("/");
  const icone = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  expect(icone, "sem apple-touch-icon o iPhone usa um print da página").toBeTruthy();
  const r = await request.get(icone!);
  expect(r.ok()).toBeTruthy();
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
    "content",
    /Caminho do Perd/
  );
});

test("Android: o service worker liga e o Chrome diz que dá para instalar", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "a checagem de instalação é do Chrome (Android)");

  await page.goto("/");
  const sw = await page.evaluate(async () => {
    const pronto = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>(resolve => setTimeout(() => resolve(null), 20_000)),
    ]);
    return pronto?.active?.scriptURL ?? null;
  });
  expect(sw, "o service worker não ficou ativo em 20 s").toMatch(/\/sw\.js$/);

  // Pergunta ao próprio Chrome por que (e se) o site não seria instalável.
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = (await cdp.send("Page.getInstallabilityErrors")) as {
    installabilityErrors: Array<{ errorId: string; errorArguments?: unknown[] }>;
  };
  // "in-incognito": o Playwright abre o navegador numa janela anônima, onde o
  // Chrome nunca oferece instalar. Não é defeito do site.
  const erros = installabilityErrors.filter(e => e.errorId !== "in-incognito");
  expect(erros, JSON.stringify(erros)).toEqual([]);
});

test("sem internet: aparece a página 'sem conexão' em vez do erro do navegador", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "service worker offline é conferido no Chrome");

  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // A primeira visita registra o SW; a segunda já passa por ele.
  await page.reload();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });

  // Corta a rede de dois jeitos: o modo offline do navegador e, por garantia,
  // derrubando no contexto toda requisição que sair (inclusive as do service
  // worker, que o Chrome do Playwright deixa o contexto interceptar). O que o
  // SW guardou no cache (a página "sem conexão") continua respondendo.
  const derrubar = (rota: { abort: (motivo?: string) => Promise<void> }) =>
    rota.abort("internetdisconnected");
  await context.route("**/*", derrubar);
  await context.setOffline(true);
  try {
    await page.goto("/fotos-que-nao-existem-offline", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Você está sem conexão" })).toBeVisible();
  } finally {
    await context.setOffline(false);
    await context.unroute("**/*", derrubar);
  }
});

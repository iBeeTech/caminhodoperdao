import { test as base, Page, expect } from "@playwright/test";

/**
 * O `test` destes arquivos: o mesmo do Playwright, com o aviso de cookies já
 * respondido ("sem análise") antes de a página abrir. O aviso fica fixo no pé
 * da tela por cima de tudo e roubaria os toques nos botões de baixo; e
 * recusar a análise mantém os testes fora das estatísticas do site.
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "cpd_consent_v1",
        JSON.stringify({ analytics: false, timestamp: new Date().toISOString(), version: 1 })
      );
    });
    await use(page);
  },
});

export { expect };

/** A página não pode ser mais larga que a tela (rolagem para o lado no celular). */
export async function semRolagemLateral(page: Page): Promise<void> {
  const larguras = await page.evaluate(() => ({
    pagina: document.documentElement.scrollWidth,
    tela: window.innerWidth,
  }));
  expect(
    larguras.pagina,
    `a página tem ${larguras.pagina}px para uma tela de ${larguras.tela}px`
  ).toBeLessThanOrEqual(larguras.tela + 1);
}

/** Fecha o aviso "Antes de começar", se ele aparecer. */
export async function fecharAvisoInicial(page: Page): Promise<void> {
  const aviso = page.getByRole("dialog", { name: "Antes de começar" });
  // Espera o React desenhar o aviso (isVisible responde na hora, sem esperar).
  const apareceu = await aviso
    .waitFor({ state: "visible", timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (apareceu) {
    await aviso.getByRole("button", { name: "Entendi" }).click();
    await expect(aviso).toBeHidden();
  }
}

/** Variável ligada de propósito: "sim", "1" ou "true". */
export function ligado(nome: string): boolean {
  return ["sim", "1", "true"].includes((process.env[nome] || "").trim().toLowerCase());
}

import { Page, expect } from "@playwright/test";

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
  if (await aviso.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await aviso.getByRole("button", { name: "Entendi" }).click();
    await expect(aviso).toBeHidden();
  }
}

/** Variável ligada de propósito: "sim", "1" ou "true". */
export function ligado(nome: string): boolean {
  return ["sim", "1", "true"].includes((process.env[nome] || "").trim().toLowerCase());
}

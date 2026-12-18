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

/**
 * A página não pode ser mais larga que a tela (rolagem para o lado no celular).
 * Quando falha, a mensagem já diz quais elementos passam da borda direita,
 * para não ter de adivinhar pelo print.
 */
export async function semRolagemLateral(page: Page): Promise<void> {
  const larguras = await page.evaluate(() => {
    const tela = window.innerWidth;
    const pagina = document.documentElement.scrollWidth;
    const culpados: string[] = [];
    if (pagina > tela + 1) {
      // Fica de fora o que não faz a página rolar: elemento fixo (menu
      // escondido) e o que está dentro de uma caixa que corta ou rola sozinha.
      const contaParaRolagem = (el: HTMLElement): boolean => {
        if (getComputedStyle(el).position === "fixed") return false;
        for (let pai = el.parentElement; pai && pai !== document.body; pai = pai.parentElement) {
          const estilo = getComputedStyle(pai);
          if (estilo.position === "fixed" || estilo.overflowX !== "visible") return false;
        }
        return true;
      };
      const fora = Array.from(document.body.querySelectorAll<HTMLElement>("*")).filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.right > tela + 1 && contaParaRolagem(el);
      });
      // Só os mais de dentro: o pai de quem estoura também "estoura".
      const folhas = fora.filter(el => !fora.some(outro => outro !== el && el.contains(outro)));
      for (const el of folhas.slice(0, 5)) {
        const r = el.getBoundingClientRect();
        const classe = typeof el.className === "string" && el.className ? `.${el.className.split(/\s+/)[0]}` : "";
        const texto = (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
        culpados.push(`<${el.tagName.toLowerCase()}${classe}> até ${Math.round(r.right)}px "${texto}"`);
      }
    }
    return { pagina, tela, culpados };
  });
  const detalhe = larguras.culpados.length ? `; passam da borda: ${larguras.culpados.join(" | ")}` : "";
  expect(
    larguras.pagina,
    `a página tem ${larguras.pagina}px para uma tela de ${larguras.tela}px${detalhe}`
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

import { defineConfig, devices } from "@playwright/test";

/**
 * Testes no celular simulado (pedido do organizador em 18/12/2026): o site no
 * tamanho, toque e navegador de um iPhone e de um Android.
 *
 * Contra QUAL site rodam: o de produção (https://caminhodoperdao.com.br), a
 * menos que PW_BASE_URL diga outro. Por padrão só LEEM o site: não criam
 * conta, inscrição nem PIX. O que mexe em dado só roda com variável ligada de
 * propósito (ver tests/mobile/LEIA-ME.md).
 *
 * Rodar:   npm run test:celular
 * Relatório com fotos e vídeo das falhas:  npx playwright show-report tests/mobile/relatorio
 */

const baseURL = (process.env.PW_BASE_URL || "https://caminhodoperdao.com.br").replace(/\/$/, "");

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  // Produção: devagar e sem enxurrada de acessos.
  fullyParallel: false,
  workers: 2,
  retries: 1,
  reporter: [["list"], ["html", { outputFolder: "relatorio", open: "never" }]],
  outputDir: "resultados",
  use: {
    baseURL,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    // iPhone: o Safari do iPhone é WebKit, o mesmo motor que o Playwright usa aqui.
    { name: "iPhone 14", use: { ...devices["iPhone 14"] } },
    // Tela pequena: pega texto e botão estourando a largura.
    { name: "iPhone SE", use: { ...devices["iPhone SE"] } },
    // Android: Chrome no Pixel. É aqui que dá para conferir a instalação do app.
    { name: "Pixel 7", use: { ...devices["Pixel 7"] } },
  ],
});

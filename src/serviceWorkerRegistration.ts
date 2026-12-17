/**
 * Registra o service worker (public/sw.js) só no build de produção.
 *
 * Em `npm start` ele fica de fora de propósito: com SW ativo, o hot reload do
 * CRA e os testes do Cypress passariam a ver arquivos do cache.
 * O que o SW guarda e o que ele nunca guarda está explicado no próprio sw.js.
 */
export function registerServiceWorker(): void {
  if (process.env.NODE_ENV !== "production") return;
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  // Depois do load: o registro não pode disputar banda com a primeira pintura.
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((erro) => {
      // Sem SW o site funciona igual, só não abre offline. Não vale quebrar nada.
      console.warn("Service worker não registrado:", erro);
    });
  });
}

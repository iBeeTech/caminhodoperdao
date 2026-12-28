/**
 * Link do WhatsApp da organização, com rodízio entre os atendentes.
 *
 * É um endereço nosso que redireciona (302) para o wa.me do próximo da fila.
 * Por ser um link comum, o rodízio só anda quando a pessoa TOCA nele (buscar o
 * número ao abrir a tela gastava a vez de alguém à toa), e o iPhone não o
 * bloqueia como pop-up, o que acontecia ao abrir a janela depois de esperar a
 * rede. Se o banco falhar, a função cai no primeiro número.
 */
const DEFAULT_WA_MESSAGE = "Olá! Vim pelo site e preciso de ajuda.";

export function whatsappLink(message: string = DEFAULT_WA_MESSAGE): string {
  return `/api/whatsapp/next?redirect=1&message=${encodeURIComponent(message)}`;
}

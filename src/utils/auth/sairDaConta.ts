import { readMyQrs } from "../checkin/myQrCache";
import { signOutUser } from "./userSession";

/** Chave do cache da foto do peregrino na sessão (avatar do topo). */
export const PHOTO_CACHE_KEY = "peregrino_photo";

/**
 * Sai da conta do peregrino. Usado pelo menu da foto (site) e pela tela "Mais"
 * (modo aplicativo), para os dois avisarem do mesmo jeito.
 *
 * Sair apaga os QRs guardados para usar sem sinal (o da pessoa e os dos
 * dependentes que ela inscreveu). Na fila do mosteiro, sem sinal, não dá para
 * entrar de novo: avisa antes. Devolve false se a pessoa desistiu.
 */
export function sairDaConta(): boolean {
  const savedQrs = readMyQrs().length;
  const warning =
    savedQrs > 1
      ? `Ao sair, os ${savedQrs} QR codes de credenciamento guardados neste celular (o seu e os das pessoas que você inscreveu) serão apagados. Para vê-los de novo, será preciso entrar com internet. Sair mesmo assim?`
      : "Ao sair, o QR code de credenciamento guardado neste celular será apagado. Para vê-lo de novo, será preciso entrar com internet. Sair mesmo assim?";
  if (savedQrs > 0 && !window.confirm(warning)) {
    return false;
  }
  signOutUser();
  sessionStorage.removeItem(PHOTO_CACHE_KEY);
  window.location.assign("/");
  return true;
}

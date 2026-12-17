/**
 * Cópia do QR de credenciamento guardada no próprio celular do peregrino.
 *
 * A página /meu-qr precisa abrir na fila do Mosteiro de Claraval, onde o sinal
 * é fraco. O service worker devolve a casca do app sem internet, mas os dados
 * da inscrição vêm da API, que nunca entra em cache. Por isso a página guarda
 * aqui o que precisa para desenhar o QR (token, nome, número, caminhada) da
 * última vez que abriu com internet.
 *
 * Guarda um QR por pessoa: o do titular e o de cada dependente que ele
 * inscreveu (migration 046), para a página deixar escolher de quem é o QR.
 * Todos são de UMA conta (`email`): "Sair" apaga, e outra pessoa entrando no
 * mesmo celular também (ver signOutUser e setUserToken em userSession.ts).
 * Sessão vencida NÃO apaga: o token dura 30 dias e o login fecha junto com as
 * inscrições, então perder a sessão no dia da caminhada não pode levar o QR.
 *
 * Sem dependências de propósito: userSession importa este arquivo.
 */

/** Até 17/12/2026 a cópia era de uma pessoa só; lida uma vez e migrada. */
const LEGACY_KEY = "meu_qr_v1";
const KEY = "meu_qr_v2";

/** `personId` do próprio titular; os dependentes usam o id do cadastro deles. */
export const OWNER_PERSON = "eu";

export interface SavedQr {
  /** Dono da cópia (e-mail da conta, minúsculo). */
  email: string;
  /**
   * De quem é o QR: OWNER_PERSON para o titular, o id do dependente (migration
   * 046) para quem ele inscreveu. Uma conta pode ter vários QRs.
   */
  personId: string;
  token: string;
  name: string;
  registrationNumber: string | null;
  walk: string;
  walkLabel: string;
  eventYear: number;
  /** Epoch ms de quando foi guardado. */
  savedAt: number;
  /**
   * O QR já desenhado (PNG em data URL). Sem sinal, a biblioteca que desenha o
   * QR pode não estar no cache do navegador; a imagem pronta não depende dela.
   */
  imageDataUrl: string | null;
}

function isSavedQr(value: unknown): value is SavedQr {
  const v = value as Partial<SavedQr> | null;
  return (
    typeof v?.token === "string" &&
    typeof v?.email === "string" &&
    typeof v?.personId === "string" &&
    typeof v?.name === "string"
  );
}

function write(list: SavedQr[]): void {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {
    // aba anônima ou armazenamento cheio: a página só não abre offline
  }
}

/** Titular primeiro; depois os dependentes, na ordem em que foram guardados. */
function ownerFirst(list: SavedQr[]): SavedQr[] {
  return [...list].sort(
    (a, b) => Number(b.personId === OWNER_PERSON) - Number(a.personId === OWNER_PERSON)
  );
}

/** Todos os QRs guardados neste celular (todos da mesma conta). */
export function readMyQrs(): SavedQr[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      const list = Array.isArray(parsed) ? parsed.filter(isSavedQr) : [];
      const email = list[0]?.email;
      return ownerFirst(list.filter((q) => q.email === email));
    }
    // Cópia do formato antigo (uma pessoa, sempre o titular): migra.
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (!legacy) return [];
    const old = { personId: OWNER_PERSON, ...(JSON.parse(legacy) as object) };
    localStorage.removeItem(LEGACY_KEY);
    if (!isSavedQr(old)) return [];
    write([old]);
    return [old];
  } catch {
    return [];
  }
}

/** Algum QR guardado (o do titular, se houver). Serve para saber de que conta é a cópia. */
export function readMyQr(): SavedQr | null {
  return readMyQrs()[0] ?? null;
}

/**
 * Guarda (ou troca) o QR de uma pessoa. Cópia de outra conta no mesmo celular
 * é apagada: o celular guarda os QRs de uma conta só.
 */
export function saveMyQr(value: SavedQr): void {
  const others = readMyQrs().filter((q) => q.email === value.email && q.personId !== value.personId);
  write(ownerFirst([...others, value]));
}

/** Apaga o QR guardado de uma pessoa (inscrição cancelada, transferida, sem pagamento). */
export function forgetMyQr(personId: string): void {
  const list = readMyQrs();
  const rest = list.filter((q) => q.personId !== personId);
  if (rest.length !== list.length) write(rest);
}

/**
 * Deixa guardados só os dependentes que ainda têm QR (`keep`): quem saiu da
 * lista ou deixou de ter inscrição paga não pode aparecer sem sinal. Não mexe
 * no QR do titular, nem nas cópias de outra conta (`email`).
 */
export function keepOnlyDependents(email: string, keep: ReadonlySet<string>): void {
  const list = readMyQrs();
  // Cópia de outra conta: não é desta lista de dependentes, não mexe.
  if (!list.length || list[0].email !== email) return;
  const rest = list.filter((q) => q.personId === OWNER_PERSON || keep.has(q.personId));
  if (rest.length !== list.length) write(rest);
}

/** Apaga todos os QRs guardados (Sair, outra conta). */
export function clearMyQr(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // nada a fazer
  }
}

/**
 * Pede ao service worker para guardar a casca do app (public/sw.js), para
 * /meu-qr abrir sem sinal mesmo quando a pessoa chegou até ela por um link
 * de dentro do site (navegação que não passa pelo service worker).
 */
const SHELL_ASKED_KEY = "meu_qr_casca_pedida_v1";

export function keepAppShellOffline(): void {
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    // Uma vez por sessão do navegador: cada pedido baixa o index.html de novo,
    // e quem abre o Meu Caminho várias vezes não precisa pagar isso no 4G.
    if (sessionStorage.getItem(SHELL_ASKED_KEY)) return;
    sessionStorage.setItem(SHELL_ASKED_KEY, "1");
    navigator.serviceWorker.ready
      .then((reg) => reg.active?.postMessage({ type: "guardar-casca" }))
      .catch(() => undefined);
  } catch {
    // sem service worker: a página só não abre offline do zero
  }
}

/** Guarda a cópia e garante a casca do app no service worker. */
export function rememberQrOffline(value: SavedQr): void {
  saveMyQr(value);
  keepAppShellOffline();
}

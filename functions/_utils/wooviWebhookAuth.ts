/// <reference types="@cloudflare/workers-types" />
/**
 * Confere se um aviso que chegou em /api/webhooks veio mesmo da Woovi.
 *
 * Como a Woovi assina (documentação "Validando Webhook payload usando
 * x-webhook-signature", developers.woovi.com, lida em 17/12/2026):
 * - header `x-webhook-signature`: assinatura RSA com SHA-256 (PKCS#1 v1.5,
 *   o "sha256WithRSAEncryption" do exemplo em PHP), em base64;
 * - o que é assinado é o corpo da requisição exatamente como chegou (sem
 *   reserializar o JSON);
 * - a chave pública é a mesma para todos os clientes. A Woovi publica as
 *   chaves em GET /api/v1/webhook/public-keys (sem autenticação), como uma
 *   lista: durante uma troca de chave, a antiga e a nova aparecem juntas e
 *   qualquer uma delas vale. A resposta pede cache de 1 hora.
 *
 * Envs (todas opcionais):
 * - WOOVI_WEBHOOK_PUBLIC_KEY: a chave pública da Woovi (PEM, ou o PEM em base64
 *   como aparece na documentação). Quando existe, só ela é usada e nada é
 *   buscado na rede. Sem ela, as chaves vêm do endpoint público da Woovi.
 * - WOOVI_WEBHOOK_SIGNATURE: "enforce" (padrão) recusa aviso sem assinatura
 *   válida. "log" só registra no log e deixa passar: válvula de escape caso a
 *   Woovi mude o formato. Mesmo em "log" o pagamento continua sendo
 *   confirmado na API da Woovi antes de qualquer mudança no banco.
 */

export const WOOVI_SIGNATURE_HEADER = "x-webhook-signature";
export const WOOVI_PUBLIC_KEYS_URL = "https://api.openpix.com.br/api/v1/webhook/public-keys";

const CACHE_TTL_MS = 60 * 60 * 1000;

export interface WooviWebhookAuthEnv {
  WOOVI_WEBHOOK_PUBLIC_KEY?: string;
  WOOVI_WEBHOOK_SIGNATURE?: string;
}

export type SignatureCheck =
  | { ok: true; enforced: boolean }
  | { ok: false; reason: "missing_signature" | "invalid_signature" }
  | { ok: false; reason: "no_public_key" };

interface KeyCache {
  pems: string[];
  fetchedAt: number;
}

let cache: KeyCache | null = null;
const importedKeys = new Map<string, Promise<CryptoKey | null>>();

/** Só para os testes. */
export function resetWooviKeyCache(): void {
  cache = null;
  importedKeys.clear();
}

export function signatureMode(env: WooviWebhookAuthEnv): "enforce" | "log" {
  return (env.WOOVI_WEBHOOK_SIGNATURE ?? "").trim().toLowerCase() === "log" ? "log" : "enforce";
}

/** Aceita PEM, PEM em base64 (como na doc da Woovi) ou o DER em base64. */
export function publicKeyToDer(raw: string): Uint8Array | null {
  let text = raw.trim();
  if (!text) return null;

  if (!text.includes("-----BEGIN")) {
    try {
      const decoded = atob(text.replace(/\s+/g, ""));
      if (decoded.includes("-----BEGIN")) text = decoded;
    } catch {
      return null;
    }
  }

  const base64 = text.includes("-----BEGIN")
    ? text
        .replace(/-----BEGIN [^-]+-----/, "")
        .replace(/-----END [^-]+-----/, "")
        .replace(/\s+/g, "")
    : text.replace(/\s+/g, "");

  try {
    return base64ToBytes(base64);
  } catch {
    return null;
  }
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function importKey(pem: string): Promise<CryptoKey | null> {
  let pending = importedKeys.get(pem);
  if (!pending) {
    const der = publicKeyToDer(pem);
    pending = der
      ? crypto.subtle
          .importKey("spki", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"])
          .catch((error) => {
            console.error("Chave pública da Woovi em formato inesperado:", error);
            return null;
          })
      : Promise.resolve(null);
    importedKeys.set(pem, pending);
  }
  return pending;
}

/**
 * As chaves PEM que valem agora. Usa a env se existir; senão o endpoint
 * público da Woovi, com cache de 1 hora. Se a busca falhar, segue com o cache
 * antigo (a própria Woovi recomenda isso) em vez de recusar o aviso.
 */
export async function getWooviPublicKeys(
  env: WooviWebhookAuthEnv,
  fetchImpl: typeof fetch = fetch,
  now: number = Date.now()
): Promise<string[]> {
  if (env.WOOVI_WEBHOOK_PUBLIC_KEY && env.WOOVI_WEBHOOK_PUBLIC_KEY.trim()) {
    return [env.WOOVI_WEBHOOK_PUBLIC_KEY];
  }

  if (cache && now - cache.fetchedAt < CACHE_TTL_MS) return cache.pems;

  try {
    const response = await fetchImpl(WOOVI_PUBLIC_KEYS_URL, { method: "GET" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as { public_keys?: Array<{ key?: unknown }> };
    const pems = (data.public_keys ?? [])
      .map((entry) => entry?.key)
      .filter((key): key is string => typeof key === "string" && key.trim().length > 0);
    if (!pems.length) throw new Error("lista de chaves vazia");
    cache = { pems, fetchedAt: now };
    return pems;
  } catch (error) {
    console.error("Não consegui buscar as chaves públicas da Woovi:", error);
    return cache?.pems ?? [];
  }
}

export async function verifyWooviSignature(
  rawBody: string,
  signature: string | null,
  env: WooviWebhookAuthEnv,
  fetchImpl: typeof fetch = fetch
): Promise<SignatureCheck> {
  const enforced = signatureMode(env) === "enforce";
  const result = await checkSignature(rawBody, signature, env, fetchImpl);

  if (result.ok) return { ok: true, enforced };
  if (!enforced) {
    console.warn(`Webhook Woovi sem assinatura válida (${result.reason}); modo "log", seguindo.`);
    return { ok: true, enforced: false };
  }
  return result;
}

async function checkSignature(
  rawBody: string,
  signature: string | null,
  env: WooviWebhookAuthEnv,
  fetchImpl: typeof fetch
): Promise<Exclude<SignatureCheck, { ok: true }> | { ok: true; enforced: true }> {
  const trimmed = signature?.trim();
  if (!trimmed) return { ok: false, reason: "missing_signature" };

  let signatureBytes: Uint8Array;
  try {
    signatureBytes = base64ToBytes(trimmed);
  } catch {
    return { ok: false, reason: "invalid_signature" };
  }

  const pems = await getWooviPublicKeys(env, fetchImpl);
  if (!pems.length) return { ok: false, reason: "no_public_key" };

  const data = new TextEncoder().encode(rawBody);
  let anyKey = false;
  for (const pem of pems) {
    const key = await importKey(pem);
    if (!key) continue;
    anyKey = true;
    try {
      if (await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signatureBytes, data)) {
        return { ok: true, enforced: true };
      }
    } catch {
      // assinatura de tamanho errado para a chave: segue para a próxima
    }
  }

  return anyKey ? { ok: false, reason: "invalid_signature" } : { ok: false, reason: "no_public_key" };
}

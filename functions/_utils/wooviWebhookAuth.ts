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
 *   como aparece na documentação). Quando existe e é válida, é conferida
 *   primeiro, sem ir à rede. Se ela não conferir (chave trocada pela Woovi) ou
 *   não for uma chave válida, as chaves do endpoint público entram em seguida.
 * - WOOVI_WEBHOOK_SIGNATURE: "enforce" (padrão) recusa aviso sem assinatura
 *   válida. "log" só registra no log e deixa passar: válvula de escape caso a
 *   Woovi mude o formato. Mesmo em "log" o pagamento continua sendo
 *   confirmado na API da Woovi antes de qualquer mudança no banco.
 */

export const WOOVI_SIGNATURE_HEADER = "x-webhook-signature";
/**
 * Endereços do endpoint público de chaves, na ordem em que são tentados.
 * A doc da Woovi dá api.woovi.com e diz que o mesmo caminho vale no domínio
 * da OpenPix (o mesmo que functions/_utils/woovi.ts já usa para cobranças).
 */
export const WOOVI_PUBLIC_KEYS_URLS = [
  "https://api.woovi.com/api/v1/webhook/public-keys",
  "https://api.openpix.com.br/api/v1/webhook/public-keys",
];

const CACHE_TTL_MS = 60 * 60 * 1000;
/** Depois de uma busca que falhou, espera isto antes de tentar de novo. */
const RETRY_AFTER_FAILURE_MS = 60 * 1000;
/** Uma assinatura que não confere força nova busca, no máximo uma vez por este intervalo. */
const FORCED_REFRESH_MIN_MS = 60 * 1000;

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
let lastFailureAt = -Infinity;
let lastForcedRefreshAt = -Infinity;
const importedKeys = new Map<string, Promise<CryptoKey | null>>();

/** Só para os testes. */
export function resetWooviKeyCache(): void {
  cache = null;
  lastFailureAt = -Infinity;
  lastForcedRefreshAt = -Infinity;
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
          .catch(() => null)
      : Promise.resolve(null);
    importedKeys.set(pem, pending);
  }
  return pending;
}

async function fetchKeyList(fetchImpl: typeof fetch): Promise<string[]> {
  const errors: string[] = [];
  for (const url of WOOVI_PUBLIC_KEYS_URLS) {
    try {
      const response = await fetchImpl(url, { method: "GET" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as { public_keys?: Array<{ key?: unknown }> };
      const pems = (data?.public_keys ?? [])
        .map((entry) => entry?.key)
        .filter((key): key is string => typeof key === "string" && key.trim().length > 0);
      if (!pems.length) throw new Error("resposta sem public_keys[].key");
      return pems;
    } catch (error) {
      errors.push(`${url}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new Error(errors.join(" | "));
}

/**
 * As chaves do endpoint público da Woovi, com cache de 1 hora.
 * `force` busca de novo mesmo com cache válido (usado quando uma assinatura
 * não confere: pode ser a Woovi trocando de chave). Se a busca falhar, segue
 * com o cache antigo (a própria Woovi recomenda isso) e só tenta de novo
 * depois de RETRY_AFTER_FAILURE_MS, para não pendurar cada aviso numa rede
 * fora do ar.
 */
export async function getWooviPublicKeys(
  fetchImpl: typeof fetch = fetch,
  now: number = Date.now(),
  force = false
): Promise<string[]> {
  const fresh = cache !== null && now - cache.fetchedAt < CACHE_TTL_MS;
  if (fresh && !force) return cache!.pems;
  if (now - lastFailureAt < RETRY_AFTER_FAILURE_MS) return cache?.pems ?? [];

  try {
    const pems = await fetchKeyList(fetchImpl);
    cache = { pems, fetchedAt: now };
    return pems;
  } catch (error) {
    lastFailureAt = now;
    console.error(
      `Não consegui buscar as chaves públicas da Woovi (${error instanceof Error ? error.message : error}).` +
        (cache ? " Seguindo com as chaves que já tinha." : " Sem chave nenhuma: configure WOOVI_WEBHOOK_PUBLIC_KEY.")
    );
    return cache?.pems ?? [];
  }
}

export async function verifyWooviSignature(
  rawBody: string,
  signature: string | null,
  env: WooviWebhookAuthEnv,
  fetchImpl: typeof fetch = fetch,
  now: number = Date.now()
): Promise<SignatureCheck> {
  const enforced = signatureMode(env) === "enforce";
  const result = await checkSignature(rawBody, signature, env, fetchImpl, now);

  if (result.ok) return { ok: true, enforced };
  if (!enforced) {
    console.warn(`Webhook Woovi sem assinatura válida (${result.reason}); modo "log", seguindo.`);
    return { ok: true, enforced: false };
  }
  return result;
}

type KeysVerdict = "valid" | "invalid" | "no_usable_key";

async function verifyWith(pems: string[], signatureBytes: Uint8Array, data: Uint8Array): Promise<KeysVerdict> {
  let anyKey = false;
  for (const pem of pems) {
    const key = await importKey(pem);
    if (!key) continue;
    anyKey = true;
    try {
      if (await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signatureBytes, data)) return "valid";
    } catch {
      // assinatura de tamanho errado para a chave: segue para a próxima
    }
  }
  return anyKey ? "invalid" : "no_usable_key";
}

async function checkSignature(
  rawBody: string,
  signature: string | null,
  env: WooviWebhookAuthEnv,
  fetchImpl: typeof fetch,
  now: number
): Promise<{ ok: true } | Exclude<SignatureCheck, { ok: true }>> {
  const trimmed = signature?.trim();
  if (!trimmed) return { ok: false, reason: "missing_signature" };

  let signatureBytes: Uint8Array;
  try {
    signatureBytes = base64ToBytes(trimmed);
  } catch {
    return { ok: false, reason: "invalid_signature" };
  }
  const data = new TextEncoder().encode(rawBody);

  // 1) chave fixada na env, se houver
  const envKey = env.WOOVI_WEBHOOK_PUBLIC_KEY?.trim();
  let anyUsableKey = false;
  if (envKey) {
    const verdict = await verifyWith([envKey], signatureBytes, data);
    if (verdict === "valid") return { ok: true };
    if (verdict === "no_usable_key") {
      console.error("WOOVI_WEBHOOK_PUBLIC_KEY não é uma chave pública RSA válida (esperado PEM 'BEGIN PUBLIC KEY'). Usando as chaves da Woovi.");
    } else {
      anyUsableKey = true;
    }
  }

  // 2) chaves publicadas pela Woovi (cache de 1h)
  let verdict = await verifyWith(await getWooviPublicKeys(fetchImpl, now), signatureBytes, data);
  if (verdict === "valid") return { ok: true };

  // 3) não conferiu: pode ser troca de chave. Busca a lista de novo, com limite de frequência.
  if (now - lastForcedRefreshAt >= FORCED_REFRESH_MIN_MS) {
    lastForcedRefreshAt = now;
    verdict = await verifyWith(await getWooviPublicKeys(fetchImpl, now, true), signatureBytes, data);
    if (verdict === "valid") return { ok: true };
  }

  if (verdict === "invalid") anyUsableKey = true;
  return anyUsableKey ? { ok: false, reason: "invalid_signature" } : { ok: false, reason: "no_public_key" };
}

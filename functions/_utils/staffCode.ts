/// <reference types="@cloudflare/workers-types" />

/**
 * Código de acesso do link da equipe (/staff). Pedido de 18/12/2026.
 *
 * Até aqui o /staff não tinha senha nenhuma: "o acesso é controlado pela
 * distribuição do link". Quem achasse o endereço entrava como equipe (vaga
 * gratuita), lia e editava a inscrição de staff de qualquer CPF e, desde o
 * PR #23, ainda fazia o site mandar e-mail. Agora toda rota /api/staff/* exige
 * o código (ver functions/api/staff/_middleware.ts).
 *
 * O código fica em app_settings (chave abaixo), sem migration nova. Quem gera,
 * troca ou desliga é só o admin geral, em /admin/cortesias. Sem código salvo,
 * o /staff fica FECHADO: é a escolha segura, e o admin liga gerando um código.
 * Trocar o código invalida o link antigo na hora.
 */

export const STAFF_CODE_KEY = "staff_access_code";
export const STAFF_CODE_HEADER = "X-Staff-Code";

// Sem 0/O e 1/I/L, para ditar por telefone sem confusão (mesmo alfabeto dos convites).
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

export function normalizeStaffCode(raw: string | null | undefined): string {
  return (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function newStaffCode(): string {
  // Descarta bytes >= 248 (31 × 8): sem isso, as primeiras letras sairiam mais.
  const limit = 256 - (256 % ALPHABET.length);
  let out = "";
  while (out.length < CODE_LENGTH) {
    const bytes = new Uint8Array(CODE_LENGTH * 2);
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b < limit && out.length < CODE_LENGTH) out += ALPHABET[b % ALPHABET.length];
    }
  }
  return out;
}

export async function readStaffCode(DB: D1Database): Promise<string | null> {
  const row = await DB.prepare("SELECT value FROM app_settings WHERE key = ?1")
    .bind(STAFF_CODE_KEY)
    .first<{ value: string }>();
  const code = normalizeStaffCode(row?.value);
  return code || null;
}

export async function saveStaffCode(DB: D1Database, code: string | null, adminEmail: string): Promise<void> {
  if (code === null) {
    await DB.prepare("DELETE FROM app_settings WHERE key = ?1").bind(STAFF_CODE_KEY).run();
    return;
  }
  await DB.prepare(
    `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at,
                                      updated_by = excluded.updated_by`
  )
    .bind(STAFF_CODE_KEY, code, Date.now(), adminEmail)
    .run();
}

/** Comparação em tempo constante: não dá pista de quantas letras acertou. */
function sameCode(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type StaffCodeCheck = { ok: true } | { ok: false; error: "staff_closed" | "invalid_staff_code" };

export async function checkStaffCode(DB: D1Database, given: string | null | undefined): Promise<StaffCodeCheck> {
  let expected: string | null;
  try {
    expected = await readStaffCode(DB);
  } catch (error) {
    // Banco ilegível: fecha. Melhor a equipe esperar do que o link abrir sem senha.
    console.error("Código da equipe ilegível:", error);
    return { ok: false, error: "staff_closed" };
  }
  if (!expected) return { ok: false, error: "staff_closed" };
  return sameCode(normalizeStaffCode(given), expected) ? { ok: true } : { ok: false, error: "invalid_staff_code" };
}

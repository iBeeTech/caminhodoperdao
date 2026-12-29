/// <reference types="@cloudflare/workers-types" />
import { TERMS_VERSION } from "../../src/data/termos";

/** A conta aceitou a versão atual dos termos? */
export async function hasAcceptedTerms(DB: D1Database, userId: string): Promise<boolean> {
  const row = await DB.prepare(
    "SELECT accepted_at FROM terms_acceptances WHERE user_id = ?1 AND version = ?2"
  )
    .bind(userId, TERMS_VERSION)
    .first();
  return row !== null;
}

/** Guarda o aceite. Repetir não muda a data do primeiro. */
export async function recordTermsAcceptance(
  DB: D1Database,
  userId: string,
  now = Date.now()
): Promise<void> {
  await DB.prepare(
    `INSERT INTO terms_acceptances (user_id, version, accepted_at)
     VALUES (?1, ?2, ?3)
     ON CONFLICT (user_id, version) DO NOTHING`
  )
    .bind(userId, TERMS_VERSION, now)
    .run();
}

/// <reference types="@cloudflare/workers-types" />
import type { Edition, Walk } from "./eventYear";
export type Gender = "MASCULINO" | "FEMININO" | "NAO_INFORMADO";

/** Aceitos no cadastro. Inscrições antigas ficam com gender nulo. */
export const GENDER_VALUES: readonly Gender[] = ["MASCULINO", "FEMININO", "NAO_INFORMADO"];

export function isValidGender(value: unknown): value is Gender {
  return typeof value === "string" && (GENDER_VALUES as readonly string[]).includes(value);
}

const GENDER_LABEL: Record<Gender, string> = {
  MASCULINO: "Masculino",
  FEMININO: "Feminino",
  NAO_INFORMADO: "Prefiro não identificar",
};

/** Rótulo para planilha. "-" nas inscrições anteriores ao campo existir. */
export function formatGender(value: string | null | undefined): string {
  return isValidGender(value) ? GENDER_LABEL[value] : "-";
}

export interface Registration {
  id: string;
  email: string;
  name: string;
  gender: Gender | null;
  status: "PENDING" | "PAID" | "CANCELED";
  payment_provider: string | null;
  payment_ref: string | null;
  sleep_at_monastery: number;
  companion_name: string | null;
  phone: string;
  cep: string;
  address: string;
  number: string;
  complement: string | null;
  city: string;
  state: string;
  cpf_encrypted: string | null;
  date_of_birth: string | null;
  terms_accepted_at: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  has_allergy_medication: number;
  allergy_medication_details: string | null;
  has_dietary_restriction: number;
  dietary_restriction_details: string | null;
  is_staff: number;
  // Ref. da cobrança PIX da diferença na troca geral -> pernoite (null fora desse fluxo).
  monastery_upgrade_ref: string | null;
  created_at: string;
  paid_at: string | null;
}

export async function getByEmail(DB: D1Database, email: string): Promise<Registration | null> {
  const stmt = DB.prepare(
    "SELECT id, email, name, status, payment_provider, payment_ref, sleep_at_monastery, companion_name, phone, cep, address, number, complement, city, state, cpf_encrypted, date_of_birth, terms_accepted_at, emergency_contact_name, emergency_contact_phone, has_allergy_medication, allergy_medication_details, has_dietary_restriction, dietary_restriction_details, is_staff, monastery_upgrade_ref, created_at, paid_at FROM registrations WHERE email = ?"
  ).bind(email.toLowerCase());
  return (await stmt.first<Registration>()) ?? null;
}

export async function getByPhone(DB: D1Database, phone: string): Promise<Registration | null> {
  const normalized = phone.replace(/\D/g, "");
  const stmt = DB.prepare(
    "SELECT id, email, name, status, payment_provider, payment_ref, sleep_at_monastery, companion_name, phone, cep, address, number, complement, city, state, cpf_encrypted, date_of_birth, terms_accepted_at, emergency_contact_name, emergency_contact_phone, has_allergy_medication, allergy_medication_details, has_dietary_restriction, dietary_restriction_details, is_staff, monastery_upgrade_ref, created_at, paid_at FROM registrations WHERE phone = ?"
  ).bind(normalized);
  return (await stmt.first<Registration>()) ?? null;
}

export async function getByPaymentRef(DB: D1Database, paymentRef: string): Promise<Registration | null> {
  const stmt = DB.prepare(
    "SELECT id, email, name, status, payment_provider, payment_ref, sleep_at_monastery, companion_name, phone, cep, address, number, complement, city, state, cpf_encrypted, date_of_birth, terms_accepted_at, emergency_contact_name, emergency_contact_phone, has_allergy_medication, allergy_medication_details, has_dietary_restriction, dietary_restriction_details, is_staff, monastery_upgrade_ref, created_at, paid_at FROM registrations WHERE payment_ref = ?"
  ).bind(paymentRef);
  return (await stmt.first<Registration>()) ?? null;
}

/**
 * Com `edition`, procura só na edição (ano + caminhada): o mesmo CPF pode ter
 * uma inscrição na Quaresma e outra em agosto. Sem `edition`, o comportamento
 * antigo (qualquer edição) para quem ainda não passa a edição.
 */
export async function getByCpfEncrypted(
  DB: D1Database,
  cpfEncrypted: string,
  edition?: Edition
): Promise<Registration | null> {
  const filter = editionFilter(edition);
  const stmt = DB.prepare(
    "SELECT id, email, name, status, payment_provider, payment_ref, sleep_at_monastery, companion_name, phone, cep, address, number, complement, city, state, cpf_encrypted, date_of_birth, terms_accepted_at, emergency_contact_name, emergency_contact_phone, has_allergy_medication, allergy_medication_details, has_dietary_restriction, dietary_restriction_details, is_staff, monastery_upgrade_ref, created_at, paid_at FROM registrations WHERE cpf_encrypted = ?" + filter.sql
  ).bind(cpfEncrypted, ...filter.binds);
  return (await stmt.first<Registration>()) ?? null;
}

export async function insertRegistration(
  DB: D1Database,
  input: {
    id: string;
    email: string;
    name: string;
    status: Registration["status"];
    payment_provider: string;
    payment_ref: string;
    sleep_at_monastery: number;
    companion_name: string | null;
    phone: string;
    cep: string;
    address: string;
    number: string;
    complement: string | null;
    city: string;
    state: string;
    cpf_encrypted: string | null;
    date_of_birth: string | null;
    terms_accepted_at: string | null;
    emergency_contact_name: string | null;
    emergency_contact_phone: string | null;
    has_allergy_medication: number;
    allergy_medication_details: string | null;
    has_dietary_restriction: number;
    dietary_restriction_details: string | null;
    /** 'MASCULINO' | 'FEMININO' | 'NAO_INFORMADO'. Nulo nas inscrições
        anteriores à existência do campo. Validado no endpoint. */
    gender?: string | null;
    /** Ano da edição. Obrigatório: ver getEventYear em _utils/eventYear.ts. */
    event_year: number;
    /**
     * Caminhada da edição (migration 040). Opcional só para não quebrar o fluxo
     * antigo; ausente grava 'agosto', igual ao default da coluna.
     */
    walk?: Walk;
  }
): Promise<void> {
  const stmt = DB.prepare(
    "INSERT INTO registrations (id, email, name, status, payment_provider, payment_ref, sleep_at_monastery, companion_name, phone, cep, address, number, complement, city, state, cpf_encrypted, date_of_birth, terms_accepted_at, emergency_contact_name, emergency_contact_phone, has_allergy_medication, allergy_medication_details, has_dietary_restriction, dietary_restriction_details, gender, event_year, walk, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, datetime('now'))"
  ).bind(
    input.id,
    input.email.toLowerCase(),
    input.name,
    input.status,
    input.payment_provider,
    input.payment_ref,
    input.sleep_at_monastery,
    input.companion_name,
    input.phone.replace(/\D/g, ""),
    input.cep,
    input.address,
    input.number,
    input.complement,
    input.city,
    input.state,
    input.cpf_encrypted,
    input.date_of_birth,
    input.terms_accepted_at,
    input.emergency_contact_name,
    input.emergency_contact_phone,
    input.has_allergy_medication,
    input.allergy_medication_details,
    input.has_dietary_restriction,
    input.dietary_restriction_details,
    input.gender ?? null,
    input.event_year,
    input.walk ?? "agosto",
  );
  await stmt.run();
}

export async function updateRegistration(
  DB: D1Database,
  id: string,
  input: {
    name: string;
    status: Registration["status"];
    payment_provider: string;
    payment_ref: string;
    sleep_at_monastery: number;
    companion_name: string | null;
    phone: string;
    cep: string;
    address: string;
    number: string;
    complement: string | null;
    city: string;
    state: string;
    cpf_encrypted: string | null;
    date_of_birth: string | null;
    terms_accepted_at: string | null;
    emergency_contact_name: string | null;
    emergency_contact_phone: string | null;
    has_allergy_medication: number;
    allergy_medication_details: string | null;
    has_dietary_restriction: number;
    dietary_restriction_details: string | null;
    /** Reinscrição também grava o sexo; senão quem se reinscreve ficaria nulo. */
    gender?: string | null;
  }
): Promise<void> {
  // checkin_token = NULL: a reinscrição ganha QR novo (gerado na próxima vez
  // que o QR for pedido). O código da inscrição cancelada não volta a valer.
  const stmt = DB.prepare(
    "UPDATE registrations SET name = ?1, status = ?2, payment_provider = ?3, payment_ref = ?4, sleep_at_monastery = ?5, companion_name = ?6, phone = ?7, cep = ?8, address = ?9, number = ?10, complement = ?11, city = ?12, state = ?13, cpf_encrypted = ?14, date_of_birth = ?15, terms_accepted_at = ?16, emergency_contact_name = ?17, emergency_contact_phone = ?18, has_allergy_medication = ?19, allergy_medication_details = ?20, has_dietary_restriction = ?21, dietary_restriction_details = ?22, gender = ?23, created_at = datetime('now'), paid_at = NULL, checkin_token = NULL WHERE id = ?24"
  ).bind(
    input.name,
    input.status,
    input.payment_provider,
    input.payment_ref,
    input.sleep_at_monastery,
    input.companion_name,
    input.phone.replace(/\D/g, ""),
    input.cep,
    input.address,
    input.number,
    input.complement,
    input.city,
    input.state,
    input.cpf_encrypted,
    input.date_of_birth,
    input.terms_accepted_at,
    input.emergency_contact_name,
    input.emergency_contact_phone,
    input.has_allergy_medication,
    input.allergy_medication_details,
    input.has_dietary_restriction,
    input.dietary_restriction_details,
    input.gender ?? null,
    id
  );
  await stmt.run();
}

/**
 * Troca a cobrança de UMA inscrição, pelo id. Antes era pelo telefone, o que
 * reescrevia todas as linhas com o mesmo número — e desde os dependentes
 * (migration 046) o telefone do titular se repete nas inscrições que ele fez.
 */
export async function updatePaymentRef(
  DB: D1Database,
  registrationId: string,
  provider: string,
  paymentRef: string
): Promise<void> {
  // Este caminho (reemissão antiga, por telefone) cobra sempre o valor normal:
  // a inscrição deixa de ser de teste (migration 048) no MESMO UPDATE, senão um
  // PIX de valor cheio poderia ser numerado na sequência "T-". Sem a coluna
  // (048 não aplicada), o UPDATE de sempre.
  try {
    await DB.prepare(
      "UPDATE registrations SET payment_ref = ?, payment_provider = ?, test_payment = 0 WHERE id = ? AND status = 'PENDING'"
    )
      .bind(paymentRef, provider, registrationId)
      .run();
  } catch (error) {
    if (!String(error).includes("test_payment")) throw error;
    await DB.prepare(
      "UPDATE registrations SET payment_ref = ?, payment_provider = ? WHERE id = ? AND status = 'PENDING'"
    )
      .bind(paymentRef, provider, registrationId)
      .run();
  }
}

export async function markAsPaid(DB: D1Database, phone: string, paymentRef: string): Promise<void> {
  const stmt = DB.prepare(
    "UPDATE registrations SET status = 'PAID', paid_at = datetime('now') WHERE phone = ? AND payment_ref = ?"
  ).bind(phone.replace(/\D/g, ""), paymentRef);
  await stmt.run();
}


/**
 * Filtro da edição (ano + caminhada) para as contagens de vaga.
 *
 * Até a migration 040 as contagens olhavam a tabela inteira: depois de
 * arquivar 2026 (migration 027) só havia uma edição viva. Com a Quaresma e
 * agosto no mesmo ano, contar sem filtro somaria as vagas das duas caminhadas.
 * Sem `edition`, o comportamento antigo continua (quem ainda não sabe a edição).
 */
function editionFilter(edition?: Edition): { sql: string; binds: unknown[] } {
  if (!edition) return { sql: "", binds: [] };
  return { sql: " AND event_year = ? AND walk = ?", binds: [edition.year, edition.walk] };
}

async function countWhere(DB: D1Database, where: string, edition?: Edition): Promise<number> {
  const filter = editionFilter(edition);
  const row = await DB.prepare(`SELECT COUNT(*) as total FROM registrations WHERE ${where}${filter.sql}`)
    .bind(...filter.binds)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

/**
 * Cancela inscrição PENDENTE mais velha que o prazo do PIX. O prazo vem do
 * `/admin/caminhadas` (getPaymentDeadlineHours); sem ele, 24h como sempre.
 */
export async function expirePending(DB: D1Database, hours = 24): Promise<void> {
  const safeHours = Number.isInteger(hours) && hours > 0 ? hours : 24;
  // Nunca cancela enquanto o PIX JÁ EMITIDO ainda vale: se o admin encurtar o
  // prazo, quem recebeu um PIX com o prazo antigo ainda pode pagar.
  await DB.prepare(
    `UPDATE registrations SET status = 'CANCELED'
      WHERE status = 'PENDING' AND created_at <= datetime('now', ?1)
        AND NOT EXISTS (
          SELECT 1 FROM payments p
           WHERE p.correlation_id = registrations.payment_ref AND p.expires_at > ?2
        )`
  )
    .bind(`-${safeHours} hours`, Date.now())
    .run();
}

export async function countActive(DB: D1Database, edition?: Edition): Promise<number> {
  try {
    return await countWhere(DB, "status IN ('PENDING','PAID')", edition);
  } catch (error) {
    console.error("Error counting active registrations:", error);
    return 0;
  }
}

export async function countActiveSleep(DB: D1Database, edition?: Edition): Promise<number> {
  try {
    return await countWhere(DB, "status IN ('PENDING','PAID') AND sleep_at_monastery = 1", edition);
  } catch (error) {
    console.error("Error counting active sleep registrations:", error);
    return 0;
  }
}

// Conta apenas peregrinos (não-staff) dormindo no mosteiro. É esse número que
// disputa o pool de camas dos peregrinos (MAX_REGISTRATIONS_SLEEP); o staff que
// dorme não entra nessa conta.
export async function countActiveSleepNonStaff(DB: D1Database, edition?: Edition): Promise<number> {
  try {
    return await countWhere(DB, "status IN ('PENDING','PAID') AND sleep_at_monastery = 1 AND is_staff = 0", edition);
  } catch (error) {
    console.error("Error counting active non-staff sleep registrations:", error);
    return 0;
  }
}

// Conta apenas as inscrições PAGAS de peregrinos (não-staff) que dormem no
// mosteiro. O pool do mosteiro tranca somente quando as PAGAS atingem o teto
// (pendentes não reservam vaga).
export async function countPaidSleepNonStaff(DB: D1Database, edition?: Edition): Promise<number> {
  try {
    return await countWhere(DB, "status = 'PAID' AND sleep_at_monastery = 1 AND is_staff = 0", edition);
  } catch (error) {
    console.error("Error counting paid non-staff sleep registrations:", error);
    return 0;
  }
}

// Conta as inscrições PAGAS de peregrinos (não-staff), dormindo no mosteiro ou não.
// É esse número que tranca o pool geral (MAX_REGISTRATIONS): a vaga só é considerada
// ocupada quando paga, e ao bater o teto os pendentes são cancelados.
export async function countPaidNonStaff(DB: D1Database, edition?: Edition): Promise<number> {
  try {
    return await countWhere(DB, "status = 'PAID' AND is_staff = 0", edition);
  } catch (error) {
    console.error("Error counting paid non-staff registrations:", error);
    return 0;
  }
}

// Lista inscrições pendentes (com seu payment_ref) que devem ser canceladas quando um
// pool lota. `onlySleep` restringe aos pendentes de pernoite (usado quando só o mosteiro
// lota); sem ele, pega todos os pendentes de peregrino (quando o pool geral lota).
export async function listPendingNonStaff(
  DB: D1Database,
  onlySleep: boolean,
  edition?: Edition
): Promise<Array<{ id: string; payment_ref: string | null; payment_provider: string | null }>> {
  // invite_code IS NULL: inscrições por convite são vagas extras autorizadas de propósito,
  // então não entram na varredura que cancela pendentes quando um pool lota.
  const base = onlySleep
    ? "SELECT id, payment_ref, payment_provider FROM registrations WHERE status = 'PENDING' AND is_staff = 0 AND sleep_at_monastery = 1 AND invite_code IS NULL"
    : "SELECT id, payment_ref, payment_provider FROM registrations WHERE status = 'PENDING' AND is_staff = 0 AND invite_code IS NULL";
  const filter = editionFilter(edition);
  const result = await DB.prepare(base + filter.sql)
    .bind(...filter.binds)
    .all<{ id: string; payment_ref: string | null; payment_provider: string | null }>();
  return result.results ?? [];
}

export async function cancelRegistrationById(DB: D1Database, id: string): Promise<void> {
  await DB.prepare("UPDATE registrations SET status = 'CANCELED' WHERE id = ? AND status = 'PENDING'")
    .bind(id)
    .run();
}

// Troca geral -> pernoite de uma inscrição AINDA PENDENTE: ela ainda não pagou, então
// basta marcar o pernoite e apontar a nova cobrança (valor cheio do mosteiro). Continua
// PENDING; o webhook normal a confirma como PAID já com sleep_at_monastery = 1.
export async function switchPendingToMonastery(
  DB: D1Database,
  id: string,
  paymentRef: string
): Promise<void> {
  await DB.prepare(
    "UPDATE registrations SET sleep_at_monastery = 1, payment_ref = ?, payment_provider = 'woovi', monastery_upgrade_ref = NULL WHERE id = ? AND status = 'PENDING'"
  )
    .bind(paymentRef, id)
    .run();
}

// Troca geral <- pernoite de uma inscrição AINDA PENDENTE: reemite no valor de geral.
export async function switchPendingToGeneral(
  DB: D1Database,
  id: string,
  paymentRef: string
): Promise<void> {
  await DB.prepare(
    "UPDATE registrations SET sleep_at_monastery = 0, payment_ref = ?, payment_provider = 'woovi', monastery_upgrade_ref = NULL WHERE id = ? AND status = 'PENDING'"
  )
    .bind(paymentRef, id)
    .run();
}

// Downgrade de uma inscrição JÁ PAGA: sai do mosteiro na hora (libera a cama). A
// diferença paga a mais vira um estorno (tratado fora desta função).
export async function demoteToGeneral(DB: D1Database, id: string): Promise<void> {
  await DB.prepare(
    "UPDATE registrations SET sleep_at_monastery = 0, monastery_upgrade_ref = NULL WHERE id = ?"
  )
    .bind(id)
    .run();
}

// Inicia a troca de uma inscrição JÁ PAGA: registra a cobrança da diferença em
// monastery_upgrade_ref, sem tocar no status PAID. O webhook promove ao confirmar.
export async function setMonasteryUpgradeRef(
  DB: D1Database,
  id: string,
  upgradeRef: string
): Promise<void> {
  await DB.prepare(
    "UPDATE registrations SET monastery_upgrade_ref = ? WHERE id = ? AND status = 'PAID'"
  )
    .bind(upgradeRef, id)
    .run();
}

// Promove a inscrição para pernoite (diferença paga ou sem diferença a cobrar).
export async function promoteToMonastery(DB: D1Database, id: string): Promise<void> {
  await DB.prepare(
    "UPDATE registrations SET sleep_at_monastery = 1, monastery_upgrade_ref = NULL WHERE id = ?"
  )
    .bind(id)
    .run();
}

// Webhook: localiza a inscrição cuja cobrança de diferença (upgrade) acabou de ser paga.
export async function getByMonasteryUpgradeRef(
  DB: D1Database,
  upgradeRef: string
): Promise<{ id: string; email: string } | null> {
  const row = await DB.prepare(
    "SELECT id, email FROM registrations WHERE monastery_upgrade_ref = ?"
  )
    .bind(upgradeRef)
    .first<{ id: string; email: string }>();
  return row ?? null;
}

// Limpa a referência de upgrade quando a cobrança da diferença expira (troca não concluída).
export async function clearMonasteryUpgradeRef(DB: D1Database, upgradeRef: string): Promise<void> {
  await DB.prepare(
    "UPDATE registrations SET monastery_upgrade_ref = NULL WHERE monastery_upgrade_ref = ?"
  )
    .bind(upgradeRef)
    .run();
}

// Marca a inscrição como criada por convite (override do teto). Mantém o vínculo do
// código com a inscrição e blinda-a da varredura de lotação (ver listPendingNonStaff).
export async function setRegistrationInviteCode(
  DB: D1Database,
  id: string,
  inviteCode: string
): Promise<void> {
  await DB.prepare("UPDATE registrations SET invite_code = ?1 WHERE id = ?2")
    .bind(inviteCode, id)
    .run();
}

export async function countActiveStaff(DB: D1Database, edition?: Edition): Promise<number> {
  try {
    return await countWhere(DB, "status IN ('PENDING','PAID') AND is_staff = 1", edition);
  } catch (error) {
    console.error("Error counting active staff registrations:", error);
    return 0;
  }
}

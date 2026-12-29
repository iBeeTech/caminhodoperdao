/// <reference types="@cloudflare/workers-types" />
import { isValidPhone, normalizePhone } from "./validation";
import type { Edition } from "./eventYear";
import type { UserProfileRow } from "./userProfile";

/**
 * Dependentes: pessoas que uma conta cadastra e inscreve (migration 046).
 *
 * Nasceu de um pedido do organizador (17/12/2026): desde que a inscrição exige
 * login, muitos idosos não conseguem se inscrever sozinhos. Quem tem conta
 * (a filha, o neto) cadastra a pessoa aqui e faz a inscrição por ela, indo
 * junto ou não.
 *
 * ## O que NÃO muda
 *
 * - **1 CPF por caminhada.** A inscrição de um dependente é uma linha comum de
 *   `registrations`, com o CPF DELE. O índice único (cpf, ano, caminhada) barra
 *   a segunda inscrição do mesmo CPF, venha ela de outra conta, de outro
 *   titular ou da própria pessoa.
 * - **Cada pessoa é uma vaga**, um número de inscrição, um QR de
 *   credenciamento e um PIX próprio. Cancelar, transferir e a conferência
 *   manual de pagamento continuam valendo por inscrição — isto é, por pessoa.
 *
 * ## Como a inscrição de um dependente se distingue
 *
 * `registered_by_user_id` = a conta que inscreveu; `dependent_id` = o cadastro
 * de onde vieram os dados; `user_id` = NULL. Tudo o que procura "a minha
 * inscrição" filtra por `user_id`, então nunca confunde a inscrição do titular
 * com a da mãe dele.
 */

/** Teto por conta. Uma família grande cabe; um "cadastro em massa" não. */
export const MAX_DEPENDENTS = 10;

const MAX_TEXT = 200;
const MAX_DETAILS = 500;

export interface DependentRow {
  id: string;
  owner_user_id: string;
  name: string;
  cpf_encrypted: string;
  date_of_birth: string;
  gender: string | null;
  phone: string | null;
  same_address_as_owner: number;
  cep: string | null;
  address: string | null;
  number: string | null;
  complement: string | null;
  city: string | null;
  state: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  has_allergy_medication: number;
  allergy_medication_details: string | null;
  has_dietary_restriction: number;
  dietary_restriction_details: string | null;
  consent_declared_at: number;
  created_at: number;
  updated_at: number;
}

export const DEPENDENT_COLUMNS = `
  id, owner_user_id, name, cpf_encrypted, date_of_birth, gender, phone,
  same_address_as_owner, cep, address, number, complement, city, state,
  emergency_contact_name, emergency_contact_phone,
  has_allergy_medication, allergy_medication_details,
  has_dietary_restriction, dietary_restriction_details,
  consent_declared_at, created_at, updated_at
`;

/** O que a tela manda ao criar ou editar um dependente (sem o CPF). */
export interface DependentInput {
  name: string;
  dateOfBirth: string;
  gender: string;
  phone: string;
  sameAddressAsOwner: boolean;
  cep: string;
  address: string;
  number: string;
  complement: string;
  city: string;
  state: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  hasAllergyMedication: boolean;
  allergyMedicationDetails: string;
  hasDietaryRestriction: boolean;
  dietaryRestrictionDetails: string;
}

export type DependentValidation =
  | { ok: true; value: DependentInput }
  | { ok: false; error: string };

/** "AAAA-MM-DD" de uma data que existe no calendário e não está no futuro. */
export function isValidBirthDate(value: string, now = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return false;
  }
  if (y < 1900) return false;
  return date.getTime() <= now.getTime();
}

/** Idade em anos completos na data `at`. */
export function ageOn(dateOfBirth: string, at = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return null;
  const [y, m, d] = dateOfBirth.split("-").map(Number);
  let age = at.getUTCFullYear() - y;
  const month = at.getUTCMonth() + 1;
  if (month < m || (month === m && at.getUTCDate() < d)) age -= 1;
  return age;
}

export function isMinor(dateOfBirth: string, at = new Date()): boolean {
  const age = ageOn(dateOfBirth, at);
  return age !== null && age < 18;
}

/**
 * Valida o cadastro do dependente. Mais exigente que o perfil do titular,
 * que aceita campo em branco para ser preenchido aos poucos: o dependente só
 * existe para ser inscrito, então nasce com o que a inscrição precisa.
 *
 * Telefone e contato de emergência são opcionais de propósito: muito idoso não
 * tem celular. Em branco, a inscrição usa os do titular, que é quem a
 * organização deve procurar.
 */
export function validateDependentInput(input: unknown): DependentValidation {
  if (typeof input !== "object" || input === null) return { ok: false, error: "invalid_dependent" };
  const raw = input as Record<string, unknown>;
  const text = (key: string, max = MAX_TEXT): string =>
    typeof raw[key] === "string" ? (raw[key] as string).trim().slice(0, max) : "";
  const flag = (key: string): boolean => raw[key] === true;

  const name = text("name").replace(/\s+/g, " ");
  if (name.length < 3 || !name.includes(" ")) return { ok: false, error: "invalid_dependent_name" };

  const dateOfBirth = text("dateOfBirth", 10);
  if (!isValidBirthDate(dateOfBirth)) return { ok: false, error: "invalid_date_of_birth" };

  const gender = text("gender", 20);
  if (gender && !["masculino", "feminino", "outro"].includes(gender)) {
    return { ok: false, error: "invalid_gender" };
  }

  const phone = normalizePhone(text("phone"));
  if (phone && !isValidPhone(phone)) return { ok: false, error: "invalid_phone" };

  const emergencyContactPhone = normalizePhone(text("emergencyContactPhone"));
  if (emergencyContactPhone && !isValidPhone(emergencyContactPhone)) {
    return { ok: false, error: "invalid_emergency_phone" };
  }
  // Mesma regra do perfil: contato de emergência com o número da própria
  // pessoa é um contato que não atende.
  if (phone && emergencyContactPhone && phone === emergencyContactPhone) {
    return { ok: false, error: "emergency_phone_is_own" };
  }
  const emergencyContactName = text("emergencyContactName");
  if (emergencyContactPhone && !emergencyContactName) {
    return { ok: false, error: "missing_emergency_name" };
  }

  const sameAddressAsOwner = raw.sameAddressAsOwner !== false;
  const cep = text("cep", 9).replace(/\D/g, "");
  const state = text("state", 2).toUpperCase();
  const address = text("address");
  const city = text("city");
  if (!sameAddressAsOwner) {
    if (cep.length !== 8) return { ok: false, error: "invalid_cep" };
    if (!/^[A-Z]{2}$/.test(state)) return { ok: false, error: "invalid_state" };
    if (!address || !city) return { ok: false, error: "missing_address" };
  }

  const hasAllergyMedication = flag("hasAllergyMedication");
  const hasDietaryRestriction = flag("hasDietaryRestriction");

  return {
    ok: true,
    value: {
      name,
      dateOfBirth,
      gender,
      phone,
      sameAddressAsOwner,
      // Endereço próprio só é guardado quando é DIFERENTE: com a caixinha
      // marcada, um endereço velho digitado antes não pode ficar escondido no
      // banco e reaparecer depois.
      cep: sameAddressAsOwner ? "" : cep,
      address: sameAddressAsOwner ? "" : address,
      number: sameAddressAsOwner ? "" : text("number", 20),
      complement: sameAddressAsOwner ? "" : text("complement", 100),
      city: sameAddressAsOwner ? "" : city,
      state: sameAddressAsOwner ? "" : state,
      emergencyContactName,
      emergencyContactPhone,
      hasAllergyMedication,
      allergyMedicationDetails: hasAllergyMedication ? text("allergyMedicationDetails", MAX_DETAILS) : "",
      hasDietaryRestriction,
      dietaryRestrictionDetails: hasDietaryRestriction
        ? text("dietaryRestrictionDetails", MAX_DETAILS)
        : "",
    },
  };
}

function nullify(value: string): string | null {
  return value === "" ? null : value;
}

/** Binds na ordem das colunas editáveis (name … dietary_restriction_details). */
export function dependentBindings(v: DependentInput): (string | number | null)[] {
  return [
    v.name,
    v.dateOfBirth,
    nullify(v.gender),
    nullify(v.phone),
    v.sameAddressAsOwner ? 1 : 0,
    nullify(v.cep),
    nullify(v.address),
    nullify(v.number),
    nullify(v.complement),
    nullify(v.city),
    nullify(v.state),
    nullify(v.emergencyContactName),
    nullify(v.emergencyContactPhone),
    v.hasAllergyMedication ? 1 : 0,
    nullify(v.allergyMedicationDetails),
    v.hasDietaryRestriction ? 1 : 0,
    nullify(v.dietaryRestrictionDetails),
  ];
}

export async function listDependents(DB: D1Database, ownerId: string): Promise<DependentRow[]> {
  const { results } = await DB.prepare(
    `SELECT ${DEPENDENT_COLUMNS} FROM dependents
      WHERE owner_user_id = ?1
      ORDER BY created_at ASC`
  )
    .bind(ownerId)
    .all<DependentRow>();
  return results ?? [];
}

export async function getDependent(
  DB: D1Database,
  ownerId: string,
  id: string
): Promise<DependentRow | null> {
  return (
    (await DB.prepare(
      `SELECT ${DEPENDENT_COLUMNS} FROM dependents WHERE id = ?1 AND owner_user_id = ?2`
    )
      .bind(id, ownerId)
      .first<DependentRow>()) ?? null
  );
}

/** A inscrição de um dependente nesta edição, feita por esta conta. */
export interface DependentRegistrationRow {
  id: string;
  dependent_id: string;
  status: string;
  payment_provider: string | null;
  payment_ref: string | null;
  sleep_at_monastery: number;
  registration_number: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  created_at: string;
  paid_at: string | null;
}

export const DEPENDENT_REGISTRATION_COLUMNS = `id, dependent_id, status, payment_provider,
  payment_ref, sleep_at_monastery, registration_number, name, phone, email, created_at, paid_at`;

/**
 * As inscrições que esta conta fez para dependentes nesta edição, a mais
 * recente de cada dependente. Cancelada entra: a tela mostra "cancelada" e
 * oferece inscrever de novo.
 */
export async function listDependentRegistrations(
  DB: D1Database,
  ownerId: string,
  edition: Edition
): Promise<Map<string, DependentRegistrationRow>> {
  const { results } = await DB.prepare(
    `SELECT ${DEPENDENT_REGISTRATION_COLUMNS} FROM registrations
      WHERE registered_by_user_id = ?1 AND event_year = ?2 AND walk = ?3
        AND dependent_id IS NOT NULL
      ORDER BY created_at ASC`
  )
    .bind(ownerId, edition.year, edition.walk)
    .all<DependentRegistrationRow>();
  const byDependent = new Map<string, DependentRegistrationRow>();
  for (const row of results ?? []) byDependent.set(row.dependent_id, row);
  return byDependent;
}

export async function getDependentRegistration(
  DB: D1Database,
  ownerId: string,
  dependentId: string,
  edition: Edition
): Promise<DependentRegistrationRow | null> {
  return (
    (await DB.prepare(
      `SELECT ${DEPENDENT_REGISTRATION_COLUMNS} FROM registrations
        WHERE registered_by_user_id = ?1 AND dependent_id = ?2
          AND event_year = ?3 AND walk = ?4
        ORDER BY created_at DESC LIMIT 1`
    )
      .bind(ownerId, dependentId, edition.year, edition.walk)
      .first<DependentRegistrationRow>()) ?? null
  );
}

/**
 * Os dados que vão para a linha de `registrations`, já resolvidos: o que o
 * dependente não tem (endereço "o mesmo que o meu", telefone, contato de
 * emergência) sai do cadastro do titular.
 */
export interface ResolvedPerson {
  name: string;
  phone: string;
  cep: string;
  address: string;
  number: string;
  complement: string | null;
  city: string;
  state: string;
  dateOfBirth: string;
  gender: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  hasAllergyMedication: number;
  allergyMedicationDetails: string | null;
  hasDietaryRestriction: number;
  dietaryRestrictionDetails: string | null;
}

export type ResolveResult = { ok: true; value: ResolvedPerson } | { ok: false; error: string };

export function resolvePerson(dep: DependentRow, owner: UserProfileRow): ResolveResult {
  const phone = dep.phone || owner.phone || "";
  if (!phone) return { ok: false, error: "phone_missing" };

  const fromOwner = dep.same_address_as_owner === 1;
  const cep = (fromOwner ? owner.cep : dep.cep) || "";
  const address = (fromOwner ? owner.address : dep.address) || "";
  const city = (fromOwner ? owner.city : dep.city) || "";
  const state = (fromOwner ? owner.state : dep.state) || "";
  if (!cep || !address || !city || !state) {
    return { ok: false, error: fromOwner ? "owner_address_missing" : "missing_address" };
  }

  // Sem contato de emergência próprio, o contato é o titular: é quem cadastrou
  // e quem a organização deve procurar se algo acontecer no caminho.
  const hasOwnEmergency = Boolean(dep.emergency_contact_phone);
  return {
    ok: true,
    value: {
      name: dep.name,
      phone,
      cep,
      address,
      number: (fromOwner ? owner.number : dep.number) || "",
      complement: (fromOwner ? owner.complement : dep.complement) || null,
      city,
      state,
      dateOfBirth: dep.date_of_birth,
      gender: dep.gender ? dep.gender.toUpperCase() : null,
      emergencyContactName: hasOwnEmergency ? dep.emergency_contact_name : owner.name,
      emergencyContactPhone: hasOwnEmergency ? dep.emergency_contact_phone : owner.phone,
      hasAllergyMedication: dep.has_allergy_medication,
      allergyMedicationDetails: dep.allergy_medication_details,
      hasDietaryRestriction: dep.has_dietary_restriction,
      dietaryRestrictionDetails: dep.dietary_restriction_details,
    },
  };
}

/** Os binds de `PERSON_SET_SQL`, na ordem ?3 … ?18. */
function personBindings(p: ResolvedPerson): (string | number | null)[] {
  return [
    p.name,
    p.phone.replace(/\D/g, ""),
    p.cep,
    p.address,
    p.number,
    p.complement,
    p.city,
    p.state,
    p.dateOfBirth,
    p.gender,
    p.emergencyContactName,
    p.emergencyContactPhone,
    p.hasAllergyMedication,
    p.allergyMedicationDetails,
    p.hasDietaryRestriction,
    p.dietaryRestrictionDetails,
  ];
}

const PERSON_SET_SQL = `name = ?3, phone = ?4, cep = ?5, address = ?6, number = ?7,
  complement = ?8, city = ?9, state = ?10, date_of_birth = ?11, gender = ?12,
  emergency_contact_name = ?13, emergency_contact_phone = ?14,
  has_allergy_medication = ?15, allergy_medication_details = ?16,
  has_dietary_restriction = ?17, dietary_restriction_details = ?18`;

/**
 * Editar o dependente atualiza também a inscrição ATIVA dele nesta edição:
 * a portaria e o relatório de alergias leem a inscrição, não o cadastro. Sem
 * isso, corrigir um telefone depois de inscrever não chegaria a lugar nenhum.
 */
export async function syncActiveRegistration(
  DB: D1Database,
  ownerId: string,
  dependentId: string,
  person: ResolvedPerson,
  edition: Edition
): Promise<void> {
  await DB.prepare(
    `UPDATE registrations SET ${PERSON_SET_SQL}
      WHERE registered_by_user_id = ?1 AND dependent_id = ?2
        AND event_year = ?19 AND walk = ?20 AND status IN ('PENDING','PAID')`
  )
    .bind(ownerId, dependentId, ...personBindings(person), edition.year, edition.walk)
    .run();
}

export interface ReserveInput {
  ownerId: string;
  ownerEmail: string;
  owner: UserProfileRow;
  dependent: DependentRow;
  edition: Edition;
  wantsSleep: boolean;
  maxNonStaff: number;
  maxSleep: number;
  nowIso: string;
}

export type ReserveResult =
  | { ok: true; registrationId: string; reactivated: boolean; person: ResolvedPerson }
  | { ok: false; error: string };

async function countTaken(DB: D1Database, edition: Edition, onlySleep: boolean): Promise<number> {
  const row = await DB.prepare(
    `SELECT COUNT(*) AS total FROM registrations
      WHERE event_year = ?1 AND walk = ?2 AND is_staff = 0 AND status IN ('PAID','PENDING')
        ${onlySleep ? "AND sleep_at_monastery = 1" : ""}`
  )
    .bind(edition.year, edition.walk)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

/**
 * Reserva a vaga de UM dependente: grava a inscrição PENDENTE (ou reativa a
 * cancelada do mesmo CPF). A cobrança é gerada depois, por quem chama.
 *
 * Mesmas regras da inscrição do titular (`api/me/registration.ts`): 1 CPF por
 * caminhada, teto de vagas e de pernoite. Diferença: sem código de convite —
 * passando do teto, a inscrição de dependente não sai (o convite é de uso
 * único e vale uma pessoa; a organização inscreve à mão se quiser furar).
 */
export async function reserveDependentRegistration(
  DB: D1Database,
  input: ReserveInput
): Promise<ReserveResult> {
  const { dependent, owner, edition } = input;

  // O titular se inscreve pelo cartão dele: o mesmo CPF como "dependente"
  // criaria uma inscrição que nenhuma das duas telas mostraria direito.
  if (owner.cpf_encrypted && owner.cpf_encrypted === dependent.cpf_encrypted) {
    return { ok: false, error: "dependent_is_owner" };
  }

  const resolved = resolvePerson(dependent, owner);
  if (!resolved.ok) return resolved;
  const person = resolved.value;

  const sameCpf = await DB.prepare(
    `SELECT id, status, registered_by_user_id, late_payment_at, late_payment_resolved_at
       FROM registrations
      WHERE cpf_encrypted = ?1 AND event_year = ?2 AND walk = ?3`
  )
    .bind(dependent.cpf_encrypted, edition.year, edition.walk)
    .first<{
      id: string;
      status: string;
      registered_by_user_id: string | null;
      late_payment_at: string | null;
      late_payment_resolved_at: string | null;
    }>();

  if (sameCpf && sameCpf.status !== "CANCELED") {
    // "Já inscrito por você" e "já inscrito por outra pessoa" pedem ações
    // diferentes; o segundo não diz QUEM, só que a vaga desse CPF já existe.
    return {
      ok: false,
      error:
        sameCpf.registered_by_user_id === input.ownerId ? "already_registered" : "cpf_already_registered",
    };
  }

  // Cancelada que recebeu um PIX depois do cancelamento e ainda está na
  // conferência manual (migration 043): reativar agora faria a pessoa pagar
  // de novo por uma vaga que a organização pode estar prestes a devolver.
  if (sameCpf && sameCpf.late_payment_at && !sameCpf.late_payment_resolved_at) {
    return { ok: false, error: "late_payment_in_review" };
  }

  if (input.wantsSleep) {
    if (input.maxSleep <= 0) return { ok: false, error: "monastery_not_offered" };
    if ((await countTaken(DB, edition, true)) >= input.maxSleep) {
      return { ok: false, error: "monastery_full" };
    }
  }
  if ((await countTaken(DB, edition, false)) >= input.maxNonStaff) {
    return { ok: false, error: "sold_out" };
  }

  const sleep = input.wantsSleep ? 1 : 0;

  if (sameCpf) {
    /**
     * Voltar de um cancelamento reaproveita a MESMA linha: o índice único de
     * (CPF, ano, caminhada) não distingue status. A linha passa a ser do
     * dependente desta conta — `user_id` vai a NULL mesmo que ela tenha sido
     * feita pela própria pessoa (o caso típico: a avó criou conta, não
     * conseguiu pagar, o PIX venceu, e o neto refaz por ela).
     *
     * A referência de pagamento antiga é apagada: o PIX velho não pode
     * confirmar a inscrição nova. O token do QR também: quem tinha a linha
     * antes pode ter um print do código.
     *
     * `created_at` volta a "agora": se a cobrança falhar logo em seguida, a
     * data antiga faria `expirePending` cancelar a vaga recém-reservada na
     * próxima varredura. `is_staff`, os carimbos de aviso, a referência de
     * troca para pernoite e a baixa do credenciamento são da pessoa anterior
     * e também recomeçam (uma baixa velha faria a portaria recusar a pessoa
     * como "já credenciada" e travaria a transferência).
     */
    const result = await DB.prepare(
      `UPDATE registrations SET ${PERSON_SET_SQL},
         status = 'PENDING', user_id = NULL, registered_by_user_id = ?1,
         dependent_id = ?19, email = ?20, sleep_at_monastery = ?21,
         companion_name = NULL, terms_accepted_at = ?22, paid_at = NULL,
         payment_provider = '', payment_ref = '', checkin_token = NULL,
         created_at = datetime('now'),
         -- Número "S-" é da equipe: quem deixa de ser staff ganha outro ao pagar.
         registration_number = CASE WHEN registration_number LIKE 'S-%' THEN NULL ELSE registration_number END,
         is_staff = 0,
         group_invited_at = NULL, monastery_info_sent_at = NULL,
         monastery_upgrade_ref = NULL,
         checked_in_at = NULL, checked_in_by = NULL
       WHERE id = ?2 AND status = 'CANCELED'`
    )
      .bind(
        input.ownerId,
        sameCpf.id,
        ...personBindings(person),
        dependent.id,
        input.ownerEmail.toLowerCase(),
        sleep,
        input.nowIso
      )
      .run();
    if (!result.meta?.changes) return { ok: false, error: "cpf_already_registered" };
    // Uma transferência que ficou aberta quando a linha foi cancelada (pela
    // lotação ou pelo vencimento do PIX) não pode passar a valer para a vaga
    // nova: quem tem o código assumiria a inscrição que esta conta vai pagar.
    await DB.prepare(
      `UPDATE registration_transfers SET status = 'CANCELADA', transfer_code = NULL
        WHERE registration_id = ?1 AND status IN ('PENDENTE','LIBERADA')`
    )
      .bind(sameCpf.id)
      .run();
    return { ok: true, registrationId: sameCpf.id, reactivated: true, person };
  }

  const id = crypto.randomUUID();
  try {
    await DB.prepare(
      `INSERT INTO registrations (
         id, email, name, status, payment_provider, payment_ref, sleep_at_monastery,
         companion_name, phone, cep, address, number, complement, city, state,
         cpf_encrypted, date_of_birth, terms_accepted_at, emergency_contact_name,
         emergency_contact_phone, has_allergy_medication, allergy_medication_details,
         has_dietary_restriction, dietary_restriction_details, gender, event_year, walk,
         registered_by_user_id, dependent_id, created_at)
       VALUES (?1, ?2, ?3, 'PENDING', '', '', ?4, NULL, ?5, ?6, ?7, ?8, ?9, ?10, ?11,
         ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, datetime('now'))`
    )
      .bind(
        id,
        // O e-mail da inscrição é o do titular: é ele quem recebe avisos e
        // comprovante — o dependente pode nem ter e-mail.
        input.ownerEmail.toLowerCase(),
        person.name,
        sleep,
        person.phone.replace(/\D/g, ""),
        person.cep,
        person.address,
        person.number,
        person.complement,
        person.city,
        person.state,
        dependent.cpf_encrypted,
        person.dateOfBirth,
        input.nowIso,
        person.emergencyContactName,
        person.emergencyContactPhone,
        person.hasAllergyMedication,
        person.allergyMedicationDetails,
        person.hasDietaryRestriction,
        person.dietaryRestrictionDetails,
        person.gender,
        edition.year,
        edition.walk,
        input.ownerId,
        dependent.id
      )
      .run();
  } catch (error) {
    // Duas requisições ao mesmo tempo (ou a própria pessoa se inscrevendo no
    // mesmo segundo): só o índice único separa.
    if (String(error).includes("UNIQUE")) {
      // Clique duplo no "Inscrever": a outra requisição é desta mesma conta.
      const winner = await DB.prepare(
        `SELECT registered_by_user_id FROM registrations
          WHERE cpf_encrypted = ?1 AND event_year = ?2 AND walk = ?3`
      )
        .bind(dependent.cpf_encrypted, edition.year, edition.walk)
        .first<{ registered_by_user_id: string | null }>();
      return {
        ok: false,
        error: winner?.registered_by_user_id === input.ownerId ? "already_registered" : "cpf_already_registered",
      };
    }
    throw error;
  }
  return { ok: true, registrationId: id, reactivated: false, person };
}

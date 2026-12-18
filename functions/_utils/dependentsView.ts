/// <reference types="@cloudflare/workers-types" />
import type { UserAuthEnv } from "./userAuth";
import type { EventWalkEnv } from "./eventYear";
import type { RegistrationWindowEnv } from "./registrationWindow";
import type { CapacityEnv } from "./capacity";
import { CheckoutEnv } from "./checkout";
import { chargeToReuse, chargeView } from "./myRegistration";
import { ensureCheckinToken } from "./checkin";
import { canonicalizeCpf } from "./cpfValidation";
import { decryptCpf } from "./cpfCrypto";
import { USER_PROFILE_COLUMNS, UserProfileRow } from "./userProfile";
import { DependentRegistrationRow, DependentRow, ageOn, isMinor } from "./dependents";

/** O que as rotas de `/api/me/dependentes` devolvem para a tela. */

export interface CpfEnv {
  CPF_ENCRYPTION_KEY?: string;
  CPF_ENCRYPTION_IV?: string;
}

export type DependentsEnv = UserAuthEnv &
  EventWalkEnv &
  RegistrationWindowEnv &
  CapacityEnv &
  CheckoutEnv &
  CpfEnv;

function maskCpf(digits: string): string {
  if (digits.length !== 11) return "";
  return `${digits.slice(0, 3)}.***.***-${digits.slice(9)}`;
}

async function maskStoredCpf(env: CpfEnv, encrypted: string): Promise<string | null> {
  const key = env.CPF_ENCRYPTION_KEY;
  const iv = env.CPF_ENCRYPTION_IV;
  if (!key || !iv) return null;
  try {
    return maskCpf(canonicalizeCpf(await decryptCpf(encrypted, key, iv)));
  } catch (error) {
    console.error("dependentes: falha ao descriptografar CPF:", error);
    return null;
  }
}

async function registrationView(env: DependentsEnv, row: DependentRegistrationRow | undefined) {
  if (!row) return null;
  const [charge, checkinToken, transfer] = await Promise.all([
    // PIX de teste (048): um PIX gerado com outro valor do que vale hoje para
    // esta conta não volta para a tela (a pessoa gera outro).
    row.status === "PENDING"
      ? chargeToReuse(env, row, row.email ?? "", false)
      : Promise.resolve(null),
    // Mesma regra do titular: QR só para inscrição PAGA.
    row.status === "PAID" ? ensureCheckinToken(env.DB, row.id) : Promise.resolve(null),
    row.status === "CANCELED"
      ? Promise.resolve(null)
      : env.DB.prepare(
          `SELECT to_name, status, is_donation, transfer_code FROM registration_transfers
            WHERE registration_id = ?1 AND status IN ('PENDENTE','LIBERADA')
            ORDER BY created_at DESC LIMIT 1`
        )
          .bind(row.id)
          .first<{ to_name: string; status: string; is_donation: number; transfer_code: string | null }>(),
  ]);
  return {
    id: row.id,
    status: row.status,
    registrationNumber: row.status === "PAID" ? row.registration_number : null,
    sleepAtMonastery: row.sleep_at_monastery === 1,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    payment: chargeView(charge),
    checkinToken,
    transfer: transfer
      ? {
          toName: transfer.to_name,
          status: transfer.status,
          isDonation: transfer.is_donation === 1,
          code: transfer.transfer_code,
        }
      : null,
  };
}

export async function dependentView(
  env: DependentsEnv,
  dep: DependentRow,
  registration: DependentRegistrationRow | undefined
) {
  return {
    id: dep.id,
    name: dep.name,
    cpfMasked: await maskStoredCpf(env, dep.cpf_encrypted),
    dateOfBirth: dep.date_of_birth,
    age: ageOn(dep.date_of_birth),
    isMinor: isMinor(dep.date_of_birth),
    gender: dep.gender ?? "",
    phone: dep.phone ?? "",
    sameAddressAsOwner: dep.same_address_as_owner === 1,
    cep: dep.cep ?? "",
    address: dep.address ?? "",
    number: dep.number ?? "",
    complement: dep.complement ?? "",
    city: dep.city ?? "",
    state: dep.state ?? "",
    emergencyContactName: dep.emergency_contact_name ?? "",
    emergencyContactPhone: dep.emergency_contact_phone ?? "",
    hasAllergyMedication: dep.has_allergy_medication === 1,
    allergyMedicationDetails: dep.allergy_medication_details ?? "",
    hasDietaryRestriction: dep.has_dietary_restriction === 1,
    dietaryRestrictionDetails: dep.dietary_restriction_details ?? "",
    registration: await registrationView(env, registration),
  };
}

export async function loadOwnerProfile(env: DependentsEnv, userId: string) {
  return (
    (await env.DB.prepare(`SELECT ${USER_PROFILE_COLUMNS} FROM users WHERE id = ?1`)
      .bind(userId)
      .first<UserProfileRow>()) ?? null
  );
}

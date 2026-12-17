/// <reference types="@cloudflare/workers-types" />
import { json, serverError } from "../_utils/responses";
import { EventWalkEnv, getCurrentEdition } from "../_utils/eventYear";
import { getCapacityLimits, CapacityEnv } from "../_utils/capacity";
import {
  countActive,
  countPaidNonStaff,
  countPaidSleepNonStaff,
  countActiveStaff,
  expirePending,
} from "../_utils/registrations";
import { getPaymentDeadlineHours } from "../_utils/registrationSettings";

interface Env extends CapacityEnv, EventWalkEnv {
  DB: D1Database;
}

async function handleAvailability(env: Env): Promise<Response> {
  try {
    const {
      maxRegistrations,
      maxRegistrationsSleep,
      maxRegistrationsStaff,
      maxRegistrationsNonStaff,
    } = getCapacityLimits(env);
    await expirePending(env.DB, getPaymentDeadlineHours(env));
    const total = await countActive(env.DB, getCurrentEdition(env));
    // monasteryFull reflete só os peregrinos (não-staff) JÁ PAGOS; o staff dorme
    // à parte e as pendentes não reservam vaga no mosteiro.
    const sleepers = await countPaidSleepNonStaff(env.DB, getCurrentEdition(env));
    const staff = await countActiveStaff(env.DB, getCurrentEdition(env));
    // Lotação geral conta só PAGAS — pendentes não reservam vaga (igual ao mosteiro
    // e ao enforceCapacity). `total` segue informando o ativo (PENDING+PAID).
    const nonStaff = await countPaidNonStaff(env.DB, getCurrentEdition(env));
    // Endpoint público (peregrino): vagas de não-staff esgotadas trancam a inscrição.
    const nonStaffFull = nonStaff >= maxRegistrationsNonStaff;
    const monasteryFull = sleepers >= maxRegistrationsSleep;
    return json(200, {
      // Peregrino não consegue se inscrever de jeito nenhum.
      totalFull: nonStaffFull,
      monasteryFull,
      total,
      sleepers,
      staff,
      nonStaff,
      totalLimit: maxRegistrations,
      monasteryLimit: maxRegistrationsSleep,
      staffLimit: maxRegistrationsStaff,
      nonStaffLimit: maxRegistrationsNonStaff,
    });
  } catch (error) {
    console.error("Error in handleAvailability:", error);
    return serverError("availability_error");
  }
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  return handleAvailability(context.env);
};

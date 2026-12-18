/// <reference types="@cloudflare/workers-types" />
import { badRequest, conflict, json, serverError } from "../../../_utils/responses";
import { authorizeUserRequest } from "../../../_utils/userAuth";
import { getCurrentEdition, walkLabel } from "../../../_utils/eventYear";
import { getRegistrationWindow } from "../../../_utils/registrationWindow";
import { displayedPrice, isTestPayer, windowForTester } from "../../../_utils/testPayment";
import { blockWhenEnrollmentClosed } from "../../../_utils/enrollmentGate";
import { getCapacityLimits } from "../../../_utils/capacity";
import { registrationPriceCents } from "../../../_utils/checkout";
import { canonicalizeCpf, isValidCpf } from "../../../_utils/cpfValidation";
import { encryptCpf } from "../../../_utils/cpfCrypto";
import {
  MAX_DEPENDENTS,
  dependentBindings,
  getDependent,
  listDependentRegistrations,
  listDependents,
  validateDependentInput,
} from "../../../_utils/dependents";
import { DependentsEnv, dependentView, loadOwnerProfile } from "../../../_utils/dependentsView";

/**
 * Dependentes da conta logada (migration 046).
 *
 * GET  /api/me/dependentes — a lista, cada um com a inscrição da caminhada em
 *      andamento (status, PIX em aberto, número e QR quando paga).
 * POST /api/me/dependentes — cadastra um.
 *
 * Ver `_utils/dependents.ts` para as regras.
 */

export const onRequestGet: PagesFunction<DependentsEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  try {
    const env = context.env;
    const edition = getCurrentEdition(env);
    // Testador do PIX de R$ 1,00 (migration 048): aberta fora das datas e valor de teste.
    const tester = await isTestPayer(env.DB, auth.email);
    const rawWindow = getRegistrationWindow(env);
    const window = tester ? windowForTester(rawWindow) : rawWindow;
    const limits = getCapacityLimits(env);

    // Mesma regra do cartão da inscrição do titular: com a chave de inscrições
    // fechada, a tela mostra "encerradas" em vez de um formulário que falharia
    // no envio.
    const closedByFlag = (await blockWhenEnrollmentClosed(env.DB, auth.email)) !== null;
    const [dependents, registrations, owner, taken] = await Promise.all([
      listDependents(env.DB, auth.sub),
      listDependentRegistrations(env.DB, auth.sub, edition),
      loadOwnerProfile(env, auth.sub),
      env.DB.prepare(
        `SELECT COUNT(*) AS total FROM registrations
          WHERE event_year = ?1 AND walk = ?2 AND is_staff = 0 AND status IN ('PAID','PENDING')`
      )
        .bind(edition.year, edition.walk)
        .first<{ total: number }>(),
    ]);

    return json(200, {
      eventYear: edition.year,
      walk: edition.walk,
      walkLabel: walkLabel(edition.walk),
      opensAt: window.opensAt,
      closesAt: closedByFlag ? null : window.closesAt,
      isOpen: closedByFlag ? false : window.isOpen,
      isClosed: closedByFlag ? true : window.isClosed,
      spotsLeft: Math.max(0, limits.maxRegistrationsNonStaff - (taken?.total ?? 0)),
      monasteryOffered: limits.maxRegistrationsSleep > 0,
      priceCents: displayedPrice(registrationPriceCents(env, false), tester),
      monasteryPriceCents: displayedPrice(registrationPriceCents(env, true), tester),
      testPayment: tester,
      maxDependents: MAX_DEPENDENTS,
      // O que sai do cadastro do titular quando o dependente não tem: a tela
      // avisa antes, em vez de a inscrição falhar lá no fim.
      owner: {
        hasAddress: Boolean(owner?.cep && owner.address && owner.city && owner.state),
        hasPhone: Boolean(owner?.phone),
        name: owner?.name ?? "",
      },
      dependents: await Promise.all(
        dependents.map(dep => dependentView(env, dep, registrations.get(dep.id)))
      ),
    });
  } catch (error) {
    console.error("GET /api/me/dependentes falhou:", error);
    return serverError();
  }
};

export const onRequestPost: PagesFunction<DependentsEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { dependent?: unknown; cpf?: unknown; confirmsAuthorization?: unknown } = {};
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  // A declaração é do titular, e sem ela não há cadastro: são dados pessoais
  // de outra pessoa (LGPD). A data fica guardada junto do dependente.
  if (body.confirmsAuthorization !== true) return badRequest("authorization_not_confirmed");

  const validation = validateDependentInput(body.dependent);
  if (!validation.ok) return badRequest(validation.error);

  const rawCpf = typeof body.cpf === "string" ? canonicalizeCpf(body.cpf) : "";
  if (!isValidCpf(rawCpf)) return badRequest("invalid_cpf");

  const env = context.env;
  const key = env.CPF_ENCRYPTION_KEY;
  const iv = env.CPF_ENCRYPTION_IV;
  if (!key || !iv) {
    console.error("POST /api/me/dependentes: CPF_ENCRYPTION_KEY/IV ausentes.");
    return serverError("cpf_encryption_not_configured");
  }

  try {
    const cpfEncrypted = await encryptCpf(rawCpf, key, iv);
    const owner = await loadOwnerProfile(env, auth.sub);
    if (!owner) return serverError("user_not_found");
    if (owner.cpf_encrypted && owner.cpf_encrypted === cpfEncrypted) {
      return conflict("dependent_is_owner");
    }

    const count = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM dependents WHERE owner_user_id = ?1"
    )
      .bind(auth.sub)
      .first<{ total: number }>();
    if ((count?.total ?? 0) >= MAX_DEPENDENTS) return conflict("too_many_dependents");

    const id = crypto.randomUUID();
    const now = Date.now();
    try {
      await env.DB.prepare(
        `INSERT INTO dependents (
           name, date_of_birth, gender, phone, same_address_as_owner, cep, address,
           number, complement, city, state, emergency_contact_name,
           emergency_contact_phone, has_allergy_medication, allergy_medication_details,
           has_dietary_restriction, dietary_restriction_details,
           id, owner_user_id, cpf_encrypted, consent_declared_at, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17,
                 ?18, ?19, ?20, ?21, ?21, ?21)`
      )
        .bind(...dependentBindings(validation.value), id, auth.sub, cpfEncrypted, now)
        .run();
    } catch (error) {
      if (String(error).includes("UNIQUE")) return conflict("dependent_already_exists");
      throw error;
    }

    const saved = await getDependent(env.DB, auth.sub, id);
    if (!saved) return serverError();
    return json(201, { dependent: await dependentView(env, saved, undefined) });
  } catch (error) {
    console.error("POST /api/me/dependentes falhou:", error);
    return serverError();
  }
};

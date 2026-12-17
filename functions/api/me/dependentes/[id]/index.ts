/// <reference types="@cloudflare/workers-types" />
import { badRequest, conflict, json, notFound, serverError } from "../../../../_utils/responses";
import { authorizeUserRequest } from "../../../../_utils/userAuth";
import { getCurrentEdition } from "../../../../_utils/eventYear";
import {
  dependentBindings,
  getDependent,
  getDependentRegistration,
  resolvePerson,
  syncActiveRegistration,
  validateDependentInput,
} from "../../../../_utils/dependents";
import { DependentsEnv, dependentView, loadOwnerProfile } from "../../../../_utils/dependentsView";

/**
 * PUT    /api/me/dependentes/:id — edita o cadastro (o CPF não muda: para
 *        trocar, remove e cadastra de novo, como no perfil do titular).
 * DELETE /api/me/dependentes/:id — remove o cadastro. Os dados pessoais saem
 *        do banco de verdade (LGPD); inscrições antigas guardam a cópia delas,
 *        que é o registro do evento.
 */

function idParam(params: Record<string, unknown>): string {
  const raw = params.id;
  return typeof raw === "string" ? raw : "";
}

export const onRequestPut: PagesFunction<DependentsEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { dependent?: unknown } = {};
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  const validation = validateDependentInput(body.dependent);
  if (!validation.ok) return badRequest(validation.error);

  try {
    const env = context.env;
    const id = idParam(context.params);
    const current = await getDependent(env.DB, auth.sub, id);
    if (!current) return notFound("dependent_not_found");

    const now = Date.now();
    await env.DB.prepare(
      `UPDATE dependents SET
         name = ?1, date_of_birth = ?2, gender = ?3, phone = ?4,
         same_address_as_owner = ?5, cep = ?6, address = ?7, number = ?8,
         complement = ?9, city = ?10, state = ?11, emergency_contact_name = ?12,
         emergency_contact_phone = ?13, has_allergy_medication = ?14,
         allergy_medication_details = ?15, has_dietary_restriction = ?16,
         dietary_restriction_details = ?17, updated_at = ?18
       WHERE id = ?19 AND owner_user_id = ?20`
    )
      .bind(...dependentBindings(validation.value), now, id, auth.sub)
      .run();

    const saved = await getDependent(env.DB, auth.sub, id);
    if (!saved) return notFound("dependent_not_found");

    // A inscrição ativa leva a correção junto (portaria e relatórios leem a
    // inscrição). Sem endereço/telefone resolvível, fica como estava.
    const owner = await loadOwnerProfile(env, auth.sub);
    const edition = getCurrentEdition(env);
    if (owner) {
      const resolved = resolvePerson(saved, owner);
      if (resolved.ok) {
        await syncActiveRegistration(env.DB, auth.sub, id, resolved.value, edition);
      }
    }

    const registration = await getDependentRegistration(env.DB, auth.sub, id, edition);
    return json(200, { dependent: await dependentView(env, saved, registration ?? undefined) });
  } catch (error) {
    console.error("PUT /api/me/dependentes/:id falhou:", error);
    return serverError();
  }
};

export const onRequestDelete: PagesFunction<DependentsEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  try {
    const env = context.env;
    const id = idParam(context.params);
    const current = await getDependent(env.DB, auth.sub, id);
    if (!current) return notFound("dependent_not_found");

    // Com inscrição ativa (de qualquer caminhada), remover o cadastro deixaria
    // uma vaga sem dono visível na conta. Primeiro cancela, depois remove.
    const active = await env.DB.prepare(
      `SELECT id FROM registrations
        WHERE registered_by_user_id = ?1 AND dependent_id = ?2 AND status IN ('PENDING','PAID')
        LIMIT 1`
    )
      .bind(auth.sub, id)
      .first<{ id: string }>();
    if (active) return conflict("dependent_has_registration");

    await env.DB.prepare("DELETE FROM dependents WHERE id = ?1 AND owner_user_id = ?2")
      .bind(id, auth.sub)
      .run();
    return json(200, { removed: true });
  } catch (error) {
    console.error("DELETE /api/me/dependentes/:id falhou:", error);
    return serverError();
  }
};

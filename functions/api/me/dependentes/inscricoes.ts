/// <reference types="@cloudflare/workers-types" />
import { badRequest, conflict, json, serverError } from "../../../_utils/responses";
import { authorizeUserRequest } from "../../../_utils/userAuth";
import { getCurrentEdition } from "../../../_utils/eventYear";
import { getRegistrationWindow } from "../../../_utils/registrationWindow";
import { isTestPayer, windowForTester } from "../../../_utils/testPayment";
import { blockWhenEnrollmentClosed } from "../../../_utils/enrollmentGate";
import { getCapacityLimits } from "../../../_utils/capacity";
import { chargeRegistration, chargeView } from "../../../_utils/myRegistration";
import { getDependent, reserveDependentRegistration } from "../../../_utils/dependents";
import { DependentsEnv, loadOwnerProfile } from "../../../_utils/dependentsView";

/**
 * POST /api/me/dependentes/inscricoes — inscreve os dependentes escolhidos.
 *
 * Corpo: `{ people: [{ dependentId, sleepAtMonastery }], acceptsTerms: true,
 * confirmsAuthorization: true }`.
 *
 * Cada pessoa vira uma inscrição PENDENTE com o seu próprio PIX, como a do
 * titular. Um PIX por pessoa (e não um só para o grupo) é de propósito: o
 * webhook, a lotação, o cancelamento, a transferência e o estorno trabalham
 * com "uma cobrança = uma inscrição". Juntar o grupo num PIX só obrigaria a
 * mexer em todos eles a poucas semanas da abertura — e cancelar uma pessoa do
 * grupo pediria estorno parcial.
 *
 * Processa uma pessoa de cada vez e devolve o resultado de cada uma: se a
 * terceira esbarrar no CPF já inscrito, as duas primeiras continuam inscritas
 * e a tela diz exatamente quem ficou de fora e por quê.
 */

interface PersonRequest {
  dependentId: string;
  sleepAtMonastery: boolean;
}

function parsePeople(raw: unknown): PersonRequest[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) return null;
  const seen = new Set<string>();
  const people: PersonRequest[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) return null;
    const id = (item as Record<string, unknown>).dependentId;
    if (typeof id !== "string" || !id || seen.has(id)) return null;
    seen.add(id);
    people.push({ dependentId: id, sleepAtMonastery: (item as Record<string, unknown>).sleepAtMonastery === true });
  }
  return people;
}

export const onRequestPost: PagesFunction<DependentsEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { people?: unknown; acceptsTerms?: unknown; confirmsAuthorization?: unknown } = {};
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  const env = context.env;
  // Testador do PIX de R$ 1,00 (migration 048) se inscreve fora das datas.
  const rawWindow = getRegistrationWindow(env);
  const window = (await isTestPayer(env.DB, auth.email)) ? windowForTester(rawWindow) : rawWindow;
  if (window.isClosed) return conflict("registration_closed");
  if (!window.isOpen) return conflict("registration_not_open");
  // A chave de inscrições (/admin/sistema) vale para quem inscreve outras
  // pessoas do mesmo jeito que para a inscrição do titular — inclusive a lista
  // de exceção, que olha o e-mail da conta. 409, e não 403: a tela trata 403
  // como sessão vencida.
  if (await blockWhenEnrollmentClosed(env.DB, auth.email)) return conflict("enrollment_closed");

  // O titular aceita os termos EM NOME de cada pessoa e declara de novo que tem
  // a autorização dela para esta inscrição (o cadastro pode ser antigo).
  if (body.acceptsTerms !== true) return badRequest("terms_not_accepted");
  if (body.confirmsAuthorization !== true) return badRequest("authorization_not_confirmed");

  const people = parsePeople(body.people);
  if (!people) return badRequest("invalid_people");

  try {
    const edition = getCurrentEdition(env);
    const limits = getCapacityLimits(env);
    const owner = await loadOwnerProfile(env, auth.sub);
    if (!owner) return serverError("user_not_found");

    const results = [];
    for (const person of people) {
      const dependent = await getDependent(env.DB, auth.sub, person.dependentId);
      if (!dependent) {
        results.push({ dependentId: person.dependentId, name: null, ok: false, error: "dependent_not_found" });
        continue;
      }

      const reserved = await reserveDependentRegistration(env.DB, {
        ownerId: auth.sub,
        ownerEmail: auth.email,
        owner,
        dependent,
        edition,
        wantsSleep: person.sleepAtMonastery,
        maxNonStaff: limits.maxRegistrationsNonStaff,
        maxSleep: limits.maxRegistrationsSleep,
        nowIso: new Date().toISOString(),
      });

      if (!reserved.ok) {
        results.push({ dependentId: dependent.id, name: dependent.name, ok: false, error: reserved.error });
        continue;
      }

      // Falhar a cobrança não desfaz a vaga: a tela oferece "gerar pagamento"
      // daquela pessoa, como na inscrição do titular.
      const charged = await chargeRegistration(env, {
        registrationId: reserved.registrationId,
        name: dependent.name,
        email: auth.email,
        sleepAtMonastery: person.sleepAtMonastery,
        edition,
      });

      results.push({
        dependentId: dependent.id,
        name: dependent.name,
        ok: true,
        registrationId: reserved.registrationId,
        reactivated: reserved.reactivated,
        payment: chargeView(charged.charge),
        paymentError: charged.paymentError,
      });
    }

    return json(200, { results });
  } catch (error) {
    console.error("POST /api/me/dependentes/inscricoes falhou:", error);
    return serverError();
  }
};

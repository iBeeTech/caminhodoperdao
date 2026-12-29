/// <reference types="@cloudflare/workers-types" />
import { TERMS_VERSION } from "../../../src/data/termos";
import { badRequest, conflict, json, serverError } from "../../_utils/responses";
import { hasAcceptedTerms, recordTermsAcceptance } from "../../_utils/termsAcceptance";
import { UserAuthEnv, authorizeUserRequest } from "../../_utils/userAuth";

/** A pessoa logada já aceitou os termos em vigor? */
export const onRequestGet: PagesFunction<UserAuthEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;
  try {
    return json(200, {
      version: TERMS_VERSION,
      accepted: await hasAcceptedTerms(context.env.DB, auth.sub),
    });
  } catch (error) {
    console.error("GET /api/me/termos falhou:", error);
    return serverError();
  }
};

/**
 * Registra o aceite. A tela manda a versão que mostrou: se o texto mudou nesse
 * meio-tempo, não vale aceitar um texto que a pessoa não viu.
 */
export const onRequestPost: PagesFunction<UserAuthEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { version?: unknown } | null = null;
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }
  if (body?.version !== TERMS_VERSION) return conflict("terms_outdated");

  try {
    await recordTermsAcceptance(context.env.DB, auth.sub);
    return json(200, { version: TERMS_VERSION, accepted: true });
  } catch (error) {
    console.error("POST /api/me/termos falhou:", error);
    return serverError();
  }
};

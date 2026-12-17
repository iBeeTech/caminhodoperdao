/// <reference types="@cloudflare/workers-types" />
import { applyRegistrationSettings } from "../_utils/registrationSettings";

/**
 * Antes de qualquer rota da API: a configuração das inscrições do
 * `/admin/caminhadas` (migration 045) passa por cima das envs. Ver
 * `_utils/registrationSettings.ts` — sem nada no banco, nada muda.
 */
export const onRequest: PagesFunction<{ DB: D1Database }> = async context => {
  await applyRegistrationSettings(context.env);
  return context.next();
};

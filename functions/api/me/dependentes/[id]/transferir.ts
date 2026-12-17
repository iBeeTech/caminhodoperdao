/// <reference types="@cloudflare/workers-types" />
import { badRequest, conflict, json, notFound, serverError } from "../../../../_utils/responses";
import { authorizeUserRequest } from "../../../../_utils/userAuth";
import { getCurrentEdition } from "../../../../_utils/eventYear";
import { generateTransferCode } from "../../../../_utils/transferCode";
import { blockedRegistration, isPastWalkDay } from "../../../../_utils/transferRules";
import { getDependentRegistration } from "../../../../_utils/dependents";
import { DependentsEnv } from "../../../../_utils/dependentsView";

/**
 * POST /api/me/dependentes/:id/transferir — passa a vaga de um dependente para
 * outra pessoa, com os mesmos três passos da transferência do titular
 * (`api/me/registration/transfer.ts`): `create` (indica o nome), `release`
 * (libera e gera o código) e `cancel`. Quem recebe usa o código na conta dela,
 * pelo fluxo de sempre (`accept`), e a vaga deixa de ser do dependente.
 *
 * A vaga NÃO é cancelada no meio do caminho: mesma linha, mesmo pagamento.
 */
export const onRequestPost: PagesFunction<DependentsEnv> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: { action?: unknown; toName?: unknown; isDonation?: unknown } = {};
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  try {
    const env = context.env;
    const edition = getCurrentEdition(env);
    const dependentId = typeof context.params.id === "string" ? context.params.id : "";
    const registration = await getDependentRegistration(env.DB, auth.sub, dependentId, edition);
    if (!registration || !["PENDING", "PAID"].includes(registration.status)) {
      return notFound("no_active_registration");
    }

    const loadOpen = () =>
      env.DB.prepare(
        `SELECT id, status, transfer_code FROM registration_transfers
          WHERE registration_id = ?1 AND status IN ('PENDENTE','LIBERADA')
          ORDER BY created_at DESC LIMIT 1`
      )
        .bind(registration.id)
        .first<{ id: string; status: string; transfer_code: string | null }>();

    const action = typeof body.action === "string" ? body.action : "";

    // Mesmos prazos e travas da transferência do titular: vale até o dia da
    // caminhada, e quem já passou pelo credenciamento não passa a vaga adiante.
    if (action === "create" || action === "release") {
      if (isPastWalkDay(edition.year, edition.walk, edition, Date.now())) {
        return conflict("transfer_closed");
      }
      const blocked = await blockedRegistration(env.DB, registration.id);
      if (blocked) return conflict(blocked);
    }

    if (action === "create") {
      const toName = typeof body.toName === "string" ? body.toName.trim().slice(0, 120) : "";
      if (toName.length < 3) return badRequest("invalid_to_name");
      if (await loadOpen()) return conflict("transfer_already_open");

      const isDonation = body.isDonation === true;
      const now = Date.now();
      try {
        await env.DB.prepare(
          `INSERT INTO registration_transfers
             (id, registration_id, event_year, walk, from_user_id, from_name, to_name,
              transfer_code, is_donation, status, created_at, released_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`
        )
          .bind(
            crypto.randomUUID(),
            registration.id,
            edition.year,
            edition.walk,
            auth.sub,
            // Quem recebe lê "vaga de {nome}": o nome é o da pessoa inscrita.
            registration.name,
            toName,
            isDonation ? generateTransferCode() : null,
            isDonation ? 1 : 0,
            isDonation ? "LIBERADA" : "PENDENTE",
            now,
            isDonation ? now : null
          )
          .run();
      } catch (error) {
        // idx_transfers_active: uma transferência viva por inscrição.
        if (String(error).includes("UNIQUE")) return conflict("transfer_already_open");
        throw error;
      }
      const saved = await loadOpen();
      return json(201, { status: saved?.status ?? "PENDENTE", code: saved?.transfer_code ?? null });
    }

    const open = await loadOpen();
    if (!open) return notFound("no_open_transfer");

    if (action === "release") {
      if (open.status === "LIBERADA") return json(200, { status: "LIBERADA", code: open.transfer_code });
      const code = generateTransferCode();
      await env.DB.prepare(
        `UPDATE registration_transfers
            SET status = 'LIBERADA', transfer_code = ?2, released_at = ?3
          WHERE id = ?1 AND status = 'PENDENTE'`
      )
        .bind(open.id, code, Date.now())
        .run();
      return json(200, { status: "LIBERADA", code });
    }

    if (action === "cancel") {
      await env.DB.prepare(
        `UPDATE registration_transfers SET status = 'CANCELADA', transfer_code = NULL
          WHERE id = ?1 AND status IN ('PENDENTE','LIBERADA')`
      )
        .bind(open.id)
        .run();
      return json(200, { status: "CANCELADA" });
    }

    return badRequest("invalid_action");
  } catch (error) {
    console.error("POST /api/me/dependentes/:id/transferir falhou:", error);
    return serverError();
  }
};

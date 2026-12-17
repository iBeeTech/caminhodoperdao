/// <reference types="@cloudflare/workers-types" />
import { badRequest, conflict, json, notFound, serverError } from "../../../_utils/responses";
import { UserAuthEnv, authorizeUserRequest } from "../../../_utils/userAuth";
import { Edition, EventWalkEnv, getCurrentEdition, isWalk } from "../../../_utils/eventYear";
import { USER_PROFILE_COLUMNS, UserProfileRow } from "../../../_utils/userProfile";
import { newCheckinToken } from "../../../_utils/checkin";
import { generateTransferCode } from "../../../_utils/transferCode";
import { blockedRegistration, isPastWalkDay } from "../../../_utils/transferRules";
import { enviarEmailDeInscricaoConfirmadaEmSegundoPlano } from "../../../_utils/registrationEmail";

type Env = UserAuthEnv & EventWalkEnv;

/**
 * Transferência de inscrição entre peregrinos (migration 034).
 *
 * ⚠️ A inscrição NUNCA é cancelada no meio do caminho. A linha em
 * `registrations` continua a mesma — mesmo pagamento, mesma vaga contada — e o
 * que muda são os campos pessoais e o dono. Se passasse pelo cancelamento, a
 * vaga voltaria para o balde e outra pessoa poderia tomá-la no intervalo.
 *
 * Três passos, um por ação:
 *
 * - `create`  — quem cede indica o nome de quem vai receber.
 * - `release` — quem cede libera. É aqui que nasce o código. Separado do
 *   `create` porque o acerto de dinheiro é por fora (PIX direto entre as duas
 *   pessoas), e quem cede só libera quando o dinheiro cai. Quem doa libera na
 *   hora.
 * - `accept`  — quem recebe usa o código, e a inscrição passa a ser dele.
 *
 * O aceite dos termos é REFEITO por quem recebe: o aceite da pessoa anterior
 * não vale para ela.
 *
 * Prazo (decisão de 17/12/2026): a transferência vale até o fim do DIA da
 * caminhada, mesmo com as inscrições encerradas. Não é inscrição nova: a vaga
 * já existe e só muda de dono, então nem a chave de inscrições nem a janela de
 * datas se aplicam. Depois do dia, `transfer_closed`.
 */

const generateCode = generateTransferCode;

interface TransferRow {
  id: string;
  registration_id: string;
  from_user_id: string;
  from_name: string;
  to_name: string;
  to_user_id: string | null;
  transfer_code: string | null;
  is_donation: number;
  status: string;
  created_at: number;
  released_at: number | null;
  /** Edição da vaga (migrations 034 e 040). */
  event_year?: number | null;
  walk?: string | null;
}

/**
 * A transferência viva da inscrição de quem está logado, se houver.
 *
 * Só a da inscrição DELE: quem inscreve dependentes (migration 046) também
 * aparece como `from_user_id` quando passa a vaga de um dependente adiante, e
 * essa transferência é tratada em `api/me/dependentes/[id]/transferir.ts`.
 */
async function loadMyTransfer(env: Env, userId: string, edition: Edition) {
  return (
    (await env.DB.prepare(
      `SELECT t.* FROM registration_transfers t
        WHERE t.from_user_id = ?1 AND t.event_year = ?2 AND t.walk = ?3
          AND t.status IN ('PENDENTE','LIBERADA')
          AND NOT EXISTS (
            SELECT 1 FROM registrations r
             WHERE r.id = t.registration_id AND r.registered_by_user_id = ?1
          )
        ORDER BY t.created_at DESC LIMIT 1`
    )
      .bind(userId, edition.year, edition.walk)
      .first<TransferRow>()) ?? null
  );
}

export const onRequestGet: PagesFunction<Env> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  try {
    const transfer = await loadMyTransfer(context.env, auth.sub, getCurrentEdition(context.env));
    return json(200, {
      transfer: transfer
        ? {
            id: transfer.id,
            toName: transfer.to_name,
            status: transfer.status,
            isDonation: transfer.is_donation === 1,
            // O código só sai depois de liberado — antes disso ele nem existe.
            code: transfer.transfer_code,
          }
        : null,
    });
  } catch (error) {
    console.error("GET /api/me/registration/transfer falhou:", error);
    return serverError();
  }
};

export const onRequestPost: PagesFunction<Env> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: {
    action?: unknown;
    toName?: unknown;
    isDonation?: unknown;
    code?: unknown;
    acceptsTerms?: unknown;
  } = {};
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  const edition = getCurrentEdition(context.env);
  const eventYear = edition.year;
  const action = typeof body.action === "string" ? body.action : "";

  try {
    // Depois do dia da caminhada não há mais vaga para passar adiante.
    if (
      (action === "create" || action === "release") &&
      isPastWalkDay(eventYear, edition.walk, edition, Date.now())
    ) {
      return conflict("transfer_closed");
    }

    if (action === "create") {
      const toName = typeof body.toName === "string" ? body.toName.trim().slice(0, 120) : "";
      if (toName.length < 3) return badRequest("invalid_to_name");

      const registration = await context.env.DB.prepare(
        `SELECT id, name FROM registrations
          WHERE user_id = ?1 AND event_year = ?2 AND walk = ?3 AND status IN ('PAID','PENDING')`
      )
        .bind(auth.sub, eventYear, edition.walk)
        .first<{ id: string; name: string }>();
      if (!registration) return notFound("no_active_registration");
      const createBlocked = await blockedRegistration(context.env.DB, registration.id);
      if (createBlocked) return conflict(createBlocked);

      const existing = await loadMyTransfer(context.env, auth.sub, edition);
      if (existing) return conflict("transfer_already_open");

      const isDonation = body.isDonation === true;
      const id = crypto.randomUUID();
      const now = Date.now();

      await context.env.DB.prepare(
        `INSERT INTO registration_transfers
           (id, registration_id, event_year, walk, from_user_id, from_name, to_name,
            transfer_code, is_donation, status, created_at, released_at)
         VALUES (?1, ?2, ?3, ?12, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`
      )
        .bind(
          id,
          registration.id,
          eventYear,
          auth.sub,
          registration.name,
          toName,
          // Doação já nasce liberada: não há dinheiro para esperar cair.
          isDonation ? generateCode() : null,
          isDonation ? 1 : 0,
          isDonation ? "LIBERADA" : "PENDENTE",
          now,
          isDonation ? now : null,
          edition.walk
        )
        .run();

      const saved = await loadMyTransfer(context.env, auth.sub, edition);
      return json(201, {
        id,
        status: saved?.status ?? "PENDENTE",
        code: saved?.transfer_code ?? null,
      });
    }

    if (action === "release") {
      const transfer = await loadMyTransfer(context.env, auth.sub, edition);
      if (!transfer) return notFound("no_open_transfer");
      const releaseBlocked = await blockedRegistration(context.env.DB, transfer.registration_id);
      if (releaseBlocked) return conflict(releaseBlocked);
      if (transfer.status === "LIBERADA") {
        return json(200, { status: "LIBERADA", code: transfer.transfer_code });
      }

      const code = generateCode();
      await context.env.DB.prepare(
        `UPDATE registration_transfers
            SET status = 'LIBERADA', transfer_code = ?2, released_at = ?3
          WHERE id = ?1`
      )
        .bind(transfer.id, code, Date.now())
        .run();

      return json(200, { status: "LIBERADA", code });
    }

    if (action === "cancel") {
      const transfer = await loadMyTransfer(context.env, auth.sub, edition);
      if (!transfer) return notFound("no_open_transfer");

      // Some o código junto: um código já enviado no WhatsApp não pode
      // continuar valendo depois de a origem desistir.
      await context.env.DB.prepare(
        `UPDATE registration_transfers
            SET status = 'CANCELADA', transfer_code = NULL
          WHERE id = ?1`
      )
        .bind(transfer.id)
        .run();

      return json(200, { status: "CANCELADA" });
    }

    if (action === "accept") {
      if (body.acceptsTerms !== true) return badRequest("terms_not_accepted");
      const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
      if (!code) return badRequest("missing_code");

      const transfer = await context.env.DB.prepare(
        `SELECT * FROM registration_transfers
          WHERE transfer_code = ?1 AND status = 'LIBERADA'`
      )
        .bind(code)
        .first<TransferRow>();
      if (!transfer) return notFound("transfer_not_found");
      if (transfer.from_user_id === auth.sub) {
        // A vaga de um dependente (migration 046) sai com from_user_id = a
        // conta que o inscreveu. Essa conta pode assumir a vaga (a avó não
        // pode ir, o neto vai no lugar); só a PRÓPRIA inscrição é barrada.
        const source = await context.env.DB.prepare(
          "SELECT registered_by_user_id FROM registrations WHERE id = ?1"
        )
          .bind(transfer.registration_id)
          .first<{ registered_by_user_id: string | null }>();
        if (source?.registered_by_user_id !== auth.sub) return conflict("cannot_accept_own");
      }
      // O prazo é o da caminhada DA VAGA (um código antigo de outra edição
      // não vale depois do dia dela). 409 e não 403: a tela trata 403 como
      // sessão vencida.
      if (
        isPastWalkDay(
          transfer.event_year ?? eventYear,
          isWalk(transfer.walk) ? transfer.walk : edition.walk,
          edition,
          Date.now()
        )
      ) {
        return conflict("transfer_closed");
      }
      const acceptBlocked = await blockedRegistration(context.env.DB, transfer.registration_id);
      if (acceptBlocked) return conflict(acceptBlocked);

      const profile = await context.env.DB.prepare(
        `SELECT ${USER_PROFILE_COLUMNS} FROM users WHERE id = ?1`
      )
        .bind(auth.sub)
        .first<UserProfileRow>();
      if (!profile) return serverError("user_not_found");

      // Trocar o nome não basta: CPF, nascimento, telefone, endereço e contato
      // de emergência são da pessoa nova. Sem isso a portaria receberia uma
      // pessoa e um cadastro de outra.
      if (
        !profile.name ||
        !profile.cpf_encrypted ||
        !profile.phone ||
        !profile.date_of_birth ||
        !profile.cep ||
        !profile.address ||
        !profile.city ||
        !profile.state
      ) {
        return badRequest("incomplete_profile");
      }

      // Quem recebe não pode já ter inscrição no mesmo ano: a unicidade
      // (CPF, ano) quebraria na reescrita, e a pessoa ficaria com duas vagas.
      // Inclui CANCELED de propósito: o índice único de (CPF, ano) não olha
      // status, então uma inscrição cancelada da própria pessoa faria a
      // reescrita estourar no banco com erro incompreensível.
      const alreadyRegistered = await context.env.DB.prepare(
        `SELECT id, status FROM registrations
          WHERE event_year = ?1 AND walk = ?5 AND id != ?4
            AND (user_id = ?2 OR cpf_encrypted = ?3)`
      )
        // A edição é a DA VAGA transferida, não a em andamento: um código de
        // agosto aceito depois de a env já apontar para outra caminhada
        // continua conferindo a edição certa.
        .bind(
          transfer.event_year ?? eventYear,
          auth.sub,
          profile.cpf_encrypted,
          transfer.registration_id,
          isWalk(transfer.walk) ? transfer.walk : edition.walk
        )
        .first<{ id: string; status: string }>();

      if (alreadyRegistered) {
        return conflict(
          alreadyRegistered.status === "CANCELED"
            ? "own_canceled_registration"
            : "already_registered"
        );
      }

      const now = Date.now();
      await context.env.DB.batch([
        context.env.DB.prepare(
          `UPDATE registrations SET
             user_id = ?2, email = ?3, name = ?4, phone = ?5, cpf_encrypted = ?6,
             date_of_birth = ?7, cep = ?8, address = ?9, number = ?10,
             complement = ?11, city = ?12, state = ?13,
             emergency_contact_name = ?14, emergency_contact_phone = ?15,
             has_allergy_medication = ?16, allergy_medication_details = ?17,
             has_dietary_restriction = ?18, dietary_restriction_details = ?19,
             gender = ?20,
             terms_accepted_at = ?21,
             -- Avisos precisam ser reenviados: os carimbos abaixo se referem à
             -- pessoa anterior. Sem zerar, quem recebe nunca receberia o
             -- convite do grupo nem as instruções do mosteiro.
             group_invited_at = NULL, monastery_info_sent_at = NULL,
             -- QR novo (Planning.md, bloco 4): o código de quem cedeu pode já
             -- estar circulando no WhatsApp e não pode continuar valendo.
             checkin_token = ?22,
             -- Vaga de um dependente (migration 046) passa a ser de quem
             -- recebeu: some da lista de quem a tinha inscrito.
             registered_by_user_id = NULL, dependent_id = NULL
           WHERE id = ?1`
        ).bind(
          transfer.registration_id,
          auth.sub,
          auth.email,
          profile.name,
          profile.phone,
          profile.cpf_encrypted,
          profile.date_of_birth,
          profile.cep,
          profile.address,
          profile.number ?? "",
          profile.complement,
          profile.city,
          profile.state,
          profile.emergency_contact_name,
          profile.emergency_contact_phone,
          profile.has_allergy_medication,
          profile.allergy_medication_details,
          profile.has_dietary_restriction,
          profile.dietary_restriction_details,
          profile.gender ? profile.gender.toUpperCase() : null,
          new Date().toISOString(),
          newCheckinToken()
        ),
        context.env.DB.prepare(
          `UPDATE registration_transfers
              SET status = 'ACEITA', to_user_id = ?2, accepted_at = ?3, transfer_code = NULL
            WHERE id = ?1`
        ).bind(transfer.id, auth.sub, now),
      ]);

      // Quem recebe ganha o QR novo por e-mail, como quem pagou (só se a vaga
      // já está paga; o envio confere e nunca lança).
      await enviarEmailDeInscricaoConfirmadaEmSegundoPlano(
        context,
        context.env,
        transfer.registration_id,
        "transferencia"
      );

      return json(200, { accepted: true, registrationId: transfer.registration_id });
    }

    return badRequest("invalid_action");
  } catch (error) {
    if (String(error).includes("UNIQUE")) return conflict("already_registered");
    console.error("POST /api/me/registration/transfer falhou:", error);
    return serverError();
  }
};

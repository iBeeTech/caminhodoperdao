/// <reference types="@cloudflare/workers-types" />
import { badRequest, conflict, json, serverError } from "../../_utils/responses";
import { UserAuthEnv, authorizeUserRequest } from "../../_utils/userAuth";
import { Edition, EventWalkEnv, getCurrentEdition, walkLabel } from "../../_utils/eventYear";
import {
  RegistrationWindowEnv,
  getRegistrationWindow,
} from "../../_utils/registrationWindow";
import { blockWhenEnrollmentClosed } from "../../_utils/enrollmentGate";
import { CapacityEnv, getCapacityLimits } from "../../_utils/capacity";
import { bindInviteCode, evaluateInvite, normalizeInviteCode } from "../../_utils/inviteCodes";
import { countActiveStaff, insertRegistration } from "../../_utils/registrations";
import { USER_PROFILE_COLUMNS, UserProfileRow } from "../../_utils/userProfile";
import {
  HostingOfferInput,
  cancelHostingOffer,
  getHostingOffer,
  hostingCityFor,
  hostingCityLabel,
  saveHostingOffer,
  toHostingView,
  validateHostingInput,
} from "../../_utils/hosting";
import {
  CheckoutEnv,
  registrationPriceCents,
} from "../../_utils/checkout";
import { chargeRegistration, chargeToReuse, chargeView, loadMyRegistration } from "../../_utils/myRegistration";
import {
  confirmStaffRegistration,
  isStaffAccount,
} from "../../_utils/staffAccount";
import { isPastWalkDay } from "../../_utils/transferRules";
import {
  RegistrationEmailEnv,
  enviarEmailDeInscricaoConfirmadaEmSegundoPlano,
} from "../../_utils/registrationEmail";
import { ensureCheckinToken } from "../../_utils/checkin";
import { displayedPrice, isTestPayer, windowForTester } from "../../_utils/testPayment";

interface CpfEnv {
  CPF_ENCRYPTION_KEY?: string;
  CPF_ENCRYPTION_IV?: string;
}

type Env = UserAuthEnv & EventWalkEnv & RegistrationWindowEnv & CapacityEnv & CpfEnv & CheckoutEnv & RegistrationEmailEnv;

/**
 * A inscrição do peregrino logado, dentro da conta.
 *
 * ## Cobrança (desde 17/12/2026)
 *
 * A inscrição nasce `PENDING` e a cobrança é gerada logo em seguida, pelo
 * PIX da Woovi (ver `_utils/checkout.ts`). O webhook da Woovi marca
 * `PAID`. Se gerar a cobrança falhar, a inscrição continua de pé (a vaga já
 * foi reservada) e a pessoa tenta de novo em `POST /api/me/registration/payment`.
 *
 * Antes desta data a inscrição nascia com `payment_provider = 'A_DEFINIR'` e
 * nenhuma cobrança — o organizador ainda não tinha decidido a adquirente.
 *
 * ## Edição = ano + caminhada
 *
 * Desde a migration 040 a edição é o par (EVENT_YEAR, EVENT_WALK): em 2027 há a
 * Caminhada Quaresmal em março e a de agosto. Toda consulta daqui filtra pelos
 * dois.
 *
 * ## Um CPF, uma inscrição por edição
 *
 * A garantia de verdade é do BANCO: `idx_registrations_cpf_encrypted` é UNIQUE
 * em `(cpf_encrypted, event_year)`. Nenhuma checagem em código substitui isso —
 * duas requisições ao mesmo tempo passariam pelas duas checagens e só o índice
 * barra a segunda.
 *
 * ⚠️ O índice vale para QUALQUER status, inclusive `CANCELED`. Por isso quem
 * cancelou e quer voltar não pode ganhar uma linha nova: a inscrição antiga é
 * REATIVADA. Sem isso, o INSERT esbarraria no índice e a pessoa veria um erro
 * genérico sem entender que o problema era a própria inscrição cancelada.
 *
 * ## Staff
 *
 * Conta marcada como staff (/admin/contas) se inscreve por aqui, de graça: a
 * inscrição já nasce confirmada, não ocupa vaga de peregrino e não depende da
 * data de abertura nem do convite. Ver `_utils/staffAccount.ts`.
 *
 * ## Vaga e convite
 *
 * Passando do teto (`MAX_REGISTRATIONS`), a inscrição só sai com **código de
 * convite** — é a mesma regra de 2026, onde o código era o que furava a
 * lotação. O código é de uso único e a checagem é a mesma do site público
 * (`evaluateInvite`), para não haver duas regras de convite convivendo.
 */

/** Quantas vagas de peregrino já foram tomadas nesta edição. */
async function countTaken(env: Env, edition: Edition): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS total
       FROM registrations
      WHERE event_year = ?1 AND walk = ?2 AND is_staff = 0 AND status IN ('PAID','PENDING')`
  )
    .bind(edition.year, edition.walk)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

/** Quantas vagas de pernoite (peregrino) já foram tomadas nesta edição. */
async function countSleepTaken(env: Env, edition: Edition): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS total
       FROM registrations
      WHERE event_year = ?1 AND walk = ?2 AND is_staff = 0 AND sleep_at_monastery = 1
        AND status IN ('PAID','PENDING')`
  )
    .bind(edition.year, edition.walk)
    .first<{ total: number }>();
  return row?.total ?? 0;
}


export const onRequestGet: PagesFunction<Env> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  try {
    const edition = getCurrentEdition(context.env);
    const eventYear = edition.year;
    // Testador do PIX de R$ 1,00 (migration 048) vê a inscrição aberta fora das
    // datas e o valor de teste.
    const [tester, staff] = await Promise.all([
      isTestPayer(context.env.DB, auth.email),
      isStaffAccount(context.env.DB, auth.sub),
    ]);
    const rawWindow = getRegistrationWindow(context.env);
    const isPast = isPastWalkDay(edition.year, edition.walk, edition, Date.now());
    const window = staff
      ? { ...rawWindow, isOpen: !isPast, isClosed: isPast, isForced: false, closesAt: null }
      : tester
        ? windowForTester(rawWindow)
        : rawWindow;
    const limits = getCapacityLimits(context.env);
    // A chave de inscrições (/admin/sistema) conta como "encerrado" para a
    // tela: com o login aberto o ano todo, quem entra com a chave fechada não
    // pode ver o formulário aberto e só descobrir no envio. Sem data de fim,
    // porque o fechamento pela chave não tem data.
    const closedByFlag =
      !staff && (await blockWhenEnrollmentClosed(context.env.DB, auth.email)) !== null;
    const [registration, taken, sleepTaken, hostingOffer] = await Promise.all([
      loadMyRegistration(context.env, auth.sub, edition),
      countTaken(context.env, edition),
      countSleepTaken(context.env, edition),
      getHostingOffer(context.env.DB, auth.sub, edition),
    ]);

    // A cobrança em aberto volta para a tela: quem fechou a aba antes de pagar
    // encontra o mesmo PIX quando volta.
    const pendingCharge =
      registration?.status === "PENDING"
        ? // PIX de teste (048): o de outro valor do que vale hoje não volta.
          await chargeToReuse(context.env, registration, auth.email, false)
        : null;

    // QR do credenciamento (migration 041): só para inscrição PAGA. Pendente não
    // passa na portaria, e mostrar um código que "não vale" só gera fila.
    const checkinToken =
      registration?.status === "PAID"
        ? await ensureCheckinToken(context.env.DB, registration.id)
        : null;

    const profile = await context.env.DB.prepare(
      `SELECT ${USER_PROFILE_COLUMNS} FROM users WHERE id = ?1`
    )
      .bind(auth.sub)
      .first<UserProfileRow>();

    // O que a inscrição exige e o perfil pode não ter. Nome, CPF e telefone são
    // o mínimo para existir inscrição; sem eles a tela abre o formulário em vez
    // do "confira seus dados".
    const missing: string[] = [];
    if (!profile?.name) missing.push("nome");
    if (!profile?.cpf_encrypted) missing.push("CPF");
    if (!profile?.phone) missing.push("telefone");
    if (!profile?.date_of_birth) missing.push("data de nascimento");
    if (!profile?.cep) missing.push("CEP");
    if (!profile?.address) missing.push("endereço");
    if (!profile?.city) missing.push("cidade");
    if (!profile?.state) missing.push("estado");

    // Acolhimento (migration 038): a pergunta "quer receber alguém em casa?"
    // faz parte do FORMULÁRIO, e por isso a elegibilidade vem junto do resto —
    // uma segunda chamada só para descobrir se mostra o bloco atrasaria a
    // janela que a pessoa já está olhando.
    const hostingCity = hostingCityFor(profile?.city);
    const street = [profile?.address, profile?.number].filter(Boolean).join(", ");

    return json(200, {
      eventYear,
      walk: edition.walk,
      walkLabel: walkLabel(edition.walk),
      opensAt: window.opensAt,
      closesAt: closedByFlag ? null : window.closesAt,
      isOpen: closedByFlag ? false : window.isOpen,
      isClosed: closedByFlag ? true : window.isClosed,
      isForced: closedByFlag ? false : window.isForced,
      capacity: { taken, limit: limits.maxRegistrationsNonStaff },
      // Pernoite no mosteiro: teto 0 = esta caminhada não oferece (ex.: a
      // Quaresma, enquanto a organização não disser o contrário).
      monastery: {
        offered: limits.maxRegistrationsSleep > 0,
        taken: sleepTaken,
        limit: limits.maxRegistrationsSleep,
      },
      checkout: {
        priceCents: displayedPrice(registrationPriceCents(context.env, false), tester),
        monasteryPriceCents: displayedPrice(registrationPriceCents(context.env, true), tester),
      },
      testPayment: tester && !staff,
      // Conta da equipe: inscrição gratuita (ver staffAccount.ts).
      isStaff: staff,
      // Passando do teto, só entra com convite — mesma regra de 2026.
      needsInviteCode: !staff && taken >= limits.maxRegistrationsNonStaff,
      missingProfileFields: missing,
      hosting: {
        eligible: hostingCity !== null,
        city: hostingCity,
        cityLabel: hostingCity ? hostingCityLabel(hostingCity) : null,
        // Endereço e telefone do cadastro, para a pessoa só conferir: quase
        // todo mundo recebe em casa mesmo.
        suggested: {
          address: [street, profile?.complement].filter(Boolean).join(" - "),
          contactPhone: profile?.phone ?? "",
        },
        offer: hostingOffer ? toHostingView(hostingOffer) : null,
      },
      registration: registration
        ? {
            id: registration.id,
            status: registration.status,
            isStaff: registration.is_staff === 1,
            sleepAtMonastery: registration.sleep_at_monastery === 1,
            companionName: registration.companion_name,
            usedInviteCode: registration.invite_code !== null,
            createdAt: registration.created_at,
            paidAt: registration.paid_at,
            registrationNumber: registration.registration_number,
            payment: chargeView(pendingCharge),
            checkinToken,
          }
        : null,
    });
  } catch (error) {
    console.error("GET /api/me/registration falhou:", error);
    return serverError();
  }
};

export const onRequestPost: PagesFunction<Env> = async context => {
  const auth = await authorizeUserRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  let body: {
    sleepAtMonastery?: unknown;
    companionName?: unknown;
    acceptsTerms?: unknown;
    inviteCode?: unknown;
    hosting?: unknown;
  } = {};
  try {
    body = await context.request.json();
  } catch {
    return badRequest("invalid_json");
  }

  const edition = getCurrentEdition(context.env);
  const eventYear = edition.year;
  // Testador do PIX de R$ 1,00 (migration 048) se inscreve fora das datas.
  const [tester, staff] = await Promise.all([
    isTestPayer(context.env.DB, auth.email),
    isStaffAccount(context.env.DB, auth.sub),
  ]);
  if (staff) {
    // A equipe se inscreve em qualquer data, até o dia da caminhada.
    if (isPastWalkDay(eventYear, edition.walk, edition, Date.now())) {
      return conflict("registration_closed");
    }
  } else {
    const rawWindow = getRegistrationWindow(context.env);
    const window = tester ? windowForTester(rawWindow) : rawWindow;
    if (window.isClosed) return conflict("registration_closed");
    if (!window.isOpen) return conflict("registration_not_open");
  }

  // A chave de inscrições (/admin/sistema) barra inscrição NOVA. Antes quem
  // barrava era o login; com o login sempre aberto (17/12/2026), a guarda
  // tem de estar aqui. A lista de exceção continua valendo.
  //
  // 409 (como registration_closed), e NÃO o 403 da guarda: a tela trata 401
  // e 403 como sessão vencida e desloga a pessoa.
  if (!staff && (await blockWhenEnrollmentClosed(context.env.DB, auth.email))) {
    return conflict("enrollment_closed");
  }

  // Aceite de termos é individual e por edição: o de um ano não vale para o
  // outro, e o da pessoa que cedeu a vaga não vale para quem recebe.
  if (body.acceptsTerms !== true) return badRequest("terms_not_accepted");

  try {
    const existing = await loadMyRegistration(context.env, auth.sub, edition);
    if (existing && existing.status !== "CANCELED") {
      return conflict("already_registered");
    }

    const profile = await context.env.DB.prepare(
      `SELECT ${USER_PROFILE_COLUMNS} FROM users WHERE id = ?1`
    )
      .bind(auth.sub)
      .first<UserProfileRow>();

    if (!profile) return serverError("user_not_found");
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

    // Qualquer inscrição com este CPF nesta edição — inclusive cancelada, que é
    // o que o índice único enxerga.
    const sameCpf = await context.env.DB.prepare(
      `SELECT id, status, user_id FROM registrations
        WHERE cpf_encrypted = ?1 AND event_year = ?2 AND walk = ?3`
    )
      .bind(profile.cpf_encrypted, eventYear, edition.walk)
      .first<{ id: string; status: string; user_id: string | null }>();

    if (sameCpf && sameCpf.status !== "CANCELED") {
      return conflict("cpf_already_registered");
    }

    /**
     * Acolhimento, respondido no MESMO formulário (migration 038).
     *
     * ⚠️ Validado ANTES de qualquer escrita. Se ficasse para depois de gravar
     * a inscrição, um endereço em branco no bloco do acolhimento devolveria
     * erro para uma pessoa que, na verdade, já está inscrita — e ela tentaria
     * de novo e ouviria "você já tem inscrição nesta edição".
     *
     * A cidade sai do CADASTRO, nunca do corpo da requisição.
     */
    const hostingCity = hostingCityFor(profile.city);
    let hostingInput: HostingOfferInput | null = null;
    if (body.hosting) {
      if (!hostingCity) return conflict("not_eligible_city");
      const validation = validateHostingInput(body.hosting);
      if (!validation.ok) return badRequest(validation.error);
      hostingInput = validation.value;
    }

    /**
     * Grava (ou desfaz) o acolhimento depois que a inscrição já existe.
     *
     * Não marcar a caixinha CANCELA uma oferta anterior de propósito: quem
     * refaz a inscrição está respondendo a pergunta de novo, e a resposta de
     * agora é a que vale. Deixar a oferta velha de pé faria a organização
     * mandar alguém para uma casa que já disse não.
     */
    const applyHosting = async (): Promise<void> => {
      if (hostingInput && hostingCity) {
        const current = await getHostingOffer(context.env.DB, auth.sub, edition);
        await saveHostingOffer(context.env.DB, {
          id: current?.id ?? crypto.randomUUID(),
          userId: auth.sub,
          edition,
          city: hostingCity,
          input: hostingInput,
          now: Date.now(),
        });
        return;
      }
      if (body.hosting === null) {
        await cancelHostingOffer(context.env.DB, auth.sub, edition, Date.now());
      }
    };

    /** Fecha a inscrição da equipe: confirmada na hora, sem cobrança. */
    const finishAsStaff = async (registrationId: string, status: number): Promise<Response> => {
      const number = await confirmStaffRegistration(context.env.DB, registrationId, edition);
      if (!number) return serverError("staff_registration_failed");
      await enviarEmailDeInscricaoConfirmadaEmSegundoPlano(context, context.env, registrationId);
      return json(status, {
        id: registrationId,
        status: "PAID",
        paymentPending: false,
        payment: null,
        paymentError: null,
      });
    };

    // CPF cancelado que pertence a OUTRA conta não pode ser reaproveitado por
    // aqui: seria uma pessoa assumindo a linha da outra. Caso raro (só acontece
    // se o CPF trocou de dono), e que precisa de gente olhando.
    if (sameCpf && sameCpf.user_id && sameCpf.user_id !== auth.sub) {
      return conflict("cpf_belongs_to_another_account");
    }

    const limits = getCapacityLimits(context.env);
    const taken = await countTaken(context.env, edition);

    // Pernoite: caminhada sem pernoite (teto 0) recusa o pedido em vez de
    // aceitá-lo em silêncio; com teto, respeita as camas da edição.
    const wantsSleep = body.sleepAtMonastery === true;
    if (wantsSleep) {
      if (limits.maxRegistrationsSleep <= 0) return conflict("monastery_not_offered");
      const sleepTaken = await countSleepTaken(context.env, edition);
      // A equipe dorme à parte: não disputa as camas dos peregrinos.
      if (!staff && sleepTaken >= limits.maxRegistrationsSleep) return conflict("monastery_full");
    }
    // A equipe não gasta convite: a vaga dela não depende de lotação.
    const code = normalizeInviteCode(
      !staff && typeof body.inviteCode === "string" ? body.inviteCode : ""
    );

    if (staff) {
      const staffTaken = await countActiveStaff(context.env.DB, edition);
      if (staffTaken >= limits.maxRegistrationsStaff) return conflict("staff_full");
    } else if (taken >= limits.maxRegistrationsNonStaff) {
      if (!code) return conflict("sold_out");
      const invite = await evaluateInvite(context.env.DB, code);
      if (!invite.openable) return conflict(`invite_${invite.reason}`);
    } else if (code) {
      // Código enviado com vaga sobrando: recusar em silêncio gastaria o
      // convite sem necessidade. Só valida se é real, e amarra depois.
      const invite = await evaluateInvite(context.env.DB, code);
      if (!invite.openable) return conflict(`invite_${invite.reason}`);
    }

    // Voltar de um cancelamento reaproveita a MESMA linha. Linha nova bateria no
    // índice único de (CPF, ano), que não distingue status.
    if (sameCpf) {
      await context.env.DB.prepare(
        `UPDATE registrations SET
           status = 'PENDING', user_id = ?2, email = ?3, name = ?4,
           sleep_at_monastery = ?5, companion_name = ?6,
           terms_accepted_at = ?7, invite_code = COALESCE(?8, invite_code),
           paid_at = NULL,
           -- Quem foi staff e voltou a ser peregrino ganha número novo ao pagar.
           registration_number = CASE WHEN registration_number LIKE 'S-%' THEN NULL ELSE registration_number END,
           is_staff = 0,
           -- Linha que já foi de um dependente (migration 046): agora é da
           -- própria pessoa e sai da lista de quem a tinha inscrito.
           registered_by_user_id = NULL, dependent_id = NULL,
           -- QR novo: a conta que inscreveu a pessoa como dependente viu o
           -- código antigo (e pode ter um print dele), que não pode voltar a
           -- valer quando esta inscrição for paga.
           checkin_token = NULL
         WHERE id = ?1`
      )
        .bind(
          sameCpf.id,
          auth.sub,
          auth.email,
          profile.name,
          wantsSleep ? 1 : 0,
          typeof body.companionName === "string" && body.companionName.trim()
            ? body.companionName.trim().slice(0, 120)
            : null,
          new Date().toISOString(),
          code || null
        )
        .run();

      // Transferência que ficou aberta quando a linha foi cancelada (pela
      // lotação ou pelo vencimento do PIX) — por exemplo, a de quem a tinha
      // inscrito como dependente — não pode passar a valer para a vaga nova.
      await context.env.DB.prepare(
        `UPDATE registration_transfers SET status = 'CANCELADA', transfer_code = NULL
          WHERE registration_id = ?1 AND status IN ('PENDENTE','LIBERADA')`
      )
        .bind(sameCpf.id)
        .run();

      if (code) await bindInviteCode(context.env.DB, code, sameCpf.id);
      await applyHosting();
      if (staff) return finishAsStaff(sameCpf.id, 200);
      const reactivatedCharge = await chargeRegistration(context.env, {
        registrationId: sameCpf.id,
        name: profile.name,
        email: auth.email,
        sleepAtMonastery: wantsSleep,
        edition,
      });
      return json(200, {
        id: sameCpf.id,
        status: "PENDING",
        paymentPending: true,
        reactivated: true,
        payment: chargeView(reactivatedCharge.charge),
        paymentError: reactivatedCharge.paymentError,
      });
    }

    const id = crypto.randomUUID();
    await insertRegistration(context.env.DB, {
      id,
      email: auth.email,
      name: profile.name,
      status: "PENDING",
      // Preenchidos logo abaixo, quando a cobrança é gerada.
      payment_provider: "",
      payment_ref: "",
      sleep_at_monastery: wantsSleep ? 1 : 0,
      companion_name:
        typeof body.companionName === "string" && body.companionName.trim()
          ? body.companionName.trim().slice(0, 120)
          : null,
      phone: profile.phone,
      cep: profile.cep,
      address: profile.address,
      number: profile.number ?? "",
      complement: profile.complement,
      city: profile.city,
      state: profile.state,
      cpf_encrypted: profile.cpf_encrypted,
      date_of_birth: profile.date_of_birth,
      terms_accepted_at: new Date().toISOString(),
      emergency_contact_name: profile.emergency_contact_name,
      emergency_contact_phone: profile.emergency_contact_phone,
      has_allergy_medication: profile.has_allergy_medication,
      allergy_medication_details: profile.allergy_medication_details,
      has_dietary_restriction: profile.has_dietary_restriction,
      dietary_restriction_details: profile.dietary_restriction_details,
      gender: profile.gender ? profile.gender.toUpperCase() : null,
      event_year: eventYear,
      walk: edition.walk,
    });

    // `insertRegistration` é compartilhada com o fluxo antigo e não conhece
    // `user_id`. O vínculo entra logo em seguida, em vez de duplicar o INSERT.
    await context.env.DB.prepare(
      "UPDATE registrations SET user_id = ?2 WHERE id = ?1"
    )
      .bind(id, auth.sub)
      .run();

    if (code) {
      await context.env.DB.prepare(
        "UPDATE registrations SET invite_code = ?2 WHERE id = ?1"
      )
        .bind(id, code)
        .run();
      await bindInviteCode(context.env.DB, code, id);
    }

    await applyHosting();
    if (staff) return finishAsStaff(id, 201);

    const created = await chargeRegistration(context.env, {
      registrationId: id,
      name: profile.name,
      email: auth.email,
      sleepAtMonastery: wantsSleep,
      edition,
    });

    return json(201, {
      id,
      status: "PENDING",
      paymentPending: true,
      payment: chargeView(created.charge),
      // Inscrição feita, cobrança não: a tela oferece "gerar pagamento" de novo.
      paymentError: created.paymentError,
    });
  } catch (error) {
    // Última barreira: duas requisições simultâneas passam pelas checagens
    // acima e só o índice único as separa. Sem isto, a segunda veria um erro
    // genérico de servidor.
    if (String(error).includes("UNIQUE")) return conflict("cpf_already_registered");
    console.error("POST /api/me/registration falhou:", error);
    return serverError();
  }
};

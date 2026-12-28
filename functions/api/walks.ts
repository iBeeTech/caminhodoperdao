/// <reference types="@cloudflare/workers-types" />
import { serverError } from "../_utils/responses";
import { EventWalkEnv, getCurrentEdition } from "../_utils/eventYear";
import { RegistrationWindowEnv, getRegistrationWindow } from "../_utils/registrationWindow";
import { CapacityEnv, getCapacityLimits } from "../_utils/capacity";
import { CheckoutEnv, registrationPriceCents } from "../_utils/checkout";
import { WalkSettingsRow, readStoredSettings } from "../_utils/registrationSettings";

type Env = { DB: D1Database } & EventWalkEnv & RegistrationWindowEnv & CapacityEnv & CheckoutEnv;

/**
 * As caminhadas como o `/admin/caminhadas` deixou (migration 045): data do
 * evento, linhas do cartão e do cronograma e a janela de inscrição. Público:
 * é o que sai no cartaz.
 *
 * A caminhada EM ANDAMENTO usa a janela e as vagas já resolvidas (banco por
 * cima das envs, pelo middleware) — as mesmas que a inscrição dentro da conta
 * vai respeitar. As outras mostram o que está gravado.
 *
 * Sem a tabela (045 não aplicada) devolve lista vazia e a home segue com o
 * texto do código (src/data/walks.ts).
 */

const lines = (value: string | null): string[] =>
  value ? value.split("\n").map(line => line.trim()).filter(Boolean) : [];

export const onRequestGet: PagesFunction<Env> = async context => {
  try {
    let rows: WalkSettingsRow[] = [];
    try {
      rows = (await readStoredSettings(context.env.DB)).walks;
    } catch (error) {
      console.warn("GET /api/walks: walk_settings ilegível (045 aplicada?):", error);
    }

    const current = getCurrentEdition(context.env);
    const window = getRegistrationWindow(context.env);
    const limits = getCapacityLimits(context.env);

    const walks = rows.map(row => {
      const isCurrent = row.event_year === current.year && row.walk === current.walk;
      let registration: {
        opensAt: string;
        closesAt: string;
        spots: number | null;
        priceCents: number | null;
      } | null = null;
      if (isCurrent && window.closesAt !== null) {
        registration = {
          opensAt: new Date(window.opensAt).toISOString(),
          closesAt: new Date(window.closesAt).toISOString(),
          spots: limits.maxRegistrationsNonStaff,
          priceCents: registrationPriceCents(context.env, false),
        };
      } else if (!isCurrent && row.registration_open_at && row.registration_close_at) {
        registration = {
          opensAt: row.registration_open_at,
          closesAt: row.registration_close_at,
          spots: row.max_registrations,
          priceCents: row.registration_cost_cents,
        };
      }
      return {
        year: row.event_year,
        walk: row.walk,
        isCurrent,
        editionLabel: row.edition_label,
        eventDate: row.event_date,
        arrivalDate: row.arrival_date,
        details: lines(row.details),
        scheduleArrival: lines(row.schedule_arrival),
        scheduleWalk: lines(row.schedule_walk),
        scheduleRoute: lines(row.schedule_route),
        scheduleClosing: lines(row.schedule_closing),
        // Textos do cartão: null = o texto de sempre (src/data/walks.ts).
        card: {
          name: row.card_name,
          tagline: row.card_tagline,
          description: row.card_description,
          motto: row.card_motto,
        },
        registration,
      };
    });

    return new Response(JSON.stringify({ walks }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        // Um minuto: o admin troca a data e a home acompanha logo.
        "Cache-Control": "public, max-age=60",
      },
    });
  } catch (error) {
    console.error("GET /api/walks falhou:", error);
    return serverError();
  }
};


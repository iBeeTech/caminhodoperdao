/// <reference types="@cloudflare/workers-types" />
import { AdminAuthEnv, authorizeAdminRequest } from "../../_utils/adminAuth";
import { ensureEditionCheckinTokens } from "../../_utils/checkin";
import { EventWalkEnv, getCurrentEdition } from "../../_utils/eventYear";
import {
  RegistrationEmailEnv,
  emSegundoPlano,
  reenviarEmailsQueFalharam,
} from "../../_utils/registrationEmail";

type Env = AdminAuthEnv & EventWalkEnv & RegistrationEmailEnv & { DB: D1Database };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

interface Row {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  status: string;
  sleep_at_monastery: number;
  pernoite_granted: number;
  is_staff: number;
  date_of_birth: string | null;
  allergy_medication_details: string | null;
  dietary_restriction_details: string | null;
  city: string | null;
  checked_in_at: string | null;
  checked_in_by: string | null;
  event_year: number | null;
  /** Caminhada (migration 040). Arquivo de 2026 é todo de agosto. */
  walk: string | null;
  /** 1 = veio de registrations_old (edição arquivada, somente leitura). */
  archived: number;
  /** Token do QR (migration 041). Só vem com `?current=1`; null no arquivo. */
  checkin_token?: string | null;
  /**
   * Quem fez a inscrição, quando foi a de um dependente (migration 046): nome e
   * e-mail da conta. NULL quando a própria pessoa se inscreveu (e no arquivo).
   */
  registered_by_name: string | null;
  registered_by_email: string | null;
  /** E-mail com o QR (migration 047). NULL no arquivo. */
  confirmation_email_sent_at: number | null;
  confirmation_email_attempts: number | null;
  confirmation_email_error: string | null;
}

// As colunas pedidas às duas tabelas. registrations_old nasceu de um
// `CREATE TABLE AS SELECT *` (migration 027), então tem exatamente as mesmas
// colunas da viva menos `user_id` — que não está nesta lista de propósito, é o
// único campo que não existe lá e faria o UNION falhar.
const COLUMNS = `id, name, phone, email, status, sleep_at_monastery, pernoite_granted, is_staff,
            date_of_birth, allergy_medication_details, dietary_restriction_details, city,
            checked_in_at, checked_in_by, event_year`;

// Quem inscreveu um dependente (migration 046). Subconsulta, e não JOIN, para
// `name`/`email` de COLUMNS continuarem sendo os da inscrição sem prefixo.
// registrations_old é anterior aos dependentes: lá vai NULL.
const REGISTERED_BY = `(SELECT u.name FROM users u WHERE u.id = registrations.registered_by_user_id) AS registered_by_name,
            (SELECT u.email FROM users u WHERE u.id = registrations.registered_by_user_id) AS registered_by_email`;
const NO_REGISTERED_BY = "NULL AS registered_by_name, NULL AS registered_by_email";

// E-mail com o QR (migration 047): só a tabela viva tem essas colunas.
const EMAIL_STATUS = `confirmation_email_sent_at, confirmation_email_attempts, confirmation_email_error`;
const NO_EMAIL_STATUS =
  "NULL AS confirmation_email_sent_at, NULL AS confirmation_email_attempts, NULL AS confirmation_email_error";

// GET /api/admin/registrations -> TODAS as inscrições (inclui staff) para a tela
// /admin/inscritos. O total bate com a tabela registrations; os callouts de pagos
// usam is_staff para contar só peregrinos.
//
// Devolve também event_year (migration 025), que é o que permite o filtro por
// edição na tela: sem ele, inscrições de anos diferentes ficam empilhadas na
// mesma lista sem jeito de separar.
//
// Devolve também id e a baixa do credenciamento (checked_in_at/by): é desta
// mesma lista que a aba Credenciamento vive, e o id é o que identifica a pessoa
// no POST /api/admin/checkin.
//
// `?include_archived=1` acrescenta as edições arquivadas em registrations_old
// (migration 027 levou as 747 inscrições de 2026 para lá, e é por isso que a
// tela de inscritos aparecia zerada).
//
// ⚠️ É OPT-IN, e não o padrão, por causa do Credenciamento: ele consome este
// mesmo endpoint e dá baixa com POST /api/admin/checkin, que escreve só em
// `registrations`. Se o arquivo entrasse por padrão, o credenciamento listaria
// 747 pessoas cujo check-in não gravaria nada — falha silenciosa, o pior tipo.
// Só a tela de inscritos, que é somente leitura, pede o arquivo.
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const auth = await authorizeAdminRequest(context.request, context.env);
  if (auth instanceof Response) return auth;

  const params = new URL(context.request.url).searchParams;
  const includeArchived = params.get("include_archived") === "1";

  // `?current=1`: só a caminhada em andamento, com o token do QR. É o que o
  // credenciamento usa — e o leitor guarda esta lista no celular para seguir
  // funcionando se o sinal cair no mosteiro. Sem o filtro, uma inscrição de
  // agosto apareceria na portaria da Quaresma.
  if (params.get("current") === "1") {
    const edition = getCurrentEdition(context.env);
    await ensureEditionCheckinTokens(context.env.DB, edition);
    const current = await context.env.DB.prepare(
      `SELECT ${COLUMNS}, walk, 0 AS archived, checkin_token, ${REGISTERED_BY} FROM registrations
        WHERE event_year = ?1 AND walk = ?2
        ORDER BY name COLLATE NOCASE`
    )
      .bind(edition.year, edition.walk)
      .all<Row>();
    return new Response(
      JSON.stringify({ edition, registrations: current.results ?? [] }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS },
      }
    );
  }

  // registrations_old só existe onde a migration 027 rodou. O deploy não aplica
  // migrations sozinho, então o banco de teste pode não ter a tabela — sem esta
  // checagem o UNION quebraria com "no such table" em vez de simplesmente não
  // trazer arquivo nenhum.
  const hasArchive =
    includeArchived &&
    Boolean(
      await context.env.DB.prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'registrations_old'"
      ).first()
    );

  // `walk` (migration 040) existe só na tabela viva: o arquivo de 2026 é
  // inteiro da caminhada de agosto, então ele recebe o valor fixo.
  const sql = hasArchive
    ? `SELECT ${COLUMNS}, walk, 0 AS archived, ${REGISTERED_BY}, ${EMAIL_STATUS} FROM registrations
       UNION ALL
       SELECT ${COLUMNS}, 'agosto' AS walk, 1 AS archived, ${NO_REGISTERED_BY}, ${NO_EMAIL_STATUS} FROM registrations_old
       ORDER BY name COLLATE NOCASE`
    : `SELECT ${COLUMNS}, walk, 0 AS archived, ${REGISTERED_BY}, ${EMAIL_STATUS} FROM registrations
       ORDER BY name COLLATE NOCASE`;

  let result;
  try {
    result = await context.env.DB.prepare(sql).all<Row>();
  } catch (error) {
    // Antes da migration 047 as colunas do e-mail não existem: a lista não
    // pode sumir por isso.
    if (!/no such column/i.test(String(error))) throw error;
    result = await context.env.DB.prepare(sql.split(EMAIL_STATUS).join(NO_EMAIL_STATUS)).all<Row>();
  }

  // Abrir a lista de inscritos também dá a volta no reenvio de e-mails que
  // falharam (migration 047), em segundo plano.
  await emSegundoPlano(context, reenviarEmailsQueFalharam(context.env));

  // A caminhada em andamento vai junto: é ela que a tela abre por padrão, mesmo
  // sem nenhuma inscrição ainda (a Quaresma 2027 nasce com zero inscritos).
  const edition = getCurrentEdition(context.env);

  return new Response(JSON.stringify({ edition, registrations: result.results ?? [] }), {
    status: 200,
    headers: { "Content-Type": "application/json", ...CORS },
  });
};

export const onRequestOptions: PagesFunction<Env> = async () =>
  new Response("OK", { status: 200, headers: CORS });

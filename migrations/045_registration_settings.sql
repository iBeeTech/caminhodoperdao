-- Caminhadas e inscrições configuradas pelo /admin/caminhadas, sem mexer em env
-- nem secret.
--
-- Pedido do organizador em 17/12/2026: controlar sozinho, por caminhada, a data
-- do evento e os horários mostrados no site, a data e a hora em que as
-- inscrições abrem e fecham, os valores e o número de vagas. Até aqui isso
-- vivia em vars do wrangler.toml (REGISTRATION_OPEN_AT, REGISTRATION_CLOSE_AT,
-- MAX_REGISTRATIONS, MAX_REGISTRATIONS_SLEEP, EVENT_YEAR, EVENT_WALK), na secret
-- REGISTRATION_COST e no código (src/data/walks.ts, landing.json).
--
-- As envs CONTINUAM valendo como padrão: campo NULL aqui = vale a env. Quem
-- aplica é o functions/api/_middleware.ts (ver _utils/registrationSettings.ts).
--
-- ⚠️ ORDEM DE APLICAÇÃO: só ADITIVA (duas tabelas novas + linhas iniciais). O
-- código novo funciona sem ela (cai nas envs e no texto do código), então a
-- ordem não quebra nada; a tela /admin/caminhadas só salva depois de aplicada.
-- Os valores iniciais abaixo são EXATAMENTE os que o site mostra em 17/12/2026,
-- para que aplicar a migration não mude nada na tela.
--
--   wrangler d1 execute caminhodoperdao-db --env production --remote \
--     --file migrations/045_registration_settings.sql

-- 1) Uma linha por edição: o par (ano, caminhada), o mesmo da migration 040.
--
-- - Datas do evento em 'AAAA-MM-DD'. `event_date` é o dia do Caminho (o que
--   aparece como "Data:" no cartão); `arrival_date` é a chegada/pernoite na
--   véspera, quando houver (agosto: sempre de sábado para domingo, no fim de
--   semana mais próximo de 02/08).
-- - `details`, `schedule_arrival`, `schedule_walk`, `schedule_route`,
--   `schedule_closing`: linhas de texto separadas por quebra de linha (cartão e
--   cronograma: chegada, dia do Caminho, percurso e encerramento).
-- - `card_name`, `card_tagline`, `card_description`, `card_motto`: textos do
--   cartão da caminhada na home. NULL = o texto de sempre (src/data/walks.ts).
-- - Datas da inscrição em ISO 8601 COM fuso (ex.: "2027-01-05T00:00:00-03:00"),
--   igual às envs: a tela grava sempre no horário de Brasília. As duas juntas
--   ou nenhuma (NULL = inscrição ainda não anunciada).
-- - Valores em CENTAVOS (a secret REGISTRATION_COST era em reais). NULL = vale
--   a secret. `registration_cost_monastery_cents` NULL = mesmo da inscrição.
-- - `max_registrations_sleep` 0 = esta caminhada não oferece pernoite.
CREATE TABLE IF NOT EXISTS walk_settings (
  event_year INTEGER NOT NULL,
  walk TEXT NOT NULL CHECK (walk IN ('agosto', 'quaresma', 'advento')),
  edition_label TEXT,
  event_date TEXT,
  arrival_date TEXT,
  details TEXT,
  schedule_arrival TEXT,
  schedule_walk TEXT,
  schedule_route TEXT,
  schedule_closing TEXT,
  card_name TEXT,
  card_tagline TEXT,
  card_description TEXT,
  card_motto TEXT,
  registration_open_at TEXT,
  registration_close_at TEXT,
  registration_cost_cents INTEGER CHECK (registration_cost_cents > 0),
  registration_cost_monastery_cents INTEGER CHECK (registration_cost_monastery_cents > 0),
  max_registrations INTEGER CHECK (max_registrations >= 0),
  max_registrations_sleep INTEGER CHECK (max_registrations_sleep >= 0),
  updated_at INTEGER NOT NULL,
  updated_by TEXT,
  PRIMARY KEY (event_year, walk),
  CHECK ((registration_open_at IS NULL) = (registration_close_at IS NULL))
);

-- 2) Ajustes gerais, chave → valor. Por ora só a caminhada em andamento:
--    'current_event_year' e 'current_walk' (no lugar de EVENT_YEAR/EVENT_WALK).
--    Sem as duas linhas, valem as envs.
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);

-- 3) Valores iniciais: o que o site mostra hoje (src/data/walks.ts e o
--    cronograma de agosto em landing.json, PR #14). O valor da inscrição fica
--    NULL de propósito: continua valendo a secret REGISTRATION_COST até o
--    organizador digitar um valor na tela.
--    INSERT OR IGNORE: rodar de novo não apaga o que já foi editado na tela.
INSERT OR IGNORE INTO walk_settings (
  event_year, walk, edition_label, event_date, arrival_date, details,
  schedule_arrival, schedule_walk, registration_open_at, registration_close_at,
  registration_cost_cents, registration_cost_monastery_cents, max_registrations,
  max_registrations_sleep, updated_at, updated_by
) VALUES (
  2027, 'quaresma', '1ª', '2027-03-06', NULL,
  'Credenciamento no Mosteiro de Claraval às 23h.' || char(10) ||
  'Saída à meia-noite: a caminhada é feita durante a noite.' || char(10) ||
  'Não há pernoite no mosteiro nesta caminhada.',
  NULL, NULL,
  '2027-01-05T00:00:00-03:00', '2027-02-05T23:59:59-03:00',
  NULL, NULL, 130, 0,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000, 'migration 045'
);

INSERT OR IGNORE INTO walk_settings (
  event_year, walk, edition_label, event_date, arrival_date, details,
  schedule_arrival, schedule_walk, registration_open_at, registration_close_at,
  registration_cost_cents, registration_cost_monastery_cents, max_registrations,
  max_registrations_sleep, updated_at, updated_by
) VALUES (
  2027, 'agosto', '20ª', '2027-08-01', '2027-07-31', NULL,
  '17h - Chegada permitida aos participantes que irão pernoitar no Mosteiro' || char(10) ||
  '19h - Jantar comunitário' || char(10) ||
  '20h - Recolhimento para descanso',
  '2h - Despertar' || char(10) ||
  '3h - Início do credenciamento' || char(10) ||
  '3h - Café da manhã' || char(10) ||
  '3h30 - Preparação espiritual e recolhimento em SILÊNCIO' || char(10) ||
  'Momento de oração e escuta das orientações do Caminho.' || char(10) ||
  'Solicita-se a todos manter o silêncio a partir deste horário.' || char(10) ||
  '4h - Saída pontual em procissão para o primeiro trecho do Caminho',
  NULL, NULL, NULL, NULL, NULL, NULL,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000, 'migration 045'
);

-- Advento: ainda sem data nem detalhes ("Em preparação" no site).
INSERT OR IGNORE INTO walk_settings (event_year, walk, updated_at, updated_by)
VALUES (2027, 'advento', CAST(strftime('%s', 'now') AS INTEGER) * 1000, 'migration 045');

-- 046: dependentes — uma conta inscreve outras pessoas.
--
-- Pedido do organizador (17/12/2026): desde que a inscrição passou a exigir
-- login, muitos idosos não conseguem se inscrever sozinhos. Uma pessoa com
-- conta cadastra "dependentes" (filha cadastra a mãe, neto cadastra os avós) e
-- faz a inscrição de quem ela escolher, indo junto ou não.
--
-- ⚠️ A regra "1 CPF por caminhada" NÃO muda: a inscrição de um dependente é uma
-- linha comum em `registrations`, com o CPF dele, e o índice único
-- idx_registrations_cpf_encrypted (migration 040) continua barrando a segunda
-- inscrição do mesmo CPF — feita por outra conta ou pela própria pessoa.
--
-- ⚠️ ORDEM: só ADITIVA (tabela nova e colunas nulas). Aplicar ANTES de publicar
-- o código que a usa:
--   wrangler d1 execute caminhodoperdao-db --remote --file=migrations/046_dependents.sql
-- (numerada 046 porque outra frente pode criar a 045; a ordem entre as duas
-- não importa, elas não tocam nas mesmas colunas.)

-- 1) As pessoas que cada conta cadastrou.
--
-- O CPF é guardado cifrado, igual ao de `users` e `registrations`, e nunca volta
-- inteiro para o navegador. Endereço próprio é opcional: o caso comum é morar
-- com quem cadastra (same_address_as_owner = 1), e aí o endereço sai do
-- cadastro do titular na hora da inscrição.
--
-- consent_declared_at: quando o titular declarou ter autorização da pessoa (ou
-- ser o responsável legal, se for menor) para cadastrá-la. Sem isso, não há
-- dependente.
CREATE TABLE IF NOT EXISTS dependents (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  cpf_encrypted TEXT NOT NULL,
  date_of_birth TEXT NOT NULL,
  gender TEXT,
  phone TEXT,
  same_address_as_owner INTEGER NOT NULL DEFAULT 1,
  cep TEXT,
  address TEXT,
  number TEXT,
  complement TEXT,
  city TEXT,
  state TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  has_allergy_medication INTEGER NOT NULL DEFAULT 0,
  allergy_medication_details TEXT,
  has_dietary_restriction INTEGER NOT NULL DEFAULT 0,
  dietary_restriction_details TEXT,
  consent_declared_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- A mesma pessoa não aparece duas vezes na lista de uma conta. Duas contas
-- diferentes podem cadastrar a mesma pessoa (dois netos, a mesma avó): quem
-- barra a inscrição dupla é o índice do CPF em `registrations`.
CREATE UNIQUE INDEX IF NOT EXISTS idx_dependents_owner_cpf
  ON dependents (owner_user_id, cpf_encrypted);

-- 2) Quem fez a inscrição de um dependente.
--
-- registered_by_user_id: a conta que inscreveu (e paga, cancela, transfere e vê
-- o QR). dependent_id: o cadastro de onde vieram os dados.
--
-- user_id continua sendo "a conta DONA desta pessoa": fica NULL numa inscrição
-- de dependente (a pessoa não tem conta, ou tem e não foi ela quem se
-- inscreveu). Por isso nada que busca "a minha inscrição" por user_id enxerga a
-- inscrição de um dependente.
ALTER TABLE registrations ADD COLUMN registered_by_user_id TEXT;
ALTER TABLE registrations ADD COLUMN dependent_id TEXT;

CREATE INDEX IF NOT EXISTS idx_registrations_registered_by
  ON registrations (registered_by_user_id, event_year, walk);

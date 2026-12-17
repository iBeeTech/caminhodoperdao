-- Três caminhadas por ano e "Esqueci minha senha" do peregrino.
--
-- Decidido em 17/12/2026 com o Padre: além da caminhada de agosto (perto do
-- dia 02, São Francisco de Assis e Perdão), passam a existir mais duas, também
-- pela rota do Caminho do Perdão: uma perto da Quaresma (a 1ª é em 06/03/2027)
-- e uma no Advento. Até aqui o banco só sabia distinguir edições pelo ANO —
-- `event_year`, migration 025 —, e duas caminhadas no mesmo ano viravam a
-- mesma edição: o mesmo CPF não conseguiria se inscrever em março e em agosto.
--
-- ⚠️ ORDEM DE APLICAÇÃO: esta migration é só ADITIVA (colunas com default e
-- troca de índice), então é segura com o código antigo no ar. Aplique-a em
-- produção ANTES de publicar o código que a usa — o código novo filtra por
-- `walk` e quebraria num banco sem a coluna.
--
--   wrangler d1 execute caminhodoperdao-db --env production --remote \
--     --file migrations/040_walks_and_pilgrim_password_reset.sql

-- 1) A caminhada de cada inscrição: 'agosto' | 'quaresma' | 'advento'.
--
-- Default 'agosto' porque tudo o que existe hoje é da caminhada de agosto. É a
-- mesma lógica do DEFAULT 2026 da migration 025: impede NULL (que furaria o
-- índice único abaixo em silêncio) e NÃO substitui gravar o valor explícito —
-- quem insere inscrição passa `walk` a partir da env EVENT_WALK.
ALTER TABLE registrations ADD COLUMN walk TEXT NOT NULL DEFAULT 'agosto';

-- 2) A regra "1 CPF por edição" passa a ser por (CPF, ano, caminhada).
--
-- Recriar é seguro: o índice antigo já garantia (cpf, ano) único, então
-- (cpf, ano, 'agosto') também é — a criação não pode falhar por duplicata.
DROP INDEX IF EXISTS idx_registrations_cpf_encrypted;

CREATE UNIQUE INDEX idx_registrations_cpf_encrypted
  ON registrations (cpf_encrypted, event_year, walk)
  WHERE cpf_encrypted IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_registrations_edition
  ON registrations (event_year, walk);

-- 3) Transferência de inscrição: a vaga é de uma caminhada específica.
ALTER TABLE registration_transfers ADD COLUMN walk TEXT NOT NULL DEFAULT 'agosto';

-- 4) Acolhimento: quem abre a casa em agosto não necessariamente abre em março.
--    Uma oferta por (pessoa, ano, caminhada).
ALTER TABLE hosting_offers ADD COLUMN walk TEXT NOT NULL DEFAULT 'agosto';

DROP INDEX IF EXISTS idx_hosting_offers_user_year;

CREATE UNIQUE INDEX IF NOT EXISTS idx_hosting_offers_user_edition
  ON hosting_offers (user_id, event_year, walk);

-- 5) "Esqueci minha senha" do peregrino reaproveita a tabela de desafios do
--    admin (migration 024). A coluna separa os dois públicos.
--
-- ⚠️ Sem ela, um código pedido na tela do PEREGRINO poderia ser trocado na tela
-- do ADMIN quando a mesma pessoa tem as duas contas com o mesmo e-mail (existe:
-- ver "Auditoria: admin e peregrino com o mesmo e-mail" no Planning.md). O
-- default 'admin' mantém os desafios já existentes onde nasceram.
ALTER TABLE password_otp_challenges ADD COLUMN scope TEXT NOT NULL DEFAULT 'admin';

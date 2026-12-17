-- Mapa /peregrinos com foto, nome e medalhas.
--
-- O consentimento da 042 (show_on_map) prometia "nome, foto, e-mail e endereço
-- não aparecem". Por isso a foto e o nome têm um consentimento PRÓPRIO, com
-- texto novo: quem marcou o mapa na versão antiga continua só sendo contado na
-- cidade até aceitar o texto novo.
--
-- map_public_id é o identificador que vai na URL pública da foto. Não é o id
-- do usuário: é aleatório, nasce quando a pessoa aceita e é apagado quando ela
-- desliga, para que um link antigo da foto pare de funcionar.
--
-- Aplicar: wrangler d1 execute caminhodoperdao-db --remote --file=migrations/044_pilgrim_map_profiles.sql

ALTER TABLE users ADD COLUMN map_show_profile INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN map_profile_consent_at INTEGER;
ALTER TABLE users ADD COLUMN map_public_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_map_public_id ON users(map_public_id);

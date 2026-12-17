-- QR code de credenciamento (Planning.md, bloco 4).
--
-- Decidido em 17/12/2026, para a 1ª Caminhada Quaresmal (06/03/2027): o
-- credenciamento é às 23h no Mosteiro de Claraval, com até 130 pessoas, e a
-- equipe passa a ler um QR code no celular em vez de procurar nome na lista.
--
-- O QR leva só um TOKEN opaco e aleatório — nunca CPF, nome ou id. Se a foto do
-- código circular no WhatsApp, ela não revela nada da pessoa; e na transferência
-- da vaga o token é trocado, então o código antigo deixa de valer.
--
-- A baixa continua nas colunas da migration 023 (checked_in_at/checked_in_by):
-- ler o QR e clicar em "Credenciar" na lista dão exatamente a mesma baixa.
--
-- ⚠️ ORDEM DE APLICAÇÃO: só ADITIVA (coluna nullable + índice), segura com o
-- código antigo no ar. Aplique em produção ANTES de publicar o código que a usa
-- (o código novo lê e grava `checkin_token`):
--
--   wrangler d1 execute caminhodoperdao-db --env production --remote \
--     --file migrations/041_checkin_token.sql

ALTER TABLE registrations ADD COLUMN checkin_token TEXT;

-- Inscrições que já existem ganham o token agora. randomblob() é avaliado linha
-- a linha. Quem for criado depois ganha o token no código (ensureCheckinToken),
-- na primeira vez em que o QR ou a lista do credenciamento for pedida.
UPDATE registrations
   SET checkin_token = lower(hex(randomblob(16)))
 WHERE checkin_token IS NULL;

-- Único: dois peregrinos com o mesmo código seria a mesma pessoa na portaria.
-- NULL não colide em índice único do SQLite, então linhas ainda sem token
-- convivem sem problema.
CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_checkin_token
  ON registrations (checkin_token);

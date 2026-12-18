-- 047: controle do e-mail "inscrição confirmada" (com o QR do credenciamento).
--
-- Pedido do organizador (18/12/2026): reenviar o e-mail quando o envio falhar,
-- sozinho e por um botão no admin. Para isso o banco precisa saber se o e-mail
-- daquela inscrição já saiu, quantas vezes foi tentado e quando.
--
-- - confirmation_email_sent_at: quando o Resend aceitou o e-mail (ms). NULL =
--   ainda não saiu.
-- - confirmation_email_attempts: tentativas desde a última confirmação. 0 =
--   nunca tentado. Linhas pagas ANTES desta migration ficam com 0 e por isso o
--   reenvio automático não mexe nelas (ninguém recebe e-mail velho do nada); o
--   botão do admin manda para essas também.
-- - confirmation_email_last_attempt_at: última tentativa (ms), para o reenvio
--   automático esperar entre uma tentativa e outra.
-- - confirmation_email_error: motivo da última falha (ex.: "resend_500"), para
--   o admin ver por que não saiu.
-- - confirmation_email_reason: por que a vaga foi confirmada ("pagamento",
--   "transferencia", "equipe", "cortesia"), para o reenvio repetir a mesma
--   frase de abertura (quem recebeu uma transferência não pagou PIX).
--
-- ⚠️ ORDEM: só ADITIVA (colunas nulas ou com padrão). Aplicar ANTES de publicar
-- o código que a usa:
--   wrangler d1 execute caminhodoperdao-db --remote --file=migrations/047_confirmation_email.sql

ALTER TABLE registrations ADD COLUMN confirmation_email_sent_at INTEGER;
ALTER TABLE registrations ADD COLUMN confirmation_email_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE registrations ADD COLUMN confirmation_email_last_attempt_at INTEGER;
ALTER TABLE registrations ADD COLUMN confirmation_email_error TEXT;
ALTER TABLE registrations ADD COLUMN confirmation_email_reason TEXT;

-- O reenvio automático procura e-mails pagos que falharam; sem índice, seria
-- uma varredura da tabela inteira a cada aviso da Woovi.
CREATE INDEX IF NOT EXISTS idx_registrations_confirmation_email
  ON registrations(confirmation_email_sent_at, confirmation_email_attempts)
  WHERE status = 'PAID';

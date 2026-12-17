-- 043: número de inscrição sem repetição + pagamento que chega depois do cancelamento.
--
-- 1) Número de inscrição único. A migration 006 já criou um índice único
--    (idx_registration_number). Este garante a regra com outro nome, para o
--    caso de o banco ter ficado só com o índice comum da 003. Se a 006 rodou,
--    é um índice a mais e nada muda.
--
--    ANTES DE APLICAR, esta consulta precisa voltar vazia (senão o índice não
--    é criado e a migration falha):
--      SELECT registration_number, COUNT(*) FROM registrations
--       WHERE registration_number IS NOT NULL
--       GROUP BY registration_number HAVING COUNT(*) > 1;
CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_number_unique
  ON registrations(registration_number)
  WHERE registration_number IS NOT NULL;

-- 2) PIX pago numa inscrição já CANCELADA. A vaga pode já ser de outra pessoa,
--    então o webhook não reativa sozinho: marca aqui e a organização decide no
--    admin (/admin/inscritos) entre reativar e estornar.
ALTER TABLE registrations ADD COLUMN late_payment_ref TEXT;
ALTER TABLE registrations ADD COLUMN late_payment_at TEXT;
-- 'reativada' | 'estorno'
ALTER TABLE registrations ADD COLUMN late_payment_resolution TEXT;
ALTER TABLE registrations ADD COLUMN late_payment_resolved_at TEXT;
ALTER TABLE registrations ADD COLUMN late_payment_resolved_by TEXT;

CREATE INDEX IF NOT EXISTS idx_registrations_late_payment
  ON registrations(late_payment_at)
  WHERE late_payment_at IS NOT NULL;

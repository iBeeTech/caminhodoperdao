-- 048: PIX de teste de R$ 1,00 (pedido do organizador, 18/12/2026).
--
-- "Eu queria implementar um pagamento de 1 real só para meu usuário e usuários
-- que eu ligar uma flag (switch no /admin) para que eles possam testar também
-- se o pagamento está dando certo."
--
-- - enrollment_bypass.test_payment: 1 = este e-mail é TESTADOR. Paga R$ 1,00
--   em toda inscrição que fizer (a dele e a de quem ele inscreve) e se inscreve
--   fora das datas de inscrição. Só o admin geral liga e desliga, em
--   /admin/sistema. A chave mora na lista de exceção porque testar com as
--   inscrições encerradas já exige estar nela.
-- - registrations.test_payment: 1 = a cobrança desta inscrição foi gerada com
--   o valor de teste. Inscrição de teste paga ganha número "T-001-2027-Q", fora
--   da sequência de verdade (o primeiro peregrino continua sendo o 001).
--
-- ⚠️ ORDEM: só ADITIVA. Aplicar ANTES de publicar o código que a usa:
--   wrangler d1 execute caminhodoperdao-db --remote --file=migrations/048_test_payment.sql

ALTER TABLE enrollment_bypass ADD COLUMN test_payment INTEGER NOT NULL DEFAULT 0;
ALTER TABLE registrations ADD COLUMN test_payment INTEGER NOT NULL DEFAULT 0;

-- 049: aceite dos Termos de Uso e da Política de Privacidade (29/12/2026).
--
-- A LGPD (art. 8º, § 2º) põe em quem coleta o dado a obrigação de provar o
-- consentimento. Uma linha por conta e por versão do texto: quando o texto
-- muda, o aceite antigo continua guardado.
--
-- A versão atual fica em src/data/termos.ts.
--
-- ⚠️ ORDEM: só ADITIVA. Aplicar ANTES de publicar o código que a usa:
--   wrangler d1 execute caminhodoperdao-db --env production --remote --file=migrations/049_terms_acceptance.sql
CREATE TABLE IF NOT EXISTS terms_acceptances (
  user_id TEXT NOT NULL,
  version TEXT NOT NULL,
  accepted_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, version)
);

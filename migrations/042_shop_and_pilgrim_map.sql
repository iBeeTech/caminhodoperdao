-- Loja do Caminho do Perdão (bloco 10 do Planning.md) e mapa /peregrinos
-- (bloco 6).
--
-- ⚠️ NUMERAÇÃO: 040 é do PR #1 (caminhadas), 041 é do PR #3 (QR de
-- credenciamento, 041_checkin_token.sql). Esta é a 042: aplique depois das duas.
--
-- ⚠️ ORDEM DE APLICAÇÃO: só ADITIVA (tabelas novas e duas colunas com default),
-- segura com o código antigo no ar. Aplique em produção ANTES de publicar o
-- código que a usa:
--
--   wrangler d1 execute caminhodoperdao-db --env production --remote \
--     --file migrations/042_shop_and_pilgrim_map.sql
--
-- NÃO cria produto nenhum. O catálogo nasce vazio e é a organização que
-- cadastra pelo /admin/loja. Para testar localmente há o
-- `seed-loja-exemplo.sql` (produtos FICTÍCIOS, nunca rodar em produção).

-- ===================================================================
-- LOJA
-- ===================================================================
--
-- Decisões (17/12/2026), na falta de resposta às perguntas do bloco 10:
--
-- - Só retirada no evento (decidido em 04/08/2026). A tela diz isso ANTES do
--   pagamento e a pessoa marca que entendeu.
-- - Exige conta. Dentro da conta o pedido fica em "Meus pedidos" e o
--   comprovante não vira suporte no WhatsApp.
-- - Estoque opcional por variação. `stock_qty` é o SALDO DISPONÍVEL: o pedido
--   pendente já desconta (reserva) e o vencimento do PIX devolve, a mesma
--   resposta que a inscrição deu para a vaga. NULL = sem controle (pré-venda).
-- - Só PIX da Woovi, como a inscrição. O cartão entra depois da Quaresma.

CREATE TABLE IF NOT EXISTS shop_product (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  -- Chave no R2 (binding PHOTOS, prefixo "loja/"). O binário nunca vai no D1.
  image_key TEXT,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  is_active INTEGER NOT NULL DEFAULT 0,
  -- Ordem na vitrine: menor primeiro.
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Produto sem variação tem UMA linha, com label ''. Assim a consulta é sempre
-- a mesma, com ou sem variação.
CREATE TABLE IF NOT EXISTS shop_variant (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES shop_product (id),
  label TEXT NOT NULL,
  -- Saldo disponível. NULL = sem controle (pré-venda). Nunca abaixo de zero
  -- pela loja: a reserva só desconta quando há saldo.
  stock_qty INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  -- Variação "apagada" pelo admin. Não sai do banco porque pedidos antigos
  -- apontam para ela.
  is_active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (product_id, label)
);

CREATE INDEX IF NOT EXISTS idx_shop_variant_product ON shop_variant (product_id);

CREATE TABLE IF NOT EXISTS shop_order (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  email TEXT NOT NULL,
  -- Edição em que o pedido é retirado: a caminhada em andamento na compra.
  event_year INTEGER NOT NULL,
  walk TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PAID', 'CANCELED')),
  payment_provider TEXT NOT NULL DEFAULT 'woovi',
  payment_ref TEXT NOT NULL UNIQUE,
  correlation_id TEXT,
  provider_charge_id TEXT,
  qr_code_text TEXT,
  qr_code_image TEXT,
  payment_expires_at TEXT,
  -- Sem coluna de forma de entrega: é sempre retirada no evento.
  picked_up_at TEXT,
  picked_up_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT,
  canceled_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_shop_order_user ON shop_order (user_id);
CREATE INDEX IF NOT EXISTS idx_shop_order_status ON shop_order (status);
CREATE INDEX IF NOT EXISTS idx_shop_order_correlation ON shop_order (correlation_id);
CREATE INDEX IF NOT EXISTS idx_shop_order_charge ON shop_order (provider_charge_id);
CREATE INDEX IF NOT EXISTS idx_shop_order_edition ON shop_order (event_year, walk);

CREATE TABLE IF NOT EXISTS shop_order_item (
  order_id TEXT NOT NULL REFERENCES shop_order (id),
  variant_id TEXT NOT NULL REFERENCES shop_variant (id),
  qty INTEGER NOT NULL CHECK (qty > 0),
  -- Copiados no momento da compra: se o produto mudar de nome ou de preço, o
  -- pedido antigo continua contando a história certa.
  product_name TEXT NOT NULL,
  variant_label TEXT NOT NULL,
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents > 0),
  PRIMARY KEY (order_id, variant_id)
);

-- ===================================================================
-- MAPA /peregrinos
-- ===================================================================
--
-- O bloco 6 pede consentimento ESPECÍFICO e opt-in. Ninguém entra no mapa por
-- já ter conta ou inscrição: a pessoa marca no /perfil. O padrão é DESLIGADO,
-- e as contas que já existem ficam fora até marcarem.
--
-- O mapa mostra só a CIDADE AGREGADA ("12 peregrinos de Franca/SP"), sem nome,
-- foto ou endereço, e o ponto fica no centro da cidade (coordenadas do IBGE),
-- nunca perto da casa de ninguém.
ALTER TABLE users ADD COLUMN show_on_map INTEGER NOT NULL DEFAULT 0;
-- Quando a pessoa marcou: prova do consentimento. Volta a NULL quando desmarca.
ALTER TABLE users ADD COLUMN map_consent_at INTEGER;

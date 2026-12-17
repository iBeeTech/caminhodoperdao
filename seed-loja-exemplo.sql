-- ⚠️ DADOS DE EXEMPLO — SÓ PARA TESTE LOCAL OU NO PREVIEW. NUNCA RODAR EM PRODUÇÃO.
--
-- Produtos, preços e estoques INVENTADOS, para ver a Loja funcionando sem
-- depender da organização. Os nomes começam com "[EXEMPLO]" para não haver
-- dúvida se aparecerem em algum lugar. Os produtos de verdade são cadastrados
-- pelo /admin/loja.
--
--   wrangler d1 execute caminhodoperdao-db-test --env preview --remote --file seed-loja-exemplo.sql
--   (ou --local para o banco do wrangler dev)
--
-- Para apagar depois:
--   DELETE FROM shop_variant WHERE product_id LIKE 'exemplo-%';
--   DELETE FROM shop_product WHERE id LIKE 'exemplo-%';

INSERT OR IGNORE INTO shop_product (id, slug, name, description, price_cents, is_active, sort_order)
VALUES
  ('exemplo-camiseta', 'exemplo-camiseta', '[EXEMPLO] Camiseta', 'Produto fictício para teste. Com tamanhos e estoque.', 1000, 1, 1),
  ('exemplo-caneca', 'exemplo-caneca', '[EXEMPLO] Caneca', 'Produto fictício para teste. Sem variação, em pré-venda (sem limite de estoque).', 500, 1, 2),
  ('exemplo-terco', 'exemplo-terco', '[EXEMPLO] Terço', 'Produto fictício para teste. Uma cor já esgotada.', 300, 1, 3);

INSERT OR IGNORE INTO shop_variant (id, product_id, label, stock_qty, sort_order, is_active)
VALUES
  ('exemplo-camiseta-p', 'exemplo-camiseta', 'P', 5, 0, 1),
  ('exemplo-camiseta-m', 'exemplo-camiseta', 'M', 2, 1, 1),
  ('exemplo-camiseta-g', 'exemplo-camiseta', 'G', 10, 2, 1),
  ('exemplo-caneca-unica', 'exemplo-caneca', '', NULL, 0, 1),
  ('exemplo-terco-azul', 'exemplo-terco', 'Azul', 3, 0, 1),
  ('exemplo-terco-marrom', 'exemplo-terco', 'Marrom', 0, 1, 1);

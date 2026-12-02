-- =====================================================================
--  Mercado Bom Preço - Banco de dados MySQL (8.0.16 ou superior)
--
--  Este script:
--    1) APAGA e recria o banco "mercado"  (cuidado: remove os dados existentes dele)
--    2) cria as tabelas, chaves e restrições
--    3) insere os dados de demonstração
--
--  Pode ser executado quantas vezes quiser para "resetar" o banco.
-- =====================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';   -- datas gravadas em UTC (a aplicação converte para o horário local)

DROP DATABASE IF EXISTS mercado;
CREATE DATABASE mercado CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE mercado;

-- ---------------------------------------------------------------------
--  TABELAS
-- ---------------------------------------------------------------------
CREATE TABLE categorias (
    id     INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nome   VARCHAR(40)  NOT NULL,
    emoji  VARCHAR(32)  NOT NULL DEFAULT '🛒',
    PRIMARY KEY (id),
    UNIQUE KEY uq_categorias_nome (nome),
    CONSTRAINT ck_categorias_nome CHECK (CHAR_LENGTH(TRIM(nome)) >= 2)
) ENGINE=InnoDB;

CREATE TABLE produtos (
    id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nome            VARCHAR(80)  NOT NULL,
    descricao       VARCHAR(300) NOT NULL DEFAULT '',
    categoria_id    INT UNSIGNED NOT NULL,
    preco_centavos  INT UNSIGNED NOT NULL,
    promo_centavos  INT UNSIGNED NULL,
    unidade         ENUM('un','kg','L','pct','dz') NOT NULL,
    estoque         INT UNSIGNED NOT NULL DEFAULT 0,
    emoji           VARCHAR(32)  NOT NULL DEFAULT '🛒',
    ativo           TINYINT(1)   NOT NULL DEFAULT 1,
    criado_em       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_produtos_categoria (categoria_id),
    KEY idx_produtos_nome (nome),
    CONSTRAINT fk_produtos_categoria FOREIGN KEY (categoria_id)
        REFERENCES categorias (id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_produtos_nome  CHECK (CHAR_LENGTH(TRIM(nome)) >= 2),
    CONSTRAINT ck_produtos_preco CHECK (preco_centavos > 0),
    CONSTRAINT ck_produtos_promo CHECK (promo_centavos IS NULL OR (promo_centavos > 0 AND promo_centavos < preco_centavos)),
    CONSTRAINT ck_produtos_ativo CHECK (ativo IN (0, 1))
) ENGINE=InnoDB;

CREATE TABLE pedidos (
    id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
    cliente_nome    VARCHAR(80)  NOT NULL,
    telefone        VARCHAR(11)  NOT NULL,
    endereco        VARCHAR(200) NOT NULL,
    pagamento       ENUM('pix','cartao','dinheiro') NOT NULL,
    status          ENUM('novo','em_separacao','entregue','cancelado') NOT NULL DEFAULT 'novo',
    total_centavos  INT UNSIGNED NOT NULL DEFAULT 0,
    criado_em       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_pedidos_status (status),
    CONSTRAINT ck_pedidos_cliente CHECK (CHAR_LENGTH(TRIM(cliente_nome)) >= 3)
) ENGINE=InnoDB;

CREATE TABLE pedido_itens (
    id                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
    pedido_id            INT UNSIGNED NOT NULL,
    produto_id           INT UNSIGNED NOT NULL,
    quantidade           INT UNSIGNED NOT NULL,
    preco_unit_centavos  INT UNSIGNED NOT NULL,
    PRIMARY KEY (id),
    KEY idx_itens_pedido (pedido_id),
    KEY idx_itens_produto (produto_id),
    CONSTRAINT fk_itens_pedido  FOREIGN KEY (pedido_id)  REFERENCES pedidos (id)  ON DELETE CASCADE  ON UPDATE CASCADE,
    CONSTRAINT fk_itens_produto FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_itens_qtd   CHECK (quantidade > 0),
    CONSTRAINT ck_itens_preco CHECK (preco_unit_centavos > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
--  DADOS DE DEMONSTRAÇÃO
-- ---------------------------------------------------------------------
INSERT INTO categorias (id, nome, emoji) VALUES
  (1, 'Hortifruti', '🥬'), (2, 'Padaria', '🍞'), (3, 'Açougue', '🥩'), (4, 'Laticínios', '🧀'),
  (5, 'Bebidas', '🥤'),    (6, 'Mercearia', '🍚'), (7, 'Limpeza', '🧽'), (8, 'Higiene', '🧴');

-- (nome, descrição, categoria_id, preço em centavos, promoção em centavos, unidade, estoque, emoji)
INSERT INTO produtos (nome, descricao, categoria_id, preco_centavos, promo_centavos, unidade, estoque, emoji) VALUES
  ('Banana Prata', 'Banana prata fresca, vendida por quilo.', 1, 699, 549, 'kg', 80, '🍌'),
  ('Maçã Fuji', 'Maçã Fuji doce e crocante.', 1, 990, NULL, 'kg', 60, '🍎'),
  ('Tomate Italiano', 'Ótimo para molhos e saladas.', 1, 849, NULL, 'kg', 45, '🍅'),
  ('Alface Crespa', 'Alface fresca, colhida no dia.', 1, 350, NULL, 'un', 30, '🥬'),
  ('Cenoura', 'Cenoura selecionada.', 1, 599, NULL, 'kg', 50, '🥕'),
  ('Laranja Pera', 'Laranja ideal para suco.', 1, 499, NULL, 'kg', 70, '🍊'),
  ('Batata Inglesa', 'Batata lavada, tipo especial.', 1, 650, NULL, 'kg', 55, '🥔'),
  ('Abacate', 'Abacate maduro, unidade.', 1, 790, NULL, 'un', 20, '🥑'),
  ('Pão Francês', 'Assado várias vezes ao dia.', 2, 1690, NULL, 'kg', 40, '🥖'),
  ('Pão de Forma Tradicional 500g', 'Fatiado, macio.', 2, 849, NULL, 'un', 35, '🍞'),
  ('Bolo de Cenoura', 'Bolo caseiro com cobertura de chocolate.', 2, 1290, NULL, 'un', 0, '🍰'),
  ('Croissant', 'Croissant folhado amanteigado.', 2, 450, NULL, 'un', 25, '🥐'),
  ('Panetone Frutas 500g', 'Panetone com frutas cristalizadas (item sazonal).', 2, 2490, NULL, 'un', 15, '🎄'),
  ('Contrafilé', 'Corte bovino para grelha.', 3, 4990, 4490, 'kg', 25, '🥩'),
  ('Peito de Frango', 'Peito de frango sem osso, resfriado.', 3, 1890, NULL, 'kg', 40, '🍗'),
  ('Linguiça Toscana', 'Linguiça suína para churrasco.', 3, 2190, NULL, 'kg', 30, '🌭'),
  ('Carne Moída', 'Carne moída de primeira.', 3, 3290, NULL, 'kg', 28, '🍖'),
  ('Leite Integral 1L', 'Leite UHT integral.', 4, 549, NULL, 'un', 120, '🥛'),
  ('Queijo Mussarela 200g', 'Mussarela fatiada.', 4, 1490, NULL, 'un', 40, '🧀'),
  ('Manteiga 200g', 'Manteiga com sal.', 4, 1290, NULL, 'un', 35, '🧈'),
  ('Iogurte Natural 170g', 'Iogurte natural integral.', 4, 329, NULL, 'un', 60, '🍦'),
  ('Ovos Brancos', 'Dúzia de ovos brancos grandes.', 4, 1390, NULL, 'dz', 50, '🥚'),
  ('Refrigerante Cola 2L', 'Refrigerante sabor cola.', 5, 999, 799, 'un', 70, '🥤'),
  ('Suco de Laranja 1L', 'Suco integral, sem açúcar.', 5, 890, NULL, 'un', 40, '🧃'),
  ('Água Mineral 1,5L', 'Água mineral sem gás.', 5, 299, NULL, 'un', 150, '💧'),
  ('Cerveja Lata 350ml', 'Cerveja pilsen gelada.', 5, 399, NULL, 'un', 200, '🍺'),
  ('Arroz Branco 5kg', 'Arroz agulhinha tipo 1.', 6, 2990, NULL, 'un', 60, '🍚'),
  ('Feijão Carioca 1kg', 'Feijão carioca tipo 1.', 6, 899, NULL, 'un', 70, '🫘'),
  ('Macarrão Espaguete 500g', 'Massa de sêmola.', 6, 479, NULL, 'un', 90, '🍝'),
  ('Óleo de Soja 900ml', 'Óleo de soja refinado.', 6, 799, NULL, 'un', 80, '🫒'),
  ('Açúcar Refinado 1kg', 'Açúcar refinado.', 6, 499, NULL, 'un', 100, '🍬'),
  ('Café Torrado 500g', 'Café torrado e moído, sabor intenso.', 6, 1990, 1690, 'un', 45, '☕'),
  ('Biscoito Recheado 130g', 'Biscoito sabor chocolate.', 6, 349, NULL, 'un', 100, '🍪'),
  ('Chocolate ao Leite 90g', 'Barra de chocolate ao leite.', 6, 699, NULL, 'un', 80, '🍫'),
  ('Detergente Líquido 500ml', 'Detergente neutro.', 7, 279, NULL, 'un', 120, '🧽'),
  ('Sabão em Pó 1,6kg', 'Sabão em pó para roupas.', 7, 2290, 1990, 'un', 40, '🧺'),
  ('Água Sanitária 2L', 'Desinfetante e alvejante.', 7, 649, NULL, 'un', 50, '🧴'),
  ('Papel Toalha 2 rolos', 'Papel toalha absorvente.', 7, 790, NULL, 'pct', 60, '🧻'),
  ('Papel Higiênico 12 rolos', 'Folha dupla, neutro.', 8, 1890, NULL, 'pct', 70, '🧻'),
  ('Sabonete 85g', 'Sabonete em barra.', 8, 249, NULL, 'un', 150, '🧼'),
  ('Creme Dental 90g', 'Creme dental com flúor.', 8, 499, NULL, 'un', 90, '🪥'),
  ('Shampoo 350ml', 'Shampoo para todos os tipos de cabelo.', 8, 1490, NULL, 'un', 40, '🧴');

-- um produto inativo para demonstrar o filtro "Inativos"
UPDATE produtos SET ativo = 0 WHERE nome = 'Panetone Frutas 500g';

-- pedidos de exemplo
INSERT INTO pedidos (id, cliente_nome, telefone, endereco, pagamento, status) VALUES
  (1, 'Maria Silva',  '11987654321', 'Rua das Flores, 120 - Centro', 'pix',      'entregue'),
  (2, 'João Pereira', '11912345678', 'Av. Brasil, 455, apto 32',     'cartao',   'em_separacao'),
  (3, 'Ana Souza',    '11999990000', 'Rua do Comércio, 78',          'dinheiro', 'novo');

INSERT INTO pedido_itens (pedido_id, produto_id, quantidade, preco_unit_centavos)
SELECT 1, id, 1,  COALESCE(promo_centavos, preco_centavos) FROM produtos WHERE nome = 'Arroz Branco 5kg'
UNION ALL SELECT 1, id, 2,  COALESCE(promo_centavos, preco_centavos) FROM produtos WHERE nome = 'Feijão Carioca 1kg'
UNION ALL SELECT 1, id, 6,  COALESCE(promo_centavos, preco_centavos) FROM produtos WHERE nome = 'Leite Integral 1L'
UNION ALL SELECT 2, id, 2,  COALESCE(promo_centavos, preco_centavos) FROM produtos WHERE nome = 'Contrafilé'
UNION ALL SELECT 2, id, 12, COALESCE(promo_centavos, preco_centavos) FROM produtos WHERE nome = 'Cerveja Lata 350ml'
UNION ALL SELECT 2, id, 1,  COALESCE(promo_centavos, preco_centavos) FROM produtos WHERE nome = 'Pão Francês'
UNION ALL SELECT 3, id, 2,  COALESCE(promo_centavos, preco_centavos) FROM produtos WHERE nome = 'Banana Prata'
UNION ALL SELECT 3, id, 1,  COALESCE(promo_centavos, preco_centavos) FROM produtos WHERE nome = 'Café Torrado 500g'
UNION ALL SELECT 3, id, 4,  COALESCE(promo_centavos, preco_centavos) FROM produtos WHERE nome = 'Sabonete 85g';

-- totais dos pedidos
UPDATE pedidos
   SET total_centavos = (SELECT SUM(i.quantidade * i.preco_unit_centavos)
                           FROM pedido_itens i WHERE i.pedido_id = pedidos.id);

-- baixa no estoque referente aos pedidos de exemplo
UPDATE produtos p
  JOIN (SELECT produto_id, SUM(quantidade) AS qtd FROM pedido_itens GROUP BY produto_id) s
    ON s.produto_id = p.id
   SET p.estoque = GREATEST(CAST(p.estoque AS SIGNED) - s.qtd, 0);

-- conferência rápida (opcional)
SELECT (SELECT COUNT(*) FROM categorias)   AS categorias,
       (SELECT COUNT(*) FROM produtos)     AS produtos,
       (SELECT COUNT(*) FROM pedidos)      AS pedidos,
       (SELECT COUNT(*) FROM pedido_itens) AS itens_de_pedido;

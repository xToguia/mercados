# 🛒 Mercado Bom Preço

## 1. Objetivo

Aplicação web de um mercado online, desenvolvida como projeto acadêmico. O sistema permite que o **cliente** navegue pelo catálogo de produtos, monte um carrinho e finalize um pedido, e que o **administrador** gerencie produtos, categorias e pedidos do mercado.

O projeto demonstra uma aplicação completa com interface web responsiva, API, banco de dados relacional com restrições de integridade, operações de CRUD, validação de dados e tratamento de erros.

## 2. Funcionalidades

**Loja (cliente)**
- Catálogo de produtos com preço, estoque, selo de oferta e indicação de "Esgotado"
- Busca por nome, descrição ou categoria (ignora acentos e maiúsculas)
- Filtro por categoria e por ofertas
- Ordenação por nome, menor preço, maior preço e mais recentes
- Carrinho de compras (guardado no navegador) com ajuste de quantidades
- Finalização de pedido com nome, telefone, endereço e forma de pagamento

**Administração**
- **Produtos:** cadastrar, listar, editar e excluir; busca, filtro por categoria e situação (ativos, inativos, estoque baixo) e ordenação
- **Categorias:** cadastrar, listar, editar e excluir (com contagem de produtos)
- **Pedidos:** listar, ver detalhes, editar dados, alterar status, cancelar e excluir; busca por cliente ou número e filtro por status

**Regras de negócio**
- O estoque é baixado automaticamente na compra e devolvido ao cancelar ou excluir um pedido em andamento
- Não é possível comprar mais do que o estoque disponível
- Produtos já vendidos não podem ser excluídos (podem ser desativados)
- Categorias com produtos não podem ser excluídas
- O pedido guarda o preço do produto no momento da compra
- Pedidos cancelados não podem ser reabertos

**Qualidade**
- Validação dos dados no navegador e no servidor, com mensagens claras por campo
- Erros inesperados mostram mensagem genérica; detalhes técnicos aparecem apenas no terminal do servidor
- Layout responsivo para computador e celular

## 3. Tecnologias

| Camada | Tecnologia |
|---|---|
| Front-end | HTML5, CSS3 e JavaScript puro (sem frameworks) |
| Back-end | Node.js e Express |
| Banco de dados | MySQL 8.0.16 ou superior |
| Driver | mysql2 |
| Configuração | dotenv (variáveis de ambiente no arquivo `.env`) |

## 4. Pré-requisitos

- **Node.js** versão 18 ou superior (recomendado a LTS) — https://nodejs.org
- **MySQL Community Server** 8.0.16 ou superior — https://dev.mysql.com/downloads/mysql/
- (Opcional) **MySQL Workbench**, para executar o script SQL e consultar o banco com interface gráfica
- Navegador atualizado (Chrome, Edge, Firefox ou Safari)

## 5. Estrutura do projeto

```
mercado-mysql/
├── database/
│   └── schema.sql      # cria o banco, as tabelas e os dados de demonstração
├── public/
│   ├── index.html      # estrutura da página
│   ├── style.css       # estilos (responsivo)
│   └── app.js          # lógica do front-end
├── server.js           # API REST e servidor web
├── package.json
├── .env.example        # modelo das configurações de conexão
└── README.md
```

## 6. Configuração do banco de dados

### 6.1 Modelo de dados

```
categorias (id PK, nome UNIQUE, emoji)
    1 ── N
produtos (id PK, nome, descricao, categoria_id FK, preco_centavos, promo_centavos,
          unidade, estoque, emoji, ativo, criado_em)
    1 ── N
pedido_itens (id PK, pedido_id FK ON DELETE CASCADE, produto_id FK ON DELETE RESTRICT,
              quantidade, preco_unit_centavos)
    N ── 1
pedidos (id PK, cliente_nome, telefone, endereco, pagamento, status, total_centavos, criado_em)
```

Restrições utilizadas: chaves primárias e estrangeiras, `UNIQUE` (nome da categoria), `NOT NULL`, `CHECK` (preço maior que zero, promoção menor que o preço, quantidade maior que zero, nomes com tamanho mínimo) e `ENUM` (unidade, forma de pagamento e status do pedido). Os valores monetários são armazenados em **centavos (inteiros)** para evitar erros de arredondamento. O banco usa `utf8mb4_unicode_ci`, que suporta emojis e torna a busca insensível a acentos.

### 6.2 Criar o banco, as tabelas e os dados de demonstração

O arquivo `database/schema.sql` faz tudo: cria o banco `mercado`, as 4 tabelas e insere 8 categorias, 42 produtos e 3 pedidos de exemplo.

**Opção A — MySQL Workbench**
1. Abra a conexão local e informe a senha.
2. Menu **File → Open SQL Script…** e selecione `database/schema.sql`.
3. Clique no ícone do raio (⚡) para executar.

**Opção B — Linha de comando** (na pasta do projeto)

- Linux, macOS ou Windows CMD:
  ```bash
  mysql -u root -p < database/schema.sql
  ```
- Windows PowerShell:
  ```powershell
  mysql -u root -p -e "source database/schema.sql"
  ```
- Se o seu MySQL usa uma porta diferente da padrão (ex.: 3308), acrescente `-h 127.0.0.1 -P 3308`.

> ⚠️ O script começa com `DROP DATABASE IF EXISTS mercado;`, portanto **apaga e recria** o banco `mercado`. Rodá-lo novamente restaura os dados de demonstração, mas remove o que tiver sido cadastrado.

### 6.3 Usuário do banco para a aplicação (recomendado)

Em vez do `root`, pode-se criar um usuário com acesso apenas a este banco:

```sql
CREATE USER 'mercado_app'@'localhost' IDENTIFIED BY 'sua_senha';
GRANT ALL PRIVILEGES ON mercado.* TO 'mercado_app'@'localhost';
FLUSH PRIVILEGES;
```

### 6.4 Arquivo de configuração `.env`

Na pasta do projeto (ao lado do `server.js`), copie o modelo para um arquivo chamado exatamente **`.env`**:

```bash
cp .env.example .env        # Windows CMD: copy .env.example .env
```

Edite o `.env` com os dados do seu MySQL (sem aspas e sem espaços ao redor do `=`):

```
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=mercado_app
DB_PASSWORD=sua_senha
DB_NAME=mercado
PORT=3000
```

- `DB_PORT`: use a porta do seu MySQL (descubra com `SHOW VARIABLES LIKE 'port';`).
- `DB_HOST`: prefira `127.0.0.1` a `localhost`, pois o Node pode tentar conectar via IPv6 e receber `ECONNREFUSED`.
- `PORT`: porta em que o site ficará disponível.

## 7. Instalação e execução local

1. Verifique se o **MySQL está em execução** (no Windows: `services.msc` → serviço MySQL → *Iniciar*).
2. Abra um terminal na pasta do projeto.
3. Instale as dependências (apenas na primeira vez):
   ```bash
   npm install
   ```
4. Inicie o servidor:
   ```bash
   npm start
   ```
5. Quando aparecer `Mercado Bom Preço rodando em http://localhost:3000`, acesse **http://localhost:3000** no navegador. Deixe o terminal aberto; para encerrar, use `Ctrl + C`.

Mapa de telas (a navegação é pelo menu superior):

| Endereço | Tela |
|---|---|
| `/#/loja` | Loja (cliente) |
| `/#/produtos` | Administração de produtos |
| `/#/categorias` | Administração de categorias |
| `/#/pedidos` | Administração de pedidos |

Para verificar a API diretamente no navegador: `http://localhost:3000/api/produtos` e `http://localhost:3000/api/categorias`.

## 8. Credenciais e dados de demonstração

- **Login na aplicação:** não há. O sistema não possui autenticação, e o painel administrativo é acessado pelo menu **Administração** (Produtos, Categorias, Pedidos).
- **Banco de dados:** o usuário e a senha são os que você definiu no seu MySQL e informou no `.env`. Nenhuma senha é incluída no projeto.
- **Dados fictícios incluídos pelo `schema.sql`:**
  - 8 categorias (Hortifruti, Padaria, Açougue, Laticínios, Bebidas, Mercearia, Limpeza, Higiene)
  - 42 produtos, entre eles 5 em oferta, 1 esgotado (Bolo de Cenoura) e 1 inativo (Panetone Frutas 500g)
  - 3 pedidos de exemplo, com os status *entregue*, *em separação* e *novo*

**Roteiro de teste sugerido**
1. Na loja, busque por "acucar" (encontra "Açúcar"), filtre por categoria, ative "Só ofertas" e ordene por preço.
2. Adicione produtos ao carrinho e finalize um pedido; confirme em **Pedidos** e veja o estoque reduzido em **Produtos**.
3. Cadastre, edite e exclua um produto e uma categoria.
4. Teste as validações: nome vazio, preço `0`, promoção maior que o preço, telefone inválido no checkout.
5. Tente excluir um produto que já foi vendido e uma categoria com produtos (o sistema deve impedir e explicar).
6. Cancele um pedido e confira que o estoque foi devolvido.

## 9. Limitações conhecidas

- **Sem autenticação:** qualquer pessoa com acesso ao endereço do site vê o painel administrativo. Em um ambiente real seria necessário login e controle de permissões.
- **Sem pagamento real:** a forma de pagamento é apenas registrada no pedido; não há integração com gateways, nem cálculo de frete.
- **Sem cadastro de clientes:** os dados do cliente são informados a cada pedido e não há histórico por usuário.
- **Quantidades inteiras:** produtos vendidos por quilo (kg) só podem ser comprados em quantidades inteiras (1 kg, 2 kg...).
- **Imagens:** os produtos usam emojis como ícones, sem upload de fotos.
- **Sem paginação:** as listagens carregam todos os registros de uma vez, adequado ao volume de demonstração, mas não a milhares de itens.
- **Carrinho local:** fica salvo apenas no navegador do usuário e pode ficar desatualizado em relação a preços e estoque; o servidor sempre revalida tudo na finalização do pedido.
- **Uso local:** o servidor escuta apenas em `127.0.0.1` (acessível somente na própria máquina) e não está preparado para publicação (sem HTTPS, limite de requisições ou logs de auditoria).
- **Testes automatizados:** o projeto não inclui testes automatizados; a verificação foi feita manualmente.

## 10. Problemas comuns

| Sintoma | Causa e solução |
|---|---|
| `ECONNREFUSED` ao iniciar | MySQL desligado, ou host/porta incorretos no `.env`. Inicie o serviço, use `DB_HOST=127.0.0.1` e confira `DB_PORT`. |
| O `.env` parece ignorado (variáveis `undefined`) | O arquivo precisa se chamar exatamente `.env` (não `.env.txt` nem `.env.example`) e ficar ao lado do `server.js`. |
| `ER_ACCESS_DENIED_ERROR` | Usuário ou senha do `.env` incorretos. |
| `ER_BAD_DB_ERROR` ou `ER_NO_SUCH_TABLE` | O `database/schema.sql` ainda não foi executado, ou `DB_NAME` está errado. |
| Erro de sintaxe em `CHECK` ao rodar o script | MySQL abaixo da versão 8.0.16. Atualize para a 8.x. |
| `Cannot find module 'express'` | Falta executar `npm install`. |
| Porta já em uso | Altere `PORT` no `.env` (ex.: `3001`). |
| Site abre, mas sem produtos | Abra pelo endereço `http://localhost:3000` (não pelo arquivo `index.html` direto) e teste `http://localhost:3000/api/produtos`. |
| Alterei o `.env` e nada mudou | Pare o servidor (`Ctrl + C`) e inicie novamente com `npm start`. |#   m e r c a d o s  
 
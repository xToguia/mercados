'use strict';
/**
 * Mercado Bom Preço - servidor (Node.js + Express + MySQL)
 * Iniciar:  npm start     →     http://localhost:3000
 */
require('dotenv').config();
const path = require('path');
const express = require('express');
const mysql = require('mysql2/promise');

const PORT = Number(process.env.PORT) || 3000;

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'mercado',
  charset: 'utf8mb4_unicode_ci',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true, // datas como texto 'AAAA-MM-DD HH:MM:SS' (em UTC)
});
pool.on('connection', conn => conn.query("SET time_zone = '+00:00'"));

const UNIDADES = ['un', 'kg', 'L', 'pct', 'dz'];
const PAGAMENTOS = ['pix', 'cartao', 'dinheiro'];
const STATUS = ['novo', 'em_separacao', 'entregue', 'cancelado'];

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
class ApiError extends Error {
  constructor(status, mensagem, campos = {}) {
    super(mensagem);
    this.status = status;
    this.campos = campos;
  }
}

const reais = c => (c === null || c === undefined ? null : c / 100);

function paraCentavos(v) {
  if (v === null || v === undefined || typeof v === 'boolean') throw new Error('invalido');
  let s = typeof v === 'number' ? String(v) : String(v).trim().replace('R$', '').replace(/\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d{1,9}(\.\d+)?$/.test(s)) throw new Error('invalido');
  const [inteiro, frac = '0'] = s.split('.');
  return Number(inteiro) * 100 + Math.round(Number('0.' + frac) * 100);
}

function texto(d, chave, rotulo, minimo, maximo, erros, obrigatorio = true) {
  const v = d[chave] === null || d[chave] === undefined ? '' : String(d[chave]).trim();
  if (!v && !obrigatorio) return '';
  if (v.length < minimo) {
    erros[chave] = minimo <= 1
      ? `Informe ${rotulo}.`
      : `${rotulo.charAt(0).toUpperCase() + rotulo.slice(1)} deve ter pelo menos ${minimo} caracteres.`;
  } else if ([...v].length > maximo) {
    erros[chave] = `${rotulo.charAt(0).toUpperCase() + rotulo.slice(1)} deve ter no máximo ${maximo} caracteres.`;
  }
  return v;
}

function exigirOk(erros) {
  if (Object.keys(erros).length) throw new ApiError(400, 'Corrija os campos destacados.', erros);
}

function idValido(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new ApiError(400, 'Identificador inválido.');
  return n;
}

async function transacao(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const r = await fn(conn);
    await conn.commit();
    return r;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

// ---------------------------------------------------------------------------
// Validações
// ---------------------------------------------------------------------------
async function validarProduto(d) {
  const erros = {};
  const nome = texto(d, 'nome', 'o nome', 2, 80, erros);
  const descricao = texto(d, 'descricao', 'a descrição', 0, 300, erros, false);
  const emoji = texto(d, 'emoji', 'o emoji', 1, 8, erros, false) || '🛒';

  let categoria = null;
  const cid = Number(d.categoria_id);
  if (!Number.isInteger(cid) || cid <= 0) {
    erros.categoria_id = 'Selecione uma categoria válida.';
  } else {
    const [r] = await pool.query('SELECT 1 FROM categorias WHERE id = ?', [cid]);
    if (!r.length) erros.categoria_id = 'Selecione uma categoria válida.';
    else categoria = cid;
  }

  let preco = null;
  try {
    preco = paraCentavos(d.preco);
    if (preco <= 0 || preco > 100000000) throw new Error('invalido');
  } catch {
    preco = null;
    erros.preco = 'Informe um preço válido maior que zero (ex.: 9,90).';
  }

  let promo = null;
  if (d.promo !== null && d.promo !== undefined && d.promo !== '') {
    try {
      promo = paraCentavos(d.promo);
      if (promo <= 0) throw new Error('invalido');
      if (preco !== null && promo >= preco) erros.promo = 'O preço promocional deve ser menor que o preço normal.';
    } catch {
      promo = null;
      erros.promo = 'Informe um preço promocional válido ou deixe em branco.';
    }
  }

  const unidade = d.unidade;
  if (!UNIDADES.includes(unidade)) erros.unidade = 'Selecione a unidade de venda.';

  const est = typeof d.estoque === 'string' ? d.estoque.trim() : d.estoque;
  const estoque = typeof est === 'boolean' || est === '' || est === null ? NaN : Number(est);
  if (!Number.isInteger(estoque) || estoque < 0 || estoque > 1000000) {
    erros.estoque = 'Informe o estoque como número inteiro (0 ou mais).';
  }

  exigirOk(erros);
  const ativo = [true, 1, '1', 'true'].includes(d.ativo === undefined ? true : d.ativo) ? 1 : 0;
  return [nome, descricao, categoria, preco, promo, unidade, estoque, emoji, ativo];
}

function validarCategoria(d) {
  const erros = {};
  const nome = texto(d, 'nome', 'o nome', 2, 40, erros);
  const emoji = texto(d, 'emoji', 'o emoji', 1, 8, erros, false) || '🛒';
  exigirOk(erros);
  return [nome, emoji];
}

function validarCliente(d, erros, parcial = false) {
  const out = {};
  if (!parcial || 'cliente_nome' in d) out.cliente_nome = texto(d, 'cliente_nome', 'o nome', 3, 80, erros);
  if (!parcial || 'telefone' in d) {
    const tel = String(d.telefone ?? '').replace(/\D/g, '');
    if (tel.length < 10 || tel.length > 11) erros.telefone = 'Informe um telefone com DDD (10 ou 11 dígitos).';
    out.telefone = tel;
  }
  if (!parcial || 'endereco' in d) out.endereco = texto(d, 'endereco', 'o endereço', 8, 200, erros);
  if (!parcial || 'pagamento' in d) {
    if (!PAGAMENTOS.includes(d.pagamento)) erros.pagamento = 'Selecione a forma de pagamento.';
    out.pagamento = d.pagamento;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Serialização
// ---------------------------------------------------------------------------
const serProduto = r => ({
  id: r.id, nome: r.nome, descricao: r.descricao,
  categoria_id: r.categoria_id, categoria_nome: r.categoria_nome, categoria_emoji: r.categoria_emoji,
  preco: reais(r.preco_centavos), promo: reais(r.promo_centavos),
  preco_final: reais(r.promo_centavos || r.preco_centavos),
  unidade: r.unidade, estoque: r.estoque, emoji: r.emoji, ativo: !!r.ativo, criado_em: r.criado_em,
});

const serPedido = r => {
  const d = {
    id: r.id, cliente_nome: r.cliente_nome, telefone: r.telefone, endereco: r.endereco,
    pagamento: r.pagamento, status: r.status, total: reais(r.total_centavos), criado_em: r.criado_em,
  };
  if (r.qtd_itens !== undefined) d.qtd_itens = Number(r.qtd_itens);
  return d;
};

const SQL_PRODUTO = `SELECT p.*, c.nome AS categoria_nome, c.emoji AS categoria_emoji
                       FROM produtos p JOIN categorias c ON c.id = p.categoria_id`;

const ORDENS_PRODUTO = {
  nome: 'p.nome ASC',
  preco_asc: 'COALESCE(p.promo_centavos, p.preco_centavos) ASC',
  preco_desc: 'COALESCE(p.promo_centavos, p.preco_centavos) DESC',
  estoque: 'p.estoque ASC, p.nome ASC',
  recentes: 'p.id DESC',
};

async function buscarProduto(conn, id) {
  const [r] = await conn.query(SQL_PRODUTO + ' WHERE p.id = ?', [id]);
  if (!r.length) throw new ApiError(404, 'Produto não encontrado.');
  return r[0];
}

// ---------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const rota = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

// ----- Categorias
app.get('/api/categorias', rota(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT c.*, (SELECT COUNT(*) FROM produtos p WHERE p.categoria_id = c.id) AS total_produtos
       FROM categorias c ORDER BY c.nome`);
  res.json(rows);
}));

app.post('/api/categorias', rota(async (req, res) => {
  const [nome, emoji] = validarCategoria(req.body);
  try {
    const [r] = await pool.query('INSERT INTO categorias (nome, emoji) VALUES (?, ?)', [nome, emoji]);
    const [c] = await pool.query('SELECT * FROM categorias WHERE id = ?', [r.insertId]);
    res.status(201).json(c[0]);
  } catch (e) {
    if (e.errno === 1062) throw new ApiError(400, 'Corrija os campos destacados.', { nome: 'Já existe uma categoria com esse nome.' });
    throw e;
  }
}));

app.put('/api/categorias/:id', rota(async (req, res) => {
  const id = idValido(req.params.id);
  const [nome, emoji] = validarCategoria(req.body);
  const [ex] = await pool.query('SELECT 1 FROM categorias WHERE id = ?', [id]);
  if (!ex.length) throw new ApiError(404, 'Categoria não encontrada.');
  try {
    await pool.query('UPDATE categorias SET nome = ?, emoji = ? WHERE id = ?', [nome, emoji, id]);
  } catch (e) {
    if (e.errno === 1062) throw new ApiError(400, 'Corrija os campos destacados.', { nome: 'Já existe uma categoria com esse nome.' });
    throw e;
  }
  const [c] = await pool.query('SELECT * FROM categorias WHERE id = ?', [id]);
  res.json(c[0]);
}));

app.delete('/api/categorias/:id', rota(async (req, res) => {
  const id = idValido(req.params.id);
  const [ex] = await pool.query('SELECT 1 FROM categorias WHERE id = ?', [id]);
  if (!ex.length) throw new ApiError(404, 'Categoria não encontrada.');
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM produtos WHERE categoria_id = ?', [id]);
  if (n) throw new ApiError(409, `Esta categoria possui ${n} produto(s) e não pode ser excluída. Mova ou exclua os produtos antes.`);
  await pool.query('DELETE FROM categorias WHERE id = ?', [id]);
  res.json({ ok: true });
}));

// ----- Produtos
const escLike = s => s.replace(/[\\%_]/g, m => '\\' + m);

app.get('/api/produtos', rota(async (req, res) => {
  const q = req.query;
  let sql = SQL_PRODUTO + ' WHERE 1 = 1';
  const params = [];
  if (q.todos !== '1') sql += ' AND p.ativo = 1';
  if (q.categoria) { sql += ' AND p.categoria_id = ?'; params.push(idValido(q.categoria)); }
  if (q.ofertas === '1') sql += ' AND p.promo_centavos IS NOT NULL';
  if (q.disponiveis === '1') sql += ' AND p.estoque > 0';
  const termo = typeof q.q === 'string' ? q.q.trim() : '';
  if (termo) {
    // a collation utf8mb4_unicode_ci ignora acentos e maiúsculas
    const like = '%' + escLike(termo) + '%';
    sql += ' AND (p.nome LIKE ? OR p.descricao LIKE ? OR c.nome LIKE ?)';
    params.push(like, like, like);
  }
  sql += ' ORDER BY ' + (ORDENS_PRODUTO[q.ordem] || ORDENS_PRODUTO.nome);
  const [rows] = await pool.query(sql, params);
  res.json(rows.map(serProduto));
}));

app.get('/api/produtos/:id', rota(async (req, res) => {
  res.json(serProduto(await buscarProduto(pool, idValido(req.params.id))));
}));

app.post('/api/produtos', rota(async (req, res) => {
  const v = await validarProduto(req.body);
  const [r] = await pool.query(
    `INSERT INTO produtos (nome, descricao, categoria_id, preco_centavos, promo_centavos, unidade, estoque, emoji, ativo)
     VALUES (?,?,?,?,?,?,?,?,?)`, v);
  res.status(201).json(serProduto(await buscarProduto(pool, r.insertId)));
}));

app.put('/api/produtos/:id', rota(async (req, res) => {
  const id = idValido(req.params.id);
  await buscarProduto(pool, id);
  const v = await validarProduto(req.body);
  await pool.query(
    `UPDATE produtos SET nome=?, descricao=?, categoria_id=?, preco_centavos=?, promo_centavos=?,
            unidade=?, estoque=?, emoji=?, ativo=? WHERE id=?`, [...v, id]);
  res.json(serProduto(await buscarProduto(pool, id)));
}));

app.delete('/api/produtos/:id', rota(async (req, res) => {
  const id = idValido(req.params.id);
  await buscarProduto(pool, id);
  try {
    await pool.query('DELETE FROM produtos WHERE id = ?', [id]);
  } catch (e) {
    if (e.errno === 1451) {
      throw new ApiError(409, 'Este produto já aparece em pedidos e não pode ser excluído. Edite-o e desmarque "Ativo" para escondê-lo da loja.');
    }
    throw e;
  }
  res.json({ ok: true });
}));

// ----- Pedidos
async function devolverEstoque(conn, pedidoId) {
  await conn.query(
    `UPDATE produtos p
       JOIN (SELECT produto_id, SUM(quantidade) AS qtd FROM pedido_itens WHERE pedido_id = ? GROUP BY produto_id) i
         ON i.produto_id = p.id
        SET p.estoque = p.estoque + i.qtd`, [pedidoId]);
}

app.get('/api/pedidos', rota(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.*, (SELECT CAST(COALESCE(SUM(i.quantidade), 0) AS UNSIGNED) FROM pedido_itens i WHERE i.pedido_id = p.id) AS qtd_itens
       FROM pedidos p ORDER BY p.id DESC`);
  res.json(rows.map(serPedido));
}));

app.get('/api/pedidos/:id', rota(async (req, res) => {
  const id = idValido(req.params.id);
  const [r] = await pool.query('SELECT * FROM pedidos WHERE id = ?', [id]);
  if (!r.length) throw new ApiError(404, 'Pedido não encontrado.');
  const d = serPedido(r[0]);
  const [itens] = await pool.query(
    `SELECT i.quantidade, i.preco_unit_centavos, p.nome, p.emoji, p.unidade
       FROM pedido_itens i JOIN produtos p ON p.id = i.produto_id
      WHERE i.pedido_id = ? ORDER BY i.id`, [id]);
  d.itens = itens.map(i => ({
    nome: i.nome, emoji: i.emoji, unidade: i.unidade, quantidade: i.quantidade,
    preco_unit: reais(i.preco_unit_centavos), subtotal: reais(i.preco_unit_centavos * i.quantidade),
  }));
  res.json(d);
}));

app.post('/api/pedidos', rota(async (req, res) => {
  const b = req.body;
  const erros = {};
  const cliente = validarCliente(b, erros);
  exigirOk(erros);

  if (!Array.isArray(b.itens) || !b.itens.length) throw new ApiError(400, 'O carrinho está vazio.');
  if (b.itens.length > 50) throw new ApiError(400, 'O carrinho excede o limite de 50 itens diferentes.');
  const qtds = new Map();
  for (const it of b.itens) {
    const pid = Number(it?.produto_id);
    const qtd = Number(it?.quantidade);
    if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(qtd)) throw new ApiError(400, 'Há um item inválido no carrinho.');
    if (qtd < 1 || qtd > 99) throw new ApiError(400, 'A quantidade de cada item deve ser entre 1 e 99.');
    qtds.set(pid, (qtds.get(pid) || 0) + qtd);
  }

  const resultado = await transacao(async conn => {
    let total = 0;
    const linhas = [];
    for (const pid of [...qtds.keys()].sort((a, b2) => a - b2)) { // ordem fixa evita deadlock
      const qtd = qtds.get(pid);
      const [r] = await conn.query('SELECT * FROM produtos WHERE id = ? FOR UPDATE', [pid]);
      const p = r[0];
      if (!p || !p.ativo) throw new ApiError(409, 'Um dos produtos do carrinho não está mais disponível. Atualize sua lista.');
      if (p.estoque < qtd) throw new ApiError(409, `Estoque insuficiente para "${p.nome}" (disponível: ${p.estoque}).`);
      const unit = p.promo_centavos || p.preco_centavos;
      total += unit * qtd;
      linhas.push([pid, qtd, unit]);
    }
    const [ped] = await conn.query(
      'INSERT INTO pedidos (cliente_nome, telefone, endereco, pagamento, total_centavos) VALUES (?,?,?,?,?)',
      [cliente.cliente_nome, cliente.telefone, cliente.endereco, cliente.pagamento, total]);
    for (const [pid, qtd, unit] of linhas) {
      await conn.query(
        'INSERT INTO pedido_itens (pedido_id, produto_id, quantidade, preco_unit_centavos) VALUES (?,?,?,?)',
        [ped.insertId, pid, qtd, unit]);
      await conn.query('UPDATE produtos SET estoque = estoque - ? WHERE id = ?', [qtd, pid]);
    }
    return { id: ped.insertId, total: reais(total) };
  });
  res.status(201).json(resultado);
}));

app.put('/api/pedidos/:id', rota(async (req, res) => {
  const id = idValido(req.params.id);
  const b = req.body;
  const erros = {};
  const campos = validarCliente(b, erros, true);
  if ('status' in b) {
    if (!STATUS.includes(b.status)) erros.status = 'Status inválido.';
    else campos.status = b.status;
  }
  exigirOk(erros);
  if (!Object.keys(campos).length) throw new ApiError(400, 'Nenhum dado para atualizar.');

  await transacao(async conn => {
    const [r] = await conn.query('SELECT * FROM pedidos WHERE id = ? FOR UPDATE', [id]);
    if (!r.length) throw new ApiError(404, 'Pedido não encontrado.');
    const atual = r[0];
    if (atual.status === 'cancelado' && (campos.status ?? 'cancelado') !== 'cancelado') {
      throw new ApiError(409, 'Pedido cancelado não pode ser reaberto.');
    }
    if (campos.status === 'cancelado' && atual.status !== 'cancelado') await devolverEstoque(conn, id);
    const colunas = Object.keys(campos); // chaves vêm de lista fixa (validarCliente/status)
    await conn.query(`UPDATE pedidos SET ${colunas.map(c => `${c} = ?`).join(', ')} WHERE id = ?`,
      [...colunas.map(c => campos[c]), id]);
  });
  const [r] = await pool.query('SELECT * FROM pedidos WHERE id = ?', [id]);
  res.json(serPedido(r[0]));
}));

app.delete('/api/pedidos/:id', rota(async (req, res) => {
  const id = idValido(req.params.id);
  await transacao(async conn => {
    const [r] = await conn.query('SELECT * FROM pedidos WHERE id = ? FOR UPDATE', [id]);
    if (!r.length) throw new ApiError(404, 'Pedido não encontrado.');
    if (['novo', 'em_separacao'].includes(r[0].status)) await devolverEstoque(conn, id);
    await conn.query('DELETE FROM pedidos WHERE id = ?', [id]);
  });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------------------
// Erros (sem expor detalhes técnicos ao cliente)
// ---------------------------------------------------------------------------
app.use('/api', (req, res) => res.status(404).json({ erro: 'Recurso não encontrado.' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof ApiError) return res.status(err.status).json({ erro: err.message, campos: err.campos });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ erro: 'Requisição inválida.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ erro: 'Requisição muito grande.' });
  console.error(err); // detalhes apenas no terminal do servidor
  if (['ECONNREFUSED', 'PROTOCOL_CONNECTION_LOST', 'ETIMEDOUT'].includes(err.code)) {
    return res.status(503).json({ erro: 'Banco de dados indisponível. Tente novamente em instantes.' });
  }
  if ([1451, 1452, 3819, 4025].includes(err.errno)) {
    return res.status(409).json({ erro: 'A operação viola as regras de integridade dos dados.' });
  }
  res.status(500).json({ erro: 'Erro interno. Tente novamente em instantes.' });
});

// ---------------------------------------------------------------------------
// Inicialização
// ---------------------------------------------------------------------------
async function main() {
  try {
    const conn = await pool.getConnection();
    await conn.query('SELECT 1 FROM categorias LIMIT 1');
    conn.release();
  } catch (e) {
    console.error('\n❌ Não foi possível usar o banco de dados MySQL.');
    console.error('   Motivo:', e.code || '', '-', e.message);
    console.error('\n   Confira: 1) o MySQL está em execução?  2) o script database/schema.sql foi executado?');
    console.error('            3) usuário/senha/nome do banco no arquivo .env estão corretos?\n');
    process.exit(1);
  }
  app.listen(PORT, '127.0.0.1', () => {
    console.log('='.repeat(56));
    console.log(` Mercado Bom Preço rodando em  http://localhost:${PORT}`);
    console.log(' Pressione Ctrl+C para encerrar.');
    console.log('='.repeat(56));
  });
}
main();

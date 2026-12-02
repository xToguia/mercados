'use strict';
/* ===== Mercado Bom Preço - front-end (JavaScript puro) ===== */

// ---------- Utilidades ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = n => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = s => { const d = new Date(String(s).replace(' ', 'T') + 'Z'); return isNaN(d) ? s : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); };
const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

const STATUS = { novo: 'Novo', em_separacao: 'Em separação', entregue: 'Entregue', cancelado: 'Cancelado' };
const STATUS_TAG = { novo: 'info', em_separacao: 'aviso', entregue: 'ok', cancelado: 'ruim' };
const PAGAMENTO = { pix: 'Pix', cartao: 'Cartão na entrega', dinheiro: 'Dinheiro' };
const UNIDADES = { un: 'Unidade', kg: 'Quilo (kg)', L: 'Litro (L)', pct: 'Pacote', dz: 'Dúzia' };

class ApiErr extends Error {
  constructor(msg, campos) { super(msg); this.campos = campos || {}; }
}

async function api(caminho, metodo = 'GET', corpo) {
  let res;
  try {
    res = await fetch('/api' + caminho, {
      method: metodo,
      headers: corpo ? { 'Content-Type': 'application/json' } : {},
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new ApiErr('Não foi possível conectar ao servidor. Verifique se ele está em execução.');
  }
  let dados = null;
  try { dados = await res.json(); } catch { /* resposta sem corpo */ }
  if (!res.ok) throw new ApiErr(dados?.erro || 'Ocorreu um erro inesperado. Tente novamente.', dados?.campos);
  return dados;
}

function toast(msg, tipo = 'ok') {
  const el = document.createElement('div');
  el.className = 'toast ' + (tipo === 'erro' ? 'erro-t' : 'ok-t');
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// ---------- Modal e confirmação ----------
const modal = $('#modal');
modal.addEventListener('click', e => { if (e.target === modal) modal.close(); });
function abrirModal(titulo, corpoHtml) {
  modal.innerHTML = `<div class="modal-topo"><h2>${esc(titulo)}</h2>
    <button class="btn pequeno" type="button" data-fechar aria-label="Fechar">✕</button></div>
    <div class="modal-corpo">${corpoHtml}</div>`;
  $('[data-fechar]', modal).onclick = () => modal.close();
  if (!modal.open) modal.showModal();
  return modal;
}

function confirmar(msg, rotuloOk = 'Excluir') {
  return new Promise(resolve => {
    const d = $('#confirm');
    d.innerHTML = `<form method="dialog"><p>${esc(msg)}</p>
      <div class="actions"><button class="btn" value="nao">Cancelar</button>
      <button class="btn perigo" value="sim">${esc(rotuloOk)}</button></div></form>`;
    d.returnValue = '';
    d.onclose = () => resolve(d.returnValue === 'sim');
    d.showModal();
  });
}

// ---------- Formulários: campos e erros ----------
const campo = (rotulo, nome, input, dica = '') =>
  `<div class="campo"><label for="${nome}">${rotulo}</label>${input}${dica ? `<small>${dica}</small>` : ''}<span class="erro" data-erro="${nome}"></span></div>`;

function mostrarErros(form, erros = {}, msgGeral = '') {
  $$('[data-erro]', form).forEach(s => (s.textContent = ''));
  $$('.invalido', form).forEach(i => i.classList.remove('invalido'));
  let primeiro = null;
  for (const [nome, msg] of Object.entries(erros)) {
    const span = $(`[data-erro="${nome}"]`, form);
    const input = form.elements[nome];
    if (span) span.textContent = msg;
    if (input && input.classList) { input.classList.add('invalido'); primeiro = primeiro || input; }
  }
  const geral = $('.form-erro', form);
  if (geral) geral.textContent = msgGeral;
  if (primeiro) primeiro.focus();
}

function lerMoeda(str) {
  let s = String(str ?? '').trim().replace('R$', '').replace(/\s/g, '');
  if (s === '') return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Number(s);
}

// ---------- Carrinho ----------
let cart = [];
try { cart = JSON.parse(localStorage.getItem('cart') || '[]'); } catch { cart = []; }
const salvarCart = () => { try { localStorage.setItem('cart', JSON.stringify(cart)); } catch { /* ignora */ } };
const totalCart = () => cart.reduce((s, i) => s + i.preco * i.qtd, 0);

function adicionarAoCarrinho(p) {
  const item = cart.find(i => i.id === p.id);
  if (item) {
    if (item.qtd >= p.estoque) return toast('Você já adicionou todo o estoque disponível deste produto.', 'erro');
    item.qtd++;
    item.estoque = p.estoque;
    item.preco = p.preco_final;
  } else {
    cart.push({ id: p.id, nome: p.nome, emoji: p.emoji, unidade: p.unidade, preco: p.preco_final, estoque: p.estoque, qtd: 1 });
  }
  salvarCart(); renderCart();
  toast(`${p.nome} adicionado ao carrinho`);
}

function renderCart() {
  $('#cart-count').textContent = cart.reduce((s, i) => s + i.qtd, 0);
  const el = $('#cart');
  const topo = `<div class="drawer-topo"><h2>🧺 Seu carrinho</h2><button class="btn pequeno" data-fechar-cart aria-label="Fechar carrinho">✕</button></div>`;
  if (!cart.length) {
    el.innerHTML = topo + `<div class="drawer-lista"><div class="vazio"><span class="emoji">🛒</span>Seu carrinho está vazio.<br>Adicione produtos na loja!</div></div>`;
  } else {
    el.innerHTML = topo + `<div class="drawer-lista">${cart.map(i => `
      <div class="item-cart">
        <div class="em">${esc(i.emoji)}</div>
        <div><div class="nome">${esc(i.nome)}</div>
          <div class="muted">${brl(i.preco)} / ${esc(i.unidade)}</div>
          <div class="qtd">
            <button data-menos="${i.id}" aria-label="Diminuir quantidade">−</button>
            <strong aria-live="polite">${i.qtd}</strong>
            <button data-mais="${i.id}" aria-label="Aumentar quantidade">+</button>
            <button data-remover="${i.id}" class="btn pequeno" style="width:auto;margin-left:6px" aria-label="Remover ${esc(i.nome)}">🗑️</button>
          </div></div>
        <strong>${brl(i.preco * i.qtd)}</strong>
      </div>`).join('')}</div>
      <div class="drawer-rodape">
        <div class="total-linha"><span>Total</span><span>${brl(totalCart())}</span></div>
        <button class="btn primario bloco" data-finalizar>Finalizar compra</button>
        <button class="btn bloco" data-limpar style="margin-top:8px">Esvaziar carrinho</button>
      </div>`;
  }
}

function abrirCarrinho(abrir) {
  $('#cart').classList.toggle('aberto', abrir);
  $('#overlay').classList.toggle('aberto', abrir);
  $('#cart').setAttribute('aria-hidden', String(!abrir));
}

$('#btn-carrinho').onclick = () => abrirCarrinho(true);
$('#overlay').onclick = () => abrirCarrinho(false);
$('#cart').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  const id = n => Number(t.dataset[n]);
  if ('fecharCart' in t.dataset) return abrirCarrinho(false);
  if ('menos' in t.dataset) {
    const i = cart.find(x => x.id === id('menos'));
    if (i && --i.qtd <= 0) cart = cart.filter(x => x !== i);
  } else if ('mais' in t.dataset) {
    const i = cart.find(x => x.id === id('mais'));
    if (i) { if (i.qtd >= i.estoque) toast('Quantidade máxima em estoque atingida.', 'erro'); else i.qtd++; }
  } else if ('remover' in t.dataset) {
    cart = cart.filter(x => x.id !== id('remover'));
  } else if ('limpar' in t.dataset) {
    cart = [];
  } else if ('finalizar' in t.dataset) {
    abrirCarrinho(false); return abrirCheckout();
  }
  salvarCart(); renderCart();
});

function abrirCheckout() {
  if (!cart.length) return toast('Seu carrinho está vazio.', 'erro');
  abrirModal('Finalizar compra', `
    <div class="resumo">${cart.map(i => `<div class="resumo-linha"><span>${i.qtd}× ${esc(i.nome)}</span><span>${brl(i.preco * i.qtd)}</span></div>`).join('')}
      <hr><div class="resumo-linha"><strong>Total</strong><strong>${brl(totalCart())}</strong></div></div>
    <form id="form-checkout" novalidate>
      <div class="form-erro" role="alert"></div>
      ${campo('Nome completo', 'cliente_nome', '<input id="cliente_nome" name="cliente_nome" autocomplete="name" maxlength="80">')}
      ${campo('Telefone (com DDD)', 'telefone', '<input id="telefone" name="telefone" inputmode="tel" autocomplete="tel" placeholder="(11) 91234-5678" maxlength="16">')}
      ${campo('Endereço de entrega', 'endereco', '<input id="endereco" name="endereco" autocomplete="street-address" placeholder="Rua, número, bairro" maxlength="200">')}
      ${campo('Forma de pagamento', 'pagamento', `<select id="pagamento" name="pagamento"><option value="">Selecione...</option>${Object.entries(PAGAMENTO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>`)}
      <div class="modal-acoes"><button type="button" class="btn" data-fechar>Voltar</button>
        <button class="btn primario" type="submit">Confirmar pedido</button></div>
    </form>`);
  const form = $('#form-checkout');
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const erros = {};
    if (d.cliente_nome.trim().length < 3) erros.cliente_nome = 'Informe seu nome completo (mínimo 3 letras).';
    const tel = d.telefone.replace(/\D/g, '');
    if (tel.length < 10 || tel.length > 11) erros.telefone = 'Informe um telefone com DDD (10 ou 11 dígitos).';
    if (d.endereco.trim().length < 8) erros.endereco = 'Informe o endereço completo (mínimo 8 caracteres).';
    if (!d.pagamento) erros.pagamento = 'Selecione a forma de pagamento.';
    if (Object.keys(erros).length) return mostrarErros(form, erros, 'Corrija os campos destacados.');
    const btn = $('[type=submit]', form); btn.disabled = true;
    try {
      const r = await api('/pedidos', 'POST', { ...d, itens: cart.map(i => ({ produto_id: i.id, quantidade: i.qtd })) });
      cart = []; salvarCart(); renderCart();
      abrirModal('Pedido realizado!', `<div class="sucesso"><div class="emoji">🎉</div>
        <h2>Obrigado pela compra!</h2><p>Seu pedido <strong>#${r.id}</strong> no valor de <strong>${brl(r.total)}</strong> foi recebido e já está sendo preparado.</p>
        <button class="btn primario" data-fechar>Continuar comprando</button></div>`);
      $('.sucesso [data-fechar]', modal).onclick = () => modal.close();
      if (location.hash === '#/loja' || !location.hash) carregarLoja();
    } catch (e) {
      mostrarErros(form, e.campos, e.message);
    } finally { btn.disabled = false; }
  });
  $('[data-fechar].btn', form).onclick = () => modal.close();
}

// ---------- Loja (cliente) ----------
const filtroLoja = { q: '', categoria: '', ordem: 'nome', ofertas: false };
let produtosLoja = [];

async function viewLoja() {
  const cats = await api('/categorias');
  const f = filtroLoja;
  $('#app').innerHTML = `
    <section class="hero">
      <div><h1>Compre do seu mercado, sem sair de casa</h1><p>Produtos frescos, preços justos e entrega no mesmo dia.</p></div>
      <button class="btn" id="btn-ofertas">🔥 Ver ofertas</button>
    </section>
    <section class="filtros" aria-label="Filtros">
      <div class="busca"><input type="search" id="f-q" placeholder="🔍 Buscar produtos (ex.: arroz, leite, sabao)" value="${esc(f.q)}" aria-label="Buscar produtos"></div>
      <select id="f-ordem" aria-label="Ordenar por">
        <option value="nome">Nome (A–Z)</option><option value="preco_asc">Menor preço</option>
        <option value="preco_desc">Maior preço</option><option value="recentes">Mais recentes</option>
      </select>
      <label class="check"><input type="checkbox" id="f-ofertas"> Só ofertas</label>
    </section>
    <div class="chips" id="chips" role="group" aria-label="Categorias">
      <button class="chip" data-cat="">Todos</button>
      ${cats.map(c => `<button class="chip" data-cat="${c.id}">${esc(c.emoji)} ${esc(c.nome)}</button>`).join('')}
    </div>
    <p id="contagem" class="muted" aria-live="polite"></p>
    <div id="grid" class="grid"></div>`;
  $('#f-ordem').value = f.ordem;
  $('#f-ofertas').checked = f.ofertas;
  $('#f-q').addEventListener('input', debounce(e => { f.q = e.target.value; carregarLoja(); }));
  $('#f-ordem').onchange = e => { f.ordem = e.target.value; carregarLoja(); };
  $('#f-ofertas').onchange = e => { f.ofertas = e.target.checked; carregarLoja(); };
  $('#btn-ofertas').onclick = () => { f.ofertas = true; $('#f-ofertas').checked = true; carregarLoja(); };
  $('#chips').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; f.categoria = b.dataset.cat; carregarLoja(); };
  $('#grid').onclick = e => {
    const b = e.target.closest('[data-add]'); if (!b) return;
    const p = produtosLoja.find(x => x.id === Number(b.dataset.add)); if (p) adicionarAoCarrinho(p);
  };
  await carregarLoja();
}

async function carregarLoja() {
  const f = filtroLoja;
  const grid = $('#grid'); if (!grid) return;
  $$('.chip').forEach(c => c.classList.toggle('ativo', c.dataset.cat === String(f.categoria)));
  const p = new URLSearchParams({ q: f.q, ordem: f.ordem });
  if (f.categoria) p.set('categoria', f.categoria);
  if (f.ofertas) p.set('ofertas', '1');
  try {
    produtosLoja = await api('/produtos?' + p);
  } catch (e) { grid.innerHTML = `<div class="vazio">${esc(e.message)}</div>`; return; }
  $('#contagem').textContent = `${produtosLoja.length} produto(s) encontrado(s)`;
  if (!produtosLoja.length) {
    grid.innerHTML = `<div class="vazio" style="grid-column:1/-1"><span class="emoji">🔎</span>Nenhum produto encontrado. Tente outro termo ou limpe os filtros.</div>`;
    return;
  }
  grid.innerHTML = produtosLoja.map(p => {
    const esgotado = p.estoque <= 0;
    return `<article class="card">
      ${esgotado ? '<span class="selo esgotado">Esgotado</span>' : p.promo ? `<span class="selo">-${Math.round((1 - p.promo / p.preco) * 100)}%</span>` : ''}
      <div class="card-img" aria-hidden="true">${esc(p.emoji)}</div>
      <div class="card-corpo">
        <span class="card-cat">${esc(p.categoria_emoji)} ${esc(p.categoria_nome)}</span>
        <h3>${esc(p.nome)}</h3>
        <span class="card-desc">${esc(p.descricao)}</span>
        <div class="preco">${p.promo ? `<span class="preco-antigo">${brl(p.preco)}</span>` : ''}${brl(p.preco_final)} <small>/ ${esc(p.unidade)}</small></div>
        <button class="btn primario bloco" data-add="${p.id}" ${esgotado ? 'disabled' : ''}>${esgotado ? 'Indisponível' : '➕ Adicionar'}</button>
      </div></article>`;
  }).join('');
}

// ---------- Admin: Produtos ----------
const filtroAdmin = { q: '', categoria: '', ordem: 'nome', status: '' };
let adminProdutos = [], adminCats = [];

async function viewProdutos() {
  adminCats = await api('/categorias');
  const f = filtroAdmin;
  $('#app').innerHTML = `
    <div class="admin-topo"><div><h1>📦 Produtos</h1><span class="muted">Cadastre, edite e controle o estoque.</span></div>
      <button class="btn primario" id="novo-prod">➕ Novo produto</button></div>
    <section class="filtros">
      <div class="busca"><input type="search" id="a-q" placeholder="🔍 Buscar por nome..." value="${esc(f.q)}" aria-label="Buscar produto"></div>
      <select id="a-cat" aria-label="Filtrar por categoria"><option value="">Todas as categorias</option>
        ${adminCats.map(c => `<option value="${c.id}">${esc(c.emoji)} ${esc(c.nome)}</option>`).join('')}</select>
      <select id="a-status" aria-label="Filtrar por situação"><option value="">Todos</option><option value="ativos">Ativos</option>
        <option value="inativos">Inativos</option><option value="baixo">Estoque baixo (≤ 10)</option></select>
      <select id="a-ordem" aria-label="Ordenar por"><option value="nome">Nome (A–Z)</option><option value="preco_asc">Menor preço</option>
        <option value="preco_desc">Maior preço</option><option value="estoque">Menor estoque</option><option value="recentes">Mais recentes</option></select>
    </section>
    <p id="contagem" class="muted"></p>
    <div class="painel"><table><thead><tr><th>Produto</th><th>Categoria</th><th class="num">Preço</th><th class="num">Estoque</th><th>Situação</th><th></th></tr></thead>
      <tbody id="tbody"></tbody></table></div>`;
  $('#a-cat').value = f.categoria; $('#a-status').value = f.status; $('#a-ordem').value = f.ordem;
  $('#a-q').addEventListener('input', debounce(e => { f.q = e.target.value; carregarAdminProdutos(); }));
  $('#a-cat').onchange = e => { f.categoria = e.target.value; carregarAdminProdutos(); };
  $('#a-status').onchange = e => { f.status = e.target.value; carregarAdminProdutos(); };
  $('#a-ordem').onchange = e => { f.ordem = e.target.value; carregarAdminProdutos(); };
  $('#novo-prod').onclick = () => formProduto();
  $('#tbody').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    const p = adminProdutos.find(x => x.id === Number(b.dataset.id)); if (!p) return;
    if (b.dataset.acao === 'editar') formProduto(p);
    if (b.dataset.acao === 'excluir' && await confirmar(`Excluir o produto "${p.nome}"? Esta ação não pode ser desfeita.`)) {
      try { await api('/produtos/' + p.id, 'DELETE'); toast('Produto excluído.'); carregarAdminProdutos(); }
      catch (err) { toast(err.message, 'erro'); }
    }
  };
  await carregarAdminProdutos();
}

async function carregarAdminProdutos() {
  const f = filtroAdmin;
  const p = new URLSearchParams({ q: f.q, ordem: f.ordem, todos: '1' });
  if (f.categoria) p.set('categoria', f.categoria);
  try { adminProdutos = await api('/produtos?' + p); } catch (e) { toast(e.message, 'erro'); return; }
  let lista = adminProdutos;
  if (f.status === 'ativos') lista = lista.filter(x => x.ativo);
  if (f.status === 'inativos') lista = lista.filter(x => !x.ativo);
  if (f.status === 'baixo') lista = lista.filter(x => x.estoque <= 10);
  adminProdutos = lista;
  $('#contagem').textContent = `${lista.length} produto(s)`;
  $('#tbody').innerHTML = lista.length ? lista.map(p => `<tr>
    <td data-label="Produto"><strong>${esc(p.emoji)} ${esc(p.nome)}</strong></td>
    <td data-label="Categoria">${esc(p.categoria_nome)}</td>
    <td data-label="Preço" class="num">${p.promo ? `<s class="muted">${brl(p.preco)}</s> ` : ''}${brl(p.preco_final)}/${esc(p.unidade)}</td>
    <td data-label="Estoque" class="num ${p.estoque <= 10 ? 'estoque-baixo' : ''}">${p.estoque}</td>
    <td data-label="Situação">${p.ativo ? '<span class="tag ok">Ativo</span>' : '<span class="tag">Inativo</span>'}</td>
    <td class="acoes-cel"><div class="acoes">
      <button class="btn pequeno" data-acao="editar" data-id="${p.id}">✏️ Editar</button>
      <button class="btn pequeno perigo" data-acao="excluir" data-id="${p.id}">🗑️ Excluir</button></div></td></tr>`).join('')
    : `<tr><td colspan="6"><div class="vazio" style="border:0">Nenhum produto encontrado.</div></td></tr>`;
}

function formProduto(p) {
  const novo = !p;
  p = p || { nome: '', descricao: '', categoria_id: '', preco: '', promo: '', unidade: 'un', estoque: 0, emoji: '🛒', ativo: true };
  const num = v => (v === null || v === '' || v === undefined ? '' : String(v).replace('.', ','));
  abrirModal(novo ? 'Novo produto' : 'Editar produto', `
    <form id="form-prod" novalidate>
      <div class="form-erro" role="alert"></div>
      ${campo('Nome *', 'nome', `<input id="nome" name="nome" maxlength="80" value="${esc(p.nome)}">`)}
      <div class="grade-2">
        ${campo('Categoria *', 'categoria_id', `<select id="categoria_id" name="categoria_id"><option value="">Selecione...</option>
          ${adminCats.map(c => `<option value="${c.id}" ${c.id === p.categoria_id ? 'selected' : ''}>${esc(c.emoji)} ${esc(c.nome)}</option>`).join('')}</select>`)}
        ${campo('Unidade de venda *', 'unidade', `<select id="unidade" name="unidade">${Object.entries(UNIDADES).map(([k, v]) => `<option value="${k}" ${k === p.unidade ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
      </div>
      <div class="grade-2">
        ${campo('Preço (R$) *', 'preco', `<input id="preco" name="preco" inputmode="decimal" placeholder="0,00" value="${esc(num(p.preco))}">`)}
        ${campo('Preço promocional (R$)', 'promo', `<input id="promo" name="promo" inputmode="decimal" placeholder="opcional" value="${esc(num(p.promo))}">`, 'Deixe em branco se não houver oferta.')}
      </div>
      <div class="grade-2">
        ${campo('Estoque *', 'estoque', `<input id="estoque" name="estoque" type="number" min="0" step="1" value="${esc(p.estoque)}">`)}
        ${campo('Emoji / ícone', 'emoji', `<input id="emoji" name="emoji" maxlength="8" value="${esc(p.emoji)}">`)}
      </div>
      ${campo('Descrição', 'descricao', `<textarea id="descricao" name="descricao" maxlength="300">${esc(p.descricao)}</textarea>`)}
      <label class="check"><input type="checkbox" name="ativo" ${p.ativo ? 'checked' : ''}> Produto ativo (visível na loja)</label>
      <div class="modal-acoes"><button type="button" class="btn" data-cancelar>Cancelar</button>
        <button class="btn primario" type="submit">${novo ? 'Cadastrar' : 'Salvar alterações'}</button></div>
    </form>`);
  const form = $('#form-prod');
  $('[data-cancelar]', form).onclick = () => modal.close();
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    d.ativo = form.elements.ativo.checked;
    const erros = {};
    if (d.nome.trim().length < 2) erros.nome = 'Informe o nome (mínimo 2 caracteres).';
    if (!d.categoria_id) erros.categoria_id = 'Selecione uma categoria.';
    const preco = lerMoeda(d.preco);
    if (preco === null || isNaN(preco) || preco <= 0) erros.preco = 'Informe um preço válido maior que zero (ex.: 9,90).';
    const promo = lerMoeda(d.promo);
    if (promo !== null) {
      if (isNaN(promo) || promo <= 0) erros.promo = 'Preço promocional inválido.';
      else if (!erros.preco && promo >= preco) erros.promo = 'A promoção deve ser menor que o preço normal.';
    }
    if (!/^\d+$/.test(String(d.estoque).trim())) erros.estoque = 'Informe um número inteiro (0 ou mais).';
    if (Object.keys(erros).length) return mostrarErros(form, erros, 'Corrija os campos destacados.');
    const btn = $('[type=submit]', form); btn.disabled = true;
    try {
      await api(novo ? '/produtos' : '/produtos/' + p.id, novo ? 'POST' : 'PUT', d);
      modal.close(); toast(novo ? 'Produto cadastrado!' : 'Produto atualizado!');
      carregarAdminProdutos();
    } catch (e) { mostrarErros(form, e.campos, e.message); }
    finally { btn.disabled = false; }
  });
  $('#nome').focus();
}

// ---------- Admin: Categorias ----------
async function viewCategorias() {
  $('#app').innerHTML = `
    <div class="admin-topo"><div><h1>🏷️ Categorias</h1><span class="muted">Organize os departamentos do mercado.</span></div>
      <button class="btn primario" id="nova-cat">➕ Nova categoria</button></div>
    <div class="painel"><table><thead><tr><th>Categoria</th><th class="num">Produtos</th><th></th></tr></thead><tbody id="tbody"></tbody></table></div>`;
  $('#nova-cat').onclick = () => formCategoria();
  await carregarCategorias();
}
let listaCats = [];
async function carregarCategorias() {
  listaCats = await api('/categorias');
  const tb = $('#tbody');
  tb.innerHTML = listaCats.length ? listaCats.map(c => `<tr>
    <td data-label="Categoria"><strong>${esc(c.emoji)} ${esc(c.nome)}</strong></td>
    <td data-label="Produtos" class="num">${c.total_produtos}</td>
    <td class="acoes-cel"><div class="acoes">
      <button class="btn pequeno" data-acao="editar" data-id="${c.id}">✏️ Editar</button>
      <button class="btn pequeno perigo" data-acao="excluir" data-id="${c.id}">🗑️ Excluir</button></div></td></tr>`).join('')
    : `<tr><td colspan="3"><div class="vazio" style="border:0">Nenhuma categoria cadastrada.</div></td></tr>`;
  tb.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    const c = listaCats.find(x => x.id === Number(b.dataset.id)); if (!c) return;
    if (b.dataset.acao === 'editar') formCategoria(c);
    if (b.dataset.acao === 'excluir' && await confirmar(`Excluir a categoria "${c.nome}"?`)) {
      try { await api('/categorias/' + c.id, 'DELETE'); toast('Categoria excluída.'); carregarCategorias(); }
      catch (err) { toast(err.message, 'erro'); }
    }
  };
}

function formCategoria(c) {
  const novo = !c; c = c || { nome: '', emoji: '🛒' };
  abrirModal(novo ? 'Nova categoria' : 'Editar categoria', `
    <form id="form-cat" novalidate><div class="form-erro" role="alert"></div>
      ${campo('Nome *', 'nome', `<input id="nome" name="nome" maxlength="40" value="${esc(c.nome)}">`)}
      ${campo('Emoji / ícone', 'emoji', `<input id="emoji" name="emoji" maxlength="8" value="${esc(c.emoji)}">`)}
      <div class="modal-acoes"><button type="button" class="btn" data-cancelar>Cancelar</button>
        <button class="btn primario" type="submit">${novo ? 'Cadastrar' : 'Salvar'}</button></div></form>`);
  const form = $('#form-cat');
  $('[data-cancelar]', form).onclick = () => modal.close();
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    if (d.nome.trim().length < 2) return mostrarErros(form, { nome: 'Informe o nome (mínimo 2 caracteres).' }, 'Corrija os campos destacados.');
    try {
      await api(novo ? '/categorias' : '/categorias/' + c.id, novo ? 'POST' : 'PUT', d);
      modal.close(); toast(novo ? 'Categoria cadastrada!' : 'Categoria atualizada!'); carregarCategorias();
    } catch (e) { mostrarErros(form, e.campos, e.message); }
  });
  $('#nome').focus();
}

// ---------- Admin: Pedidos ----------
const filtroPed = { q: '', status: '', ordem: 'recentes' };
let todosPedidos = [];

async function viewPedidos() {
  const f = filtroPed;
  $('#app').innerHTML = `
    <div class="admin-topo"><div><h1>🧾 Pedidos</h1><span class="muted">Acompanhe e atualize os pedidos dos clientes.</span></div></div>
    <section class="filtros">
      <div class="busca"><input type="search" id="p-q" placeholder="🔍 Buscar por cliente ou nº do pedido" value="${esc(f.q)}" aria-label="Buscar pedido"></div>
      <select id="p-status" aria-label="Filtrar por status"><option value="">Todos os status</option>
        ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <select id="p-ordem" aria-label="Ordenar por"><option value="recentes">Mais recentes</option><option value="antigos">Mais antigos</option>
        <option value="maior">Maior valor</option><option value="menor">Menor valor</option></select>
    </section>
    <p id="contagem" class="muted"></p>
    <div class="painel"><table><thead><tr><th>Nº</th><th>Data</th><th>Cliente</th><th class="num">Itens</th><th class="num">Total</th><th>Status</th><th></th></tr></thead>
      <tbody id="tbody"></tbody></table></div>`;
  $('#p-status').value = f.status; $('#p-ordem').value = f.ordem;
  $('#p-q').addEventListener('input', debounce(e => { f.q = e.target.value; renderPedidos(); }));
  $('#p-status').onchange = e => { f.status = e.target.value; renderPedidos(); };
  $('#p-ordem').onchange = e => { f.ordem = e.target.value; renderPedidos(); };
  $('#tbody').onchange = async e => {
    const s = e.target.closest('select[data-status]'); if (!s) return;
    try { await api('/pedidos/' + s.dataset.status, 'PUT', { status: s.value }); toast('Status atualizado.'); }
    catch (err) { toast(err.message, 'erro'); }
    await carregarPedidos();
  };
  $('#tbody').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    const p = todosPedidos.find(x => x.id === Number(b.dataset.id)); if (!p) return;
    if (b.dataset.acao === 'ver') detalhesPedido(p.id);
    if (b.dataset.acao === 'editar') formPedido(p);
    if (b.dataset.acao === 'excluir') {
      const aviso = ['novo', 'em_separacao'].includes(p.status) ? ' Os itens voltarão ao estoque.' : '';
      if (await confirmar(`Excluir o pedido #${p.id} de ${p.cliente_nome}?${aviso}`)) {
        try { await api('/pedidos/' + p.id, 'DELETE'); toast('Pedido excluído.'); carregarPedidos(); }
        catch (err) { toast(err.message, 'erro'); }
      }
    }
  };
  await carregarPedidos();
}

async function carregarPedidos() {
  try { todosPedidos = await api('/pedidos'); } catch (e) { toast(e.message, 'erro'); return; }
  renderPedidos();
}

function renderPedidos() {
  const f = filtroPed;
  let l = todosPedidos.filter(p => !f.status || p.status === f.status);
  const q = f.q.trim().toLowerCase().replace(/^#/, '');
  if (q) l = l.filter(p => p.cliente_nome.toLowerCase().includes(q) || String(p.id) === q);
  const ord = { recentes: (a, b) => b.id - a.id, antigos: (a, b) => a.id - b.id, maior: (a, b) => b.total - a.total, menor: (a, b) => a.total - b.total };
  l.sort(ord[f.ordem]);
  $('#contagem').textContent = `${l.length} pedido(s)`;
  $('#tbody').innerHTML = l.length ? l.map(p => `<tr>
    <td data-label="Nº"><strong>#${p.id}</strong></td>
    <td data-label="Data">${esc(dataBR(p.criado_em))}</td>
    <td data-label="Cliente">${esc(p.cliente_nome)}</td>
    <td data-label="Itens" class="num">${p.qtd_itens}</td>
    <td data-label="Total" class="num"><strong>${brl(p.total)}</strong></td>
    <td data-label="Status"><select class="status-select" data-status="${p.id}" aria-label="Status do pedido ${p.id}" ${p.status === 'cancelado' ? 'disabled' : ''}>
      ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === p.status ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
    <td class="acoes-cel"><div class="acoes">
      <button class="btn pequeno" data-acao="ver" data-id="${p.id}">👁️ Ver</button>
      <button class="btn pequeno" data-acao="editar" data-id="${p.id}">✏️ Editar</button>
      <button class="btn pequeno perigo" data-acao="excluir" data-id="${p.id}">🗑️</button></div></td></tr>`).join('')
    : `<tr><td colspan="7"><div class="vazio" style="border:0">Nenhum pedido encontrado.</div></td></tr>`;
}

async function detalhesPedido(id) {
  try {
    const p = await api('/pedidos/' + id);
    abrirModal('Pedido #' + p.id, `
      <p><span class="tag ${STATUS_TAG[p.status]}">${STATUS[p.status]}</span> · ${esc(dataBR(p.criado_em))}</p>
      <div class="resumo"><strong>${esc(p.cliente_nome)}</strong><br>📞 ${esc(p.telefone)}<br>📍 ${esc(p.endereco)}<br>💳 ${esc(PAGAMENTO[p.pagamento])}</div>
      <div class="resumo">${p.itens.map(i => `<div class="resumo-linha"><span>${i.quantidade}× ${esc(i.emoji)} ${esc(i.nome)} <span class="muted">(${brl(i.preco_unit)})</span></span><span>${brl(i.subtotal)}</span></div>`).join('')}
        <hr><div class="resumo-linha"><strong>Total</strong><strong>${brl(p.total)}</strong></div></div>
      <div class="modal-acoes"><button class="btn" data-fechar2>Fechar</button></div>`);
    $('[data-fechar2]', modal).onclick = () => modal.close();
  } catch (e) { toast(e.message, 'erro'); }
}

function formPedido(p) {
  abrirModal('Editar pedido #' + p.id, `
    <form id="form-ped" novalidate><div class="form-erro" role="alert"></div>
      ${campo('Nome do cliente *', 'cliente_nome', `<input id="cliente_nome" name="cliente_nome" maxlength="80" value="${esc(p.cliente_nome)}">`)}
      ${campo('Telefone (com DDD) *', 'telefone', `<input id="telefone" name="telefone" inputmode="tel" value="${esc(p.telefone)}">`)}
      ${campo('Endereço *', 'endereco', `<input id="endereco" name="endereco" maxlength="200" value="${esc(p.endereco)}">`)}
      <div class="grade-2">
        ${campo('Pagamento *', 'pagamento', `<select id="pagamento" name="pagamento">${Object.entries(PAGAMENTO).map(([k, v]) => `<option value="${k}" ${k === p.pagamento ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
        ${campo('Status', 'status', `<select id="status" name="status" ${p.status === 'cancelado' ? 'disabled' : ''}>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === p.status ? 'selected' : ''}>${v}</option>`).join('')}</select>`,
          p.status === 'cancelado' ? 'Pedidos cancelados não podem ser reabertos.' : 'Cancelar devolve os itens ao estoque.')}
      </div>
      <div class="modal-acoes"><button type="button" class="btn" data-cancelar>Cancelar</button><button class="btn primario" type="submit">Salvar</button></div></form>`);
  const form = $('#form-ped');
  $('[data-cancelar]', form).onclick = () => modal.close();
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const erros = {};
    if (d.cliente_nome.trim().length < 3) erros.cliente_nome = 'Informe o nome (mínimo 3 letras).';
    const tel = d.telefone.replace(/\D/g, '');
    if (tel.length < 10 || tel.length > 11) erros.telefone = 'Informe um telefone com DDD (10 ou 11 dígitos).';
    if (d.endereco.trim().length < 8) erros.endereco = 'Informe o endereço completo (mínimo 8 caracteres).';
    if (Object.keys(erros).length) return mostrarErros(form, erros, 'Corrija os campos destacados.');
    try {
      await api('/pedidos/' + p.id, 'PUT', d);
      modal.close(); toast('Pedido atualizado!'); carregarPedidos();
    } catch (e) { mostrarErros(form, e.campos, e.message); }
  });
}

// ---------- Roteamento ----------
const ROTAS = { '#/loja': viewLoja, '#/produtos': viewProdutos, '#/categorias': viewCategorias, '#/pedidos': viewPedidos };

async function rotear() {
  const hash = ROTAS[location.hash] ? location.hash : '#/loja';
  $$('#nav a').forEach(a => a.classList.toggle('ativo', a.getAttribute('href') === hash));
  $('#nav').classList.remove('aberto');
  $('#btn-menu').setAttribute('aria-expanded', 'false');
  $('#app').innerHTML = '<div class="carregando">Carregando...</div>';
  try { await ROTAS[hash](); }
  catch (e) {
    $('#app').innerHTML = `<div class="vazio"><span class="emoji">⚠️</span>${esc(e.message || 'Erro ao carregar a página.')}<br><br><button class="btn" onclick="location.reload()">Tentar novamente</button></div>`;
  }
  window.scrollTo(0, 0);
}

$('#btn-menu').onclick = () => {
  const aberto = $('#nav').classList.toggle('aberto');
  $('#btn-menu').setAttribute('aria-expanded', String(aberto));
};
window.addEventListener('hashchange', rotear);
document.addEventListener('keydown', e => { if (e.key === 'Escape') abrirCarrinho(false); });
renderCart();
rotear();

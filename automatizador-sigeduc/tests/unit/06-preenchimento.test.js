'use strict';
const test = require('node:test');
const assert = require('../helpers/assert');
const { pagina, paginaFixture, fixture } = require('../helpers/ambiente');
const { paginaSigeduc, periodosSemanais } = require('../helpers/pagina-sigeduc');

/** Instala "vigias": qualquer envio de formulário ou clique em botão/link é registrado. */
function vigiar(window) {
  const ev = { submits: 0, cliques: [], input: 0, change: 0, blur: 0 };
  const doc = window.document;
  doc.addEventListener('submit', (e) => {
    ev.submits++;
    e.preventDefault();
  }, true);
  window.HTMLFormElement.prototype.submit = function () { ev.submits++; };
  window.HTMLFormElement.prototype.requestSubmit = function () { ev.submits++; };
  doc.addEventListener('click', (e) => ev.cliques.push(e.target.tagName + (e.target.id ? '#' + e.target.id : '') + (e.target.getAttribute('onclick') ? '[' + e.target.getAttribute('onclick') + ']' : '')), true);
  for (const t of ['input', 'change']) doc.addEventListener(t, (e) => { if (e.target.tagName === 'TEXTAREA') ev[t]++; }, true);
  doc.addEventListener('blur', (e) => { if (e.target.tagName === 'TEXTAREA') ev.blur++; }, true);
  return ev;
}
function valores(document) {
  return Array.from(document.querySelectorAll('textarea')).map((t) => t.value);
}
function planoDe(linhas, unidade, extra) {
  return Object.assign({ unidade, expandirUnidade: false, itens: linhas.map((l) => ({ chave: l.campo.chave, semana: l.registro.semana, inicio: l.campo.inicio, fim: l.campo.fim, valorAnterior: l.campo.valorAtual, valorNovo: l.registro.conteudo })) }, extra);
}

test('página real: preenche somente os campos autorizados, dispara eventos e não envia nada', async () => {
  const { window, document, NS } = paginaFixture('sigeduc-real-anonimizado.html');
  const ev = vigiar(window);
  const p = await NS.planilha.lerArquivo(new Uint8Array(fixture('planejamento-real-1-unidade.xlsx')).buffer);
  const campos = NS.reconhecimento.analisarDocumento(document).publico.campos;
  const s = NS.associacao.associar(NS.planilha.filtrar(p.registros, 'lingua portuguesa', 1), campos, 1);
  const autorizadas = s.linhas.filter((l) => l.selecionadoPadrao).concat(s.linhas.find((l) => l.registro.semana === 'Semana 2'));
  const antes = valores(document);
  const res = NS.preenchimento.preencher(document, planoDe(autorizadas, 1));
  assert.equal(res.ok, true);
  assert.equal(res.preenchidos, 7);
  assert.equal(res.naoPreenchidos, 0);
  const depois = valores(document);
  const alterados = depois.map((v, i) => (v !== antes[i] ? i : -1)).filter((i) => i >= 0);
  assert.deepEqual(alterados, [1, 2, 9, 10, 11, 12, 13], 'somente os 7 campos autorizados da 1ª unidade');
  assert.equal(document.getElementById('formLista:conteudoj_id_2').value, p.registros[1].conteudo);
  assert.ok(depois.slice(14).every((v) => v === ''), '2ª e 3ª unidades intactas');
  assert.equal(document.getElementById('formLista:conteudo').value, '', 'período sem registro intacto');
  assert.equal(ev.submits, 0);
  assert.deepEqual(ev.cliques, []);
  assert.equal(ev.input, 7);
  assert.equal(ev.change, 7);
  assert.equal(ev.blur, 7);
  assert.equal(document.querySelectorAll('input[type=checkbox]:checked').length, 0, 'checkboxes não são tocados');
});

test('revalidação: conteúdo alterado, período alterado, campo removido, unidade errada, duplicado ou vazio', () => {
  const html = paginaSigeduc({ unidades: [{ numero: 1, expandida: true, periodos: periodosSemanais('2026-02-03', 6) }, { numero: 2, expandida: false, periodos: periodosSemanais('2026-05-05', 1) }] });
  const { document, NS } = pagina(html);
  const a = NS.reconhecimento.analisarDocumento(document).publico.campos;
  const item = (c, valorNovo) => ({ chave: c.chave, semana: c.chave, inicio: c.inicio, fim: c.fim, valorAnterior: c.valorAtual, valorNovo: valorNovo == null ? 'novo' : valorNovo });
  // modificações na página DEPOIS da prévia
  document.getElementById('formLista:conteudoj_id_1').value = 'digitado pelo professor';
  document.getElementById('formLista:dataFimj_id_2').textContent = '07/02/2026';
  document.getElementById('formLista:conteudoj_id_3').remove();
  const plano = {
    unidade: 1,
    itens: [item(a[0]), item(a[1]), item(a[2]), item(a[3]), item(a[4], '   '), item(a[5]), item(a[5]), item(a[6])],
  };
  const res = NS.preenchimento.preencher(document, plano);
  const motivos = res.resultados.map((r) => (r.preenchido ? 'OK' : r.motivo));
  assert.equal(motivos[0], 'OK');
  assert.match(motivos[1], /conteúdo atual do campo mudou/);
  assert.match(motivos[2], /período do campo mudou|associação comprovada/);
  assert.match(motivos[3], /não existe mais/);
  assert.match(motivos[4], /vazio/);
  assert.match(motivos[5], /mais de uma vez/);
  assert.match(motivos[6], /mais de uma vez/);
  assert.match(motivos[7], /outra unidade/);
  assert.equal(document.getElementById('formLista:conteudoj_id_1').value, 'digitado pelo professor', 'texto digitado preservado');
  assert.equal(res.preenchidos, 1);
});

test('campos bloqueados não são escritos mesmo se o plano pedir', () => {
  const { document, NS } = paginaFixture('conflitos.html');
  const a = NS.reconhecimento.analisarDocumento(document).publico.campos;
  const it = (k) => {
    const c = a.find((x) => x.chave === 'id:formLista:conteudo' + k);
    return { chave: c.chave, semana: k, inicio: c.inicio || '2026-02-02', fim: c.fim || '2026-02-06', valorAnterior: '', valorNovo: 'x' };
  };
  const res = NS.preenchimento.preencher(document, { unidade: 1, itens: ['A', 'C', 'D', 'E'].map(it) });
  assert.deepEqual(res.resultados.map((r) => r.preenchido), [false, false, false, false]);
  assert.match(res.resultados[0].motivo, /associação comprovada/);
  assert.match(res.resultados[1].motivo, /desabilitado/);
  assert.match(res.resultados[3].motivo, /editor HTML/);
  assert.ok(Array.from(document.querySelectorAll('textarea')).every((t) => t.value === ''));
});

test('expansão opcional da unidade recolhida pelo alternador seguro (scripts da página ativos)', () => {
  const html = paginaSigeduc({ unidades: [{ numero: 1, expandida: true, periodos: periodosSemanais('2026-02-03', 1) }, { numero: 2, expandida: false, periodos: periodosSemanais('2026-05-05', 2) }] });
  const { window, document, NS } = pagina(html, { scripts: true });
  const ev = vigiar(window);
  const a = NS.reconhecimento.analisarDocumento(document).publico.campos.filter((c) => c.unidade === 2);
  const res = NS.preenchimento.preencher(document, { unidade: 2, expandirUnidade: true, itens: a.map((c) => ({ chave: c.chave, semana: 's', inicio: c.inicio, fim: c.fim, valorAnterior: '', valorNovo: 'conteúdo novo' })) });
  assert.equal(res.preenchidos, 2);
  assert.equal(res.expansao, 'unidade expandida para revisão');
  assert.equal(document.querySelector('tr.linha_2').style.display, 'table-row');
  assert.equal(ev.cliques.length, 1);
  assert.match(ev.cliques[0], /^TD\[toggleLinha\(2\);\]$/);
  assert.equal(ev.submits, 0);
});

test('alternador que também envia o formulário NÃO é acionado', () => {
  const html = paginaSigeduc({ unidades: [{ numero: 1, expandida: false, periodos: periodosSemanais('2026-02-03', 1) }] }).replace('onclick="toggleLinha(1);"', 'onclick="toggleLinha(1); document.forms[0].submit();"');
  const { window, document, NS } = pagina(html, { scripts: true });
  const ev = vigiar(window);
  const a = NS.reconhecimento.analisarDocumento(document).publico;
  assert.equal(a.unidades[0].alternador.seguro, false);
  const c = a.campos[0];
  const res = NS.preenchimento.preencher(document, { unidade: 1, expandirUnidade: true, itens: [{ chave: c.chave, semana: 's', inicio: c.inicio, fim: c.fim, valorAnterior: '', valorNovo: 'x' }] });
  assert.equal(res.preenchidos, 1);
  assert.match(res.expansao, /expanda a unidade manualmente/);
  assert.deepEqual(ev.cliques, []);
  assert.equal(ev.submits, 0);
});

test('plano inválido é recusado', () => {
  const { document, NS } = paginaFixture('fieldset-legend.html');
  assert.equal(NS.preenchimento.preencher(document, null).ok, false);
  assert.equal(NS.preenchimento.preencher(document, { unidade: '1', itens: [] }).ok, false);
});

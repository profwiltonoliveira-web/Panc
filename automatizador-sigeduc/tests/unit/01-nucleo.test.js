'use strict';
const test = require('node:test');
const assert = require('../helpers/assert');
const { ambienteVazio } = require('../helpers/ambiente');

const { NS } = ambienteVazio();
const { datas, unidades, disciplinas, texto } = NS;

test('datas: dd/mm/aaaa válidas e inválidas', () => {
  assert.equal(datas.deBR('10/02/2026'), '2026-02-10');
  assert.equal(datas.deBR('1/3/2026'), '2026-03-01');
  assert.equal(datas.deBR('31/02/2026'), null, '31/02 não existe');
  assert.equal(datas.deBR('29/02/2028'), '2028-02-29', 'ano bissexto');
  assert.equal(datas.deBR('29/02/2026'), null);
  assert.equal(datas.deBR('2026-02-10'), null);
});

test('datas: série do Excel (sistemas 1900 e 1904)', () => {
  assert.equal(datas.deSerialExcel(46072, false), '2026-02-19');
  assert.equal(datas.deSerialExcel(46073.5, false), '2026-02-20', 'hora é descartada');
  assert.equal(datas.deSerialExcel(46072 - 1462, true), '2026-02-19');
  assert.equal(datas.deSerialExcel(0, false), null);
});

test('datas: interpretação de células', () => {
  assert.deepEqual(datas.interpretarCelula('19/02/2026'), { iso: '2026-02-19' });
  assert.deepEqual(datas.interpretarCelula('2026-02-19 00:00:00'), { iso: '2026-02-19' });
  assert.deepEqual(datas.interpretarCelula('2026-02-19T00:00:00Z'), { iso: '2026-02-19' });
  assert.ok(datas.interpretarCelula('30/02/2026').erro);
  assert.ok(datas.interpretarCelula('fevereiro').erro);
  assert.ok(datas.interpretarCelula('').erro);
  assert.ok(datas.interpretarCelula(null).erro);
});

test('datas: extração de intervalos em rótulos', () => {
  const r = datas.extrairIntervalos('De: 10/02/2026\n   a 12/02/2026 -');
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].inicio, r[0].fim, r[0].valido], ['2026-02-10', '2026-02-12', true]);
  assert.equal(datas.extrairIntervalos('De 01/06/2026 até 05/06/2026')[0].fim, '2026-06-05');
  assert.equal(datas.extrairIntervalos('05/06/2026 – 01/06/2026')[0].valido, false, 'fim antes do início');
  assert.equal(datas.extrairIntervalos('Data: 10/02/2026').length, 0, 'data única não é intervalo');
  assert.equal(datas.extrairIntervalos('01/01/2026 a 02/01/2026 e 03/01/2026 a 04/01/2026').length, 2);
});

test('datas: contido e sobreposição consideram as duas datas', () => {
  assert.ok(datas.contido('2026-02-26', '2026-02-27', '2026-02-24', '2026-02-27'));
  assert.ok(!datas.contido('2026-02-23', '2026-02-27', '2026-02-24', '2026-02-27'));
  assert.ok(datas.sobrepoe('2026-02-23', '2026-02-24', '2026-02-24', '2026-02-27'));
  assert.ok(!datas.sobrepoe('2026-02-20', '2026-02-23', '2026-02-24', '2026-02-27'));
});

test('unidades: rótulos estritos do DOM', () => {
  for (const [t, n] of [['1ª Unidade', 1], [' 2ª UNIDADE ', 2], ['3a. unidade', 3], ['Unidade II', 2], ['UNIDADE 4', 4], ['IV Unidade', 4], ['Primeira unidade', 1], ['1º Unidade:', 1]]) {
    assert.equal(unidades.rotuloEstrito(t), n, t);
  }
  for (const t of ['Selecionar Todo(a) 1ª Unidade', 'Exibir topicos da 1ª unidade', 'Unidade escolar', '1', 'Unidade 99']) {
    assert.equal(unidades.rotuloEstrito(t), null, t);
  }
});

test('unidades: rótulos da planilha', () => {
  for (const [t, n] of [['I Unidade', 1], ['II Unidade', 2], ['1ª Unidade', 1], ['1', 1], [3, 3], ['III', 3], ['2ª', 2]]) {
    assert.equal(unidades.rotuloPlanilha(t), n, String(t));
  }
  assert.equal(unidades.rotuloPlanilha('Unidade final'), null);
  assert.equal(unidades.mencionada('Exibir topicos da 3ª unidade '), 3);
});

test('disciplinas: comparação tolerante a acentos e maiúsculas', () => {
  assert.equal(disciplinas.comparar('Língua Portuguesa', 'LINGUA PORTUGUESA'), 'igual');
  assert.equal(disciplinas.comparar('Matemática', 'MATEMATICA APLICADA'), 'compativel');
  assert.equal(disciplinas.comparar('Língua Portuguesa', 'MATEMATICA'), 'diferente');
  assert.equal(disciplinas.comparar('Português', 'LINGUA PORTUGUESA'), 'diferente');
});

test('texto: equivalência ignora apenas quebras CRLF e bordas', () => {
  assert.ok(texto.equivalentes('a\r\nb ', 'a\nb'));
  assert.ok(!texto.equivalentes('a b', 'a  b'));
});

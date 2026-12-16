'use strict';
/**
 * Página REAL do SIGEduc (Cadastrar Conteúdo Ministrado), capturada do
 * navegador do professor e anonimizada.
 */
const test = require('node:test');
const assert = require('../helpers/assert');
const { paginaFixture } = require('../helpers/ambiente');

const { document, NS } = paginaFixture('sigeduc-real-anonimizado.html');
const r = NS.reconhecimento.analisarDocumento(document).publico;
const daUnidade = (n) => r.campos.filter((c) => c.unidade === n);

test('informações da página', () => {
  assert.equal(r.pagina.trilha, 'Diário de Classe Digital > Cadastrar Conteúdo Ministrado');
  assert.equal(r.pagina.componente, 'LINGUA PORTUGUESA');
  assert.equal(r.pagina.turma, 'PIINT7T2B (2026.1)');
  assert.equal(r.pagina.url, 'https://sigeduc.educacao.ba.gov.br/sigeduc/diario_classe/conteudo_ministrado/lista_topicos.jsf', 'URL sem parâmetros');
});

test('três unidades, títulos, alternadores e estados', () => {
  assert.deepEqual(
    r.unidades.map((u) => [u.numero, u.titulo, u.campos, u.estado, u.indiceControle, u.alternador.seguro]),
    [
      [1, '1ª Unidade', 14, 'expandida', 1, true],
      [2, '2ª Unidade', 12, 'recolhida', 2, true],
      [3, '3ª Unidade', 15, 'recolhida', 3, true],
    ]
  );
  assert.equal(r.unidades[0].icone.id, 'seta_1');
  assert.ok(r.unidades[1].evidencias.some((e) => /Exibir topicos da 2ª unidade/.test(e)));
});

test('41 campos, todos com unidade e período comprovados por evidências independentes', () => {
  assert.equal(r.totais.campos, 41);
  assert.equal(r.totais.associados, 41);
  for (const c of r.campos) {
    assert.ok(c.evidenciasUnidade.some((e) => /^posição/.test(e)), c.chave);
    assert.ok(c.evidenciasUnidade.some((e) => /linha_\d/.test(e)), c.chave + ' contêiner');
    assert.ok(c.evidenciasUnidade.some((e) => /topSelecionada_\d/.test(e)), c.chave + ' checkbox');
    assert.equal(c.evidenciasPeriodo.length, 2, c.chave + ' rótulo + identificador');
  }
});

test('períodos da 1ª unidade, na ordem da página', () => {
  const p = daUnidade(1).map((c) => c.inicio.slice(5) + '/' + c.fim.slice(5));
  assert.deepEqual(p, ['02-10/02-10', '02-19/02-20', '02-24/02-27', '03-03/03-06', '03-10/03-13', '03-17/03-20', '03-24/03-27', '03-31/03-31', '04-07/04-10', '04-16/04-17', '04-23/04-24', '04-30/04-30', '05-07/05-08', '05-14/05-15']);
  assert.equal(daUnidade(1)[0].chave, 'id:formLista:conteudo');
  assert.equal(daUnidade(1)[13].chave, 'id:formLista:conteudoj_id_13');
});

test('unidades recolhidas: campos ocultos, mas pertencimento comprovado', () => {
  assert.ok(daUnidade(1).every((c) => c.visivel));
  for (const n of [2, 3]) {
    assert.ok(daUnidade(n).every((c) => !c.visivel && /display:none em tr\.linha_/.test(c.motivoOculto)));
  }
  assert.equal(daUnidade(2)[0].inicio, '2026-05-21');
  assert.equal(daUnidade(3)[14].fim, '2026-12-11');
});

test('a análise não altera a página', () => {
  const { document: d2, NS: ns2 } = paginaFixture('sigeduc-real-anonimizado.html');
  const antes = d2.documentElement.outerHTML;
  ns2.reconhecimento.analisarDocumento(d2);
  assert.equal(d2.documentElement.outerHTML, antes);
});

test('o indicador de carregamento não é usado como identificação', () => {
  const { document: d2, NS: ns2 } = paginaFixture('sigeduc-real-anonimizado.html');
  d2.getElementById('img_carregando').remove();
  d2.getElementById('loading').remove();
  assert.equal(ns2.reconhecimento.analisarDocumento(d2).publico.totais.associados, 41);
});

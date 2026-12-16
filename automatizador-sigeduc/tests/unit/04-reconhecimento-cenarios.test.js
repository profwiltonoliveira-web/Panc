'use strict';
/** Representações de DOM diferentes da página real. */
const test = require('node:test');
const assert = require('../helpers/assert');
const { pagina, paginaFixture } = require('../helpers/ambiente');
const { paginaSigeduc, periodosSemanais } = require('../helpers/pagina-sigeduc');

function analisar(html) {
  const { document, NS } = typeof html === 'string' ? pagina(html) : html;
  return NS.reconhecimento.analisarDocumento(document).publico;
}
const porChave = (r) => Object.fromEntries(r.campos.map((c) => [c.chave, c]));

test('fieldset/legend com IDs dinâmicos e unidade recolhida por CSS', () => {
  const r = analisar(paginaFixture('fieldset-legend.html'));
  assert.deepEqual(r.unidades.map((u) => [u.numero, u.campos, u.estado]), [[1, 3, 'expandida'], [2, 2, 'recolhida']]);
  assert.equal(r.totais.associados, 5);
  assert.equal(r.pagina.componente, 'MATEMATICA');
  const c = porChave(r)['id:j_idt90:1:j_idt77'];
  assert.deepEqual([c.unidade, c.inicio, c.fim, c.visivel], [2, '2026-05-12', '2026-05-15', false]);
  assert.ok(c.evidenciasUnidade.some((e) => /contêiner exclusivo fieldset/.test(e)));
});

test('contêineres div.unidade_N com unidades fora de ordem (2, 1, 3)', () => {
  const r = analisar(paginaFixture('divs-classes-fora-de-ordem.html'));
  const c = porChave(r);
  assert.equal(c['name:txt_a91'].unidade, 2);
  assert.equal(c['name:txt_b11'].unidade, 1);
  assert.equal(c['name:txt_c31'].unidade, 3);
  assert.equal(c['name:txt_c31'].visivel, false);
  assert.equal(c['name:txt_a92'].inicio, '2026-06-08');
});

test('SEGURANÇA: ligação apenas pela posição não é aceita', () => {
  const r = analisar(paginaFixture('somente-posicao.html'));
  assert.equal(r.totais.associados, 0);
  for (const c of r.campos) assert.match(c.problemas.join(), /apenas pela posição/);
  assert.equal(r.campos[0].unidadeProvavel, 1, 'a unidade provável é informada no diagnóstico');
});

test('dois campos no mesmo período: escolhe o de "conteúdo" ou recusa por ambiguidade', () => {
  const c = porChave(analisar(paginaFixture('dois-campos-por-periodo.html')));
  assert.equal(c['id:cont_1'].associado, true);
  assert.equal(c['id:obs_1'].associado, false);
  assert.match(c['id:obs_1'].problemas.join(), /campo adicional do mesmo período/);
  assert.equal(c['id:t_a'].associado, false);
  assert.equal(c['id:t_b'].associado, false);
  assert.match(c['id:t_a'].problemas.join(), /mais de um campo candidato/);
});

test('evidências contraditórias e campos bloqueados', () => {
  const c = porChave(analisar(paginaFixture('conflitos.html')));
  assert.match(c['id:formLista:conteudoA'].problemas.join(), /contraditórias.*linha_2.*2ª Unidade/);
  assert.match(c['id:formLista:conteudoB'].problemas.join(), /conflito de período.*09\/02\/2026 a 13\/02\/2026.*10\/02\/2026 a 13\/02\/2026/);
  assert.equal(c['id:formLista:conteudoC'].editavel, false);
  assert.match(c['id:formLista:conteudoC'].motivoNaoEditavel, /desabilitado/);
  assert.match(c['id:formLista:conteudoD'].motivoNaoEditavel, /somente leitura/);
  assert.ok(c['id:formLista:conteudoE'].editorHtml);
  assert.match(c['id:formLista:conteudoF'].problemas.join(), /topSelecionada_2 indica a 2ª Unidade/);
  assert.equal(c['id:formLista:conteudoG'].unidade, 2);
  for (const k of ['A', 'B', 'F']) assert.equal(c['id:formLista:conteudo' + k].associado, false);
});

test('campos fora de unidades, modal oculto e rótulo com dois períodos', () => {
  const c = porChave(analisar(paginaFixture('campos-fora-de-unidade.html')));
  assert.match(c['id:observacoesGerais'].problemas.join(), /não há cabeçalho de unidade/);
  assert.equal(c['name:conteudo1'].associado, true);
  assert.match(c['name:conteudo2'].problemas.join(), /mais de um período/);
  assert.equal(c['id:modalTexto'].associado, false);
  assert.match(c['id:modalTexto'].problemas.join(), /não está estruturalmente junto/);
});

test('rótulo como texto solto no mesmo contêiner do campo', () => {
  const r = analisar(paginaFixture('rotulo-texto-solto.html'));
  assert.deepEqual(r.campos.map((c) => [c.unidade, c.inicio]), [[1, '2026-02-02'], [1, '2026-02-09']]);
});

test('página que não é de planejamento', () => {
  const r = analisar(paginaFixture('sem-unidades.html'));
  assert.equal(r.unidades.length, 0);
  assert.equal(r.problemas.length, 2);
});

test('IDs dinâmicos arbitrários e quantidades diferentes de semanas por unidade', () => {
  const ids = ['', ':0:a7', ':1:zz', 'X9_k', '_4q', 'j_idt999', '-r', 'p0', 'p01', 'p001'];
  const html = paginaSigeduc({
    gerarId: (u, i, g) => ids[g],
    unidades: [
      { numero: 1, expandida: true, periodos: periodosSemanais('2026-02-03', 3) },
      { numero: 2, expandida: false, periodos: periodosSemanais('2026-05-05', 6) },
      { numero: 3, expandida: false, periodos: periodosSemanais('2026-09-01', 1) },
    ],
  });
  const r = analisar(html);
  assert.deepEqual(r.unidades.map((u) => u.campos), [3, 6, 1]);
  assert.equal(r.totais.associados, 10);
});

test('sem pareamento por identificador: rótulo + estrutura bastam', () => {
  const r = analisar(paginaSigeduc({ semPareamento: true, unidades: [{ numero: 1, expandida: true, periodos: periodosSemanais('2026-02-03', 4) }] }));
  assert.equal(r.totais.associados, 4);
  assert.ok(r.campos.every((c) => c.evidenciasPeriodo.length === 1));
});

test('índice de controle diferente do número da unidade (toggleLinha(7) para a 2ª unidade)', () => {
  const r = analisar(
    paginaSigeduc({
      unidades: [
        { numero: 1, indice: 5, expandida: true, periodos: periodosSemanais('2026-02-03', 2) },
        { numero: 2, indice: 7, expandida: false, periodos: periodosSemanais('2026-05-05', 2) },
      ],
    })
  );
  assert.deepEqual(r.unidades.map((u) => [u.numero, u.indiceControle, u.campos]), [[1, 5, 2], [2, 7, 2]]);
  assert.ok(r.campos[2].evidenciasUnidade.some((e) => /linha_7 → 2ª Unidade/.test(e)));
});

test('datas repetidas na mesma unidade são reconhecidas (a ambiguidade é tratada na associação)', () => {
  const r = analisar(paginaSigeduc({ unidades: [{ numero: 1, expandida: true, periodos: [['02/02/2026', '06/02/2026'], ['02/02/2026', '06/02/2026']] }] }));
  assert.equal(r.totais.associados, 2);
  assert.equal(r.campos[0].inicio, r.campos[1].inicio);
});

test('datas inválidas no rótulo e nos spans não são aceitas', () => {
  const r = analisar(paginaSigeduc({ unidades: [{ numero: 1, expandida: true, periodos: [['31/02/2026', '03/03/2026'], ['10/02/2026', '06/02/2026']] }] }));
  assert.equal(r.totais.associados, 0);
  assert.ok(r.campos.every((c) => /inválid/.test(c.problemas.join())));
});

test('IDs duplicados: chave cai para name/posição', () => {
  const html = paginaSigeduc({ unidades: [{ numero: 1, expandida: true, periodos: periodosSemanais('2026-02-03', 2) }] }).replace(/id="formLista:conteudo[^"]*"/g, 'id="dup"');
  const r = analisar(html);
  assert.deepEqual(r.campos.map((c) => c.tipoChave), ['name', 'name']);
});

test('desempenho: 5 unidades × 120 períodos (600 campos)', () => {
  const unidades = [1, 2, 3, 4, 5].map((n) => ({ numero: n, expandida: n === 1, periodos: periodosSemanais('202' + (n + 1) + '-02-03', 120) }));
  const html = paginaSigeduc({ unidades });
  const t0 = Date.now();
  const r = analisar(html);
  const ms = Date.now() - t0;
  assert.equal(r.totais.campos, 600);
  assert.equal(r.totais.associados, 600);
  assert.deepEqual(r.unidades.map((u) => u.campos), [120, 120, 120, 120, 120]);
  assert.ok(ms < 20000, 'análise levou ' + ms + ' ms');
});

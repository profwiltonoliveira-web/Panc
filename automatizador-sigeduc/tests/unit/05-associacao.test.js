'use strict';
const test = require('node:test');
const assert = require('../helpers/assert');
const { pagina, paginaFixture, fixture } = require('../helpers/ambiente');
const { paginaSigeduc } = require('../helpers/pagina-sigeduc');

function cenario(unidades) {
  const { document, NS } = pagina(paginaSigeduc({ unidades }));
  return { NS, campos: NS.reconhecimento.analisarDocumento(document).publico.campos };
}
const reg = (semana, inicio, fim, conteudo) => ({ linha: 2, semana, inicio, fim, conteudo: conteudo || 'novo ' + semana, disciplina: 'LP', unidade: 1 });

test('planilha real × página real: 6 exatas (pré-marcadas) e 6 contidas (exigem confirmação)', async () => {
  const { document, NS } = paginaFixture('sigeduc-real-anonimizado.html');
  const p = await NS.planilha.lerArquivo(new Uint8Array(fixture('planejamento-real-1-unidade.xlsx')).buffer);
  const campos = NS.reconhecimento.analisarDocumento(document).publico.campos;
  const s = NS.associacao.associar(NS.planilha.filtrar(p.registros, 'lingua portuguesa', 1), campos, 1);
  assert.equal(s.contagem.pronto, 6);
  assert.equal(s.contagem.contido, 6);
  const mapa = Object.fromEntries(s.linhas.map((l) => [l.registro.semana, l]));
  assert.equal(mapa['Semana 1'].campo.chave, 'id:formLista:conteudoj_id_1');
  assert.equal(mapa['Semana 1'].selecionadoPadrao, true);
  assert.equal(mapa['Semana 2'].situacao, 'contido');
  assert.equal(mapa['Semana 2'].campo.inicio, '2026-02-24');
  assert.equal(mapa['Semana 2'].selecionavel, true);
  assert.equal(mapa['Semana 2'].selecionadoPadrao, false, 'divergência nunca vem marcada');
  assert.equal(mapa['Semana 7'].campo.chave, 'id:formLista:conteudoj_id_8', 'pula o período de 31/03, sem registro na planilha');
  assert.ok(s.linhas.every((l) => l.campo.unidade === 1));
  assert.deepEqual(s.camposSemRegistro.map((c) => c.inicio), ['2026-02-10', '2026-03-31']);
});

test('exata com conteúdo existente: substituir só com marcação manual; igual → sem alteração', () => {
  const { NS, campos } = cenario([{ numero: 1, expandida: true, periodos: [['02/02/2026', '06/02/2026', 'texto antigo'], ['09/02/2026', '13/02/2026', 'mesmo texto']] }]);
  const s = NS.associacao.associar([reg('S1', '2026-02-02', '2026-02-06'), reg('S2', '2026-02-09', '2026-02-13', 'mesmo texto\r\n')], campos, 1);
  assert.deepEqual(s.linhas.map((l) => [l.situacao, l.selecionavel, l.selecionadoPadrao]), [['substituir', true, false], ['sem_alteracao', false, false]]);
});

test('datas repetidas na página → ambíguo, nada é preenchido', () => {
  const { NS, campos } = cenario([{ numero: 1, expandida: true, periodos: [['02/02/2026', '06/02/2026'], ['02/02/2026', '06/02/2026']] }]);
  const s = NS.associacao.associar([reg('S1', '2026-02-02', '2026-02-06'), reg('S1b', '2026-02-03', '2026-02-04')], campos, 1);
  assert.deepEqual(s.linhas.map((l) => l.situacao), ['ambiguo', 'ambiguo']);
  assert.ok(s.linhas.every((l) => !l.selecionavel));
});

test('dois registros para o mesmo campo → conflito em ambos', () => {
  const { NS, campos } = cenario([{ numero: 1, expandida: true, periodos: [['02/02/2026', '06/02/2026']] }]);
  const s = NS.associacao.associar([reg('S1', '2026-02-02', '2026-02-06'), reg('S1-bis', '2026-02-03', '2026-02-05')], campos, 1);
  assert.deepEqual(s.linhas.map((l) => l.situacao), ['conflito', 'conflito']);
});

test('sobreposição parcial ou abrangendo dois períodos → não preenche', () => {
  const { NS, campos } = cenario([{ numero: 1, expandida: true, periodos: [['02/02/2026', '06/02/2026'], ['09/02/2026', '13/02/2026']] }]);
  const s = NS.associacao.associar([reg('parcial', '2026-02-05', '2026-02-08'), reg('dois', '2026-02-02', '2026-02-13'), reg('maior', '2026-02-01', '2026-02-06')], campos, 1);
  assert.deepEqual(s.linhas.map((l) => l.situacao), ['divergente', 'ambiguo', 'divergente']);
  assert.ok(s.linhas.every((l) => !l.campo));
});

test('período de outra unidade: não preenche e aponta a unidade onde existe', () => {
  const { NS, campos } = cenario([
    { numero: 1, expandida: true, periodos: [['02/02/2026', '06/02/2026']] },
    { numero: 2, expandida: false, periodos: [['04/05/2026', '08/05/2026']] },
  ]);
  const s = NS.associacao.associar([reg('S-maio', '2026-05-04', '2026-05-08')], campos, 1);
  assert.equal(s.linhas[0].situacao, 'sem_campo');
  assert.match(s.linhas[0].mensagens.join(), /2ª Unidade/);
});

test('NUNCA associa por ordem: planilha embaralhada produz o mesmo mapeamento', () => {
  const { NS, campos } = cenario([{ numero: 1, expandida: true, periodos: [['02/02/2026', '06/02/2026'], ['09/02/2026', '13/02/2026'], ['16/02/2026', '20/02/2026']] }]);
  const regs = [reg('A', '2026-02-16', '2026-02-20'), reg('B', '2026-02-02', '2026-02-06'), reg('C', '2026-02-09', '2026-02-13')];
  const s = NS.associacao.associar(regs, campos, 1);
  assert.deepEqual(s.linhas.map((l) => [l.registro.semana, l.campo.inicio]), [['A', '2026-02-16'], ['B', '2026-02-02'], ['C', '2026-02-09']]);
});

test('campos bloqueados (desabilitado, somente leitura, editor HTML) não são selecionáveis', () => {
  const { document, NS } = paginaFixture('conflitos.html');
  const campos = NS.reconhecimento.analisarDocumento(document).publico.campos;
  const s = NS.associacao.associar([reg('C', '2026-02-16', '2026-02-20'), reg('D', '2026-02-23', '2026-02-27'), reg('E', '2026-03-02', '2026-03-06'), reg('A', '2026-02-02', '2026-02-06')], campos, 1);
  assert.deepEqual(s.linhas.map((l) => l.situacao), ['bloqueado', 'bloqueado', 'bloqueado', 'sem_campo']);
  assert.ok(s.camposNaoComprovados.length >= 2, 'campos com evidência contraditória aparecem como não comprovados');
});

test('unidade recolhida: preenchível com aviso de campo oculto', () => {
  const { NS, campos } = cenario([
    { numero: 1, expandida: true, periodos: [['02/02/2026', '06/02/2026']] },
    { numero: 2, expandida: false, periodos: [['04/05/2026', '08/05/2026']] },
  ]);
  const s = NS.associacao.associar([reg('S', '2026-05-04', '2026-05-08')], campos, 2);
  assert.equal(s.linhas[0].situacao, 'pronto');
  assert.match(s.linhas[0].mensagens.join(), /oculto/);
});

'use strict';
const test = require('node:test');
const assert = require('../helpers/assert');
const { paginaFixture, fixture } = require('../helpers/ambiente');

function frame(nome, frameId) {
  const { window, NS } = paginaFixture(nome);
  return { NS, r: { frameId, result: NS.agente.analisar.call(null, window) } };
}

test('agente devolve dados serializáveis com informações do frame', () => {
  const { r } = frame('sigeduc-real-anonimizado.html', 0);
  const copia = JSON.parse(JSON.stringify(r.result));
  assert.equal(copia.ok, true);
  assert.equal(copia.frame.topo, true);
  assert.equal(copia.campos.length, 41);
});

test('consolidação: um documento principal entre vários frames', () => {
  const a = frame('sigeduc-real-anonimizado.html', 0);
  const b = frame('sem-unidades.html', 3);
  const c = a.NS.diagnostico.consolidarFrames([b.r, a.r, { frameId: 9, result: null, error: { message: 'bloqueado' } }]);
  assert.equal(c.principal.frameId, 0);
  assert.equal(c.documentosAcessiveis, 2);
  assert.equal(c.documentosComFalha, 1);
  const msgs = a.NS.diagnostico.resumo(c, 1).map((m) => m.nivel + ': ' + m.texto);
  assert.ok(msgs.some((m) => /^ok: 3 unidade\(s\) encontrada\(s\): 1ª Unidade \(14 campos, expandida\); 2ª Unidade \(12 campos, recolhida\)/.test(m)), msgs.join('\n'));
  assert.ok(msgs.some((m) => /^ok: 41 campo\(s\).*41 com unidade e período comprovados; 14 visível\(is\) e 27 oculto\(s\)/.test(m)));
  assert.ok(msgs.some((m) => /1ª Unidade: 14 período\(s\), de 10\/02\/2026 a 15\/05\/2026/.test(m)));
  assert.ok(msgs.some((m) => /LINGUA PORTUGUESA — turma PIINT7T2B/.test(m)));
});

test('consolidação: dois frames com unidades → bloqueio por ambiguidade', () => {
  const a = frame('sigeduc-real-anonimizado.html', 0);
  const b = frame('fieldset-legend.html', 1);
  const c = a.NS.diagnostico.consolidarFrames([a.r, b.r]);
  assert.equal(c.principal, null);
  assert.match(c.problema, /2 documentos/);
});

test('consolidação: nenhum frame reconhecível', () => {
  const b = frame('sem-unidades.html', 0);
  const c = b.NS.diagnostico.consolidarFrames([b.r]);
  assert.equal(c.principal, null);
  const msgs = b.NS.diagnostico.resumo(c, 1);
  assert.equal(msgs[msgs.length - 1].nivel, 'erro');
});

test('resumo aponta unidade inexistente na página', () => {
  const a = frame('fieldset-legend.html', 0);
  const c = a.NS.diagnostico.consolidarFrames([a.r]);
  assert.ok(a.NS.diagnostico.resumo(c, 3).some((m) => m.nivel === 'erro' && /3ª Unidade não foi encontrada/.test(m.texto)));
});

test('relatório técnico JSON: completo, mas sem textos dos conteúdos', async () => {
  const a = frame('sigeduc-real-anonimizado.html', 0);
  const NS = a.NS;
  const p = await NS.planilha.lerArquivo(new Uint8Array(fixture('planejamento-real-1-unidade.xlsx')).buffer);
  p.arquivo = 'plano.xlsx';
  const consolidado = NS.diagnostico.consolidarFrames([a.r]);
  consolidado.principal.analise.campos[0].valorAtual = 'TEXTO SIGILOSO DO CAMPO';
  const assoc = NS.associacao.associar(NS.planilha.filtrar(p.registros, 'lingua portuguesa', 1), consolidado.principal.analise.campos, 1);
  const rel = NS.diagnostico.relatorioTecnico({ planilha: p, consolidado, associacao: assoc, selecao: { unidade: 1 } });
  const json = JSON.stringify(rel);
  assert.ok(!json.includes('TEXTO SIGILOSO'));
  assert.ok(!json.includes('Compreensão e interpretação'), 'conteúdo da planilha não vai para o relatório');
  assert.ok(!json.includes('PROFESSOR(A) EXEMPLO'));
  assert.equal(rel.documentos[0].campos[0].tamanhoConteudoAtual, 23);
  assert.equal(rel.documentos[0].unidades.length, 3);
  assert.equal(rel.associacao.linhas.length, 12);
  assert.equal(rel.planilha.registros[0].tamanhoConteudo > 100, true);
  assert.equal(rel.documentos[0].pagina.url.includes('?'), false);
});

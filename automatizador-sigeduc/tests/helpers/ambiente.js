'use strict';
/**
 * Carrega os módulos da extensão dentro de uma janela jsdom, exatamente como
 * o Chrome os injeta num frame (scripts clássicos que preenchem
 * globalThis.SIGEducAuto).
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { JSDOM } = require('jsdom');

const LIB = path.join(__dirname, '..', '..', 'extension', 'lib');
const ORDEM = ['nucleo.js', 'xlsx.js', 'planilha.js', 'reconhecimento.js', 'associacao.js', 'preenchimento.js', 'agente.js', 'diagnostico.js'];
const FIXTURES = path.join(__dirname, '..', 'fixtures');

function carregarModulos(window) {
  // APIs nativas do Chrome que o jsdom não expõe na janela
  window.TextDecoder = TextDecoder;
  window.DecompressionStream = globalThis.DecompressionStream;
  for (const f of ORDEM) {
    const p = path.join(LIB, f);
    if (fs.existsSync(p)) window.eval(fs.readFileSync(p, 'utf8') + '\n//# sourceURL=' + f);
  }
  window.SIGEducAuto.xlsx.configurar({ inflateRaw: async (b) => new Uint8Array(zlib.inflateRawSync(Buffer.from(b))) });
  return window.SIGEducAuto;
}

function pagina(html, opcoes = {}) {
  const dom = new JSDOM(html, {
    url: opcoes.url || 'https://sigeduc.educacao.ba.gov.br/sigeduc/diario_classe/conteudo_ministrado/lista_topicos.jsf?x=1',
    runScripts: opcoes.scripts ? 'dangerously' : 'outside-only',
    pretendToBeVisual: true,
  });
  const NS = carregarModulos(dom.window);
  return { dom, window: dom.window, document: dom.window.document, NS };
}

function fixture(nome) {
  return fs.readFileSync(path.join(FIXTURES, nome));
}
function paginaFixture(nome, opcoes) {
  return pagina(fixture(path.join('paginas', nome)).toString('utf8'), opcoes);
}
function ambienteVazio() {
  return pagina('<!DOCTYPE html><html><body></body></html>');
}

module.exports = { pagina, paginaFixture, fixture, ambienteVazio, FIXTURES };

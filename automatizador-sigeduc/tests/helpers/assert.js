'use strict';
/**
 * assert/strict, com deepEqual tolerante a "realms": objetos criados dentro
 * da janela jsdom têm protótipos diferentes dos do Node; comparamos os dados.
 */
const strict = require('node:assert/strict');
const dados = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const assert = Object.assign((...a) => strict(...a), strict, {
  deepEqual: (a, b, m) => strict.deepEqual(dados(a), dados(b), m),
});
module.exports = assert;

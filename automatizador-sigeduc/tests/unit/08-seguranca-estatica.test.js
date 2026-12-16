'use strict';
/** Verificações estáticas do código-fonte da extensão (garantias de segurança). */
const test = require('node:test');
const assert = require('../helpers/assert');
const fs = require('fs');
const path = require('path');

const EXT = path.join(__dirname, '..', '..', 'extension');
function arquivos(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? arquivos(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}
const js = arquivos(EXT).filter((f) => f.endsWith('.js'));
const ler = (f) => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));

test('nenhuma comunicação de rede no código da extensão', () => {
  for (const f of js) {
    const s = ler(f);
    for (const proibido of [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /sendBeacon/, /EventSource/, /https?:\/\//, /importScripts/]) {
      assert.ok(!proibido.test(s), path.basename(f) + ' contém ' + proibido);
    }
  }
});

test('nenhum envio de formulário; cliques apenas no alternador seguro e no download do relatório', () => {
  for (const f of js) {
    const s = ler(f);
    assert.ok(!/\.submit\s*\(|requestSubmit/.test(s), path.basename(f) + ' envia formulário');
    const cliques = (s.match(/\.click\s*\(/g) || []).length;
    const permitido = { 'preenchimento.js': 1, 'sidepanel.js': 1 }[path.basename(f)] || 0;
    assert.equal(cliques, permitido, path.basename(f) + ': ' + cliques + ' chamada(s) a .click()');
  }
  assert.match(ler(path.join(EXT, 'lib', 'preenchimento.js')), /if \(alternadorPodeSerAcionado\(alt\)\) \{\s*alt\.el\.click\(\)/);
  assert.match(ler(path.join(EXT, 'sidepanel', 'sidepanel.js')), /download: 'diagnostico-sigeduc-/);
});

test('o painel nunca insere HTML vindo da planilha ou da página', () => {
  const s = ler(path.join(EXT, 'sidepanel', 'sidepanel.js'));
  assert.ok(!/innerHTML|outerHTML\s*=|insertAdjacentHTML|document\.write|eval\(|new Function/.test(s));
});

test('manifesto: permissões mínimas, Manifest V3, sem scripts remotos', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions.slice().sort(), ['scripting', 'sidePanel']);
  assert.deepEqual(manifest.host_permissions, ['https://*.ba.gov.br/*', 'http://*.ba.gov.br/*']);
  assert.equal(manifest.content_scripts, undefined, 'nada é injetado automaticamente');
  assert.equal(manifest.web_accessible_resources, undefined);
  assert.match(manifest.content_security_policy.extension_pages, /script-src 'self'/);
});

test('todos os arquivos referenciados existem', () => {
  const refs = [manifest.background.service_worker, manifest.side_panel.default_path, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)];
  const html = fs.readFileSync(path.join(EXT, 'sidepanel', 'sidepanel.html'), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) refs.push(path.join('sidepanel', m[1]));
  const painel = fs.readFileSync(path.join(EXT, 'sidepanel', 'sidepanel.js'), 'utf8');
  for (const m of painel.matchAll(/'(lib\/[\w-]+\.js)'/g)) refs.push(m[1]);
  for (const r of refs) assert.ok(fs.existsSync(path.join(EXT, r)), 'ausente: ' + r);
  assert.equal(manifest.version, require(path.join(EXT, '..', 'package.json')).version);
});

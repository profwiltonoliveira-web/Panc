'use strict';
/**
 * Gera dist/automatizador-sigeduc-v<versão>.zip com o conteúdo da pasta
 * extension/ (para extrair e usar "Carregar sem compactação", ou para envio
 * à Chrome Web Store). Sem dependências: usa zlib do Node.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { crc32 } = require('../tests/helpers/gerar-xlsx');

const RAIZ = path.join(__dirname, '..');
const EXT = path.join(RAIZ, 'extension');
const versao = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).version;
const destino = path.join(RAIZ, 'dist', `automatizador-sigeduc-v${versao}.zip`);

function listar(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((e) => (e.isDirectory() ? listar(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

const partes = [];
const centrais = [];
let offset = 0;
const arquivos = listar(EXT).filter((f) => !/(^|\/)\./.test(path.relative(EXT, f)));
const dataDos = ((2026 - 1980) << 9) | (12 << 5) | 16; // data fixa → ZIP reprodutível
for (const f of arquivos) {
  const nome = Buffer.from('automatizador-sigeduc/' + path.relative(EXT, f).split(path.sep).join('/'), 'utf8');
  const dados = fs.readFileSync(f);
  const comp = zlib.deflateRawSync(dados, { level: 9 });
  const crc = crc32(dados);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(dataDos, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(comp.length, 18);
  local.writeUInt32LE(dados.length, 22);
  local.writeUInt16LE(nome.length, 26);
  partes.push(local, nome, comp);
  const c = Buffer.alloc(46);
  c.writeUInt32LE(0x02014b50, 0);
  c.writeUInt16LE(20, 4);
  c.writeUInt16LE(20, 6);
  c.writeUInt16LE(0x0800, 8);
  c.writeUInt16LE(8, 10);
  c.writeUInt16LE(dataDos, 14);
  c.writeUInt32LE(crc, 16);
  c.writeUInt32LE(comp.length, 20);
  c.writeUInt32LE(dados.length, 24);
  c.writeUInt16LE(nome.length, 28);
  c.writeUInt32LE(offset, 42);
  centrais.push(c, nome);
  offset += 30 + nome.length + comp.length;
}
const tamCentral = centrais.reduce((s, b) => s + b.length, 0);
const fim = Buffer.alloc(22);
fim.writeUInt32LE(0x06054b50, 0);
fim.writeUInt16LE(arquivos.length, 8);
fim.writeUInt16LE(arquivos.length, 10);
fim.writeUInt32LE(tamCentral, 12);
fim.writeUInt32LE(offset, 16);
fs.mkdirSync(path.dirname(destino), { recursive: true });
fs.writeFileSync(destino, Buffer.concat([...partes, ...centrais, fim]));
console.log(`${path.relative(RAIZ, destino)} — ${arquivos.length} arquivos`);

'use strict';
/**
 * Gera arquivos .xlsx mínimos para os testes (ZIP com método "stored" ou
 * "deflate"). Permite simular: abas diferentes, cabeçalhos fora de ordem,
 * textos compartilhados, texto rico, datas seriais, datas em texto e o
 * sistema de datas 1904.
 *
 * Uso:
 *   gerarXlsx({ abas: [{ nome: 'Planejamento', linhas: [[...], [...]] }], compartilhados: true, sistema1904: false })
 * Cada célula pode ser: string | number | null | { data: 'AAAA-MM-DD' } | { serial: n } | { rico: ['a', 'b'] }
 */
const zlib = require('zlib');

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABELA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(arquivos, comprimir) {
  const locais = [];
  const centrais = [];
  let offset = 0;
  for (const [nome, conteudo] of arquivos) {
    const dados = Buffer.from(conteudo, 'utf8');
    const comp = comprimir ? zlib.deflateRawSync(dados) : dados;
    const nomeBuf = Buffer.from(nome, 'utf8');
    const crc = crc32(dados);
    const metodo = comprimir ? 8 : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(metodo, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nomeBuf.length, 26);
    locais.push(local, nomeBuf, comp);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(metodo, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(dados.length, 24);
    central.writeUInt16LE(nomeBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrais.push(central, nomeBuf);
    offset += 30 + nomeBuf.length + comp.length;
  }
  const tamCentral = centrais.reduce((s, b) => s + b.length, 0);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(arquivos.length, 8);
  fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(tamCentral, 12);
  fim.writeUInt32LE(offset, 16);
  return Buffer.concat([...locais, ...centrais, fim]);
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function coluna(i) {
  let s = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}
function serialDe(iso, sistema1904) {
  const [a, m, d] = iso.split('-').map(Number);
  const base = sistema1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  return Math.round((Date.UTC(a, m - 1, d) - base) / 86400000);
}

function gerarXlsx({ abas, compartilhados = false, sistema1904 = false, comprimir = true, semEstilos = false }) {
  const strings = [];
  const idx = new Map();
  const sharedIndex = (s) => {
    if (!idx.has(s)) {
      idx.set(s, strings.length);
      strings.push(s);
    }
    return idx.get(s);
  };
  const arquivos = [];
  const sheetsXml = [];
  const rels = [];
  abas.forEach((aba, i) => {
    const linhasXml = aba.linhas
      .map((linha, r) => {
        const cels = linha
          .map((v, c) => {
            const ref = coluna(c) + (r + 1);
            if (v == null) return '';
            if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
            if (typeof v === 'object' && v.data) return `<c r="${ref}" s="1"><v>${serialDe(v.data, sistema1904)}</v></c>`;
            if (typeof v === 'object' && v.serial != null) return `<c r="${ref}" s="1"><v>${v.serial}</v></c>`;
            if (typeof v === 'object' && v.rico) {
              const si = v.rico.map((p) => `<r><t xml:space="preserve">${esc(p)}</t></r>`).join('');
              if (compartilhados) {
                const k = '\u0000rico' + strings.length;
                idx.set(k, strings.length);
                strings.push({ xml: si });
                return `<c r="${ref}" t="s"><v>${idx.get(k)}</v></c>`;
              }
              return `<c r="${ref}" t="inlineStr"><is>${si}</is></c>`;
            }
            if (compartilhados) return `<c r="${ref}" t="s"><v>${sharedIndex(String(v))}</v></c>`;
            return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
          })
          .join('');
        return `<row r="${r + 1}">${cels}</row>`;
      })
      .join('');
    arquivos.push([
      `xl/worksheets/sheet${i + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${linhasXml}</sheetData></worksheet>`,
    ]);
    sheetsXml.push(`<sheet name="${esc(aba.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`);
    rels.push(`<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`);
  });
  rels.push(`<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`);
  arquivos.unshift(
    [
      'xl/workbook.xml',
      `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr${sistema1904 ? ' date1904="1"' : ''}/><sheets>${sheetsXml.join('')}</sheets></workbook>`,
    ],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`]
  );
  if (!semEstilos) {
    arquivos.push([
      'xl/styles.xml',
      `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="165" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    ]);
  }
  if (strings.length) {
    const sis = strings.map((s) => (typeof s === 'object' ? `<si>${s.xml}</si>` : `<si><t xml:space="preserve">${esc(s)}</t></si>`)).join('');
    arquivos.push(['xl/sharedStrings.xml', `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${sis}</sst>`]);
  }
  arquivos.push(['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>']);
  return zip(arquivos, comprimir);
}

const CABECALHO = ['Disciplina', 'Unidade', 'Semana', 'Data inicial', 'Data final', 'Conteúdo da semana'];

module.exports = { gerarXlsx, CABECALHO, crc32, zip };

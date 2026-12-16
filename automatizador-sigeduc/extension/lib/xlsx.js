/*
 * Automatizador SIGEduc — leitor XLSX local.
 *
 * Lê arquivos .xlsx inteiramente no navegador, sem bibliotecas externas e
 * sem enviar dados a servidores. Um .xlsx é um ZIP com arquivos XML; aqui
 * implementamos apenas o necessário: diretório central do ZIP, métodos
 * "stored" (0) e "deflate" (8), e a interpretação das células.
 *
 * Dependências do ambiente: DecompressionStream('deflate-raw') e DOMParser
 * (ambos nativos no Chrome). Os testes podem injetar alternativas via
 * SIGEducAuto.xlsx.configurar({ inflateRaw, DOMParser }).
 */
(function (root) {
  'use strict';
  const NS = (root.SIGEducAuto = root.SIGEducAuto || {});

  const config = { inflateRaw: null, DOMParser: null };

  class ErroXlsx extends Error {}

  // ------------------------------------------------------------------- ZIP
  function u16(b, o) {
    return b[o] | (b[o + 1] << 8);
  }
  function u32(b, o) {
    return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216;
  }

  function lerDiretorioZip(bytes) {
    // Procura o registro "End of central directory" (assinatura 0x06054b50).
    const min = Math.max(0, bytes.length - 65557);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= min; i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new ErroXlsx('O arquivo não é um .xlsx válido (estrutura ZIP não encontrada).');
    const total = u16(bytes, eocd + 10);
    let p = u32(bytes, eocd + 16);
    const entradas = new Map();
    const dec = new TextDecoder('utf-8');
    for (let i = 0; i < total; i++) {
      if (u32(bytes, p) !== 0x02014b50) throw new ErroXlsx('Diretório do arquivo .xlsx corrompido.');
      const metodo = u16(bytes, p + 10);
      const tamComp = u32(bytes, p + 20);
      const tamOrig = u32(bytes, p + 24);
      const lenNome = u16(bytes, p + 28);
      const lenExtra = u16(bytes, p + 30);
      const lenCom = u16(bytes, p + 32);
      const offLocal = u32(bytes, p + 42);
      const nome = dec.decode(bytes.subarray(p + 46, p + 46 + lenNome));
      entradas.set(nome, { nome, metodo, tamComp, tamOrig, offLocal });
      p += 46 + lenNome + lenExtra + lenCom;
    }
    return entradas;
  }

  async function inflateRawNativo(dados) {
    if (typeof root.DecompressionStream !== 'function') {
      throw new ErroXlsx('Este navegador não oferece descompactação nativa (DecompressionStream).');
    }
    const ds = new root.DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(dados).catch(() => {});
    writer.close().catch(() => {});
    const reader = ds.readable.getReader();
    const partes = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      partes.push(value);
      total += value.length;
    }
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of partes) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }

  async function extrair(bytes, entrada) {
    const p = entrada.offLocal;
    if (u32(bytes, p) !== 0x04034b50) throw new ErroXlsx('Entrada interna do .xlsx corrompida: ' + entrada.nome);
    const ini = p + 30 + u16(bytes, p + 26) + u16(bytes, p + 28);
    const dados = bytes.subarray(ini, ini + entrada.tamComp);
    if (entrada.metodo === 0) return dados;
    if (entrada.metodo === 8) {
      const inflar = config.inflateRaw || inflateRawNativo;
      return await inflar(dados);
    }
    throw new ErroXlsx('Método de compressão não suportado (' + entrada.metodo + ') em ' + entrada.nome);
  }

  // ------------------------------------------------------------------- XML
  function parser() {
    const P = config.DOMParser || root.DOMParser;
    if (!P) throw new ErroXlsx('DOMParser indisponível neste ambiente.');
    return new P();
  }

  function parseXml(txt, nome) {
    const doc = parser().parseFromString(txt, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) {
      throw new ErroXlsx('XML inválido dentro do .xlsx: ' + nome);
    }
    return doc;
  }

  /** Filhos diretos com determinado nome local (ignora prefixos de namespace). */
  function filhos(el, local) {
    const out = [];
    for (let c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1 && (c.localName || c.nodeName) === local) out.push(c);
    }
    return out;
  }
  function todos(el, local) {
    return Array.from(el.getElementsByTagNameNS('*', local));
  }
  function attr(el, nome) {
    if (el.hasAttribute(nome)) return el.getAttribute(nome);
    // atributos com prefixo, ex.: r:id
    for (const a of Array.from(el.attributes)) {
      if (a.localName === nome || a.name.endsWith(':' + nome)) return a.value;
    }
    return null;
  }
  /** Texto de <si>/<is>: concatena todos os <t>, ignorando fonética (<rPh>). */
  function textoRico(el) {
    let s = '';
    for (const t of todos(el, 't')) {
      let p = t.parentNode;
      let fonetico = false;
      while (p && p !== el) {
        if ((p.localName || p.nodeName) === 'rPh') fonetico = true;
        p = p.parentNode;
      }
      if (!fonetico) s += t.textContent;
    }
    return s;
  }

  // --------------------------------------------------------- formatos data
  const FORMATOS_DATA_EMBUTIDOS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
  function codigoEhData(codigo) {
    const c = String(codigo)
      .replace(/"[^"]*"/g, '')
      .replace(/\\./g, '')
      .replace(/\[[^\]]*\]/g, '');
    return /[dmyhs]/i.test(c) && !/^[#0.,%\s]*$/.test(c);
  }

  function referenciaParaColuna(ref) {
    const m = /^([A-Z]+)(\d+)$/.exec(ref || '');
    if (!m) return null;
    let col = 0;
    for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
    return { coluna: col - 1, linha: +m[2] };
  }

  function resolverCaminho(base, alvo) {
    if (alvo.startsWith('/')) return alvo.slice(1);
    const partes = base.split('/');
    partes.pop();
    for (const seg of alvo.split('/')) {
      if (seg === '..') partes.pop();
      else if (seg !== '.') partes.push(seg);
    }
    return partes.join('/');
  }

  // ---------------------------------------------------------- leitura geral
  /**
   * Lê o arquivo e devolve:
   * { abas: [{ nome, caminho }], sistema1904, lerAba(nome) → Promise<linhas> }
   * Cada linha é { numero, celulas: [{ valor, tipo: 'texto'|'numero'|'data'|'booleano'|'erro' }] }.
   */
  async function abrir(arrayBuffer) {
    const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    const entradas = lerDiretorioZip(bytes);
    const dec = new TextDecoder('utf-8');
    async function lerTexto(nome) {
      const e = entradas.get(nome);
      if (!e) return null;
      return dec.decode(await extrair(bytes, e));
    }

    const wbXml = await lerTexto('xl/workbook.xml');
    if (!wbXml) throw new ErroXlsx('O arquivo não contém uma pasta de trabalho do Excel (xl/workbook.xml).');
    const wb = parseXml(wbXml, 'workbook.xml');
    const wbPr = todos(wb, 'workbookPr')[0];
    const sistema1904 = !!(wbPr && /^(1|true)$/i.test(wbPr.getAttribute('date1904') || ''));

    const relsXml = await lerTexto('xl/_rels/workbook.xml.rels');
    const rels = new Map();
    if (relsXml) {
      for (const r of todos(parseXml(relsXml, 'workbook.xml.rels'), 'Relationship')) {
        rels.set(r.getAttribute('Id'), r.getAttribute('Target'));
      }
    }
    const abas = todos(wb, 'sheet').map((s, i) => {
      const rid = attr(s, 'id');
      const alvo = rels.get(rid) || 'worksheets/sheet' + (i + 1) + '.xml';
      return { nome: s.getAttribute('name') || '', caminho: resolverCaminho('xl/workbook.xml', alvo) };
    });

    // Textos compartilhados
    let compartilhados = [];
    const ssXml = await lerTexto('xl/sharedStrings.xml');
    if (ssXml) compartilhados = filhos(parseXml(ssXml, 'sharedStrings.xml').documentElement, 'si').map(textoRico);

    // Estilos → quais índices de estilo são formatos de data
    const estiloEhData = [];
    const stXml = await lerTexto('xl/styles.xml');
    if (stXml) {
      const st = parseXml(stXml, 'styles.xml');
      const personalizados = new Map();
      for (const nf of todos(st, 'numFmt')) {
        personalizados.set(+nf.getAttribute('numFmtId'), nf.getAttribute('formatCode') || '');
      }
      const cellXfs = todos(st, 'cellXfs')[0];
      if (cellXfs) {
        for (const xf of filhos(cellXfs, 'xf')) {
          const id = +(xf.getAttribute('numFmtId') || 0);
          estiloEhData.push(
            FORMATOS_DATA_EMBUTIDOS.has(id) || (personalizados.has(id) && codigoEhData(personalizados.get(id)))
          );
        }
      }
    }

    async function lerAba(nome) {
      const aba = abas.find((a) => a.nome === nome);
      if (!aba) throw new ErroXlsx('Aba não encontrada: ' + nome);
      const xml = await lerTexto(aba.caminho);
      if (!xml) throw new ErroXlsx('Conteúdo da aba "' + nome + '" ausente no arquivo.');
      const doc = parseXml(xml, aba.caminho);
      const linhas = [];
      let proximaLinha = 1;
      for (const row of todos(doc, 'row')) {
        const numero = row.getAttribute('r') ? +row.getAttribute('r') : proximaLinha;
        proximaLinha = numero + 1;
        const celulas = [];
        let proximaColuna = 0;
        for (const c of filhos(row, 'c')) {
          const ref = referenciaParaColuna(c.getAttribute('r'));
          const col = ref ? ref.coluna : proximaColuna;
          proximaColuna = col + 1;
          const t = c.getAttribute('t') || 'n';
          const s = +(c.getAttribute('s') || 0);
          const v = filhos(c, 'v')[0];
          const vt = v ? v.textContent : null;
          let cel = null;
          if (t === 's') cel = { valor: vt == null ? '' : compartilhados[+vt] || '', tipo: 'texto' };
          else if (t === 'inlineStr') {
            const is = filhos(c, 'is')[0];
            cel = { valor: is ? textoRico(is) : '', tipo: 'texto' };
          } else if (t === 'str') cel = { valor: vt == null ? '' : vt, tipo: 'texto' };
          else if (t === 'b') cel = { valor: vt === '1', tipo: 'booleano' };
          else if (t === 'e') cel = { valor: vt, tipo: 'erro' };
          else if (t === 'd') cel = { valor: vt, tipo: 'texto' }; // data ISO em texto
          else if (vt != null && vt !== '') {
            const num = Number(vt);
            cel = { valor: num, tipo: estiloEhData[s] ? 'data' : 'numero' };
          }
          if (cel) celulas[col] = cel;
        }
        linhas.push({ numero, celulas });
      }
      return linhas;
    }

    return { abas, sistema1904, lerAba };
  }

  NS.xlsx = {
    abrir,
    ErroXlsx,
    configurar(opcoes) {
      Object.assign(config, opcoes || {});
    },
    _interno: { lerDiretorioZip, codigoEhData, referenciaParaColuna, resolverCaminho },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

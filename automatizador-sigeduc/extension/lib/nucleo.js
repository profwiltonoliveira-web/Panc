/*
 * Automatizador SIGEduc — núcleo compartilhado.
 *
 * Funções puras de normalização de texto, datas, unidades e disciplinas.
 * Este arquivo é carregado tanto no painel lateral quanto nos frames do
 * SIGEduc (via chrome.scripting) e também nos testes automatizados.
 * Nenhuma função aqui acessa a rede ou altera a página.
 */
(function (root) {
  'use strict';
  const NS = (root.SIGEducAuto = root.SIGEducAuto || {});

  // ------------------------------------------------------------------ texto
  const texto = {
    /** Colapsa espaços em branco (inclusive &nbsp;) e remove bordas. */
    compactar(s) {
      return String(s == null ? '' : s).replace(/[\s\u00a0]+/g, ' ').trim();
    },
    /** Minúsculas, sem acentos, ª/º viram a/o, espaços colapsados. */
    normalizar(s) {
      return texto
        .compactar(s)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    },
    /** Normaliza quebras de linha (CRLF/CR → LF). Não altera o conteúdo. */
    quebrasDeLinha(s) {
      return String(s == null ? '' : s).replace(/\r\n?/g, '\n');
    },
    /** Comparação usada para decidir "sem alteração necessária". */
    equivalentes(a, b) {
      return texto.quebrasDeLinha(a).trim() === texto.quebrasDeLinha(b).trim();
    },
    resumo(s, max) {
      const t = texto.compactar(s);
      const n = max || 80;
      return t.length > n ? t.slice(0, n - 1) + '…' : t;
    },
  };

  // ------------------------------------------------------------------ datas
  // Representação interna: 'AAAA-MM-DD' (ordenável como texto).
  function dois(n) {
    return (n < 10 ? '0' : '') + n;
  }

  const datas = {
    ehValida(ano, mes, dia) {
      if (!Number.isInteger(ano) || !Number.isInteger(mes) || !Number.isInteger(dia)) return false;
      if (ano < 1900 || ano > 2200 || mes < 1 || mes > 12 || dia < 1) return false;
      const d = new Date(Date.UTC(ano, mes - 1, dia));
      return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
    },
    montar(ano, mes, dia) {
      return datas.ehValida(ano, mes, dia) ? ano + '-' + dois(mes) + '-' + dois(dia) : null;
    },
    /** 'dd/mm/aaaa' (texto completo) → ISO, ou null. */
    deBR(s) {
      const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(String(s == null ? '' : s));
      return m ? datas.montar(+m[3], +m[2], +m[1]) : null;
    },
    paraBR(iso) {
      if (!iso) return '';
      const [a, m, d] = iso.split('-');
      return d + '/' + m + '/' + a;
    },
    /** Número de série do Excel → ISO. Considera o sistema de datas 1904. */
    deSerialExcel(n, sistema1904) {
      if (typeof n !== 'number' || !isFinite(n) || n < 1) return null;
      const dias = Math.floor(n + 1e-7);
      // Sistema 1900: dia 1 = 1900-01-01, com o falso 29/02/1900 (série 60).
      // Data base efetiva para séries > 60: 1899-12-30.
      const baseUTC = sistema1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
      if (!sistema1904 && dias < 61) return null; // datas anteriores a 01/03/1900 não fazem sentido aqui
      const d = new Date(baseUTC + dias * 86400000);
      return datas.montar(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    },
    /**
     * Interpreta o valor de uma célula de data.
     * Aceita: número de série; texto dd/mm/aaaa; texto aaaa-mm-dd (com ou sem hora).
     * Retorna { iso } ou { erro }.
     */
    interpretarCelula(valor, sistema1904) {
      if (valor == null || valor === '') return { erro: 'data ausente' };
      if (typeof valor === 'number') {
        const iso = datas.deSerialExcel(valor, sistema1904);
        return iso ? { iso } : { erro: 'número não corresponde a uma data válida (' + valor + ')' };
      }
      const s = String(valor).trim();
      let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(s);
      if (m) {
        const iso = datas.montar(+m[3], +m[2], +m[1]);
        return iso ? { iso } : { erro: 'data inexistente no calendário: "' + s + '"' };
      }
      m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z?)?$/.exec(s);
      if (m) {
        const iso = datas.montar(+m[1], +m[2], +m[3]);
        return iso ? { iso } : { erro: 'data inexistente no calendário: "' + s + '"' };
      }
      if (/^\d+(\.\d+)?$/.test(s)) return datas.interpretarCelula(Number(s), sistema1904);
      return { erro: 'formato de data não reconhecido: "' + s + '" (use dd/mm/aaaa)' };
    },
    /**
     * Encontra intervalos "dd/mm/aaaa a dd/mm/aaaa" num texto.
     * Retorna lista de { inicio, fim, bruto, valido }.
     */
    extrairIntervalos(s) {
      const re = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s*(?:a|à|ao|até|ate|-|–|—)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/gi;
      const out = [];
      const t = texto.compactar(s);
      let m;
      while ((m = re.exec(t))) {
        const inicio = datas.montar(+m[3], +m[2], +m[1]);
        const fim = datas.montar(+m[6], +m[5], +m[4]);
        out.push({ inicio, fim, bruto: m[0], valido: !!(inicio && fim && inicio <= fim) });
      }
      return out;
    },
    /** O intervalo [a1,a2] está inteiramente dentro de [b1,b2]? */
    contido(a1, a2, b1, b2) {
      return b1 <= a1 && a2 <= b2;
    },
    sobrepoe(a1, a2, b1, b2) {
      return a1 <= b2 && b1 <= a2;
    },
    periodoBR(inicio, fim) {
      return datas.paraBR(inicio) + ' a ' + datas.paraBR(fim);
    },
  };

  // --------------------------------------------------------------- unidades
  const ROMANOS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
  const ORDINAIS = { primeira: 1, segunda: 2, terceira: 3, quarta: 4, quinta: 5, sexta: 6 };

  function numeroOuRomano(tok) {
    if (/^\d{1,2}$/.test(tok)) {
      const n = +tok;
      return n >= 1 && n <= 12 ? n : null;
    }
    return ROMANOS[tok] || null;
  }

  const unidades = {
    /**
     * Rótulo ESTRITO, usado para reconhecer cabeçalhos no DOM: o texto
     * inteiro do elemento precisa ser apenas o nome da unidade.
     * Ex.: "1ª Unidade", "UNIDADE II", "Primeira unidade", "I Unidade".
     */
    rotuloEstrito(s) {
      const t = texto.normalizar(s).replace(/[\s:\-–—]+$/, '');
      if (!t || t.length > 30) return null;
      let m = /^(\d{1,2}|[ivx]{1,4})\s*(?:a|o)?\.?\s*unidade$/.exec(t);
      if (m) return numeroOuRomano(m[1]);
      m = /^unidade\s*(?:n[o.]?\s*)?(\d{1,2}|[ivx]{1,4})$/.exec(t);
      if (m) return numeroOuRomano(m[1]);
      m = /^(primeira|segunda|terceira|quarta|quinta|sexta)\s+unidade$/.exec(t);
      if (m) return ORDINAIS[m[1]];
      return null;
    },
    /** Rótulo da PLANILHA: aceita também "1", "I", "1ª". */
    rotuloPlanilha(s) {
      if (typeof s === 'number') return numeroOuRomano(String(s));
      const estrito = unidades.rotuloEstrito(s);
      if (estrito) return estrito;
      const t = texto.normalizar(s).replace(/[.\s]+$/, '');
      const m = /^(\d{1,2}|[ivx]{1,4})\s*(?:a|o)?$/.exec(t);
      return m ? numeroOuRomano(m[1]) : null;
    },
    /** Frase do tipo "Exibir tópicos da 1ª unidade" → 1. */
    mencionada(s) {
      const t = texto.normalizar(s);
      const m = /(?:^|\s)(\d{1,2}|[ivx]{1,4})\s*(?:a|o)?\.?\s+unidade\b/.exec(t);
      return m ? numeroOuRomano(m[1]) : null;
    },
    rotulo(n) {
      return n + 'ª Unidade';
    },
  };

  // ------------------------------------------------------------- disciplina
  const disciplinas = {
    normalizar(s) {
      return texto.normalizar(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    },
    /**
     * Compara o nome da disciplina da planilha com o componente curricular
     * da página. Retorna 'igual', 'compativel' (um contém o outro como
     * palavras inteiras) ou 'diferente'.
     */
    comparar(a, b) {
      const x = disciplinas.normalizar(a);
      const y = disciplinas.normalizar(b);
      if (!x || !y) return 'diferente';
      if (x === y) return 'igual';
      const contem = (g, p) => (' ' + g + ' ').indexOf(' ' + p + ' ') !== -1;
      return contem(x, y) || contem(y, x) ? 'compativel' : 'diferente';
    },
  };

  NS.texto = texto;
  NS.datas = datas;
  NS.unidades = unidades;
  NS.disciplinas = disciplinas;
  NS.VERSAO = '1.0.0';
})(typeof globalThis !== 'undefined' ? globalThis : this);

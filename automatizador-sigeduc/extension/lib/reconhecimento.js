/*
 * Automatizador SIGEduc — reconhecimento da estrutura da página.
 *
 * Princípios (prioridade absoluta: confiabilidade):
 *  1. A análise é SOMENTE LEITURA: nada na página é alterado, clicado ou marcado.
 *  2. Nenhum identificador fixo de turma, disciplina, professor ou unidade.
 *  3. A posição no documento nunca é o único critério. Um campo só é
 *     associado a uma unidade quando a ordem do documento é CORROBORADA por
 *     uma evidência estrutural independente e NENHUMA evidência a contradiz.
 *  4. O período de um campo vem de um rótulo de datas estruturalmente
 *     adjacente e/ou de elementos de data pareados pelo identificador do
 *     campo. Se as duas fontes existirem, precisam concordar.
 *  5. Na dúvida, o campo fica "sem associação comprovada" e não é preenchido.
 */
(function (root) {
  'use strict';
  const NS = (root.SIGEducAuto = root.SIGEducAuto || {});
  const { texto, datas, unidades } = NS;

  const IGNORADOS = 'script,style,noscript,template,select,option,textarea,head,title';
  const PREFIXOS_INDICE = /^(linha|unidade|unid|und|topselecionada|bimestre|trimestre|etapa)[_-]?(\d{1,2})$/i;
  const ALTERNADOR_SEGURO = /^\s*(?:return\s+)?(toggle\w*)\s*\(\s*(\d{1,2})\s*\)\s*;?\s*$/i;
  // Primeira chamada de função com um índice numérico, ex.: toggleLinha(2)
  const CHAMADA_COM_INDICE = /([A-Za-z_$][\w$]*)\s*\(\s*(\d{1,2})\s*\)/;
  const MAX_IRMAOS_ENTRE_ROTULO_E_CAMPO = 3;

  // ------------------------------------------------------------ utilidades
  function antes(a, b) {
    // true se o nó a vem antes do nó b no documento
    return !!(a.compareDocumentPosition(b) & 4);
  }
  function ordenar(lista, nodo) {
    return lista.sort((x, y) => (nodo(x) === nodo(y) ? 0 : antes(nodo(x), nodo(y)) ? -1 : 1));
  }
  function textoCurto(el, limite) {
    const bruto = el.textContent || '';
    if (bruto.length > limite * 12) return null;
    const t = texto.compactar(bruto);
    return t.length > limite ? null : t;
  }
  function descreverElemento(el) {
    if (!el || el.nodeType !== 1) return '#texto';
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    else if (el.className && typeof el.className === 'string' && el.className.trim()) {
      s += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    }
    return s;
  }
  function tokensIndice(el) {
    const out = [];
    if (!el || el.nodeType !== 1) return out;
    const nomes = [];
    if (el.id) nomes.push(el.id);
    const cls = typeof el.className === 'string' ? el.className : el.getAttribute('class') || '';
    nomes.push(...cls.split(/\s+/).filter(Boolean));
    for (const n of nomes) {
      const m = PREFIXOS_INDICE.exec(n);
      if (m) out.push({ token: n, indice: +m[2] });
    }
    return out;
  }

  /** Visibilidade pela cadeia de estilos (determinística, não depende de layout). */
  function visibilidade(el) {
    const win = el.ownerDocument.defaultView;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.hidden) return { visivel: false, motivo: 'atributo hidden em ' + descreverElemento(n) };
      const cs = win && win.getComputedStyle ? win.getComputedStyle(n) : null;
      if (cs) {
        if (cs.display === 'none') return { visivel: false, motivo: 'display:none em ' + descreverElemento(n) };
        if (cs.visibility === 'hidden' || cs.visibility === 'collapse') {
          return { visivel: false, motivo: 'visibility:' + cs.visibility + ' em ' + descreverElemento(n) };
        }
      }
    }
    return { visivel: true, motivo: '' };
  }

  function editabilidade(el) {
    if (el.disabled) return { editavel: false, motivo: 'campo desabilitado (disabled)' };
    if (el.readOnly) return { editavel: false, motivo: 'campo somente leitura (readonly)' };
    const fs = el.closest('fieldset[disabled]');
    if (fs) return { editavel: false, motivo: 'dentro de um grupo desabilitado' };
    return { editavel: true, motivo: '' };
  }

  /** Editor HTML (TinyMCE/CKEditor) acoplado ao textarea. */
  function editorHtml(el) {
    const doc = el.ownerDocument;
    const id = el.id;
    if (id) {
      if (doc.getElementById(id + '_ifr') || doc.getElementById(id + '_parent') || doc.getElementById('cke_' + id)) {
        return 'editor HTML acoplado (TinyMCE/CKEditor)';
      }
    }
    const prox = el.nextElementSibling;
    if (prox && /(^|\s)(mceEditor|tox-tinymce|cke)(\s|$)/.test(prox.className || '')) return 'editor HTML acoplado';
    if (el.getAttribute('aria-hidden') === 'true' && el.style.display === 'none') return 'campo substituído por editor';
    return null;
  }

  // ------------------------------------------------------------ cabeçalhos
  function localizarCabecalhos(todos) {
    const achados = [];
    for (const el of todos) {
      if (el.closest(IGNORADOS)) continue;
      const t = textoCurto(el, 40);
      if (!t) continue;
      const n = unidades.rotuloEstrito(t);
      if (n == null) continue;
      // mínimo: nenhum filho também é, sozinho, o rótulo da mesma unidade
      let filhoTambem = false;
      for (const c of Array.from(el.children)) {
        const tc = textoCurto(c, 40);
        if (tc && unidades.rotuloEstrito(tc) === n) {
          filhoTambem = true;
          break;
        }
      }
      if (filhoTambem) continue;
      achados.push({ el, numero: n, titulo: t });
    }
    return achados;
  }

  function detalharCabecalho(cab) {
    const evid = [];
    const problemas = [];
    let alternador = null;
    let escopo = cab.el;
    for (let a = cab.el, i = 0; a && i < 6; a = a.parentElement, i++) {
      if (/^(TABLE|TBODY|THEAD|FORM|BODY|HTML|UL|OL)$/.test(a.tagName)) break;
      escopo = a;
      const oc = a.getAttribute('onclick');
      if (oc && !alternador) {
        const m = CHAMADA_COM_INDICE.exec(oc);
        if (m) {
          const interativo = /^(A|BUTTON|INPUT)$/.test(a.tagName) || !!a.closest('a,button');
          alternador = {
            el: a,
            funcao: m[1],
            indice: +m[2],
            onclick: oc.trim(),
            seguro: ALTERNADOR_SEGURO.test(oc) && !interativo,
          };
          evid.push('controle de expansão "' + oc.trim() + '" em ' + descreverElemento(a));
        }
      }
      if (a.tagName === 'TR') break;
    }
    // ícone de expansão (apenas informativo/corroborativo)
    let icone = null;
    for (const img of Array.from(escopo.querySelectorAll('img'))) {
      const titulo = img.getAttribute('title') || img.getAttribute('alt') || '';
      const mencionada = unidades.mencionada(titulo);
      const src = (img.getAttribute('src') || '').split('/').pop();
      icone = { id: img.id || null, titulo: texto.compactar(titulo) || null, arquivo: src || null };
      if (mencionada === cab.numero) evid.push('ícone com título "' + texto.compactar(titulo) + '"');
      else if (mencionada != null) problemas.push('ícone do cabeçalho menciona outra unidade: "' + titulo + '"');
      for (const t of tokensIndice(img)) evid.push('ícone ' + t.token);
      const mi = /(\d{1,2})$/.exec(img.id || '');
      if (mi && alternador && +mi[1] !== alternador.indice) {
        problemas.push('índice do ícone (' + img.id + ') difere do controle de expansão');
      }
      break;
    }
    return { alternador, icone, evidencias: evid, problemas };
  }

  // ------------------------------------------------------- rótulos de data
  function localizarRotulos(todos, doc) {
    const rotulos = [];
    for (const el of todos) {
      if (el.closest(IGNORADOS)) continue;
      if (el.querySelector('textarea')) continue;
      const t = textoCurto(el, 250);
      if (!t || t.indexOf('/') < 0) continue;
      const ints = datas.extrairIntervalos(t);
      if (!ints.length) continue;
      let filhoTambem = false;
      for (const c of Array.from(el.children)) {
        const tc = textoCurto(c, 250);
        if (tc && datas.extrairIntervalos(tc).length) {
          filhoTambem = true;
          break;
        }
      }
      if (filhoTambem) continue;
      rotulos.push({ nodo: el, texto: t, intervalos: ints });
    }
    // Textos soltos ao lado de um textarea (o elemento pai contém o campo)
    const walker = doc.createTreeWalker(doc.body || doc.documentElement, 4 /* SHOW_TEXT */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (!p || p.closest(IGNORADOS) || !p.querySelector('textarea')) continue;
      if (n.nodeValue.indexOf('/') < 0) continue;
      const ints = datas.extrairIntervalos(n.nodeValue);
      if (ints.length) rotulos.push({ nodo: n, texto: texto.compactar(n.nodeValue), intervalos: ints });
    }
    return rotulos;
  }

  /** Dados de período pareados pelo identificador do campo (ex.: conteudoX ↔ dataX/dataFimX). */
  function periodoPorIdentificador(ta, doc) {
    const base = ta.id || ta.getAttribute('name') || '';
    const m = /^(.*?)(conte[uú]do)(.*)$/i.exec(base);
    if (!m) return null;
    const [, pre, , suf] = m;
    const buscar = (nomes) => {
      for (const nome of nomes) {
        const el = doc.getElementById(pre + nome + suf);
        if (el && el !== ta) return el;
      }
      return null;
    };
    const elIni = buscar(['data', 'dataInicio', 'dataInicial', 'dataIni']);
    const elFim = buscar(['dataFim', 'dataFinal']);
    if (!elIni && !elFim) return null;
    const ler = (el) => (el ? datas.deBR(texto.compactar(el.textContent || el.value || '')) : null);
    return {
      inicio: ler(elIni),
      fim: ler(elFim),
      elInicio: elIni,
      elFim: elFim,
      descricao: [elIni && '#' + elIni.id, elFim && '#' + elFim.id].filter(Boolean).join(' e '),
    };
  }

  /**
   * O rótulo está estruturalmente junto do campo? (mesmo bloco ou bloco irmão
   * próximo). O bloco do rótulo precisa ser exclusivo: não pode conter outro
   * campo de texto nem outro rótulo de período.
   */
  function adjacente(rotuloNodo, campo, todosRotulos) {
    let b = rotuloNodo;
    while (b.parentNode && !b.parentNode.contains(campo)) b = b.parentNode;
    if (!b.parentNode) return false;
    if (b.nodeType === 1) {
      if (b.querySelector('textarea')) return false;
      let n = 0;
      for (const r of todosRotulos || []) if (r.nodo === b || b.contains(r.nodo)) n++;
      if (n > 1) return false;
    }
    let s = b.nextSibling;
    let passos = 0;
    while (s && passos <= MAX_IRMAOS_ENTRE_ROTULO_E_CAMPO) {
      if (s === campo || (s.nodeType === 1 && s.contains(campo))) return true;
      if (s.nodeType === 1) passos++;
      s = s.nextSibling;
    }
    return false;
  }

  /** Bloco do rótulo: maior ancestral do rótulo que ainda não contém o campo. */
  function blocoDoRotulo(rotuloNodo, campo) {
    let b = rotuloNodo;
    while (b.parentNode && !b.parentNode.contains(campo)) b = b.parentNode;
    return b.nodeType === 1 ? b : null;
  }

  // --------------------------------------------------------------- análise
  function analisarDocumento(doc) {
    const body = doc.body || doc.documentElement;
    const todos = Array.from(body.querySelectorAll('*'));
    const problemasPagina = [];

    // 1. Cabeçalhos de unidade
    const cabecalhos = ordenar(localizarCabecalhos(todos), (c) => c.el);
    for (const c of cabecalhos) Object.assign(c, detalharCabecalho(c));

    // Índice de controle → unidade (ex.: toggleLinha(2) / linha_2 → 2ª unidade)
    const indiceParaUnidade = new Map();
    const indicesColididos = new Set();
    for (const c of cabecalhos) {
      const idx = c.alternador ? c.alternador.indice : c.numero;
      if (indiceParaUnidade.has(idx) && indiceParaUnidade.get(idx) !== c.numero) indicesColididos.add(idx);
      else indiceParaUnidade.set(idx, c.numero);
    }
    for (const idx of indicesColididos) {
      indiceParaUnidade.delete(idx);
      problemasPagina.push({ nivel: 'aviso', mensagem: 'O índice de controle ' + idx + ' é usado por mais de uma unidade; ele não será usado como evidência.' });
    }

    // 2. Rótulos de período e campos
    const rotulos = localizarRotulos(todos, doc);
    const textareas = Array.from(body.querySelectorAll('textarea'));

    const eventos = [];
    for (const c of cabecalhos) eventos.push({ tipo: 'u', nodo: c.el, ref: c });
    for (const r of rotulos) eventos.push({ tipo: 'r', nodo: r.nodo, ref: r });
    textareas.forEach((el, i) => eventos.push({ tipo: 'c', nodo: el, ref: { el, posicao: i } }));
    ordenar(eventos, (e) => e.nodo);

    const campos = [];
    let unidadeAtual = null;
    let segmento = null; // { rotulo, campos: [] }
    const segmentos = [];
    for (const ev of eventos) {
      if (ev.tipo === 'u') {
        unidadeAtual = ev.ref;
        segmento = null;
      } else if (ev.tipo === 'r') {
        ev.ref.cabecalho = unidadeAtual;
        segmento = { rotulo: ev.ref, campos: [] };
        segmentos.push(segmento);
      } else {
        const c = ev.ref;
        c.cabecalhoPorOrdem = unidadeAtual;
        c.segmento = segmento;
        if (segmento) segmento.campos.push(c);
        campos.push(c);
      }
    }

    // 3. Período por estrutura: rótulo → campo(s) adjacentes no mesmo segmento
    for (const seg of segmentos) {
      const r = seg.rotulo;
      const adj = seg.campos.filter((c) => adjacente(r.nodo, c.el, rotulos));
      for (const c of seg.campos) {
        if (!adj.includes(c)) c.notaRotulo = 'o rótulo de datas anterior ("' + r.texto + '") não está estruturalmente junto a este campo';
      }
      if (!adj.length) continue;
      let escolhido = null;
      if (adj.length === 1) escolhido = adj[0];
      else {
        const nomeados = adj.filter((c) => /conte[uú]do/i.test((c.el.id || '') + ' ' + (c.el.getAttribute('name') || '')));
        if (nomeados.length === 1) escolhido = nomeados[0];
        for (const c of adj) {
          if (c !== escolhido) {
            c.notaRotulo = escolhido
              ? 'campo adicional do mesmo período (o campo de conteúdo é ' + descreverElemento(escolhido.el) + ')'
              : 'mais de um campo candidato para o período "' + r.texto + '"';
          }
        }
      }
      if (escolhido) {
        escolhido.rotulo = r;
        escolhido.blocoRotulo = blocoDoRotulo(r.nodo, escolhido.el);
      }
    }

    // 4. Decisão campo a campo
    const chavesUsadas = new Map();
    textareas.forEach((el) => {
      if (el.id) chavesUsadas.set('id:' + el.id, (chavesUsadas.get('id:' + el.id) || 0) + 1);
      const nm = el.getAttribute('name');
      if (nm) chavesUsadas.set('name:' + nm, (chavesUsadas.get('name:' + nm) || 0) + 1);
    });

    const publicos = [];
    const porChave = new Map();
    for (const c of campos) {
      const el = c.el;
      const evU = [];
      const evP = [];
      const problemas = [];

      // --- unidade
      const porOrdem = c.cabecalhoPorOrdem;
      const corroboram = new Set();
      const contradizem = [];
      if (porOrdem) evU.push('posição: após o cabeçalho "' + porOrdem.titulo + '"');
      else problemas.push('não há cabeçalho de unidade antes deste campo');

      const avaliarToken = (t, origem) => {
        if (!indiceParaUnidade.has(t.indice)) return;
        const u = indiceParaUnidade.get(t.indice);
        if (porOrdem && u === porOrdem.numero) {
          corroboram.add(origem);
          evU.push(origem + ': ' + t.token + ' → ' + unidades.rotulo(u));
        } else contradizem.push(origem + ' ' + t.token + ' indica a ' + unidades.rotulo(u));
      };
      for (let a = el.parentElement; a && a !== body; a = a.parentElement) {
        for (const t of tokensIndice(a)) avaliarToken(t, 'contêiner ' + descreverElemento(a));
      }
      if (c.blocoRotulo) {
        const bloco = c.blocoRotulo;
        const nos = [bloco, ...Array.from(bloco.querySelectorAll('[class],[id]'))];
        for (const n of nos) for (const t of tokensIndice(n)) avaliarToken(t, 'bloco do período');
      }
      // contêiner exclusivo: menor ancestral do campo que contém algum cabeçalho
      for (let a = el.parentElement; a; a = a.parentElement) {
        const dentro = cabecalhos.filter((h) => a.contains(h.el));
        if (!dentro.length) continue;
        const numeros = new Set(dentro.map((h) => h.numero));
        if (numeros.size === 1) {
          const u = dentro[0].numero;
          if (porOrdem && u === porOrdem.numero) {
            corroboram.add('contêiner');
            evU.push('contêiner exclusivo ' + descreverElemento(a) + ' com o cabeçalho "' + dentro[0].titulo + '"');
          } else contradizem.push('o contêiner ' + descreverElemento(a) + ' pertence à ' + unidades.rotulo(u));
        }
        break;
      }

      let unidade = null;
      if (porOrdem && contradizem.length) problemas.push('evidências contraditórias de unidade: ' + contradizem.join('; '));
      else if (porOrdem && !corroboram.size) {
        problemas.push('associação à unidade apenas pela posição na página (sem evidência estrutural) — não comprovada');
      } else if (porOrdem) unidade = porOrdem.numero;

      // --- período
      const porRotulo = c.rotulo && c.rotulo.intervalos.length === 1 ? c.rotulo.intervalos[0] : null;
      if (c.rotulo && c.rotulo.intervalos.length > 1) problemas.push('o rótulo "' + c.rotulo.texto + '" contém mais de um período');
      if (porRotulo && !porRotulo.valido) problemas.push('o rótulo "' + c.rotulo.texto + '" contém datas inválidas');
      if (!c.rotulo && c.notaRotulo) problemas.push(c.notaRotulo);
      const porId = periodoPorIdentificador(el, doc);
      let inicio = null;
      let fim = null;
      const rotOk = porRotulo && porRotulo.valido ? porRotulo : null;
      const idOk = porId && porId.inicio && porId.fim && porId.inicio <= porId.fim ? porId : null;
      if (porId && !idOk) problemas.push('datas pareadas pelo identificador incompletas ou inválidas (' + porId.descricao + ')');
      if (rotOk) evP.push('rótulo junto ao campo: "' + c.rotulo.texto + '"');
      if (idOk) evP.push('datas pareadas pelo identificador: ' + porId.descricao);
      if (rotOk && idOk) {
        if (rotOk.inicio === idOk.inicio && rotOk.fim === idOk.fim) {
          inicio = rotOk.inicio;
          fim = rotOk.fim;
        } else {
          problemas.push(
            'conflito de período: rótulo indica ' + datas.periodoBR(rotOk.inicio, rotOk.fim) + ', identificador indica ' + datas.periodoBR(idOk.inicio, idOk.fim)
          );
        }
      } else if (rotOk || idOk) {
        const p = rotOk || idOk;
        inicio = p.inicio;
        fim = p.fim;
      } else if (!problemas.some((p) => /período|rótulo/.test(p))) {
        problemas.push('período (datas) não identificado para este campo');
      }
      // Os elementos de data pareados precisam estar na mesma unidade
      if (idOk && porOrdem && porId.elInicio) {
        const cabDoIni = cabecalhos.filter((h) => antes(h.el, porId.elInicio)).pop();
        if (cabDoIni !== porOrdem) problemas.push('as datas pareadas pelo identificador estão em outra unidade');
      }

      const associado = unidade != null && inicio != null && fim != null && !problemas.length;
      const vis = visibilidade(el);
      const ed = editabilidade(el);
      const editor = editorHtml(el);
      const id = el.id || null;
      const name = el.getAttribute('name');
      let chave;
      let tipoChave;
      if (id && chavesUsadas.get('id:' + id) === 1) (chave = 'id:' + id), (tipoChave = 'id');
      else if (name && chavesUsadas.get('name:' + name) === 1) (chave = 'name:' + name), (tipoChave = 'name');
      else (chave = 'pos:' + c.posicao), (tipoChave = 'posição');

      const pub = {
        chave,
        tipoChave,
        id,
        name: name || null,
        posicao: c.posicao,
        unidade: associado ? unidade : null,
        unidadeProvavel: porOrdem ? porOrdem.numero : null,
        inicio: associado ? inicio : null,
        fim: associado ? fim : null,
        periodoProvavel: inicio && fim ? { inicio, fim } : null,
        associado,
        visivel: vis.visivel,
        motivoOculto: vis.motivo || null,
        editavel: ed.editavel,
        motivoNaoEditavel: ed.motivo || null,
        editorHtml: editor,
        valorAtual: el.value,
        evidenciasUnidade: evU,
        evidenciasPeriodo: evP,
        problemas,
      };
      publicos.push(pub);
      porChave.set(chave, { el, publico: pub });
    }

    // 5. Resumo por unidade
    const numeros = Array.from(new Set(cabecalhos.map((c) => c.numero))).sort((a, b) => a - b);
    const unidadesPub = numeros.map((n) => {
      const ocorr = cabecalhos.filter((c) => c.numero === n);
      const principal = ocorr[0];
      const doUnid = publicos.filter((p) => p.unidade === n);
      const vis = doUnid.filter((p) => p.visivel).length;
      const estado = !doUnid.length ? 'sem campos' : vis === doUnid.length ? 'expandida' : vis === 0 ? 'recolhida' : 'parcialmente visível';
      const alt = ocorr.map((o) => o.alternador).find(Boolean) || null;
      const pers = doUnid.filter((p) => p.inicio).map((p) => [p.inicio, p.fim]);
      return {
        numero: n,
        titulo: principal.titulo,
        ocorrencias: ocorr.length,
        elementos: ocorr.map((o) => descreverElemento(o.el)),
        indiceControle: alt ? alt.indice : null,
        alternador: alt ? { funcao: alt.funcao, onclick: alt.onclick, seguro: alt.seguro } : null,
        icone: principal.icone,
        evidencias: ocorr.flatMap((o) => o.evidencias),
        problemas: ocorr.flatMap((o) => o.problemas),
        campos: doUnid.length,
        camposVisiveis: vis,
        camposOcultos: doUnid.length - vis,
        estado,
        primeiraData: pers.length ? pers.map((p) => p[0]).sort()[0] : null,
        ultimaData: pers.length ? pers.map((p) => p[1]).sort().pop() : null,
      };
    });

    const rotulosPub = ordenar(rotulos.slice(), (r) => r.nodo).map((r) => ({
      texto: r.texto,
      unidade: r.cabecalho ? r.cabecalho.numero : null,
      periodos: r.intervalos.map((i) => ({ inicio: i.inicio, fim: i.fim, valido: i.valido })),
      elemento: descreverElemento(r.nodo),
    }));

    if (!textareas.length) problemasPagina.push({ nivel: 'erro', mensagem: 'Nenhum campo de texto (textarea) foi encontrado neste documento.' });
    if (!cabecalhos.length) problemasPagina.push({ nivel: 'erro', mensagem: 'Nenhum cabeçalho de unidade (ex.: "1ª Unidade") foi encontrado neste documento.' });

    return {
      publico: {
        pagina: informacoesDaPagina(doc),
        unidades: unidadesPub,
        rotulos: rotulosPub,
        campos: publicos,
        problemas: problemasPagina,
        totais: {
          campos: publicos.length,
          associados: publicos.filter((p) => p.associado).length,
          visiveis: publicos.filter((p) => p.visivel).length,
          ocultos: publicos.filter((p) => !p.visivel).length,
          rotulos: rotulos.length,
        },
      },
      interno: {
        porChave,
        alternadores: new Map(numeros.map((n) => [n, (cabecalhos.find((c) => c.numero === n && c.alternador) || {}).alternador || null])),
      },
    };
  }

  function informacoesDaPagina(doc) {
    const info = {
      url: '',
      titulo: texto.compactar(doc.title),
      trilha: null,
      componente: null,
      turma: null,
      horario: null,
      framesDeclarados: doc.querySelectorAll('iframe,frame').length,
    };
    try {
      const u = new URL(doc.location ? doc.location.href : doc.URL);
      info.url = u.origin + u.pathname; // sem parâmetros de consulta
    } catch (e) {
      info.url = '';
    }
    const h2 = doc.querySelector('#conteudo h2, h2');
    if (h2) info.trilha = texto.compactar(h2.textContent);
    for (const el of Array.from(doc.querySelectorAll('th,td,b,strong,label,dt,span'))) {
      const t = textoCurto(el, 40);
      if (!t) continue;
      const n = texto.normalizar(t).replace(/:$/, '').trim();
      const celula = el.closest('th,td,dt') || el;
      const valorEl = celula.nextElementSibling;
      if (!valorEl) continue;
      const valor = texto.compactar(valorEl.textContent);
      if (!valor) continue;
      if ((n === 'componente curricular' || n === 'disciplina') && !info.componente) {
        const m = /^(.*?)\s+-\s+turma:\s*(.+)$/i.exec(valor);
        info.componente = m ? texto.compactar(m[1]) : valor;
        info.turma = m ? texto.compactar(m[2]) : null;
      } else if (n === 'horario' && !info.horario) info.horario = valor;
    }
    return info;
  }

  NS.reconhecimento = {
    analisarDocumento,
    _interno: { visibilidade, editabilidade, adjacente, periodoPorIdentificador, localizarCabecalhos },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

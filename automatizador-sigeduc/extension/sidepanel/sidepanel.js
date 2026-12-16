/*
 * Automatizador SIGEduc — painel lateral (interface).
 *
 * Fluxo: planilha → seleção → análise → prévia → autorização → preenchimento.
 * Todo texto vindo da planilha ou da página é inserido com textContent
 * (nunca innerHTML), para que nada seja interpretado como código.
 */
(function () {
  'use strict';
  const NS = globalThis.SIGEducAuto;
  const { texto, datas, unidades } = NS;

  // Arquivos injetados nos documentos da aba (somente os necessários).
  const ARQUIVOS_AGENTE = ['lib/nucleo.js', 'lib/reconhecimento.js', 'lib/preenchimento.js', 'lib/agente.js'];

  const estado = {
    arquivo: null,
    planilha: null,
    selecao: null, // { chaveDisciplina, disciplina, unidade }
    tabId: null,
    consolidado: null,
    associacao: null,
    marcados: new Set(),
    obsoleta: false,
    motivoObsoleta: '',
    preenchimento: null,
    ocupado: false,
  };

  const $ = (id) => document.getElementById(id);

  function h(tag, props, ...filhos) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f != null && f !== false) el.append(f instanceof Node ? f : String(f));
    return el;
  }
  function limpar(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
  }
  function ativarEtapa(id, ativa) {
    $(id).classList.toggle('desativada', !ativa);
  }

  // ------------------------------------------------------------- planilha
  async function aoEscolherArquivo(ev) {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    estado.arquivo = f.name;
    $('nome-arquivo').textContent = f.name;
    const caixa = limpar($('resumo-planilha'));
    caixa.className = 'caixa';
    caixa.append(h('p', { text: 'Lendo a planilha…' }));
    // Uma nova planilha invalida a prévia, mas não a análise da página.
    estado.associacao = null;
    estado.marcados.clear();
    estado.planilha = null;
    renderizarPrevia();
    if (!/\.xlsx$/i.test(f.name)) {
      mostrarErroPlanilha('O arquivo precisa ter a extensão .xlsx (Excel). Arquivos .xls antigos ou .csv não são aceitos.');
      return;
    }
    try {
      const buf = await f.arrayBuffer();
      const res = await NS.planilha.lerArquivo(buf);
      res.arquivo = f.name;
      estado.planilha = res;
    } catch (e) {
      mostrarErroPlanilha('Falha inesperada ao ler a planilha: ' + e.message);
      return;
    }
    renderizarPlanilha();
  }

  function mostrarErroPlanilha(msg) {
    estado.planilha = { ok: false, erroFatal: msg, registros: [], problemas: [], arquivo: estado.arquivo };
    renderizarPlanilha();
  }

  function renderizarPlanilha() {
    const p = estado.planilha;
    const caixa = limpar($('resumo-planilha'));
    caixa.classList.remove('oculto');
    if (!p.ok) {
      caixa.className = 'caixa erro';
      caixa.append(h('h3', { text: 'Não foi possível usar esta planilha' }), h('p', { text: p.erroFatal }));
      preencherSelecao();
      return;
    }
    const erros = p.problemas.filter((x) => x.gravidade === 'erro');
    const avisos = p.problemas.filter((x) => x.gravidade === 'aviso');
    caixa.className = 'caixa ' + (erros.length ? 'alerta' : 'ok');
    caixa.append(
      h('h3', { text: p.registros.length + ' registro(s) válido(s) na aba "' + p.aba + '"' }),
      h(
        'ul',
        {},
        p.resumo.map((d) =>
          h('li', { text: d.disciplina + ': ' + d.unidades.map((u) => unidades.rotulo(u.numero) + ' (' + u.semanas + ' semana' + (u.semanas === 1 ? '' : 's') + ')').join(', ') })
        )
      )
    );
    if (erros.length || avisos.length) {
      const det = h('details', { open: erros.length > 0 }, h('summary', { text: erros.length + ' linha(s) com erro (ignoradas) e ' + avisos.length + ' aviso(s)' }));
      det.append(
        h(
          'ul',
          {},
          p.problemas.map((x) => h('li', { text: (x.gravidade === 'erro' ? 'Erro' : 'Aviso') + ' — linha ' + x.linha + ', coluna "' + x.coluna + '": ' + x.mensagem }))
        )
      );
      caixa.append(det);
    }
    if (!p.registros.length) caixa.append(h('p', { text: 'Nenhum registro completo para usar.' }));
    preencherSelecao();
  }

  // ------------------------------------------------------------- seleção
  function preencherSelecao() {
    const p = estado.planilha;
    const selD = limpar($('sel-disciplina'));
    const selU = limpar($('sel-unidade'));
    const ok = p && p.ok && p.registros.length;
    selD.disabled = selU.disabled = !ok;
    ativarEtapa('etapa-selecao', !!ok);
    if (!ok) {
      estado.selecao = null;
      atualizarSelecao();
      return;
    }
    for (const d of p.resumo) selD.append(h('option', { value: d.chave, text: d.disciplina }));
    preencherUnidades();
  }

  function preencherUnidades() {
    const p = estado.planilha;
    const d = p.resumo.find((x) => x.chave === $('sel-disciplina').value) || p.resumo[0];
    const selU = limpar($('sel-unidade'));
    for (const u of d.unidades) selU.append(h('option', { value: String(u.numero), text: unidades.rotulo(u.numero) }));
    atualizarSelecao();
  }

  function atualizarSelecao() {
    const p = estado.planilha;
    if (!p || !p.ok || !p.registros.length) {
      estado.selecao = null;
      $('qtd-semanas').textContent = '—';
    } else {
      const d = p.resumo.find((x) => x.chave === $('sel-disciplina').value);
      const u = +$('sel-unidade').value;
      const anterior = estado.selecao;
      estado.selecao = { chaveDisciplina: d.chave, disciplina: d.disciplina, unidade: u };
      $('qtd-semanas').textContent = String((d.unidades.find((x) => x.numero === u) || {}).semanas || 0);
      if (anterior && (anterior.chaveDisciplina !== d.chave || anterior.unidade !== u)) estado.preenchimento = null;
    }
    ativarEtapa('etapa-analise', !!estado.selecao);
    $('btn-analisar').disabled = !estado.selecao || estado.ocupado;
    if (estado.consolidado) recalcularAssociacao();
    else renderizarPrevia();
  }

  // ------------------------------------------------------------- análise
  async function abaAlvo() {
    const param = new URLSearchParams(location.search).get('tabId');
    if (param) return chrome.tabs.get(+param);
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  function progresso(msg) {
    $('progresso').classList.toggle('oculto', !msg);
    $('progresso-texto').textContent = msg || '';
  }

  function explicarErroInjecao(e, tab) {
    const m = String((e && e.message) || e);
    if (/Cannot access|cannot be scripted|Missing host permission|permission/i.test(m)) {
      return 'A extensão não tem acesso a esta aba' + (tab && tab.url ? ' (' + new URL(tab.url).host + ')' : '') + '. Abra o SIGEduc (endereço terminado em ba.gov.br) nesta aba e tente novamente.';
    }
    if (/No tab with id|No frame/i.test(m)) return 'A aba do SIGEduc foi fechada ou recarregada. Tente novamente.';
    return 'Não foi possível analisar a página: ' + m;
  }

  async function analisar() {
    if (estado.ocupado || !estado.selecao) return;
    estado.ocupado = true;
    $('btn-analisar').disabled = true;
    limpar($('diagnostico-resumo'));
    let tab = null;
    try {
      progresso('Localizando a aba do SIGEduc…');
      tab = await abaAlvo();
      if (!tab) throw new Error('nenhuma aba ativa');
      estado.tabId = tab.id;
      progresso('Carregando o analisador nos documentos da página…');
      await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ARQUIVOS_AGENTE });
      progresso('Analisando unidades, períodos e campos…');
      const resultados = await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        func: () => globalThis.SIGEducAuto.agente.analisar(),
      });
      estado.consolidado = NS.diagnostico.consolidarFrames(resultados);
      estado.obsoleta = false;
      estado.motivoObsoleta = '';
      estado.preenchimento = null;
      progresso('Cruzando as datas da planilha com a página…');
      recalcularAssociacao();
    } catch (e) {
      estado.consolidado = null;
      estado.associacao = null;
      $('diagnostico-resumo').append(h('li', { class: 'erro', text: explicarErroInjecao(e, tab) }));
      renderizarPrevia();
    } finally {
      estado.ocupado = false;
      progresso('');
      $('btn-analisar').disabled = !estado.selecao;
      $('btn-exportar').disabled = !estado.consolidado && !estado.planilha;
    }
  }

  /** Marca a análise como desatualizada: a prévia continua visível, mas bloqueada. */
  function resetarAnalise(motivo) {
    if (!estado.consolidado) return;
    estado.obsoleta = true;
    estado.motivoObsoleta = motivo;
    $('chk-autorizo').checked = false;
    renderizarPrevia();
  }

  function recalcularAssociacao() {
    const c = estado.consolidado;
    estado.marcados.clear();
    estado.associacao = null;
    if (c && c.principal && estado.selecao && estado.planilha && estado.planilha.ok) {
      const regs = NS.planilha.filtrar(estado.planilha.registros, estado.selecao.chaveDisciplina, estado.selecao.unidade);
      const unidadeExiste = c.principal.analise.unidades.some((u) => u.numero === estado.selecao.unidade && u.campos > 0);
      if (unidadeExiste) {
        estado.associacao = NS.associacao.associar(regs, c.principal.analise.campos, estado.selecao.unidade);
        estado.associacao.linhas.forEach((l, i) => l.selecionadoPadrao && estado.marcados.add(i));
      }
    }
    renderizarDiagnostico();
    renderizarPrevia();
  }

  function renderizarDiagnostico() {
    const lista = limpar($('diagnostico-resumo'));
    const c = estado.consolidado;
    const det = $('diagnostico-completo');
    if (!c) {
      det.classList.add('oculto');
      return;
    }
    if (estado.obsoleta) lista.append(h('li', { class: 'aviso', text: 'A análise está desatualizada (' + estado.motivoObsoleta + '). Clique em "Analisar página" novamente.' }));
    for (const m of NS.diagnostico.resumo(c, estado.selecao ? estado.selecao.unidade : null)) lista.append(h('li', { class: m.nivel, text: m.texto }));
    det.classList.remove('oculto');
    renderizarDiagnosticoCompleto();
  }

  function renderizarDiagnosticoCompleto() {
    const alvo = limpar($('diagnostico-detalhe'));
    const c = estado.consolidado;
    alvo.append(h('h3', { text: 'Documentos (frames)' }));
    alvo.append(
      h(
        'table',
        { class: 'tabela-diag' },
        h('tr', {}, ['Frame', 'Endereço', 'Situação', 'Unidades', 'Campos'].map((t) => h('th', { text: t }))),
        c.frames.map((f) =>
          h(
            'tr',
            {},
            h('td', { text: String(f.frameId) + (c.principal === f ? ' (principal)' : '') }),
            h('td', { text: (f.analise.frame && f.analise.frame.url) || '' }),
            h('td', { text: f.analise.ok ? 'analisado' : f.analise.erro }),
            h('td', { text: f.analise.ok ? String(f.analise.unidades.length) : '—' }),
            h('td', { text: f.analise.ok ? String(f.analise.campos.length) : '—' })
          )
        )
      )
    );
    if (!c.principal) return;
    const a = c.principal.analise;
    alvo.append(h('h3', { text: 'Unidades' }));
    alvo.append(
      h(
        'table',
        { class: 'tabela-diag' },
        h('tr', {}, ['Unidade', 'Elementos', 'Estado', 'Campos', 'Evidências', 'Problemas'].map((t) => h('th', { text: t }))),
        a.unidades.map((u) =>
          h(
            'tr',
            {},
            h('td', { text: u.titulo }),
            h('td', { class: 'chave', text: u.elementos.join(', ') }),
            h('td', { text: u.estado + ' (' + u.camposVisiveis + ' visíveis / ' + u.camposOcultos + ' ocultos)' }),
            h('td', { text: String(u.campos) }),
            h('td', {}, h('ul', {}, u.evidencias.map((e) => h('li', { text: e })))),
            h('td', { text: u.problemas.join('; ') || '—' })
          )
        )
      )
    );
    alvo.append(h('h3', { text: 'Campos de conteúdo (' + a.campos.length + ')' }));
    alvo.append(
      h(
        'div',
        { class: 'detalhe-rolagem' },
        h(
          'table',
          { class: 'tabela-diag' },
          h('tr', {}, ['#', 'Campo', 'Unidade', 'Período', 'Visível', 'Editável', 'Evidências', 'Problemas'].map((t) => h('th', { text: t }))),
          a.campos.map((f) =>
            h(
              'tr',
              {},
              h('td', { text: String(f.posicao + 1) }),
              h('td', { class: 'chave', text: f.chave }),
              h('td', { text: f.unidade ? unidades.rotulo(f.unidade) : f.unidadeProvavel ? '(' + unidades.rotulo(f.unidadeProvavel) + '?)' : '—' }),
              h('td', { class: 'periodo', text: f.inicio ? datas.periodoBR(f.inicio, f.fim) : '—' }),
              h('td', { text: f.visivel ? 'sim' : 'não — ' + f.motivoOculto }),
              h('td', { text: f.editavel ? (f.editorHtml ? 'editor HTML' : 'sim') : 'não' }),
              h('td', {}, h('ul', {}, [...f.evidenciasUnidade, ...f.evidenciasPeriodo].map((e) => h('li', { text: e })))),
              h('td', { text: f.problemas.join('; ') || '—' })
            )
          )
        )
      )
    );
  }

  // ------------------------------------------------------------- prévia
  function comparacaoDisciplina() {
    const c = estado.consolidado;
    if (!c || !c.principal || !estado.selecao) return null;
    const comp = c.principal.analise.pagina.componente;
    return { pagina: comp, resultado: comp ? NS.disciplinas.comparar(estado.selecao.disciplina, comp) : 'desconhecida' };
  }

  function caixaConteudo(valor) {
    const t = texto.quebrasDeLinha(valor);
    return t.trim() ? h('div', { class: 'conteudo', text: t }) : h('div', { class: 'conteudo vazio', text: '(vazio)' });
  }

  function renderizarPrevia() {
    const corpo = limpar($('tabela-previa').querySelector('tbody'));
    const alertas = limpar($('alertas-previa'));
    const chips = limpar($('contagem-previa'));
    const semReg = $('sem-registro');
    semReg.classList.add('oculto');
    const s = estado.associacao;
    const c = estado.consolidado;
    ativarEtapa('etapa-previa', !!s);

    if (c && c.principal && estado.selecao && !s) {
      alertas.append(h('div', { class: 'caixa erro', text: 'A ' + unidades.rotulo(estado.selecao.unidade) + ' não foi encontrada nesta página (ou não tem campos com associação comprovada). Nada será preenchido.' }));
    }
    if (!s) {
      atualizarExecucao();
      return;
    }
    if (estado.obsoleta) alertas.append(h('div', { class: 'caixa alerta', text: 'A análise está desatualizada: ' + estado.motivoObsoleta + ' Analise a página novamente antes de preencher.' }));

    const disc = comparacaoDisciplina();
    if (disc && disc.resultado === 'diferente') {
      alertas.append(h('div', { class: 'caixa alerta', text: 'A disciplina selecionada na planilha ("' + estado.selecao.disciplina + '") é diferente do componente curricular da página ("' + disc.pagina + '"). Confirme na etapa 5 antes de preencher.' }));
    } else if (disc && disc.resultado === 'desconhecida') {
      alertas.append(h('div', { class: 'caixa alerta', text: 'O componente curricular da página não foi identificado. Confirme a turma e a disciplina na etapa 5.' }));
    }
    const qtdPlanilha = s.linhas.length;
    if (qtdPlanilha !== s.camposDaUnidade) {
      alertas.append(
        h('div', { class: 'caixa discreta', text: 'A planilha tem ' + qtdPlanilha + ' semana(s) para esta unidade e o SIGEduc tem ' + s.camposDaUnidade + ' período(s). A correspondência é feita somente pelas datas.' })
      );
    }
    const tiposContagem = Object.entries(s.contagem).filter(([, n]) => n > 0);
    for (const [k, n] of tiposContagem) chips.append(h('span', { class: 'chip ' + NS.associacao.SITUACOES[k].tipo, text: NS.associacao.SITUACOES[k].rotulo + ': ' + n }));

    s.linhas.forEach((l, i) => {
      const sit = NS.associacao.SITUACOES[l.situacao];
      const marcado = estado.marcados.has(i);
      const chk = h('input', {
        type: 'checkbox',
        checked: marcado,
        disabled: !l.selecionavel || estado.obsoleta,
        'aria-label': 'Preencher ' + l.registro.semana,
        onchange: (ev) => {
          if (ev.target.checked) estado.marcados.add(i);
          else estado.marcados.delete(i);
          ev.target.closest('tr').classList.toggle('marcada', ev.target.checked);
          atualizarExecucao();
        },
      });
      const periodoCampo = l.campo ? datas.periodoBR(l.campo.inicio, l.campo.fim) : null;
      const diverge = l.campo && l.tipoCorrespondencia === 'contida';
      corpo.append(
        h(
          'tr',
          { class: [l.selecionavel ? '' : 'nao-selecionavel', marcado ? 'marcada' : ''].join(' ').trim() || null, 'data-situacao': l.situacao },
          h('td', { class: 'col-marca' }, chk),
          h('td', {}, h('b', { text: l.registro.semana }), h('div', { class: 'chave', text: 'linha ' + l.registro.linha })),
          h('td', { class: 'periodo', text: datas.periodoBR(l.registro.inicio, l.registro.fim) }),
          h(
            'td',
            {},
            l.campo
              ? [
                  h('div', { class: 'periodo' + (diverge ? ' diverge' : ''), text: periodoCampo }),
                  h('div', {}, unidades.rotulo(l.campo.unidade), l.campo.visivel ? null : h('span', { class: 'etiqueta', text: 'oculto' })),
                  h('div', { class: 'chave', text: l.campo.chave }),
                ]
              : h('span', { class: 'conteudo vazio', text: '— nenhum —' })
          ),
          h('td', {}, l.campo ? caixaConteudo(l.campo.valorAtual) : '—'),
          h('td', {}, caixaConteudo(l.registro.conteudo)),
          h('td', {}, h('span', { class: 'situacao ' + sit.tipo, text: sit.rotulo }), l.mensagens.length ? h('ul', { class: 'msg-linha' }, l.mensagens.map((m) => h('li', { text: m }))) : null)
        )
      );
    });

    if (s.camposSemRegistro.length) {
      semReg.classList.remove('oculto');
      limpar(semReg).append(
        h('b', { text: s.camposSemRegistro.length + ' período(s) da ' + unidades.rotulo(s.unidade) + ' sem registro na planilha (não serão alterados): ' }),
        s.camposSemRegistro.map((f) => datas.periodoBR(f.inicio, f.fim)).join('; ') + '.'
      );
    }
    atualizarExecucao();
  }

  // ------------------------------------------------------------- execução
  function precisaConfirmarDisciplina() {
    const d = comparacaoDisciplina();
    return !!d && (d.resultado === 'diferente' || d.resultado === 'desconhecida');
  }

  function atualizarExecucao() {
    const s = estado.associacao;
    ativarEtapa('etapa-execucao', !!s);
    const n = s ? Array.from(estado.marcados).filter((i) => s.linhas[i] && s.linhas[i].selecionavel).length : 0;
    $('qtd-selecionados').textContent = String(n);
    const conf = $('confirma-disciplina');
    const precisa = precisaConfirmarDisciplina();
    conf.classList.toggle('oculto', !precisa);
    if (precisa) {
      const d = comparacaoDisciplina();
      $('texto-confirma-disciplina').textContent = d.pagina
        ? 'Confirmo que o conteúdo de "' + estado.selecao.disciplina + '" deve ser lançado no componente "' + d.pagina + '" desta página.'
        : 'Confirmo que esta página é da turma e da disciplina "' + estado.selecao.disciplina + '".';
    } else $('chk-disciplina').checked = false;
    const pode = !!s && !estado.obsoleta && !estado.ocupado && n > 0 && $('chk-autorizo').checked && (!precisa || $('chk-disciplina').checked);
    $('btn-preencher').disabled = !pode;
  }

  async function preencher() {
    const s = estado.associacao;
    if (!s || estado.obsoleta || estado.ocupado) return;
    const itens = Array.from(estado.marcados)
      .sort((a, b) => a - b)
      .map((i) => s.linhas[i])
      .filter((l) => l && l.selecionavel && l.campo)
      .map((l) => ({
        chave: l.campo.chave,
        semana: l.registro.semana,
        inicio: l.campo.inicio,
        fim: l.campo.fim,
        valorAnterior: l.campo.valorAtual,
        valorNovo: l.registro.conteudo,
      }));
    if (!itens.length) return;
    const plano = { unidade: s.unidade, expandirUnidade: $('chk-expandir').checked, itens };
    estado.ocupado = true;
    atualizarExecucao();
    progresso('Revalidando e preenchendo os campos…');
    let resultado;
    try {
      const frameId = estado.consolidado.principal.frameId;
      await chrome.scripting.executeScript({ target: { tabId: estado.tabId, frameIds: [frameId] }, files: ARQUIVOS_AGENTE });
      const [r] = await chrome.scripting.executeScript({
        target: { tabId: estado.tabId, frameIds: [frameId] },
        func: (p) => globalThis.SIGEducAuto.agente.preencher(p),
        args: [plano],
      });
      resultado = r && r.result ? r.result : { ok: false, erro: 'sem resposta da página', resultados: [] };
    } catch (e) {
      resultado = { ok: false, erro: explicarErroInjecao(e), resultados: [] };
    }
    estado.ocupado = false;
    progresso('');
    estado.preenchimento = resultado;
    estado.obsoleta = true;
    estado.motivoObsoleta = 'os campos foram preenchidos';
    $('chk-autorizo').checked = false;
    renderizarRelatorio(itens.length);
    renderizarDiagnostico();
    renderizarPrevia();
  }

  function renderizarRelatorio(solicitados) {
    const r = estado.preenchimento;
    const caixa = limpar($('relatorio'));
    caixa.classList.remove('oculto');
    if (!r.ok) {
      caixa.className = 'caixa erro';
      caixa.append(h('h3', { text: 'Nenhum campo foi preenchido' }), h('p', { text: r.erro }));
      return;
    }
    const falhas = r.resultados.filter((x) => !x.preenchido);
    const naoMarcadas = estado.associacao ? estado.associacao.linhas.length - solicitados : 0;
    caixa.className = 'caixa ' + (falhas.length ? 'alerta' : 'ok');
    caixa.append(
      h('h3', { text: 'Resultado do preenchimento — ' + unidades.rotulo(r.unidade) }),
      h(
        'ul',
        {},
        h('li', { text: 'Campos preenchidos: ' + r.preenchidos }),
        h('li', { text: 'Campos não preenchidos (entre os autorizados): ' + r.naoPreenchidos }),
        h('li', { text: 'Registros da planilha não autorizados ou não comprovados: ' + naoMarcadas }),
        h('li', { text: 'Expansão da unidade: ' + r.expansao })
      )
    );
    if (falhas.length) {
      caixa.append(h('p', { text: 'Motivos das falhas:' }), h('ul', {}, falhas.map((f) => h('li', { text: f.semana + ' (' + f.periodo + '): ' + f.motivo }))));
    }
    caixa.append(
      h(
        'p',
        { class: 'forte' },
        h('b', { text: 'Próximo passo: ' }),
        'revise os textos na página do SIGEduc e clique você mesmo(a) em "Gravar". A extensão não salva. A sessão do SIGEduc expira após alguns minutos sem atividade.'
      )
    );
  }

  // ------------------------------------------------------------- exportação
  function exportar() {
    const rel = NS.diagnostico.relatorioTecnico({
      ambiente: { navegador: navigator.userAgent, painel: location.pathname },
      planilha: estado.planilha,
      selecao: estado.selecao,
      consolidado: estado.consolidado,
      associacao: estado.associacao,
      preenchimento: estado.preenchimento,
    });
    const blob = new Blob([JSON.stringify(rel, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const agora = new Date();
    const carimbo = agora.toISOString().slice(0, 16).replace(/[-:T]/g, '');
    const a = h('a', { href: url, download: 'diagnostico-sigeduc-' + carimbo + '.json' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // ------------------------------------------------------------- eventos
  function iniciar() {
    $('versao').textContent = 'Versão ' + NS.VERSAO;
    $('arquivo').addEventListener('change', aoEscolherArquivo);
    $('sel-disciplina').addEventListener('change', preencherUnidades);
    $('sel-unidade').addEventListener('change', atualizarSelecao);
    $('btn-analisar').addEventListener('click', analisar);
    $('btn-exportar').addEventListener('click', exportar);
    $('btn-preencher').addEventListener('click', preencher);
    $('chk-autorizo').addEventListener('change', atualizarExecucao);
    $('chk-disciplina').addEventListener('change', atualizarExecucao);

    if (chrome.tabs && chrome.tabs.onUpdated) {
      chrome.tabs.onUpdated.addListener((tabId, info) => {
        if (tabId === estado.tabId && info.status === 'loading' && estado.consolidado && !estado.obsoleta) {
          resetarAnalise('a página do SIGEduc foi recarregada ou mudou');
          renderizarDiagnostico();
        }
      });
      chrome.tabs.onActivated.addListener((info) => {
        if (new URLSearchParams(location.search).get('tabId')) return;
        if (estado.consolidado && !estado.obsoleta && info.tabId !== estado.tabId) {
          resetarAnalise('você mudou de aba');
          renderizarDiagnostico();
        }
      });
    }
  }

  iniciar();
})();

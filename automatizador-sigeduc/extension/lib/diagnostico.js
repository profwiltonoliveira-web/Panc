/*
 * Automatizador SIGEduc — diagnóstico.
 *
 * Consolida as análises de todos os documentos/frames da aba, gera um
 * resumo compreensível para quem não é programador e monta o relatório
 * técnico exportável em JSON (sem os textos dos conteúdos).
 */
(function (root) {
  'use strict';
  const NS = (root.SIGEducAuto = root.SIGEducAuto || {});
  const { datas, unidades } = NS;

  /**
   * @param resultados lista vinda de chrome.scripting.executeScript:
   *                   [{ frameId, result, error? }]
   */
  function consolidarFrames(resultados) {
    const frames = (resultados || []).map((r) => {
      const a = r.result || { ok: false, erro: r.error ? String(r.error.message || r.error) : 'sem resposta do documento' };
      return { frameId: r.frameId, analise: a };
    });
    const validos = frames.filter((f) => f.analise && f.analise.ok);
    const comUnidades = validos.filter((f) => f.analise.unidades.length && f.analise.campos.length);
    let principal = null;
    let problema = null;
    if (comUnidades.length === 1) principal = comUnidades[0];
    else if (comUnidades.length > 1) {
      problema = 'Foram encontrados ' + comUnidades.length + ' documentos (frames) com unidades e campos. Por segurança, nada será preenchido. Abra a tela de planejamento sozinha na aba.';
    } else {
      problema = 'Nenhum documento desta aba contém unidades e campos de conteúdo reconhecíveis. Verifique se a tela de conteúdo ministrado/planejamento da turma está aberta.';
    }
    return { frames, principal, problema, documentosAcessiveis: validos.length, documentosComFalha: frames.length - validos.length };
  }

  /** Mensagens em linguagem simples. nivel: ok | info | aviso | erro */
  function resumo(consolidado, unidadeSelecionada) {
    const msgs = [];
    const add = (nivel, textoMsg) => msgs.push({ nivel, texto: textoMsg });
    add('info', 'Documentos analisados nesta aba: ' + consolidado.frames.length + ' (' + consolidado.documentosAcessiveis + ' acessíveis' + (consolidado.documentosComFalha ? ', ' + consolidado.documentosComFalha + ' com falha' : '') + ').');
    if (!consolidado.principal) {
      add('erro', consolidado.problema);
      return msgs;
    }
    const a = consolidado.principal.analise;
    add('ok', 'Página reconhecida' + (a.pagina.trilha ? ': ' + a.pagina.trilha : '') + '.');
    if (a.pagina.componente) add('info', 'Componente curricular na página: ' + a.pagina.componente + (a.pagina.turma ? ' — turma ' + a.pagina.turma : '') + '.');
    else add('aviso', 'O componente curricular não foi identificado na página; confira a turma manualmente.');
    add(
      'ok',
      a.unidades.length + ' unidade(s) encontrada(s): ' +
        a.unidades.map((u) => u.titulo + ' (' + u.campos + ' campo' + (u.campos === 1 ? '' : 's') + ', ' + u.estado + ')').join('; ') + '.'
    );
    add(
      a.totais.associados === a.totais.campos ? 'ok' : 'aviso',
      a.totais.campos + ' campo(s) de conteúdo na página; ' + a.totais.associados + ' com unidade e período comprovados; ' + a.totais.visiveis + ' visível(is) e ' + a.totais.ocultos + ' oculto(s).'
    );
    const nao = a.campos.filter((c) => !c.associado);
    if (nao.length) add('aviso', nao.length + ' campo(s) sem associação comprovada — não serão preenchidos. Veja os motivos no diagnóstico completo.');
    for (const p of a.problemas) add(p.nivel === 'erro' ? 'erro' : 'aviso', p.mensagem);
    for (const u of a.unidades) for (const p of u.problemas) add('aviso', u.titulo + ': ' + p);
    if (unidadeSelecionada != null) {
      const u = a.unidades.find((x) => x.numero === unidadeSelecionada);
      if (!u) add('erro', 'A ' + unidades.rotulo(unidadeSelecionada) + ' não foi encontrada nesta página.');
      else if (!u.campos) add('erro', 'A ' + u.titulo + ' não tem campos com associação comprovada.');
      else {
        add('ok', u.titulo + ': ' + u.campos + ' período(s), de ' + datas.paraBR(u.primeiraData) + ' a ' + datas.paraBR(u.ultimaData) + '.');
        if (u.estado !== 'expandida') add('info', u.titulo + ' está ' + u.estado + ' na página. Os campos podem ser preenchidos mesmo assim; expanda a unidade para revisar antes de salvar.');
      }
    }
    return msgs;
  }

  function semConteudo(campo) {
    const c = Object.assign({}, campo);
    c.tamanhoConteudoAtual = (campo.valorAtual || '').length;
    delete c.valorAtual;
    return c;
  }

  /** Relatório técnico (JSON). Não inclui os textos dos campos nem da planilha. */
  function relatorioTecnico(estado) {
    const rel = {
      tipo: 'automatizador-sigeduc/diagnostico',
      versao: NS.VERSAO,
      geradoEm: new Date().toISOString(),
      observacao: 'Relatório sem os textos dos conteúdos (apenas tamanhos) e sem dados pessoais do usuário.',
      ambiente: estado.ambiente || null,
      planilha: null,
      selecao: estado.selecao || null,
      documentos: [],
      associacao: null,
      preenchimento: estado.preenchimento || null,
    };
    if (estado.planilha) {
      const p = estado.planilha;
      rel.planilha = {
        arquivo: p.arquivo || null,
        ok: p.ok,
        erroFatal: p.erroFatal || null,
        aba: p.aba || null,
        linhaCabecalho: p.linhaCabecalho || null,
        registrosValidos: (p.registros || []).length,
        problemas: p.problemas || [],
        resumo: p.resumo || [],
        registros: (p.registros || []).map((r) => ({ linha: r.linha, disciplina: r.disciplina, unidade: r.unidade, semana: r.semana, inicio: r.inicio, fim: r.fim, tamanhoConteudo: r.conteudo.length })),
      };
    }
    if (estado.consolidado) {
      rel.documentos = estado.consolidado.frames.map((f) => {
        const a = f.analise;
        if (!a.ok) return { frameId: f.frameId, ok: false, erro: a.erro, frame: a.frame || null };
        return {
          frameId: f.frameId,
          principal: estado.consolidado.principal === f,
          ok: true,
          frame: a.frame,
          pagina: a.pagina,
          totais: a.totais,
          unidades: a.unidades,
          rotulos: a.rotulos,
          campos: a.campos.map(semConteudo),
          problemas: a.problemas,
        };
      });
      rel.problemaConsolidacao = estado.consolidado.problema;
    }
    if (estado.associacao) {
      const s = estado.associacao;
      rel.associacao = {
        unidade: s.unidade,
        contagem: s.contagem,
        camposDaUnidade: s.camposDaUnidade,
        camposSemRegistro: s.camposSemRegistro.map((c) => ({ chave: c.chave, inicio: c.inicio, fim: c.fim })),
        linhas: s.linhas.map((l) => ({
          linhaPlanilha: l.registro.linha,
          semana: l.registro.semana,
          inicio: l.registro.inicio,
          fim: l.registro.fim,
          situacao: l.situacao,
          correspondencia: l.tipoCorrespondencia,
          campo: l.campo ? { chave: l.campo.chave, inicio: l.campo.inicio, fim: l.campo.fim, visivel: l.campo.visivel } : null,
          mensagens: l.mensagens,
        })),
      };
    }
    return rel;
  }

  NS.diagnostico = { consolidarFrames, resumo, relatorioTecnico };
})(typeof globalThis !== 'undefined' ? globalThis : this);

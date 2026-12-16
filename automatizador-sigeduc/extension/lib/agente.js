/*
 * Automatizador SIGEduc — agente executado nos documentos da aba.
 *
 * Injetado pelo painel lateral com chrome.scripting.executeScript, no mundo
 * isolado da extensão (o JavaScript da página não enxerga estas funções).
 * Retorna apenas dados serializáveis.
 */
(function (root) {
  'use strict';
  const NS = (root.SIGEducAuto = root.SIGEducAuto || {});

  function infoFrame() {
    let topo = false;
    try {
      topo = root.top === root.self;
    } catch (e) {
      topo = false;
    }
    let url = '';
    try {
      url = root.location.origin + root.location.pathname;
    } catch (e) {
      url = '';
    }
    return { topo, url };
  }

  NS.agente = {
    analisar() {
      try {
        const r = NS.reconhecimento.analisarDocumento(root.document);
        return Object.assign({ ok: true, frame: infoFrame(), versao: NS.VERSAO }, r.publico);
      } catch (e) {
        return { ok: false, frame: infoFrame(), erro: 'Falha ao analisar este documento: ' + e.message };
      }
    },
    preencher(plano) {
      try {
        return NS.preenchimento.preencher(root.document, plano);
      } catch (e) {
        return { ok: false, erro: 'Falha durante o preenchimento: ' + e.message, resultados: [] };
      }
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

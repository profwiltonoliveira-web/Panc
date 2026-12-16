/*
 * Automatizador SIGEduc — preenchimento seguro.
 *
 * Antes de escrever, a página é ANALISADA DE NOVO e cada campo é revalidado:
 * mesma unidade, mesmo período, ainda editável e com o mesmo conteúdo que
 * aparecia na prévia. Qualquer divergência impede a escrita daquele campo.
 *
 * Este módulo NUNCA clica em botões, links ou elementos de envio, e nunca
 * submete o formulário. A única interação opcional é expandir a unidade
 * pelo seu controle de expansão, e somente quando esse controle é um
 * alternador simples e reconhecidamente seguro (ex.: onclick="toggleLinha(2);").
 */
(function (root) {
  'use strict';
  const NS = (root.SIGEducAuto = root.SIGEducAuto || {});
  const { texto, datas } = NS;

  function escrever(el, valor) {
    const win = el.ownerDocument.defaultView;
    const proto = win.HTMLTextAreaElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    desc.set.call(el, valor);
    // Eventos esperados por componentes JSF/RichFaces e por scripts da página
    el.dispatchEvent(new win.Event('input', { bubbles: true }));
    el.dispatchEvent(new win.Event('change', { bubbles: true }));
    el.dispatchEvent(new win.KeyboardEvent('keyup', { bubbles: true }));
    el.dispatchEvent(new win.FocusEvent('blur'));
  }

  function alternadorPodeSerAcionado(alt) {
    if (!alt || !alt.seguro || !alt.el) return false;
    if (alt.el.querySelector('a,button,input,select,textarea,form')) return false;
    if (alt.el.closest('a,button')) return false;
    return true;
  }

  /**
   * @param plano { unidade, expandirUnidade, itens: [{ chave, semana, inicio, fim, valorAnterior, valorNovo }] }
   */
  function preencher(doc, plano) {
    const resultados = [];
    if (!plano || !Array.isArray(plano.itens) || typeof plano.unidade !== 'number') {
      return { ok: false, erro: 'Plano de preenchimento inválido.', resultados };
    }
    const analise = NS.reconhecimento.analisarDocumento(doc);
    const contagemChaves = new Map();
    for (const it of plano.itens) contagemChaves.set(it.chave, (contagemChaves.get(it.chave) || 0) + 1);

    for (const it of plano.itens) {
      const res = { chave: it.chave, semana: it.semana, periodo: datas.periodoBR(it.inicio, it.fim), preenchido: false, motivo: '' };
      resultados.push(res);
      const falhar = (m) => {
        res.motivo = m;
        return res;
      };
      if (contagemChaves.get(it.chave) > 1) {
        falhar('o mesmo campo aparece mais de uma vez no plano');
        continue;
      }
      if (typeof it.valorNovo !== 'string' || !it.valorNovo.trim()) {
        falhar('conteúdo proposto vazio');
        continue;
      }
      const alvo = analise.interno.porChave.get(it.chave);
      if (!alvo) {
        falhar('o campo não existe mais na página (a página pode ter sido recarregada)');
        continue;
      }
      const c = alvo.publico;
      if (!c.associado) {
        falhar('o campo deixou de ter associação comprovada: ' + c.problemas.join('; '));
        continue;
      }
      if (c.unidade !== plano.unidade) {
        falhar('o campo agora pertence a outra unidade (' + c.unidade + 'ª)');
        continue;
      }
      if (c.inicio !== it.inicio || c.fim !== it.fim) {
        falhar('o período do campo mudou para ' + datas.periodoBR(c.inicio, c.fim));
        continue;
      }
      if (!c.editavel) {
        falhar('o campo não aceita edição: ' + c.motivoNaoEditavel);
        continue;
      }
      if (c.editorHtml) {
        falhar('o campo usa ' + c.editorHtml);
        continue;
      }
      if (texto.quebrasDeLinha(alvo.el.value) !== texto.quebrasDeLinha(it.valorAnterior)) {
        falhar('o conteúdo atual do campo mudou desde a prévia; analise a página novamente');
        continue;
      }
      const novo = texto.quebrasDeLinha(it.valorNovo);
      try {
        escrever(alvo.el, novo);
      } catch (e) {
        falhar('erro ao escrever no campo: ' + e.message);
        continue;
      }
      if (texto.quebrasDeLinha(alvo.el.value) !== novo) {
        falhar('a página não aceitou o novo conteúdo (valor lido após a escrita é diferente)');
        continue;
      }
      res.preenchido = true;
      res.visivel = c.visivel;
    }

    // Expansão opcional da unidade para facilitar a revisão
    let expansao = 'não solicitada';
    if (plano.expandirUnidade && resultados.some((r) => r.preenchido)) {
      const pos = NS.reconhecimento.analisarDocumento(doc).publico.unidades.find((u) => u.numero === plano.unidade);
      const alt = analise.interno.alternadores.get(plano.unidade);
      if (pos && pos.estado === 'expandida') expansao = 'a unidade já estava expandida';
      else if (alternadorPodeSerAcionado(alt)) {
        alt.el.click();
        const depois = NS.reconhecimento.analisarDocumento(doc).publico.unidades.find((u) => u.numero === plano.unidade);
        expansao = depois && depois.estado === 'expandida' ? 'unidade expandida para revisão' : 'o controle foi acionado, mas a unidade não ficou visível; expanda-a manualmente';
      } else expansao = 'a extensão não aciona este controle de expansão; expanda a unidade manualmente para revisar';
    }

    const preenchidos = resultados.filter((r) => r.preenchido).length;
    return { ok: true, unidade: plano.unidade, preenchidos, naoPreenchidos: resultados.length - preenchidos, resultados, expansao };
  }

  NS.preenchimento = { preencher, _interno: { escrever, alternadorPodeSerAcionado } };
})(typeof globalThis !== 'undefined' ? globalThis : this);

/*
 * Automatizador SIGEduc — associação entre registros da planilha e campos.
 *
 * Regras (consideram SEMPRE as duas datas):
 *  - Correspondência exata: data inicial E data final iguais às do campo.
 *  - Período contido: o período da planilha está inteiramente dentro do
 *    período de UM único campo da unidade e não toca nenhum outro campo.
 *    É apresentado como divergência e só é preenchido se o professor marcar
 *    a linha explicitamente.
 *  - Qualquer outra situação (sobreposição parcial, vários candidatos,
 *    nenhum candidato, dois registros para o mesmo campo) NÃO é preenchida.
 *
 * Nunca se associa pela ordem das linhas, pela posição do campo, pelo
 * número do identificador ou pela quantidade de semanas.
 */
(function (root) {
  'use strict';
  const NS = (root.SIGEducAuto = root.SIGEducAuto || {});
  const { texto, datas, unidades } = NS;

  const SITUACOES = {
    pronto: { rotulo: 'Pronto para preencher', tipo: 'ok' },
    substituir: { rotulo: 'Substituirá o conteúdo existente', tipo: 'alerta' },
    sem_alteracao: { rotulo: 'Sem alteração necessária', tipo: 'neutro' },
    contido: { rotulo: 'Datas divergentes — requer confirmação', tipo: 'alerta' },
    ambiguo: { rotulo: 'Ambíguo — não será preenchido', tipo: 'erro' },
    conflito: { rotulo: 'Conflito — não será preenchido', tipo: 'erro' },
    sem_campo: { rotulo: 'Campo não localizado', tipo: 'erro' },
    divergente: { rotulo: 'Período divergente — não será preenchido', tipo: 'erro' },
    bloqueado: { rotulo: 'Campo bloqueado — não será preenchido', tipo: 'erro' },
  };

  /**
   * @param registros  registros da planilha JÁ filtrados por disciplina e unidade
   * @param campos     campos públicos da análise (todas as unidades)
   * @param unidade    número da unidade selecionada
   */
  function associar(registros, campos, unidade) {
    const daUnidade = campos.filter((c) => c.associado && c.unidade === unidade);
    const outras = campos.filter((c) => c.associado && c.unidade !== unidade);
    const linhas = [];

    for (const r of registros) {
      const linha = { registro: r, campo: null, situacao: null, tipoCorrespondencia: null, mensagens: [], selecionavel: false, selecionadoPadrao: false };
      const exatos = daUnidade.filter((c) => c.inicio === r.inicio && c.fim === r.fim);
      if (exatos.length === 1) {
        linha.campo = exatos[0];
        linha.tipoCorrespondencia = 'exata';
      } else if (exatos.length > 1) {
        linha.situacao = 'ambiguo';
        linha.mensagens.push(exatos.length + ' campos da ' + unidades.rotulo(unidade) + ' têm exatamente o período ' + datas.periodoBR(r.inicio, r.fim) + ' (datas repetidas na página).');
      } else {
        const sobrepostos = daUnidade.filter((c) => datas.sobrepoe(r.inicio, r.fim, c.inicio, c.fim));
        const contem = sobrepostos.filter((c) => datas.contido(r.inicio, r.fim, c.inicio, c.fim));
        if (contem.length === 1 && sobrepostos.length === 1) {
          linha.campo = contem[0];
          linha.tipoCorrespondencia = 'contida';
          linha.mensagens.push(
            'As datas da planilha (' + datas.periodoBR(r.inicio, r.fim) + ') não são iguais às do SIGEduc (' + datas.periodoBR(contem[0].inicio, contem[0].fim) +
              '), mas estão inteiramente dentro desse único período. Marque a linha somente se confirmar que é o mesmo período.'
          );
        } else if (sobrepostos.length) {
          linha.situacao = sobrepostos.length > 1 ? 'ambiguo' : 'divergente';
          linha.mensagens.push(
            'O período ' + datas.periodoBR(r.inicio, r.fim) + ' alcança ' + sobrepostos.length + ' período(s) do SIGEduc sem coincidir: ' +
              sobrepostos.map((c) => datas.periodoBR(c.inicio, c.fim)).join('; ') + '.'
          );
        } else {
          linha.situacao = 'sem_campo';
          linha.mensagens.push('Nenhum campo da ' + unidades.rotulo(unidade) + ' corresponde ao período ' + datas.periodoBR(r.inicio, r.fim) + '.');
          const emOutra = outras.filter((c) => datas.sobrepoe(r.inicio, r.fim, c.inicio, c.fim));
          if (emOutra.length) {
            const us = Array.from(new Set(emOutra.map((c) => unidades.rotulo(c.unidade))));
            linha.mensagens.push('Esse período aparece na página em: ' + us.join(', ') + '. Confira a unidade informada na planilha.');
          }
        }
      }
      linhas.push(linha);
    }

    // Registros repetidos na planilha ou vários registros para o mesmo campo
    const porCampo = new Map();
    for (const l of linhas) {
      if (!l.campo) continue;
      if (!porCampo.has(l.campo.chave)) porCampo.set(l.campo.chave, []);
      porCampo.get(l.campo.chave).push(l);
    }
    for (const grupo of porCampo.values()) {
      if (grupo.length < 2) continue;
      for (const l of grupo) {
        l.situacao = 'conflito';
        l.mensagens.push(
          'Mais de um registro da planilha aponta para o mesmo campo (' + datas.periodoBR(l.campo.inicio, l.campo.fim) + '): ' +
            grupo.map((g) => g.registro.semana + ' (linha ' + g.registro.linha + ')').join(', ') + '.'
        );
      }
    }

    // Situação final das linhas com campo
    for (const l of linhas) {
      if (l.situacao) continue;
      const c = l.campo;
      if (!c.editavel) {
        l.situacao = 'bloqueado';
        l.mensagens.push('O campo não aceita edição: ' + c.motivoNaoEditavel + '.');
        continue;
      }
      if (c.editorHtml) {
        l.situacao = 'bloqueado';
        l.mensagens.push('O campo usa ' + c.editorHtml + '; o preenchimento automático foi desativado para evitar perda de conteúdo.');
        continue;
      }
      if (texto.equivalentes(c.valorAtual, l.registro.conteudo)) {
        l.situacao = 'sem_alteracao';
        continue;
      }
      const temConteudo = texto.compactar(c.valorAtual) !== '';
      if (l.tipoCorrespondencia === 'contida') {
        l.situacao = 'contido';
        l.selecionavel = true;
        if (temConteudo) l.mensagens.push('Atenção: o campo já tem conteúdo, que será substituído.');
      } else if (temConteudo) {
        l.situacao = 'substituir';
        l.selecionavel = true;
        l.mensagens.push('O campo já tem conteúdo. Ele só será substituído se você marcar esta linha.');
      } else {
        l.situacao = 'pronto';
        l.selecionavel = true;
        l.selecionadoPadrao = true;
      }
      if (!c.visivel) l.mensagens.push('O campo está oculto na página (unidade recolhida). A associação à unidade foi comprovada estruturalmente.');
    }

    const usados = new Set(linhas.filter((l) => l.campo).map((l) => l.campo.chave));
    const camposSemRegistro = daUnidade.filter((c) => !usados.has(c.chave));
    const contagem = {};
    for (const k of Object.keys(SITUACOES)) contagem[k] = 0;
    for (const l of linhas) contagem[l.situacao]++;

    return {
      unidade,
      linhas,
      camposDaUnidade: daUnidade.length,
      camposSemRegistro,
      contagem,
      camposNaoComprovados: campos.filter((c) => !c.associado && c.unidadeProvavel === unidade),
    };
  }

  NS.associacao = { associar, SITUACOES };
})(typeof globalThis !== 'undefined' ? globalThis : this);

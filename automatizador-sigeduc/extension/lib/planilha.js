/*
 * Automatizador SIGEduc — interpretação e validação da planilha.
 *
 * Espera a aba "Planejamento" com os cabeçalhos:
 *   Disciplina | Unidade | Semana | Data inicial | Data final | Conteúdo da semana
 * em qualquer ordem. A planilha original nunca é modificada: apenas lida.
 */
(function (root) {
  'use strict';
  const NS = (root.SIGEducAuto = root.SIGEducAuto || {});
  const { texto, datas, unidades } = NS;

  const NOME_ABA = 'Planejamento';
  const CABECALHOS = [
    { chave: 'disciplina', rotulo: 'Disciplina', aceitos: ['disciplina'] },
    { chave: 'unidade', rotulo: 'Unidade', aceitos: ['unidade'] },
    { chave: 'semana', rotulo: 'Semana', aceitos: ['semana'] },
    { chave: 'dataInicial', rotulo: 'Data inicial', aceitos: ['data inicial', 'data inicio', 'data de inicio'] },
    { chave: 'dataFinal', rotulo: 'Data final', aceitos: ['data final', 'data fim', 'data de termino', 'data termino'] },
    { chave: 'conteudo', rotulo: 'Conteúdo da semana', aceitos: ['conteudo da semana'] },
  ];
  const LINHAS_BUSCA_CABECALHO = 10;

  function normCab(s) {
    return texto.normalizar(s).replace(/[:*]+$/, '').trim();
  }

  function valorTexto(cel) {
    if (!cel) return '';
    if (cel.tipo === 'texto') return String(cel.valor);
    if (cel.tipo === 'numero' || cel.tipo === 'data') return String(cel.valor);
    if (cel.tipo === 'booleano') return cel.valor ? 'VERDADEIRO' : 'FALSO';
    return '';
  }

  /** Localiza a aba "Planejamento" (tolerante a maiúsculas, acentos e espaços). */
  function localizarAba(abas) {
    const alvo = texto.normalizar(NOME_ABA);
    const exata = abas.find((a) => a.nome === NOME_ABA);
    if (exata) return exata;
    const parecidas = abas.filter((a) => texto.normalizar(a.nome) === alvo);
    return parecidas.length === 1 ? parecidas[0] : null;
  }

  function localizarCabecalho(linhas) {
    let melhor = null;
    for (const linha of linhas.slice(0, LINHAS_BUSCA_CABECALHO)) {
      const mapa = {};
      const duplicados = [];
      linha.celulas.forEach((cel, col) => {
        const n = normCab(valorTexto(cel));
        if (!n) return;
        for (const c of CABECALHOS) {
          if (c.aceitos.includes(n)) {
            if (mapa[c.chave] != null) duplicados.push(c.rotulo);
            else mapa[c.chave] = col;
          }
        }
      });
      const encontrados = Object.keys(mapa).length;
      if (!melhor || encontrados > melhor.encontrados) melhor = { linha, mapa, encontrados, duplicados };
      if (encontrados === CABECALHOS.length) break;
    }
    return melhor;
  }

  /**
   * Interpreta a pasta de trabalho já aberta por SIGEducAuto.xlsx.abrir.
   * Retorna { ok, erroFatal?, registros, problemas, resumo }.
   * - registros: somente as linhas válidas e completas.
   * - problemas: { linha, coluna, gravidade: 'erro'|'aviso', mensagem }.
   */
  async function interpretar(pasta) {
    const problemas = [];
    const aba = localizarAba(pasta.abas);
    if (!aba) {
      return {
        ok: false,
        erroFatal:
          'A planilha não possui a aba "' +
          NOME_ABA +
          '". Abas encontradas: ' +
          (pasta.abas.map((a) => '"' + a.nome + '"').join(', ') || 'nenhuma') +
          '.',
        registros: [],
        problemas,
      };
    }
    const linhas = await pasta.lerAba(aba.nome);
    const cab = localizarCabecalho(linhas);
    const faltando = CABECALHOS.filter((c) => !cab || cab.mapa[c.chave] == null).map((c) => c.rotulo);
    if (faltando.length) {
      return {
        ok: false,
        erroFatal:
          'Cabeçalhos obrigatórios ausentes na aba "' + aba.nome + '": ' + faltando.join(', ') + '.',
        registros: [],
        problemas,
      };
    }
    if (cab.duplicados.length) {
      return {
        ok: false,
        erroFatal: 'Cabeçalhos repetidos na aba "' + aba.nome + '": ' + cab.duplicados.join(', ') + '.',
        registros: [],
        problemas,
      };
    }
    const col = cab.mapa;
    const registros = [];
    let linhasVazias = 0;

    for (const linha of linhas) {
      if (linha.numero <= cab.linha.numero) continue;
      const cel = (k) => linha.celulas[col[k]];
      const brutos = {};
      for (const c of CABECALHOS) brutos[c.chave] = valorTexto(cel(c.chave));
      const preenchidos = CABECALHOS.filter((c) => texto.compactar(brutos[c.chave]) !== '');
      if (!preenchidos.length) {
        linhasVazias++;
        continue;
      }
      const erros = [];
      const avisos = [];
      const problema = (coluna, mensagem, gravidade) =>
        (gravidade === 'aviso' ? avisos : erros).push({ linha: linha.numero, coluna, gravidade: gravidade || 'erro', mensagem });

      const disciplina = texto.compactar(brutos.disciplina);
      if (!disciplina) problema('Disciplina', 'Disciplina não informada.');

      const unidadeTexto = texto.compactar(brutos.unidade);
      const unidade = unidadeTexto ? unidades.rotuloPlanilha(cel('unidade').valor) : null;
      if (!unidadeTexto) problema('Unidade', 'Unidade não informada.');
      else if (!unidade) problema('Unidade', 'Unidade não reconhecida: "' + unidadeTexto + '" (use, por exemplo, "I Unidade" ou "1ª Unidade").');

      const semana = texto.compactar(brutos.semana);
      if (!semana) problema('Semana', 'Semana não informada.');

      const di = datas.interpretarCelula(cel('dataInicial') ? cel('dataInicial').valor : null, pasta.sistema1904);
      const df = datas.interpretarCelula(cel('dataFinal') ? cel('dataFinal').valor : null, pasta.sistema1904);
      if (di.erro) problema('Data inicial', 'Data inicial inválida: ' + di.erro + '.');
      if (df.erro) problema('Data final', 'Data final inválida: ' + df.erro + '.');
      if (di.iso && df.iso && di.iso > df.iso) {
        problema('Data final', 'A data final (' + datas.paraBR(df.iso) + ') é anterior à data inicial (' + datas.paraBR(di.iso) + ').');
      }
      if (cel('dataInicial') && cel('dataInicial').tipo === 'numero') {
        problema('Data inicial', 'A célula contém um número sem formato de data; ele foi interpretado como data do Excel. Confira.', 'aviso');
      }

      const conteudoCel = cel('conteudo');
      const conteudo = texto.quebrasDeLinha(conteudoCel && conteudoCel.tipo === 'texto' ? conteudoCel.valor : brutos.conteudo);
      if (!conteudo.trim()) problema('Conteúdo da semana', 'Conteúdo vazio.');

      problemas.push(...erros, ...avisos);
      if (erros.length) continue;
      registros.push({
        linha: linha.numero,
        disciplina,
        unidadeTexto,
        unidade,
        semana,
        inicio: di.iso,
        fim: df.iso,
        conteudo,
      });
    }

    // Registros repetidos (mesma disciplina, unidade e período)
    const vistos = new Map();
    for (const r of registros) {
      const k = texto.normalizar(r.disciplina) + '|' + r.unidade + '|' + r.inicio + '|' + r.fim;
      if (vistos.has(k)) {
        problemas.push({
          linha: r.linha,
          coluna: 'Data inicial',
          gravidade: 'aviso',
          mensagem: 'Período repetido: a linha ' + vistos.get(k) + ' tem a mesma disciplina, unidade e datas. Nenhuma das duas será preenchida.',
        });
      } else vistos.set(k, r.linha);
    }

    problemas.sort((a, b) => a.linha - b.linha);
    return { ok: true, aba: aba.nome, linhaCabecalho: cab.linha.numero, registros, problemas, linhasVazias, resumo: resumir(registros) };
  }

  /** Disciplinas → unidades → quantidade de semanas. */
  function resumir(registros) {
    const porDisciplina = new Map();
    for (const r of registros) {
      const k = texto.normalizar(r.disciplina);
      if (!porDisciplina.has(k)) porDisciplina.set(k, { disciplina: r.disciplina, chave: k, unidades: new Map() });
      const d = porDisciplina.get(k);
      d.unidades.set(r.unidade, (d.unidades.get(r.unidade) || 0) + 1);
    }
    return Array.from(porDisciplina.values()).map((d) => ({
      disciplina: d.disciplina,
      chave: d.chave,
      unidades: Array.from(d.unidades.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([numero, semanas]) => ({ numero, semanas })),
    }));
  }

  function filtrar(registros, chaveDisciplina, unidade) {
    return registros.filter((r) => texto.normalizar(r.disciplina) === chaveDisciplina && r.unidade === unidade);
  }

  async function lerArquivo(arrayBuffer) {
    let pasta;
    try {
      pasta = await NS.xlsx.abrir(arrayBuffer);
    } catch (e) {
      return { ok: false, erroFatal: e instanceof NS.xlsx.ErroXlsx ? e.message : 'Não foi possível ler o arquivo: ' + e.message, registros: [], problemas: [] };
    }
    return interpretar(pasta);
  }

  NS.planilha = { lerArquivo, interpretar, filtrar, resumir, CABECALHOS, NOME_ABA };
})(typeof globalThis !== 'undefined' ? globalThis : this);

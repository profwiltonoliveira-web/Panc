'use strict';
/**
 * Gera páginas no MESMO formato da tela real "Cadastrar Conteúdo Ministrado"
 * do SIGEduc (tabela externa, linha de cabeçalho com toggleLinha(N),
 * tr.linha_N, checkbox .topSelecionada_N, spans de data e textarea).
 *
 * opcoes:
 *   unidades: [{ numero, expandida, periodos: [['dd/mm/aaaa','dd/mm/aaaa', valorAtual?, extras?]] }]
 *   gerarId(u, i, global) → sufixo do identificador (padrão: estilo JSF "j_id_N")
 *   componente: texto do componente curricular
 *   semPareamento: true para não gerar ids data/dataFim pareados
 */
function paginaSigeduc(opcoes) {
  const unidades = opcoes.unidades;
  const gerarId = opcoes.gerarId || ((u, i, g) => (g === 0 ? '' : 'j_id_' + g));
  let g = 0;
  const blocos = unidades
    .map((u) => {
      const periodos = u.periodos
        .map(([ini, fim, valor, extras]) => {
          const suf = gerarId(u, g, g);
          g++;
          const ex = extras || {};
          const idData = opcoes.semPareamento ? 'x' + Math.random().toString(36).slice(2) : 'formLista:data' + suf;
          const idFim = opcoes.semPareamento ? 'y' + Math.random().toString(36).slice(2) : 'formLista:dataFim' + suf;
          return `
          <tbody><tr class="linhaCinza"><td class="subFormulario" colspan="6">
            <input type="checkbox" name="formLista:chk${suf}" class="topSelecionada_${u.indice || u.numero}"${ex.chkDisabled ? ' disabled' : ''}>
            De: <span id="${idData}">${ex.dataSpan || ini}</span> a <span id="${idFim}">${ex.dataFimSpan || fim}</span> -
          </td></tr></tbody>
          <tbody><tr><td style="text-align:left;">
            <textarea id="formLista:conteudo${suf}" name="formLista:conteudo${suf}" cols="122" rows="5"${ex.disabled ? ' disabled' : ''}${ex.readonly ? ' readonly' : ''}>${valor || ''}</textarea>
          </td></tr></tbody>`;
        })
        .join('');
      const idx = u.indice || u.numero;
      return `
      <tr><td colspan="3" onclick="toggleLinha(${idx});">
        <p class="linhaCinza"><img id="seta_${idx}" src="/sigeduc/img/${u.expandida ? 'cima' : 'baixo'}.gif" title="Exibir topicos da ${u.numero}ª unidade ">
        <strong> ${u.titulo || u.numero + 'ª Unidade'} </strong></p></td></tr>
      <tr class="linha_${idx}" style="display: ${u.expandida ? 'table-row' : 'none'};"><td align="center" colspan="3">
        <a href="#" onclick="selecionarTodas(${idx}); document.getElementById('formLista').submit(); return false;">Selecionar Todo(a) ${u.numero}ª Unidade </a>
        <table class="listagem">${periodos}</table>
      </td></tr>`;
    })
    .join('');
  return `<!DOCTYPE html><html><head><title>SIGEduc - Sistema Integrado de Gestão da Educação</title></head><body>
  <div id="conteudo">
  <h2><a href="#">Diário de Classe Digital</a> &gt; Cadastrar Conteúdo Ministrado</h2>
  <form id="formLista" name="formLista" method="post" action="/sigeduc/diario_classe/conteudo_ministrado/lista_topicos.jsf">
    <table class="formulario"><tr><th><b>Componente Curricular: </b></th><td>${opcoes.componente || 'LINGUA PORTUGUESA - Turma: TESTE1 (2026.1)'}</td></tr></table>
    <table class="tabelaRelatorioBorda" width="100%"><tbody>${blocos}</tbody></table>
    <table class="formulario"><tfoot><tr><td>
      <input id="formLista:btnGravarr" type="submit" name="formLista:btnGravarr" value="Gravar">
      <input id="formLista:btnReplicar" type="submit" name="formLista:btnReplicar" value="Gravar e Replicar">
    </td></tr></tfoot></table>
  </form>
  </div>
  <script>
    function toggleLinha(i){ var l=document.getElementsByClassName('linha_'+i); for (var k=0;k<l.length;k++){ l[k].style.display = l[k].style.display==='none' ? 'table-row' : 'none'; } }
    function selecionarTodas(i){ return false; }
  </script>
  </body></html>`;
}

/** Gera n períodos semanais a partir de uma data (terça a sexta). */
function periodosSemanais(inicioISO, n) {
  const out = [];
  let d = new Date(inicioISO + 'T00:00:00Z');
  const br = (x) => String(x.getUTCDate()).padStart(2, '0') + '/' + String(x.getUTCMonth() + 1).padStart(2, '0') + '/' + x.getUTCFullYear();
  for (let i = 0; i < n; i++) {
    const fim = new Date(d.getTime() + 3 * 86400000);
    out.push([br(d), br(fim)]);
    d = new Date(d.getTime() + 7 * 86400000);
  }
  return out;
}

module.exports = { paginaSigeduc, periodosSemanais };

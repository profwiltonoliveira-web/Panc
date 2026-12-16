'use strict';
/**
 * Teste de ponta a ponta com a extensão REAL carregada no Chromium.
 *
 * - A página real anonimizada do SIGEduc é servida no endereço
 *   https://sigeduc.educacao.ba.gov.br/... por interceptação local (nenhum
 *   acesso ao servidor real; nenhum login).
 * - O painel lateral é aberto como aba (sidepanel.html?tabId=N) e operado
 *   como um usuário faria: importar planilha, analisar, conferir, autorizar
 *   e preencher.
 *
 * Uso: npm run test:e2e   (requer o pacote "playwright" e o Chromium)
 */
const path = require('path');
const fs = require('fs');
const assert = require('assert/strict');
const { chromium } = require('playwright');

const RAIZ = path.join(__dirname, '..', '..');
const EXT = process.env.EXT_DIR || path.join(RAIZ, 'extension');
const FIX = path.join(RAIZ, 'tests', 'fixtures');
const SAIDA = path.join(__dirname, 'saida');
const HOST = 'https://sigeduc.educacao.ba.gov.br';
const URL_LISTA = HOST + '/sigeduc/diario_classe/conteudo_ministrado/lista_topicos.jsf';
const PAGINAS = {
  '/sigeduc/diario_classe/conteudo_ministrado/lista_topicos.jsf': 'sigeduc-real-anonimizado.html',
  '/sigeduc/portal.jsf': 'sem-unidades.html',
};

const resultados = [];
async function caso(nome, fn) {
  const t0 = Date.now();
  try {
    await fn();
    resultados.push({ nome, ok: true, ms: Date.now() - t0 });
    console.log('ok   - ' + nome);
  } catch (e) {
    resultados.push({ nome, ok: false, ms: Date.now() - t0, erro: e.message });
    console.log('FALHA - ' + nome + '\n       ' + e.message.split('\n').join('\n       '));
  }
}

(async () => {
  fs.mkdirSync(SAIDA, { recursive: true });
  const perfil = fs.mkdtempSync(path.join(require('os').tmpdir(), 'perfil-e2e-'));
  const ctx = await chromium.launchPersistentContext(perfil, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 2,
    acceptDownloads: true,
    args: ['--disable-extensions-except=' + EXT, '--load-extension=' + EXT],
  });
  const envios = [];
  await ctx.route(HOST + '/**', (rota) => {
    const req = rota.request();
    if (req.method() !== 'GET') envios.push(req.method() + ' ' + req.url());
    const u = new URL(req.url());
    if (u.pathname === '/sigeduc/frame.jsf') {
      return rota.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!DOCTYPE html><html><body><h1>Moldura</h1><iframe src="' + URL_LISTA + '" width="1000" height="600"></iframe></body></html>' });
    }
    const arq = PAGINAS[u.pathname];
    if (arq && req.resourceType() === 'document') {
      return rota.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(FIX, 'paginas', arq)) });
    }
    return rota.fulfill({ status: 404, body: '' });
  });

  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const idExt = new URL(sw.url()).host;
  const tabIdDe = (url) => sw.evaluate(async (u) => (await chrome.tabs.query({ url: u + '*' }))[0].id, url);

  async function abrirPainel(tabId) {
    const painel = await ctx.newPage();
    await painel.goto(`chrome-extension://${idExt}/sidepanel/sidepanel.html?tabId=${tabId}`);
    return painel;
  }
  async function carregarPlanilha(painel, arquivo) {
    await painel.setInputFiles('#arquivo', path.join(FIX, arquivo));
    await painel.waitForSelector('#resumo-planilha:not(.oculto) h3, #resumo-planilha.erro h3');
  }

  // ------------------------------------------------------------------
  const sigeduc = await ctx.newPage();
  await sigeduc.goto(URL_LISTA);
  const tabId = await tabIdDe(URL_LISTA);
  const painel = await abrirPainel(tabId);

  await caso('service worker e painel carregam (Manifest V3)', async () => {
    assert.match(await painel.title(), /Automatizador SIGEduc/);
    assert.match(await painel.textContent('#versao'), /1\.0\.0/);
  });

  await caso('planilha real: 12 registros, Língua Portuguesa, I Unidade', async () => {
    await carregarPlanilha(painel, 'planejamento-real-1-unidade.xlsx');
    assert.match(await painel.textContent('#resumo-planilha h3'), /^12 registro\(s\) válido\(s\) na aba "Planejamento"/);
    assert.equal(await painel.inputValue('#sel-disciplina'), 'lingua portuguesa');
    assert.equal(await painel.inputValue('#sel-unidade'), '1');
    assert.equal(await painel.textContent('#qtd-semanas'), '12');
  });

  await caso('análise da página real: 3 unidades, 41 campos comprovados', async () => {
    await painel.click('#btn-analisar');
    await painel.waitForSelector('#tabela-previa tbody tr');
    const msgs = await painel.$$eval('#diagnostico-resumo li', (l) => l.map((x) => x.className + ': ' + x.textContent));
    assert.ok(msgs.some((m) => /^ok: Página reconhecida: Diário de Classe Digital > Cadastrar Conteúdo Ministrado/.test(m)), msgs.join('\n'));
    assert.ok(msgs.some((m) => /3 unidade\(s\) encontrada\(s\): 1ª Unidade \(14 campos, expandida\); 2ª Unidade \(12 campos, recolhida\); 3ª Unidade \(15 campos, recolhida\)/.test(m)), msgs.join('\n'));
    assert.ok(msgs.some((m) => /41 campo\(s\) de conteúdo na página; 41 com unidade e período comprovados/.test(m)));
    assert.ok(msgs.some((m) => /LINGUA PORTUGUESA — turma PIINT7T2B/.test(m)));
  });

  await caso('a análise não alterou a página', async () => {
    const vals = await sigeduc.$$eval('textarea', (t) => t.map((x) => x.value));
    assert.equal(vals.length, 41);
    assert.ok(vals.every((v) => v === ''));
  });

  await caso('prévia: 6 exatas pré-marcadas, 6 divergentes desmarcadas, 2 períodos sem registro', async () => {
    const linhas = await painel.$$eval('#tabela-previa tbody tr', (trs) => trs.map((tr) => ({ s: tr.dataset.situacao, marcado: tr.querySelector('input').checked, habil: !tr.querySelector('input').disabled })));
    assert.equal(linhas.length, 12);
    assert.equal(linhas.filter((l) => l.s === 'pronto' && l.marcado).length, 6);
    assert.equal(linhas.filter((l) => l.s === 'contido' && !l.marcado && l.habil).length, 6);
    assert.match(await painel.textContent('#sem-registro'), /2 período\(s\).*10\/02\/2026 a 10\/02\/2026; 31\/03\/2026 a 31\/03\/2026/);
    assert.equal(await painel.isDisabled('#btn-preencher'), true, 'sem autorização o botão fica desativado');
    await painel.screenshot({ path: path.join(SAIDA, '01-previa.png'), fullPage: true });
  });

  await caso('exportação do relatório técnico JSON (sem conteúdos)', async () => {
    const [dl] = await Promise.all([painel.waitForEvent('download'), painel.click('#btn-exportar')]);
    const destino = path.join(SAIDA, 'diagnostico.json');
    await dl.saveAs(destino);
    const rel = JSON.parse(fs.readFileSync(destino, 'utf8'));
    assert.equal(rel.tipo, 'automatizador-sigeduc/diagnostico');
    assert.equal(rel.documentos[0].campos.length, 41);
    assert.equal(rel.associacao.linhas.length, 12);
    assert.ok(!JSON.stringify(rel).includes('Compreensão e interpretação'));
  });

  await caso('preenchimento autorizado: 6 exatas + 1 divergente confirmada (Semana 2)', async () => {
    await painel.check('#tabela-previa tbody tr[data-situacao="contido"] input >> nth=0');
    await painel.check('#chk-autorizo');
    assert.equal(await painel.textContent('#qtd-selecionados'), '7');
    await painel.click('#btn-preencher');
    await painel.waitForSelector('#relatorio:not(.oculto) h3');
    const rel = await painel.textContent('#relatorio');
    assert.match(rel, /Resultado do preenchimento — 1ª Unidade/);
    assert.match(rel, /Campos preenchidos: 7/);
    assert.match(rel, /Campos não preenchidos \(entre os autorizados\): 0/);
    assert.match(rel, /a unidade já estava expandida/);
    await painel.screenshot({ path: path.join(SAIDA, '02-relatorio.png'), fullPage: true });
  });

  await caso('na página: somente os 7 campos corretos foram alterados; nada foi enviado', async () => {
    const vals = await sigeduc.$$eval('textarea', (t) => t.map((x) => ({ id: x.id, v: x.value })));
    const alterados = vals.filter((x) => x.v !== '').map((x) => x.id);
    assert.deepEqual(alterados, ['formLista:conteudoj_id_1', 'formLista:conteudoj_id_2', 'formLista:conteudoj_id_9', 'formLista:conteudoj_id_10', 'formLista:conteudoj_id_11', 'formLista:conteudoj_id_12', 'formLista:conteudoj_id_13']);
    assert.match(vals.find((x) => x.id === 'formLista:conteudoj_id_9').v, /^Estrutura e formação de palavras/);
    assert.match(vals.find((x) => x.id === 'formLista:conteudoj_id_2').v, /^Análise linguística e semiótica/);
    assert.equal(sigeduc.url(), URL_LISTA, 'a página não navegou');
    assert.deepEqual(envios, [], 'nenhuma requisição POST/PUT');
    await sigeduc.screenshot({ path: path.join(SAIDA, '03-sigeduc-preenchido.png') });
  });

  await caso('após preencher, a análise fica desatualizada e o botão é bloqueado', async () => {
    assert.equal(await painel.isDisabled('#btn-preencher'), true);
    assert.match(await painel.textContent('#alertas-previa'), /desatualizada/);
    assert.equal(await painel.$$eval('#tabela-previa tbody input:not([disabled])', (l) => l.length), 0);
  });

  await caso('reanálise: campos preenchidos aparecem como "sem alteração necessária"', async () => {
    await painel.click('#btn-analisar');
    await painel.waitForFunction(() => !document.querySelector('#alertas-previa').textContent.includes('desatualizada'));
    const sit = await painel.$$eval('#tabela-previa tbody tr', (t) => t.map((x) => x.dataset.situacao));
    assert.equal(sit.filter((s) => s === 'sem_alteracao').length, 7);
    assert.equal(sit.filter((s) => s === 'contido').length, 5);
  });

  await caso('página recarregada depois da prévia: análise invalidada', async () => {
    await sigeduc.reload();
    await painel.waitForFunction(() => document.querySelector('#alertas-previa').textContent.includes('desatualizada'));
    assert.equal(await painel.isDisabled('#btn-preencher'), true);
  });

  await caso('planilha sem a aba Planejamento: erro claro', async () => {
    const { gerarXlsx } = require('../helpers/gerar-xlsx');
    const p = path.join(SAIDA, 'sem-aba.xlsx');
    fs.writeFileSync(p, gerarXlsx({ abas: [{ nome: 'Plano', linhas: [['x']] }] }));
    await painel.setInputFiles('#arquivo', p);
    await painel.waitForSelector('#resumo-planilha.erro');
    assert.match(await painel.textContent('#resumo-planilha'), /não possui a aba "Planejamento"/);
    assert.equal(await painel.isDisabled('#sel-disciplina'), true);
  });

  await caso('página do SIGEduc que não é de planejamento', async () => {
    const outra = await ctx.newPage();
    await outra.goto(HOST + '/sigeduc/portal.jsf');
    const p2 = await abrirPainel(await tabIdDe(HOST + '/sigeduc/portal.jsf'));
    await carregarPlanilha(p2, 'planejamento-real-1-unidade.xlsx');
    await p2.click('#btn-analisar');
    await p2.waitForSelector('#diagnostico-resumo li.erro');
    assert.match(await p2.textContent('#diagnostico-resumo'), /Nenhum documento desta aba contém unidades/);
    assert.equal(await p2.$$eval('#tabela-previa tbody tr', (l) => l.length), 0);
    await p2.close();
    await outra.close();
  });

  await caso('site fora do SIGEduc: sem acesso, mensagem orientativa', async () => {
    const id = await sw.evaluate(async () => (await chrome.tabs.create({ url: 'about:blank' })).id);
    const p2 = await abrirPainel(id);
    await carregarPlanilha(p2, 'planejamento-real-1-unidade.xlsx');
    await p2.click('#btn-analisar');
    await p2.waitForSelector('#diagnostico-resumo li.erro');
    assert.match(await p2.textContent('#diagnostico-resumo'), /não tem acesso a esta aba|Não foi possível analisar/);
    await p2.close();
  });

  await caso('tela dentro de um iframe: frame correto localizado e preenchido', async () => {
    const moldura = await ctx.newPage();
    await moldura.goto(HOST + '/sigeduc/frame.jsf');
    await moldura.frameLocator('iframe').locator('textarea').first().waitFor({ state: 'attached' });
    const p2 = await abrirPainel(await tabIdDe(HOST + '/sigeduc/frame.jsf'));
    await carregarPlanilha(p2, 'planejamento-real-1-unidade.xlsx');
    await p2.click('#btn-analisar');
    await p2.waitForSelector('#tabela-previa tbody tr');
    assert.match(await p2.textContent('#diagnostico-resumo'), /Documentos analisados nesta aba: 2/);
    await p2.check('#chk-autorizo');
    await p2.click('#btn-preencher');
    await p2.waitForSelector('#relatorio:not(.oculto) h3');
    assert.match(await p2.textContent('#relatorio'), /Campos preenchidos: 6/);
    const quadro = moldura.frames().find((f) => f.url() === URL_LISTA);
    const n = await quadro.$$eval('textarea', (t) => t.filter((x) => x.value).length);
    assert.equal(n, 6);
    await p2.close();
    await moldura.close();
  });

  await caso('painel estreito (largura de painel lateral, 380 px): sem quebra de layout', async () => {
    await painel.setViewportSize({ width: 380, height: 900 });
    const larg = await painel.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(larg <= 380, 'rolagem horizontal da página: ' + larg);
    await painel.screenshot({ path: path.join(SAIDA, '04-painel-estreito.png') });
  });

  await ctx.close();
  const falhas = resultados.filter((r) => !r.ok);
  fs.writeFileSync(path.join(SAIDA, 'resultado-e2e.json'), JSON.stringify({ data: new Date().toISOString(), resultados }, null, 2));
  console.log(`\n${resultados.length - falhas.length}/${resultados.length} casos de ponta a ponta aprovados.`);
  process.exit(falhas.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

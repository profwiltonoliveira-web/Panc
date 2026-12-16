'use strict';
const test = require('node:test');
const assert = require('../helpers/assert');
const crypto = require('crypto');
const { ambienteVazio, fixture } = require('../helpers/ambiente');
const { gerarXlsx, CABECALHO } = require('../helpers/gerar-xlsx');

const { NS } = ambienteVazio();
const ler = (buf) => NS.planilha.lerArquivo(new Uint8Array(buf).buffer);
const linhaOk = (sem, ini, fim, conteudo, unidade) => ['Língua Portuguesa', unidade || 'I Unidade', sem, { data: ini }, { data: fim }, conteudo || 'Conteúdo ' + sem];

test('planilha real do professor: 12 semanas da I Unidade, sem problemas', async () => {
  const buf = fixture('planejamento-real-1-unidade.xlsx');
  const hashAntes = crypto.createHash('sha256').update(buf).digest('hex');
  const p = await ler(buf);
  assert.equal(p.ok, true);
  assert.equal(p.aba, 'Planejamento');
  assert.equal(p.registros.length, 12);
  assert.deepEqual(p.problemas, []);
  assert.deepEqual(p.resumo, [{ disciplina: 'Língua Portuguesa', chave: 'lingua portuguesa', unidades: [{ numero: 1, semanas: 12 }] }]);
  const s1 = p.registros[0];
  assert.deepEqual([s1.semana, s1.inicio, s1.fim, s1.unidade], ['Semana 1', '2026-02-19', '2026-02-20', 1]);
  assert.ok(s1.conteudo.startsWith('Compreensão e interpretação de textos diversos.'));
  const s10 = p.registros.find((r) => r.semana === 'Semana 10');
  assert.deepEqual([s10.inicio, s10.fim], ['2026-04-30', '2026-04-30'], 'período de um único dia');
  assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), hashAntes, 'arquivo original não é alterado');
});

test('colunas em qualquer ordem, textos compartilhados e texto rico', async () => {
  const ordem = [5, 0, 4, 2, 1, 3];
  const cab = ordem.map((i) => CABECALHO[i]);
  const reordenar = (l) => ordem.map((i) => l[i]);
  const l1 = linhaOk('Semana 1', '2026-02-02', '2026-02-06');
  l1[5] = { rico: ['Parte em negrito. ', 'Parte normal.'] };
  const buf = gerarXlsx({ compartilhados: true, abas: [{ nome: 'Planejamento', linhas: [cab, reordenar(l1), reordenar(linhaOk('Semana 2', '2026-02-09', '2026-02-13'))] }] });
  const p = await ler(buf);
  assert.equal(p.ok, true, p.erroFatal);
  assert.equal(p.registros.length, 2);
  assert.equal(p.registros[0].conteudo, 'Parte em negrito. Parte normal.');
  assert.equal(p.registros[1].inicio, '2026-02-09');
});

test('cabeçalho pode estar abaixo de linhas de título', async () => {
  const buf = gerarXlsx({ abas: [{ nome: 'Planejamento', linhas: [['PLANEJAMENTO 2026'], [], CABECALHO, linhaOk('S1', '2026-02-02', '2026-02-06')] }] });
  const p = await ler(buf);
  assert.equal(p.ok, true);
  assert.equal(p.linhaCabecalho, 3);
  assert.equal(p.registros.length, 1);
});

test('datas como texto dd/mm/aaaa e sistema de datas 1904; arquivo sem compressão', async () => {
  const buf = gerarXlsx({
    sistema1904: true,
    comprimir: false,
    abas: [{ nome: 'Planejamento', linhas: [CABECALHO, ['Matemática', '2ª Unidade', 'Semana A', '04/05/2026', '08/05/2026', 'x'], ['Matemática', '2', 'Semana B', { data: '2026-05-11' }, { data: '2026-05-15' }, 'y']] }],
  });
  const p = await ler(buf);
  assert.equal(p.ok, true, p.erroFatal);
  assert.deepEqual(p.registros.map((r) => [r.unidade, r.inicio, r.fim]), [[2, '2026-05-04', '2026-05-08'], [2, '2026-05-11', '2026-05-15']]);
});

test('aba Planejamento ausente', async () => {
  const buf = gerarXlsx({ abas: [{ nome: 'Plano', linhas: [CABECALHO] }, { nome: 'Outra', linhas: [] }] });
  const p = await ler(buf);
  assert.equal(p.ok, false);
  assert.match(p.erroFatal, /não possui a aba "Planejamento".*"Plano", "Outra"/);
});

test('nome da aba tolerante a maiúsculas/acentos/espaços', async () => {
  const buf = gerarXlsx({ abas: [{ nome: ' PLANEJAMENTO ', linhas: [CABECALHO, linhaOk('S1', '2026-02-02', '2026-02-06')] }] });
  assert.equal((await ler(buf)).ok, true);
});

test('cabeçalhos ausentes ou repetidos', async () => {
  let p = await ler(gerarXlsx({ abas: [{ nome: 'Planejamento', linhas: [['Disciplina', 'Unidade', 'Semana', 'Data inicial', 'Conteúdo da semana']] }] }));
  assert.equal(p.ok, false);
  assert.match(p.erroFatal, /ausentes.*Data final/);
  p = await ler(gerarXlsx({ abas: [{ nome: 'Planejamento', linhas: [[...CABECALHO, 'Semana']] }] }));
  assert.equal(p.ok, false);
  assert.match(p.erroFatal, /repetidos.*Semana/);
});

test('validação linha a linha: datas inválidas, campos obrigatórios, conteúdo vazio, ordem das datas', async () => {
  const linhas = [
    CABECALHO,
    linhaOk('S1', '2026-02-02', '2026-02-06'),
    ['Língua Portuguesa', 'I Unidade', 'S2', '31/02/2026', '06/03/2026', 'x'],
    ['Língua Portuguesa', 'I Unidade', 'S3', { data: '2026-02-20' }, { data: '2026-02-16' }, 'x'],
    ['Língua Portuguesa', 'I Unidade', 'S4', { data: '2026-02-23' }, { data: '2026-02-27' }, '   '],
    ['', 'I Unidade', 'S5', { data: '2026-03-02' }, { data: '2026-03-06' }, 'x'],
    ['Língua Portuguesa', 'Unidade final', 'S6', { data: '2026-03-09' }, { data: '2026-03-13' }, 'x'],
    ['Língua Portuguesa', 'I Unidade', '', 'amanhã', null, 'x'],
    [null, null, null, null, null, null],
    linhaOk('S9', '2026-03-16', '2026-03-20'),
  ];
  const p = await ler(gerarXlsx({ abas: [{ nome: 'Planejamento', linhas }] }));
  assert.equal(p.ok, true);
  assert.deepEqual(p.registros.map((r) => r.semana), ['S1', 'S9']);
  const msgs = p.problemas.map((x) => x.linha + ':' + x.coluna + ':' + x.mensagem);
  const tem = (re) => assert.ok(msgs.some((m) => re.test(m)), 'esperado ' + re + ' em\n' + msgs.join('\n'));
  tem(/^3:Data inicial:.*inexistente/);
  tem(/^4:Data final:.*anterior à data inicial/);
  tem(/^5:Conteúdo da semana:Conteúdo vazio/);
  tem(/^6:Disciplina:Disciplina não informada/);
  tem(/^7:Unidade:Unidade não reconhecida/);
  tem(/^8:Semana:Semana não informada/);
  tem(/^8:Data inicial:.*não reconhecido/);
  tem(/^8:Data final:.*ausente/);
  assert.equal(p.linhasVazias, 1);
});

test('períodos repetidos geram aviso', async () => {
  const p = await ler(gerarXlsx({ abas: [{ nome: 'Planejamento', linhas: [CABECALHO, linhaOk('S1', '2026-02-02', '2026-02-06'), linhaOk('S1b', '2026-02-02', '2026-02-06')] }] }));
  assert.equal(p.registros.length, 2);
  assert.ok(p.problemas.some((x) => x.gravidade === 'aviso' && /Período repetido/.test(x.mensagem)));
});

test('várias disciplinas e unidades: resumo e filtro', async () => {
  const p = await ler(
    gerarXlsx({
      abas: [
        {
          nome: 'Planejamento',
          linhas: [CABECALHO, linhaOk('S1', '2026-02-02', '2026-02-06'), linhaOk('S1', '2026-05-04', '2026-05-08', 'x', 'II Unidade'), ['Matemática', '1ª Unidade', 'S1', { data: '2026-02-02' }, { data: '2026-02-06' }, 'm']],
        },
      ],
    })
  );
  assert.deepEqual(
    p.resumo.map((d) => [d.disciplina, d.unidades.map((u) => u.numero + ':' + u.semanas).join(',')]),
    [['Língua Portuguesa', '1:1,2:1'], ['Matemática', '1:1']]
  );
  assert.equal(NS.planilha.filtrar(p.registros, 'lingua portuguesa', 2).length, 1);
  assert.equal(NS.planilha.filtrar(p.registros, 'matematica', 2).length, 0);
});

test('arquivo que não é xlsx', async () => {
  const p = await ler(Buffer.from('isto não é um zip'));
  assert.equal(p.ok, false);
  assert.match(p.erroFatal, /não é um \.xlsx válido/);
});

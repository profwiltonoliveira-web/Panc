# Relatório de testes

Data: 16/12/2026 · Versão testada: 1.0.0 · Node 22.23 · jsdom 25.0.1 · Playwright 1.63 / Chromium 1243

| Suíte | Casos | Resultado |
|---|---|---|
| Unitários e de integração (`npm test`) | 68 | **68 aprovados, 0 falhas** |
| Ponta a ponta com a extensão real no Chromium (`npm run test:e2e`) | 16 | **16 aprovados, 0 falhas** |
| Ponta a ponta executado a partir do **ZIP extraído** | 16 | **16 aprovados, 0 falhas** |

> **Não houve teste na sessão autenticada do SIGEduc.** Ver [LIMITACOES.md](LIMITACOES.md), item 1. Os testes simulados não substituem essa validação.

## Material de teste

- `tests/fixtures/paginas/sigeduc-real-anonimizado.html`: HTML **real** da tela "Cadastrar Conteúdo Ministrado" (3 unidades, 41 campos), com nome, escola e tokens substituídos.
- `tests/fixtures/planejamento-real-1-unidade.xlsx`: planilha real do professor (12 semanas).
- 8 páginas simuladas com estruturas diferentes (`fieldset-legend`, `divs-classes-fora-de-ordem`, `somente-posicao`, `dois-campos-por-periodo`, `conflitos`, `campos-fora-de-unidade`, `rotulo-texto-solto`, `sem-unidades`).
- Gerador de páginas no formato exato do SIGEduc (IDs, quantidades de semanas, índices e volumes arbitrários).
- Gerador de `.xlsx` (textos compartilhados, texto rico, datas seriais e em texto, sistema 1904, com e sem compressão).

## Cobertura dos cenários pedidos

| Cenário | Onde | Resultado esperado e obtido |
|---|---|---|
| Contêineres diferentes | `fieldset-legend`, `divs-classes-fora-de-ordem`, `rotulo-texto-solto`, página real (tabelas) | unidades e períodos corretos |
| IDs dinâmicos | 10 padrões arbitrários (`:0:a7`, `j_idt999`, …); IDs duplicados | todos associados; chave recai em `name`/posição |
| Quantidades de semanas | 3/6/1 por unidade; 14/12/15 na página real | contagens corretas |
| Campos ocultos | unidades recolhidas (página real; CSS; `display:none`) | reconhecidos como ocultos, pertencimento comprovado |
| Expandidas e recolhidas | estados por unidade; expansão opcional | estado correto; só o alternador seguro é acionado |
| Datas repetidas | dois períodos idênticos | *ambíguo*, nada preenchido |
| Datas divergentes | 6 semanas da planilha real; sobreposição parcial; abrangendo dois períodos | *contido* (confirmação manual) / *divergente* / *ambíguo* |
| Campos ausentes | período da planilha inexistente; campo removido após a prévia | *sem campo*; recusa na revalidação |
| Mais de um campo candidato | dois campos por período | escolhe o de "conteúdo" ou recusa |
| Muitos textareas | 5 unidades × 120 = 600 campos | 600/600 associados em ~2 s (jsdom) |
| Evidências contraditórias | classe de outra unidade; checkbox de outra unidade; rótulo × identificador | associação anulada |
| Apenas posição | `somente-posicao.html` | **nenhum** campo associado |

## Resultado com os dados reais

Planilha real × página real, 1ª Unidade:

| Semana | Planilha | Campo SIGEduc | Situação |
|---|---|---|---|
| 1 | 19/02–20/02 | `conteudoj_id_1` 19/02–20/02 | Pronto (exata) |
| 2 | 26/02–27/02 | `conteudoj_id_2` 24/02–27/02 | Datas divergentes — requer confirmação |
| 3 | 05/03–06/03 | `conteudoj_id_3` 03/03–06/03 | Datas divergentes |
| 4 | 12/03–13/03 | `conteudoj_id_4` 10/03–13/03 | Datas divergentes |
| 5 | 19/03–20/03 | `conteudoj_id_5` 17/03–20/03 | Datas divergentes |
| 6 | 26/03–27/03 | `conteudoj_id_6` 24/03–27/03 | Datas divergentes |
| 7 | 09/04–10/04 | `conteudoj_id_8` 07/04–10/04 | Datas divergentes (pula 31/03, sem registro) |
| 8 | 16/04–17/04 | `conteudoj_id_9` 16/04–17/04 | Pronto |
| 9 | 23/04–24/04 | `conteudoj_id_10` | Pronto |
| 10 | 30/04–30/04 | `conteudoj_id_11` | Pronto |
| 11 | 07/05–08/05 | `conteudoj_id_12` | Pronto |
| 12 | 14/05–15/05 | `conteudoj_id_13` | Pronto |

Períodos sem registro (intocados): 10/02 e 31/03. 2ª e 3ª unidades: intocadas.

## Casos de ponta a ponta (extensão real no Chromium)

1. Service worker e painel carregam (Manifest V3).
2. Planilha real: 12 registros, Língua Portuguesa, I Unidade.
3. Análise da página real: 3 unidades, 41 campos comprovados, componente e turma identificados.
4. A análise não altera a página.
5. Prévia: 6 exatas pré-marcadas, 6 divergentes desmarcadas, 2 períodos sem registro; botão bloqueado sem autorização.
6. Exportação do relatório JSON, sem textos dos conteúdos.
7. Preenchimento autorizado de 6 exatas + 1 divergente confirmada.
8. Na página: exatamente os 7 campos corretos alterados; a página não navegou; **nenhuma requisição POST/PUT**.
9. Após preencher, a análise fica desatualizada e o botão é bloqueado.
10. Reanálise: os 7 campos aparecem como "sem alteração necessária".
11. Página recarregada depois da prévia: análise invalidada.
12. Planilha sem a aba Planejamento: erro claro, seleção bloqueada.
13. Página do SIGEduc que não é de planejamento: nada a preencher.
14. Aba fora do SIGEduc: sem acesso, mensagem orientativa.
15. Tela dentro de um iframe: frame correto localizado e preenchido (2 documentos analisados).
16. Painel estreito (380 px): sem rolagem horizontal.

Capturas: [`imagens/01-previa.png`](imagens/01-previa.png), [`imagens/02-relatorio.png`](imagens/02-relatorio.png), [`imagens/03-sigeduc-preenchido.png`](imagens/03-sigeduc-preenchido.png), [`imagens/04-painel-estreito.png`](imagens/04-painel-estreito.png).

## Garantias verificadas por testes

- Nenhum envio de formulário (vigia de `submit`, `form.submit()` e `requestSubmit()`), nenhum clique em botão ou link; o único clique possível é no alternador `toggleLinha(N)` quando a expansão é solicitada.
- Alternador que também envia o formulário **não** é acionado.
- Checkboxes não são alterados.
- Texto digitado pelo professor depois da prévia é preservado (revalidação).
- Eventos `input`, `change` e `blur` disparados em cada campo preenchido.
- Análise idêntica após remover o indicador de carregamento.
- Arquivo `.xlsx` original inalterado (hash SHA-256 antes e depois).
- Código sem `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` nem URLs externas; painel sem `innerHTML`.

## Problemas encontrados e corrigidos durante os testes

| Problema | Correção |
|---|---|
| A adjacência rótulo→campo subia até contêineres grandes (um campo de modal oculto era tratado como "adjacente") | O bloco do rótulo precisa ser exclusivo: sem outro campo e sem outro rótulo |
| `onclick` composto (alternar + enviar) não era registrado | Registrado no diagnóstico, marcado como não seguro e nunca acionado |
| Ao recarregar a página, a prévia sumia com a mensagem enganosa "unidade não encontrada" | A prévia permanece visível, bloqueada, com aviso de análise desatualizada |
| Tabela forçava rolagem horizontal do painel estreito | Grade CSS com `minmax(0, 1fr)` e `min-width: 0` |

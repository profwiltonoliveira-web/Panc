# Limitações conhecidas

## Validação

1. **Não foi testado na sessão autenticada do SIGEduc.** Os testes usam o HTML real capturado do navegador do professor (anonimizado), servido no mesmo endereço por interceptação local, com a extensão real carregada no Chromium. Isso valida o reconhecimento e o preenchimento sobre a marcação real, mas **não** valida:
   - se o botão **Gravar** do SIGEduc persiste corretamente os textos preenchidos pela extensão (os eventos `input`/`change`/`blur` são disparados, mas o comportamento do servidor JSF não pôde ser observado);
   - scripts do SIGEduc que não vieram no HTML capturado (os arquivos `.js` externos do servidor não foram carregados no teste).

   **Antes do uso rotineiro**, faça um teste controlado: preencha um único período, clique em Gravar, recarregue a tela e confirme que o texto foi salvo.

2. Só foi analisada a tela **Cadastrar Conteúdo Ministrado**. Outras telas de planejamento são reconhecidas se seguirem os mesmos princípios estruturais (cabeçalho de unidade + bloco com datas + campo), mas não foram vistas na prática.

## Funcionamento

3. **As caixas de seleção dos tópicos (`topSelecionada_N`) não são marcadas.** Não se sabe se o SIGEduc exige marcá-las para gravar ou se servem apenas à replicação. Se a gravação não registrar os conteúdos, essa é a primeira hipótese a investigar.
4. **Campos com editor HTML** (TinyMCE/CKEditor) são detectados e **bloqueados** de propósito: escrever no `textarea` oculto seria descartado pelo editor ao salvar. A tela analisada carrega o TinyMCE, mas não o aplica aos campos de conteúdo.
5. Datas avulsas ("Data: 10/02/2026") não são reconhecidas como período; o SIGEduc usa sempre "De … a …", inclusive para um único dia.
6. Rótulos de data partidos em vários elementos **dentro do mesmo contêiner do campo** (sem elemento próprio) não são reconhecidos; o pareamento por identificador cobre o caso do SIGEduc.
7. Páginas em que a única ligação entre cabeçalho e campo é a posição são **recusadas** por desenho (cenário `somente-posicao.html`).
8. Se dois frames da mesma aba tiverem unidades e campos, nada é preenchido (ambiguidade).
9. Períodos da planilha que estão contidos no período do SIGEduc nunca são preenchidos sem marcação manual; períodos que cruzam dois períodos do SIGEduc nunca são preenchidos.
10. A sessão do SIGEduc expira (contador "Tempo de Sessão" no topo; o código da página indica 30 minutos). O que for preenchido e não gravado se perde.
11. Arquivos `.xls` (Excel 97–2003), `.ods` e `.csv` não são aceitos — salve como `.xlsx`. Planilhas protegidas por senha não podem ser lidas.
12. Permissão de acesso limitada a `*.ba.gov.br`. Se o SIGEduc mudar de domínio, é preciso atualizar `host_permissions` no `manifest.json`.
13. A extensão não é publicada na Chrome Web Store; é instalada em modo do desenvolvedor, e o Chrome pode exibir um aviso sobre extensões nesse modo.

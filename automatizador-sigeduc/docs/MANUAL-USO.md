# Manual de utilização

## Resumo do fluxo

1. Entre no SIGEduc e abra a tela **Diário de Classe Digital › Cadastrar Conteúdo Ministrado** da turma.
2. Clique no ícone do Automatizador SIGEduc (o painel lateral abre).
3. **Planilha** — importe o arquivo `.xlsx`.
4. **Seleção** — escolha a disciplina e a unidade.
5. **Análise** — clique em **Analisar página**.
6. **Prévia** — confira cada linha e marque o que deve ser preenchido.
7. **Execução** — marque "Revisei a prévia e autorizo…" e clique em **Preencher campos**.
8. Revise os textos na página e clique **você mesmo(a)** em **Gravar** no SIGEduc.

## 1. A planilha

A planilha precisa ter uma aba chamada **Planejamento** com estes cabeçalhos, em qualquer ordem:

| Disciplina | Unidade | Semana | Data inicial | Data final | Conteúdo da semana |
|---|---|---|---|---|---|
| Língua Portuguesa | I Unidade | Semana 1 | 19/02/2026 | 20/02/2026 | Compreensão e interpretação… |

- **Unidade** aceita "I Unidade", "1ª Unidade", "Unidade 1", "1", "I".
- **Datas** podem ser células de data do Excel ou texto no formato `dd/mm/aaaa`.
- Outras abas são ignoradas. A planilha não é modificada.

Linhas com erro (data inexistente, data final antes da inicial, conteúdo vazio, coluna obrigatória em branco, unidade não reconhecida) são **ignoradas** e listadas com o número da linha, para você corrigir no Excel e importar de novo.

## 2. Seleção

Escolha a disciplina e a unidade. O quadro "Semanas na planilha" mostra quantos registros válidos existem para essa combinação.

## 3. Análise da página

Clique em **Analisar página**. A análise apenas lê a página (não altera nada) e mostra:

- se a tela foi reconhecida e qual é o componente curricular/turma;
- as unidades encontradas, com o número de campos e se estão expandidas ou recolhidas;
- quantos campos têm unidade e período **comprovados**;
- avisos sobre campos que não puderam ser associados com segurança.

Não é preciso expandir a unidade antes: os campos de unidades recolhidas são reconhecidos pela estrutura da página.

**Ver diagnóstico completo** mostra cada unidade e cada campo, com as evidências usadas. **Exportar relatório técnico (.json)** gera um arquivo para suporte técnico. Esse arquivo **não contém** os textos dos conteúdos nem o seu nome.

## 4. Prévia de conferência

Cada linha da planilha aparece com: semana, período da planilha, campo localizado no SIGEduc (com o período dele), conteúdo atual, conteúdo proposto e situação.

| Situação | Significado | Vem marcada? |
|---|---|---|
| **Pronto para preencher** | As duas datas coincidem exatamente e o campo está vazio. | Sim |
| **Substituirá o conteúdo existente** | Datas exatas, mas o campo já tem texto. | **Não** — marque se quiser substituir |
| **Datas divergentes — requer confirmação** | O período da planilha está inteiramente dentro de um único período do SIGEduc, mas as datas não são iguais (ex.: planilha 26/02–27/02, SIGEduc 24/02–27/02). | **Não** — marque somente se for o mesmo período |
| **Sem alteração necessária** | O campo já tem exatamente esse conteúdo. | Não se aplica |
| **Ambíguo / Conflito / Período divergente / Campo não localizado / Campo bloqueado** | Não há como comprovar a correspondência, ou o campo não aceita edição. | Não pode ser marcada |

Abaixo da tabela aparecem os períodos do SIGEduc que **não têm registro** na planilha: eles não serão alterados.

> **Por que aparecem "datas divergentes"?** É comum a planilha registrar apenas os dias em que a turma tem aula (por exemplo, quinta e sexta), enquanto o SIGEduc agrupa a semana de terça a sexta. A extensão não decide sozinha: mostra a diferença e espera a sua confirmação, linha a linha.

## 5. Execução

1. Se a disciplina da planilha não corresponder ao componente curricular da página, aparece uma caixa de confirmação adicional.
2. Mantenha marcada a opção **Expandir a unidade na página após preencher** para facilitar a revisão.
3. Marque **Revisei a prévia e autorizo o preenchimento**.
4. Clique em **Preencher campos**.

Imediatamente antes de escrever, a extensão **analisa a página de novo** e confere, campo a campo, a unidade, o período e se o conteúdo atual ainda é o mesmo da prévia. Se algo mudou, aquele campo não é preenchido e o motivo é informado.

O relatório final mostra quantos campos foram preenchidos, quantos não foram e por quê.

## 6. Salvar no SIGEduc

Revise os textos na página e clique em **Gravar** (ou **Gravar e Replicar**, se desejar replicar para outras turmas). A extensão nunca faz isso por você.

Atenção: a sessão do SIGEduc expira após alguns minutos sem atividade (contador "Tempo de Sessão" no topo). Preencha e grave sem demora; se a sessão expirar, os textos preenchidos e não gravados serão perdidos.

Depois do preenchimento, a análise fica "desatualizada". Para preencher outra unidade, selecione-a e clique em **Analisar página** novamente. Se a página for recarregada, a prévia também é bloqueada até nova análise.

## Perguntas frequentes

**A extensão marca as caixinhas de seleção dos tópicos?** Não. Ela só escreve nos campos de conteúdo.

**Posso usar com outra turma, disciplina ou professor?** Sim. Nada é fixo: a extensão reconhece a estrutura da página aberta e cruza pelas datas.

**Meus dados vão para algum servidor?** Não. A leitura da planilha e a análise acontecem no seu computador; a extensão não tem nenhum código de rede.

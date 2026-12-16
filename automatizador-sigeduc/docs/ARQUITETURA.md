# Auditoria de requisitos e arquitetura

## 1. Auditoria dos requisitos

Material analisado: o HTML real da tela **Cadastrar Conteúdo Ministrado** (capturado do navegador do professor) e a planilha `planejamento_1_unidade_sem_arcadismo_conteudo_ampliado.xlsx`. Não há código da extensão anterior neste repositório; nada foi herdado dela.

### O que a página real mostrou

| Elemento | Marcação observada | Uso no projeto |
|---|---|---|
| Cabeçalho de unidade | `<td onclick="toggleLinha(1);"><p><img id="seta_1" title="Exibir topicos da 1ª unidade"><strong>1ª Unidade</strong></p></td>` | Texto exato do rótulo → número da unidade; `toggleLinha(N)` → índice de controle; título do ícone → corroboração |
| Corpo da unidade | `<tr class="linha_1" style="display: table-row\|none">` | Evidência de contêiner (`linha_N`) e estado expandido/recolhido |
| Período | `<td>…<input class="topSelecionada_1"> De: <span id="formLista:dataX">10/02/2026</span> a <span id="formLista:dataFimX">…</span></td>` | Rótulo de período + evidência do bloco (`topSelecionada_N`) |
| Campo | `<textarea id="formLista:conteudoX" name="formLista:conteudoX">` | Campo alvo; pareamento `conteudoX` ↔ `dataX`/`dataFimX` |
| IDs | `conteudo`, `conteudoj_id_1` … `conteudoj_id_40` (gerados pelo JSF) | Nunca usados como ordem nem como número de semana |
| Botões | `Gravar`, `Gravar e Replicar`, `Gerar Relatório`, `Cancelar` (submit) | **Nunca acionados** |
| Links "Selecionar Todo(a)" | `onclick` que **submete o formulário** (`jsfcljs(...)`) | **Nunca acionados** — por isso a expansão só usa alternadores comprovadamente simples |
| Modal "Tópicos em Horários Antigos" | `div` oculta com tabela | Ignorada (não tem estrutura de período adjacente) |
| Indicador de carregamento | `img#img_carregando` | Não usado (requisito); há teste que o remove |

Resultado na página real: 3 unidades (14, 12 e 15 períodos), 41 campos; a 1ª expandida, a 2ª e a 3ª recolhidas.

### O que a planilha mostrou

12 registros da I Unidade. **Só 6 têm as duas datas idênticas às do SIGEduc.** Nos outros 6 a planilha omite a terça-feira (o horário da turma `3I8 5I1245 6I4578` = terça, quinta e sexta): por exemplo, planilha 26/02–27/02 × SIGEduc 24/02–27/02. Além disso, o SIGEduc tem dois períodos sem registro na planilha (10/02 e 31/03).

Consequência de projeto: uma associação "por ordem" erraria a partir da 2ª semana (a Semana 7 da planilha corresponde ao 9º campo, não ao 7º). A extensão associa **somente pelas datas** e trata a divergência como situação explícita, que exige confirmação linha a linha.

## 2. Arquitetura

```
 ┌──────────────── painel lateral (página da extensão) ────────────────┐
 │ sidepanel.js  ─ interface, estado, autorização                      │
 │   ├─ xlsx.js + planilha.js   leitura e validação local              │
 │   ├─ associacao.js           cruzamento pelas duas datas            │
 │   └─ diagnostico.js          consolidação de frames, resumo, JSON   │
 └───────────────┬─────────────────────────────────────────────────────┘
                 │ chrome.scripting.executeScript (allFrames, mundo isolado)
                 ▼
 ┌──────────── cada documento/frame da aba do SIGEduc ─────────────────┐
 │ nucleo.js · reconhecimento.js · preenchimento.js · agente.js         │
 │   agente.analisar()  → dados serializáveis (somente leitura)         │
 │   agente.preencher(plano) → reanalisa, revalida, escreve             │
 └──────────────────────────────────────────────────────────────────────┘
```

- **Manifest V3**, permissões `sidePanel` e `scripting`, hosts `*.ba.gov.br`. Sem `content_scripts` automáticos: nada roda na página até o professor clicar.
- **Painel lateral** em vez de popup: o popup fecha ao clicar na página, o que perderia a prévia durante a conferência.
- **Mundo isolado**: o JavaScript da página não enxerga nem altera o analisador.
- Os módulos são scripts clássicos que preenchem `globalThis.SIGEducAuto`; o mesmo arquivo roda no painel, nos frames e nos testes (jsdom).
- **Nenhuma dependência de execução**. O XLSX é lido com `DecompressionStream` e `DOMParser` nativos.

## 3. Reconhecimento do DOM (prioridade absoluta)

### Cabeçalhos de unidade
Elemento *mínimo* cujo texto inteiro é apenas o nome de uma unidade ("1ª Unidade", "UNIDADE II", "Primeira unidade"…). Links como "Selecionar Todo(a) 1ª Unidade" não casam. Do cabeçalho extraem-se o controle de expansão (`fn(N)` num ancestral próximo) e o ícone.

### Rótulos de período
Elemento mínimo sem `textarea` cujo texto contém exatamente um intervalo `dd/mm/aaaa a dd/mm/aaaa` (também "até", "-", "–"), ou texto solto dentro do contêiner do campo. Datas inexistentes ou invertidas invalidam o rótulo.

### Unidade de um campo
A posição no documento (último cabeçalho antes do campo) é **necessária, mas nunca suficiente**. É preciso pelo menos uma corroboração estrutural independente:

1. ancestral do campo com classe/id indexado (`linha_N`, `unidade_N`, `unidN`…) ligado ao índice de controle da unidade;
2. elemento indexado no bloco do período (`topSelecionada_N`);
3. contêiner exclusivo: o menor ancestral do campo que contém um cabeçalho contém apenas cabeçalho(s) daquela unidade (caso `fieldset/legend`).

Qualquer evidência que aponte outra unidade **anula** a associação.

### Período de um campo
- **Rótulo adjacente**: o rótulo do segmento (entre ele e o campo não há outro campo/rótulo/cabeçalho) cujo bloco exclusivo é o próprio bloco do campo ou um irmão próximo.
- **Pareamento por identificador**: `…conteudoX` ↔ `…dataX` / `…dataFimX`.
- Se as duas fontes existirem, devem concordar. Se um rótulo tiver dois campos candidatos, só é aceito o que tiver "conteúdo" no nome; senão, ambos ficam ambíguos.

### Estado e editabilidade
Visibilidade pela cadeia de estilos (`display`, `visibility`, `hidden`), editável (`disabled`, `readonly`, `fieldset[disabled]`), detecção de editor HTML acoplado (TinyMCE/CKEditor).

## 4. Associação (`associacao.js`)

| Caso | Resultado |
|---|---|
| 1 campo com as duas datas iguais | exata → *pronto* (marcada) ou *substituir* (desmarcada) |
| período da planilha dentro de 1 único campo e sem tocar nenhum outro | *contido* (desmarcada, requer confirmação) |
| 2+ campos com as mesmas datas | *ambíguo* |
| 2+ registros para o mesmo campo | *conflito* em todos |
| sobreposição parcial ou que abrange 2+ campos | *divergente* / *ambíguo* |
| nenhum campo na unidade | *sem campo* (indica se o período existe em outra unidade) |
| campo desabilitado / somente leitura / editor HTML | *bloqueado* |
| conteúdo idêntico | *sem alteração necessária* |

## 5. Preenchimento (`preenchimento.js`)

1. A página é reanalisada do zero.
2. Para cada item: o campo ainda existe, está associado, na mesma unidade, com o mesmo período, editável, sem editor HTML e com **o mesmo conteúdo da prévia**; o mesmo campo não pode aparecer duas vezes.
3. Escrita pelo *setter* nativo de `value`, seguida de `input`, `change`, `keyup` e `blur` (eventos esperados por JSF/RichFaces).
4. Releitura do valor para confirmar.
5. Opcionalmente expande a unidade, mas só se o controle for um `onclick` exclusivamente do tipo `toggleXxx(N)`, sem links, botões ou campos dentro dele.

Não há envio de formulário, clique em botão, alteração de checkbox ou chamada de rede — verificado por testes estáticos e dinâmicos.

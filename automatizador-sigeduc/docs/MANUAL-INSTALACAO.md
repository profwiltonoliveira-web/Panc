# Manual de instalação

Requisito: Google Chrome (ou Microsoft Edge/Brave, baseados em Chromium) versão 116 ou mais recente, no computador (não funciona no celular).

## 1. Baixar e extrair

1. Baixe o arquivo `automatizador-sigeduc-v1.0.0.zip` (pasta `dist/` deste projeto).
2. Clique com o botão direito no arquivo → **Extrair tudo…** e escolha uma pasta permanente, por exemplo `Documentos\Extensoes`.
3. Ao final você terá a pasta `automatizador-sigeduc`, que contém o arquivo `manifest.json`.

> Não apague nem mova essa pasta depois de instalar: o Chrome carrega a extensão a partir dela.

## 2. Carregar no Chrome

1. Na barra de endereços, digite `chrome://extensions` e tecle Enter.
2. Ative o **Modo do desenvolvedor** (canto superior direito).
3. Clique em **Carregar sem compactação**.
4. Selecione a pasta `automatizador-sigeduc` (a que contém `manifest.json`) e confirme.
5. O cartão "Automatizador SIGEduc 1.0.0" aparece na lista.

## 3. Fixar o ícone

1. Clique no ícone de quebra-cabeça (Extensões) ao lado da barra de endereços.
2. Clique no alfinete ao lado de **Automatizador SIGEduc**.

## 4. Abrir

Com o SIGEduc aberto, clique no ícone da extensão: o **painel lateral** abre à direita. A largura do painel pode ser ajustada arrastando a borda esquerda dele.

## Permissões solicitadas

| Permissão | Para quê |
|---|---|
| Ler e alterar dados em sites `*.ba.gov.br` | Analisar a tela do SIGEduc e, após a sua autorização, escrever nos campos de conteúdo. Nenhum outro site é acessado. |
| `scripting` | Executar o analisador na aba aberta somente quando você clica em "Analisar página" ou "Preencher campos". |
| `sidePanel` | Exibir a interface no painel lateral. |

A extensão não faz nenhuma comunicação de rede: a planilha é lida no próprio computador.

## Atualizar para uma nova versão

Extraia o novo ZIP por cima da mesma pasta e, em `chrome://extensions`, clique no ícone de recarregar do cartão da extensão.

## Remover

Em `chrome://extensions`, clique em **Remover** no cartão da extensão e, se quiser, apague a pasta.

## Problemas comuns

| Sintoma | Solução |
|---|---|
| "Não foi possível carregar o manifesto" | Você selecionou a pasta errada. Selecione a pasta que contém `manifest.json`. |
| O painel não abre ao clicar no ícone | Atualize o Chrome (versão 116 ou superior) e recarregue a extensão. |
| "A extensão não tem acesso a esta aba" | A aba ativa não é do SIGEduc (endereço terminado em `ba.gov.br`). |

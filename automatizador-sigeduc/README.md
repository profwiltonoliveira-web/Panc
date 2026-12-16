# Automatizador SIGEduc

Extensão para Google Chrome (Manifest V3) que lê uma planilha `.xlsx` com o planejamento semanal e preenche os campos de conteúdo do SIGEduc (Secretaria da Educação da Bahia), **somente depois de uma prévia e de autorização expressa do professor**.

> **A extensão nunca salva.** Ela não clica em "Gravar", "Gravar e Replicar" nem em qualquer outro botão. O professor revisa os textos na própria página e salva manualmente.

## Entregáveis

| Item | Local |
|---|---|
| Extensão pronta para instalar (ZIP) | [`dist/automatizador-sigeduc-v1.0.0.zip`](dist/automatizador-sigeduc-v1.0.0.zip) |
| Código-fonte da extensão | [`extension/`](extension/) |
| Manual de instalação | [`docs/MANUAL-INSTALACAO.md`](docs/MANUAL-INSTALACAO.md) |
| Manual de utilização | [`docs/MANUAL-USO.md`](docs/MANUAL-USO.md) |
| Auditoria de requisitos e arquitetura | [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md) |
| Relatório de testes | [`docs/RELATORIO-TESTES.md`](docs/RELATORIO-TESTES.md) |
| Limitações conhecidas | [`docs/LIMITACOES.md`](docs/LIMITACOES.md) |

## Estrutura

```
automatizador-sigeduc/
├── extension/                 ← a extensão (é isto que vai no ZIP)
│   ├── manifest.json
│   ├── background.js          abre o painel lateral
│   ├── lib/
│   │   ├── nucleo.js          texto, datas, unidades, disciplinas
│   │   ├── xlsx.js            leitor XLSX local (ZIP + XML), sem bibliotecas
│   │   ├── planilha.js        aba "Planejamento", cabeçalhos, validação
│   │   ├── reconhecimento.js  descoberta de unidades, períodos e campos no DOM
│   │   ├── associacao.js      cruzamento planilha × página pelas duas datas
│   │   ├── preenchimento.js   revalidação e escrita segura
│   │   ├── agente.js          ponto de entrada injetado nos frames
│   │   └── diagnostico.js     consolidação de frames, resumo e relatório JSON
│   ├── sidepanel/             interface (HTML, CSS, JS)
│   └── icons/
├── tests/
│   ├── unit/                  68 testes (node:test + jsdom)
│   ├── e2e/                   16 casos com a extensão real no Chromium
│   ├── fixtures/              página real anonimizada, páginas simuladas, planilha real
│   └── helpers/               gerador de .xlsx, gerador de páginas no formato do SIGEduc
├── scripts/                   empacotamento do ZIP e geração dos ícones
└── docs/
```

## Desenvolvimento

```bash
npm install
```

```bash
npm test
```

```bash
npm run test:e2e
```

```bash
npm run build
```

O teste de ponta a ponta usa o pacote `playwright` e o Chromium já instalados no ambiente; ele serve a página real anonimizada no endereço do SIGEduc por interceptação local, sem acessar o servidor real.

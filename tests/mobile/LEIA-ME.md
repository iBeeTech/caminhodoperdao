# Testes no celular (Playwright)

Abrem o site num iPhone 14, num iPhone SE e num Pixel 7 simulados: tamanho de
tela, toque e o motor do navegador de cada um (Safari = WebKit, Chrome =
Chromium). Rodam no seu notebook (WSL) contra o site de produção,
https://caminhodoperdao.com.br.

## Uma vez só: instalar

```bash
npm install
npm run test:celular:instalar
```

O segundo comando baixa o Chrome e o WebKit do Playwright e as bibliotecas
do Linux que eles usam (pede a senha do `sudo` no WSL).

## Rodar

```bash
npm run test:celular
```

Ao terminar, o relatório com foto, vídeo e passo a passo de cada falha:

```bash
npx playwright show-report tests/mobile/relatorio
```

Só um aparelho: `npm run test:celular -- --project="iPhone 14"`.
Vendo a tela: `npm run test:celular -- --headed`.

## O que roda e o que muda no site

| Arquivo | O que confere | Mexe em dado? |
| --- | --- | --- |
| `publico.spec.ts` | Home, aviso "Antes de começar", cartaz, login, loja, mapa, fotos, /meu-qr, termo; nenhuma página com rolagem para o lado | Não |
| `app.spec.ts` | Manifesto e ícones, ícone do iPhone, service worker, o Chrome dizendo que dá para instalar, página "sem conexão" | Não |
| `modo-app.spec.ts` | App instalado: sem conta abre no login; com `PW_EMAIL` e `PW_SENHA`, abre em Meu Caminho com as abas, aba Informações, seta de voltar, abas somem com o teclado e no admin; no navegador comum nada muda. Pulado se o site no ar ainda não tiver o modo app | Não (só entra) |
| `conta.spec.ts` | Só com `PW_EMAIL` e `PW_SENHA`: entra na sua conta, abre o Meu Caminho e o /meu-qr | Não (só entra) |
| `conta.spec.ts` + `PW_CRIAR_INSCRICAO=sim` | Faz a inscrição até a tela do PIX de R$ 1,00 e para | **Sim**: cria uma inscrição pendente |

Com a sua conta (só lê). O `read -s` pede a senha sem mostrar e sem gravar
no histórico do terminal:

```bash
export PW_EMAIL='seu@email'
read -s -p 'Senha: ' PW_SENHA && export PW_SENHA
npm run test:celular
```

Até a tela do PIX (cria inscrição pendente, nunca paga), com as mesmas
variáveis:

```bash
PW_CRIAR_INSCRICAO=sim npm run test:celular -- --project="Pixel 7"
```

Ao terminar: `unset PW_SENHA`.

Esse último só envia a inscrição se a tela mostrar o aviso do PIX de teste
(chave "PIX de teste" ligada no seu e-mail em /admin/sistema). Sem a chave,
ele para antes, para nunca criar uma inscrição de valor cheio. O PIX fica
aberto: pague no banco para testar o resto, ou deixe vencer.

Outro endereço: `PW_BASE_URL=https://... npm run test:celular`. Os previews
do Cloudflare ficam atrás do login do Cloudflare Access, então lá estes testes
não passam da tela de login do Access.

## O que só o celular de verdade faz

- Instalar o app na tela (Chrome: "Instalar app"; iPhone: Compartilhar →
  "Adicionar à Tela de Início").
- Pagar o PIX no app do banco.
- Ler o QR com a câmera no /admin/credenciamento/qr.

Esses estão no roteiro de testes.

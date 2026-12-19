# App Android do Caminho do Perdão (TWA)

Este diretório é o app Android que abre o site `https://caminhodoperdao.com.br`
em tela cheia, sem barra de endereço. É um **Trusted Web Activity (TWA)**: o app
usa o Chrome do celular para mostrar o site, com o ícone, o nome e a cor do
Caminho do Perdão.

O projeto foi gerado com a mesma base do [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap)
(o gerador oficial do Google para TWA), a partir do `public/manifest.json`. Por isso
os comandos `bubblewrap build` e `bubblewrap update` funcionam aqui dentro.

## Por que TWA e não Capacitor

- O site já faz tudo no servidor (Cloudflare Pages + `/api`): login por cookie,
  inscrição, PIX da Woovi, fotos. No TWA isso roda igual ao navegador, sem CORS,
  sem duplicar código e sem mexer no backend.
- **Deploy do site = app atualizado.** Só é preciso gerar um `.aab` novo quando
  muda nome, ícone, cor ou endereço inicial. Com Capacitor, cada mudança no front
  viraria uma versão nova na Play.
- O TWA é o caminho que o próprio Google recomenda para PWA na Play. O risco de
  "app de baixa funcionalidade" é bem menor que num WebView puro, porque o app tem
  login, inscrição, pagamento e página offline.
- Capacitor só compensa se um dia precisar de algo nativo que o navegador não dá
  (por exemplo, ler QR code offline no credenciamento sem sinal). Dá para migrar
  depois sem perder o nome do pacote.

## O que já está pronto

| Arquivo | Para quê |
|---|---|
| `../public/manifest.json` | Manifest da PWA (nome, cores, ícones, atalhos) |
| `../public/icons/` | Ícones gerados do emblema da logo (normal, maskable, monocromático) |
| `../public/sw.js` | Service worker: página offline, cache de JS/CSS/imagens. Nunca guarda `/api`. O leitor de QR do credenciamento reabre sem sinal se já foi aberto online |
| `../public/offline.html` | Tela "Você está sem conexão" |
| `../public/_headers` | `sw.js` e `manifest.json` sem cache no CDN |
| `twa-manifest.json` | Configuração do app (pacote, nome, cores, chave de assinatura) |
| `app/` | Projeto Android (Gradle) pronto para gerar o `.aab` |
| `assetlinks.template.json` | Modelo do arquivo que prova que o app e o site são do mesmo dono |
| `store/` | Ícone 512×512 e imagem de destaque 1024×500 para a ficha da loja |

Dados do app:

- **Pacote:** `br.com.caminhodoperdao.app` — ⚠️ **não muda depois da primeira
  publicação.** Se quiser outro, troque `packageId` no `twa-manifest.json` e rode
  `bubblewrap update` **antes** de subir o primeiro `.aab`.
- **Nome na loja:** Caminho do Perdão · **Nome no ícone:** Caminho
- **Abre em:** `/?utm_source=android_app` (no Amplitude, quem instalou pelo Chrome aparece como `utm_source=pwa`)
- **Versão:** 1.0.0 (versionCode 1)

## APK para instalar direto, sem a Play

Para mandar o app ao pessoal (WhatsApp, e-mail) antes de ele estar na Play.

### Gerar

1. GitHub › **Actions** › **APK do app Android** › **Run workflow** (branch `main`).
2. No fim da execução, baixe o artefato `caminho-do-perdao` (é um .zip com o
   `.apk` e o `assetlinks.json`). O artefato fica 30 dias no GitHub.

O workflow também roda sozinho em todo PR ou push na `main` que mexa em `android/`.

### Chave (uma vez)

O APK precisa ser sempre assinado com a **mesma** chave. Se a chave mudar, o
celular de quem já instalou recusa a versão nova (tem que desinstalar antes).
A chave fica só nos segredos do repositório, nunca no código:

```bash
cd android
keytool -genkeypair -v -keystore upload-keystore.jks -alias upload \
  -keyalg RSA -keysize 2048 -validity 10000 -storetype PKCS12
base64 -w0 upload-keystore.jks | gh secret set ANDROID_KEYSTORE_BASE64 -R iBeeTech/caminhodoperdao
gh secret set ANDROID_KEYSTORE_PASSWORD -R iBeeTech/caminhodoperdao   # cola a senha do .jks
gh secret set ANDROID_KEY_ALIAS -R iBeeTech/caminhodoperdao -b upload
```

Guarde o `upload-keystore.jks` e a senha fora do computador. É a mesma chave de
upload do passo 2 abaixo, então serve também para a Play.

Sem esses segredos o workflow ainda gera um APK, mas com uma chave descartável:
serve só para ver se instala.

### Tirar a barra do navegador

Copie o `assetlinks.json` do artefato para `../public/.well-known/assetlinks.json`
e faça o deploy. Quando o app for para a Play, acrescente nesse mesmo arquivo o
SHA-256 da chave da Play (passo 6), sem apagar o que já está lá.

### Quando gerar um APK novo

Quase nunca. O app mostra o site, então **todo deploy do site já chega em quem
instalou**. Só precisa de APK novo se mudar nome, ícone, cor ou endereço: aumente
`versionCode`/`versionName` em `app/build.gradle` e no `twa-manifest.json` e
rode o workflow de novo.

### Limites

- **iPhone não instala APK.** No iPhone, o caminho é abrir o site no Safari ›
  Compartilhar › Adicionar à Tela de Início (a página `/instalar` explica).
- O app usa o navegador do celular por baixo (Chrome, de preferência). Em celular
  sem Chrome atualizado, abre como uma aba do navegador.
- Quem instalar pelo APK e depois quiser a versão da Play precisa desinstalar
  antes, porque a Play assina com outra chave.

## Passo a passo

### 0. Antes de tudo: subir o site com a PWA

O app depende do site no ar com o `manifest.json`, os ícones e, mais tarde, o
`assetlinks.json`. Depois do merge e do deploy, confira no celular (Chrome) que o
site oferece "Instalar app" e que, sem internet, aparece a tela "Você está sem conexão".

### 1. Ferramentas (uma vez)

Escolha um dos dois:

- **Bubblewrap (mais simples):** `npm i -g @bubblewrap/cli`. Na primeira execução
  ele pergunta se pode baixar o JDK 17 e o Android SDK; aceite.
- **Android Studio:** abra a pasta `android/` como projeto. Ele já traz JDK e SDK.

### 2. Criar a chave de upload (uma vez, e guardar para sempre)

```bash
cd android
keytool -genkeypair -v -keystore upload-keystore.jks -alias upload \
  -keyalg RSA -keysize 2048 -validity 10000
```

- O `.gitignore` desta pasta bloqueia `*.jks`. **O repositório é público: nunca
  faça commit dessa chave nem das senhas.**
- Guarde uma cópia do `upload-keystore.jks` e das duas senhas fora do computador
  (gerenciador de senhas). Sem ela você não consegue atualizar o app; se perder,
  dá para pedir troca da chave de upload ao suporte da Play, mas demora.
- A Play guarda a chave "de verdade" (Assinatura de apps pelo Google Play). Essa
  aqui só serve para provar que é você quem está subindo.

### 3. Gerar o `.aab`

```bash
cd android
bubblewrap build
```

Ele pede as senhas da chave e gera `app-release-bundle.aab` (para a Play) e
`app-release-signed.apk` (para instalar direto no seu celular e testar).

No Android Studio: **Build › Generate Signed App Bundle** com a mesma chave.

A cada versão nova: aumente `appVersionCode` (e `appVersionName`) no
`twa-manifest.json`, rode `bubblewrap update` e depois `bubblewrap build`.

Depois de um `bubblewrap update`, confira o `build.gradle` da raiz: o gerador
volta a escrever `jcenter()`, que está descontinuado. Troque de novo por
`mavenCentral()`.

### 4. Conta de desenvolvedor na Google Play

- [play.google.com/console](https://play.google.com/console), taxa única de US$ 25
  e verificação de identidade.
- **Conta pessoal:** contas novas precisam de um **teste fechado com pelo menos 12
  testadores, ativos por 14 dias seguidos**, antes de liberar a produção.
- **Conta de organização** (por exemplo, da paróquia ou da associação que organiza
  o Caminho): não tem essa exigência, mas pede CNPJ e número D-U-N-S. Também deixa
  o app no nome da organização, e não no seu.

### 5. Criar o app e subir o primeiro `.aab`

1. **Criar app** › nome "Caminho do Perdão", idioma português (Brasil), App, Gratuito.
2. **Testar e lançar › Teste fechado** › criar faixa › enviar o `.aab`.
3. Deixe a **Assinatura de apps pelo Google Play** ativada (é o padrão).

### 6. Ligar o app ao site (`assetlinks.json`)

Sem isso o app abre com a barra de endereço do Chrome em cima.

1. Na Play Console: **Integridade do app › Assinatura de apps** › copie o
   **SHA-256** da *chave de assinatura do app* (a da Play).
2. Pegue também o SHA-256 da sua chave de upload:
   `keytool -list -v -keystore upload-keystore.jks -alias upload`
3. Copie `assetlinks.template.json` para `../public/.well-known/assetlinks.json` e
   troque os dois textos `COLE_AQUI_...` pelos SHA-256 (formato `AB:CD:...`).
   Atalho: `bubblewrap fingerprint add <sha256>` para cada um e depois
   `bubblewrap fingerprint generateAssetLinks`.
4. Faça o deploy e abra `https://caminhodoperdao.com.br/.well-known/assetlinks.json`
   no navegador: tem que aparecer o JSON, não a página do site.
5. Instale o app de teste: se a barra de endereço sumiu, está certo.

### 7. Teste fechado (conta pessoal)

- Crie uma lista de e-mails (Google Groups ajuda) com **12 pessoas ou mais**.
  Peregrinos e a equipe da organização são ótimos testadores.
- Mande o link de participação; cada um precisa aceitar e instalar.
- Depois de 14 dias seguidos com 12+ testadores, aparece **Solicitar acesso à
  produção** (um questionário sobre o teste). A análise costuma levar alguns dias.

### 8. Ficha da loja

- **Nome** (até 30): Caminho do Perdão
- **Descrição curta** (até 80, rascunho): "Inscrição, área do peregrino e fotos das caminhadas do Caminho do Perdão."
- **Descrição completa** (até 4000): escreva com a organização. Vale dizer quais
  são as caminhadas do ano, o que o peregrino faz no app (inscrição, PIX, Meu
  Caminho, fotos) e o contato.
- **Ícone 512×512:** `store/icone-512.png`
- **Imagem de destaque 1024×500:** `store/feature-graphic-1024x500.png`
- **Capturas de tela:** pelo menos 2 do celular (tire do app de teste: home,
  inscrição, Meu Caminho, fotos).
- **Categoria:** Estilo de vida (ou Viagens e local) · **E-mail de contato** · **Site**.

### 9. Política de privacidade (obrigatória)

A Play exige uma URL pública com a política, e o site **ainda não tem essa
página**. Ela precisa cobrir o que o site coleta hoje, por exemplo:

- dados da inscrição: nome, e-mail, telefone, CPF (guardado criptografado),
  data de nascimento, endereço, contato de emergência;
- **dados de saúde:** alergias, medicamentos e restrição alimentar;
- pagamento por PIX via Woovi (o site não guarda cartão);
- fotos do evento e a **busca por rosto** na galeria (dado biométrico);
- gravação de áudio nos testemunhos;
- estatísticas de uso no Amplitude, só com consentimento;
- como pedir para ver, corrigir ou apagar os dados (LGPD) e quem é o responsável.

O texto é da organização (vale passar por alguém que entenda de LGPD). Sugestão:
uma rota `/privacidade` no site, linkada no rodapé.

### 10. Outros formulários da Play Console

- **Segurança dos dados:** marque os mesmos dados da política acima (coletados,
  não vendidos, criptografados em trânsito, com opção de exclusão).
- **Acesso ao app:** partes exigem login. Informe um login de teste para o revisor
  do Google, senão o app pode ser recusado.
- **Classificação de conteúdo**, **público-alvo** (o app não é voltado para
  crianças) e **anúncios:** não tem.
- **Pagamentos:** inscrição em evento presencial pode usar PIX direto; não
  precisa do faturamento da Play (que é só para conteúdo digital).

## Prazo em relação à Quaresma

Com conta pessoal, o teste fechado leva no mínimo 14 dias mais a análise. Se
começar agora, o app chega à produção por volta de meados de janeiro, depois da
abertura das inscrições (05/01). Isso não atrapalha: o site continua sendo o
caminho principal, e quem quiser pode "Instalar app" direto pelo Chrome desde o
deploy da PWA.

## O que eu não pude testar aqui

O `.aab` não foi gerado nesta máquina (sem Android SDK). O projeto é o mesmo que o
Bubblewrap 1.28 gera; se o primeiro `bubblewrap build` reclamar de algo, me mande
o erro.

# Daylight 0.16.3 — widgets, calendário e layouts editáveis

Painel Tauri 2 + Rust + React para Windows e monitor touch **1024 × 600**. Hoje/Amanhã ficam à esquerda e Spotify/Discord à direita. O visual mantém vidro escuro, capa desfocada, textos maiores, tela cheia e controles nativos da janela.

**Antivírus — 0.11.0 com alerta pendente:** o usuário informou `Behavior:Win32/DefenseEvasion.A!ml` nesta versão. A ocorrência anterior de Bearfoos também não foi esclarecida. Não usar ou liberar uma cópia bloqueada para testar. Não há confirmação de falso positivo; os registros do processo/ação ainda são necessários. Veja [o registro da investigação](docs/defender-bearfoos-investigation.md).

## Novas funcionalidades no código

Na 0.16.3, café e Game mode explicam a ativação/desativação em um toast glass, centralizado horizontalmente a 80% da altura da janela. A mensagem desaparece após dois segundos e pode ser dispensada pelo botão X. Os botões mantêm destaque e estado acessível sem tooltip.

Na 0.16.1, **Wider focus + tall + 2 right** aumenta o primeiro widget à esquerda e reduz a coluna direita, com proporções 1,65 : 1 : 1. As duas variantes anteriores continuam disponíveis, incluindo aquela com o painel central maior.

Na 0.16.0, **Focus + wider tall + 2 right** amplia o painel vertical central e reduz a coluna direita, mantendo o layout anterior. O café ao lado de Game mode ativa **Keep awake**, impedindo o desligamento automático da tela e a suspensão por inatividade enquanto o app estiver aberto. Um toast explica o modo ativo; desligar o café restaura o comportamento normal de energia.

Na 0.15.0, tocar na grade abre uma atividade com data/horário preenchidos. O formulário tem corpo rolável, ações fixas e recorrência em botões dentro da tela. Criação e importação oferecem Work/Personal; o mês mostra apenas as datas do mês com azul, laranja e degradê misto. Ícones de calendário/Discord têm tamanho preservado. Foram adicionados Focus + 2 middle + tall e Focus + tall + 2 right.

Na 0.14.0, fechar a janela principal encerra o Daylight e suas webviews. Os títulos abrem os widgets sem seta extra. Calendar tem navegação junto ao título, importação com Add/Replace/Compare, recorrência diária/semanal/mensal e edição/exclusão de séries na cópia local. Alterações não são enviadas ao Google/Outlook. Compare considera título, horários, fuso e regra de recorrência; não remove duplicatas já existentes.

- Vinte e quatro layouts com 1, 2, 3, 4, 5 ou 6 espaços, incluindo o layout Classic anterior. **Edit layout** permite escolher, trocar e ocultar widgets, mantendo a distribuição salva por layout.
- Tags como `[PAGS]` viram ícones por aliases de um JSON, com imagens HTTPS ou locais. O editor/importação/exportação fica em **Settings → Task tag icons · JSON**.
- Widget Calendar com lista diária compacta, três dias em colunas nos espaços grandes, visões Day/Week/Month ao expandir e horários livres na grade. Também inclui atividades locais e importação `.ics` / `.zip` do Google Calendar. Os arquivos são cópias locais; a sincronização de contas ainda não foi conectada.
- Widgets em pastas `src/widgets/<id>/`, descobertos automaticamente no build, com contrato tipado e armazenamento por widget para contribuições pelo GitHub.

Uso, formato JSON, limites da agenda e exemplo de novo widget: [guia de widgets](docs/widgets.md). A versão 0.16.3 inclui essas funcionalidades. A compilação não resolve a investigação de antivírus anterior; a validação visual e de contas reais no Windows continua pendente.

## Alterações da 0.11.0

- O atalho de configurações Discord clica uma vez por etapa e aguarda o carregamento, corrigindo a repetição de abertura durante as consultas de atualização.
- Bolinha vermelha no ícone do widget ao detectar DMs não lidas nos indicadores públicos do Discord Web. Requer login no Discord dentro do Daylight; não monitora uma sessão separada do aplicativo instalado. O indicador depende da interface renderizada, sem ler o corpo das mensagens ou APIs privadas.
- Links externos HTTP/HTTPS no Discord abrem o navegador padrão. A navegação do Discord e os fluxos de login continuam dentro do painel; protocolos locais e URLs com credenciais não são abertos.
- Spotify, volume vertical, progresso, ícone Daylight e bandeja Windows mantidos. Ganho e Bluetooth continuam removidos.

Detalhes e limites: [notas da versão 0.11.0](docs/release-0.11.0.md).

## Spotify

O widget funciona com o **Spotify instalado no Windows**, usando os controles públicos de mídia do sistema (SMTC). Não é necessário abrir ou autenticar o player web para obter esses dados. A fonte é identificada como **Spotify on Windows**. Apenas sessões cujo identificador contém Spotify são selecionadas, para não controlar outros aplicativos.

Os botões do widget enviam play/pause, anterior e próxima à mesma fonte que fornece a faixa. A capa também alimenta o fundo, com blur de 24 px. O efeito pode ser desligado em Configurações.

Quando o Spotify Web do painel publica dados, o adaptador pode usá-los e acionar os controles do próprio player. O Spotify expandido mantém sua interface oficial, com o tamanho/zoom ajustados à área útil; não há controles de reprodução duplicados na barra superior do Daylight.

A reprodução de áudio do site continua dependendo da compatibilidade de conteúdo protegido do WebView2. Não são extraídos tokens nem usados Client IDs, APIs privadas ou componentes DRM adicionais. Em Settings → About Spotify, o diagnóstico indica se a leitura SMTC encontrou uma faixa.

O usuário confirmou o Spotify funcionando na 0.7.0 e a barra de progresso na 0.8.0. O ajuste do microfone nesta versão ainda precisa de validação na sessão real do Discord. O teste DOM usa o contrato da 0.3 sem campos de progresso e verifica capa/controles sem abrir a webview; ele não comprova que o Windows forneceu dados reais.

## Discord e tarefas

O Discord abre em uma webview filha com perfil de navegação persistente. O widget lê o canal conectado e os participantes renderizados, com avatar, indicação de fala, microfone silenciado e áudio desativado. Os botões ao lado do nome controlam o microfone e áudio da sua própria sessão web.

A leitura depende da interface pública renderizada do site e pode exigir atualização quando o Discord mudar. Participantes virtualizados ou ícones sem informações semânticas podem não ser identificados. O painel não acompanha uma sessão separada do Discord instalado e não lê credenciais nem stores internos.

Tarefas continuam no mesmo SQLite: `%APPDATA%\com.daylight.minimonitor\daylight.sqlite3`. Hoje, Amanhã, edição e foco automático do título foram preservados. Na prévia de navegador, as tarefas usam localStorage.

## Janela e modo jogo

O app inicia maximizado no monitor 1024 × 600 quando identificado; a preferência de tela cheia é preservada. Data/hora ficam na distribuição anterior da barra, e o botão Modo jogo mostra somente a manete.

O modo jogo é experimental: ele usa uma janela sem ativação e trata a ativação por mouse/toque. Deve ser desativado para editar tarefas ou abrir os sites. Jogos em tela cheia exclusiva podem continuar minimizando ao perder foco; o recurso precisa de validação no Windows.

Webviews remotas não têm as permissões IPC do painel. Os comandos de dados/navegação verificam a origem e a webview local `main`. O Tauri está fixado em **2.12.6**, usando o recurso `unstable` para múltiplas webviews.

## Executar e gerar Windows

No Windows, instale Node.js 22+, Rust MSVC estável, Visual Studio Build Tools com Desktop development with C++ e WebView2 Runtime.

```powershell
npm ci
npm run desktop
```

Prévia no navegador: `npm run dev`. Pelo WSL:

```sh
npm run build:windows
```

Para instalar os pré-requisitos no seu terminal WSL:

```sh
bash scripts/setup-windows-build.sh
```

O script salva o executável independente antes de tentar gerar o instalador NSIS:

```text
artifacts/windows/Daylight-0.16.3-x64.exe
```

O executável exige WebView2 Runtime. O instalador pode falhar por restrições de download sem invalidar a compilação do executável. Compilar com sucesso não representa uma verificação antimalware.

## Verificação

```sh
npm run build
npm test
npm run test:adapters
npm run test:progress
npm run test:volume
npm run test:notifications
npm run test:widgets
npm run test:dom
npm run test:storage
```

O teste de recuperação de consultas pode ser executado sem as bibliotecas gráficas do Linux:

```sh
rustc --test --edition=2021 src-tauri/src/poll_gate.rs -o /tmp/daylight-poll-gate-tests
/tmp/daylight-poll-gate-tests
```

Para os testes visuais, em um ambiente que permita executar Chromium:

```sh
npx playwright install chromium
npm run test:ui
```

No Windows:

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --lib
npm run desktop:build
```

Os testes DOM verificam o contrato de mídia 0.3, faixa/capa e controles sem player web, snapshots completos, ausência de Bluetooth, progressão isolada e ausência de ganho de áudio, tarefas, avatares e estados de áudio do Discord. A ponte Windows é simulada. Chromium/interop Windows estão bloqueados neste ambiente; contas reais, áudio e Defender não foram testados aqui.

## Histórico Git local

O diretório `.git` deste ambiente é somente leitura. O histórico fica em `.git-local/`:

```sh
bash scripts/git-local.sh status
bash scripts/git-local.sh log --oneline
bash scripts/git-local.sh diff
```

Para registrar alterações:

```sh
bash scripts/git-local.sh add -- src README.md
bash scripts/git-local.sh commit -m "Descreva a mudança"
```

Dependências, caches, executáveis e configurações privadas ficam fora do histórico. Os ícones de marca usam paths Simple Icons (CC0, via react-icons); as marcas pertencem aos respectivos proprietários.


## Releases no GitHub

O workflow Windows compila e testa cada push em main. Depois de todos os testes e do build, publica a versão de package.json como tag `v<versão>`, com executável portátil e SHA-256. Releases existentes permanecem intactas; para publicar outra atualização, incremente a versão nos manifests e adicione suas notas em `docs/releases/`. O executável compilado no runner Windows tem hash diferente da cópia WSL.

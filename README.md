# Daylight 0.11.0 — mensagens privadas, links externos e ajuste das configurações Discord

Painel Tauri 2 + Rust + React para Windows e monitor touch **1024 × 600**. Hoje/Amanhã ficam à esquerda e Spotify/Discord à direita. O visual mantém vidro escuro, capa desfocada, textos maiores, tela cheia e controles nativos da janela.

**Antivírus — 0.11.0 com alerta pendente:** o usuário informou `Behavior:Win32/DefenseEvasion.A!ml` nesta versão. A ocorrência anterior de Bearfoos também não foi esclarecida. Não usar ou liberar uma cópia bloqueada para testar. Não há confirmação de falso positivo; os registros do processo/ação ainda são necessários. Veja [o registro da investigação](docs/defender-bearfoos-investigation.md).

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
artifacts/windows/Daylight-0.11.0-x64.exe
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
npm run test:dom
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

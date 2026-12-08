# Widgets, layouts e agenda

Funcionalidades da versão 0.16.4, construídas sobre a base 0.11.0. O app continua em Tauri + Rust + React. As integrações de mídia e voz continuam no host; mover ou ocultar um widget não encerra a webview de Spotify/Discord.

## Usar os layouts

O botão **Edit layout**, na barra superior, abre vinte e duas opções: Classic, Daily overview, Classic reversed, Wide top, Wide bottom, Four equal, Two columns, Two rows, Focus, Classic five, Focus + four e Three above two, Focus + 3, Focus + 3 reversed, Focus + 3 below, Focus + 3 above, Three columns, Three rows, Six wide tiles, Six equal tiles, Focus + 2 middle + tall e Focus + tall + 2 right. Classic preserva a disposição anterior e continua sendo o padrão inicial.

O botão **Arrange widgets** fica fixo no rodapé; somente a galeria de layouts rola. Para trocar um widget diretamente, mantenha o nome pressionado por cerca de 0,6 segundo e solte. Um toque rápido continua abrindo a visualização do app. Também é possível usar o menu de contexto ou Shift+F10 no título.

Depois de escolher, toque em **Arrange widgets** e no espaço que deseja alterar. Escolha um widget ou **Leave this space empty**. Escolher um widget já visível troca os dois espaços. Cada layout guarda sua própria distribuição. **Done** termina a edição. A seta de um widget abre sua visualização expandida, e **Widgets** retorna à distribuição anterior.

**Classic five** mantém o formato clássico, com o primeiro widget no alto à esquerda, dois espaços abaixo dele e dois empilhados à direita. Há quatro widgets disponíveis nesta versão, então o quinto espaço começa vazio para uma próxima funcionalidade. Layouts pequenos reduzem o título Today e ocultam a prévia Tomorrow; as tarefas de amanhã continuam disponíveis ao expandir Tasks.

O calendário pode ser colocado em qualquer espaço. Também pode ser aberto por **Settings → Calendar → Open calendar**, mesmo que não esteja visível no layout.

## Ícones nas tarefas

Em **Settings → Task tag icons · JSON**, edite, importe ou exporte o JSON e toque em **Save icons**:

```json
{
  "version": 1,
  "icons": [
    {
      "aliases": ["pags", "pagbank"],
      "label": "Trabalho",
      "image": "C:/Users/vinic/Pictures/pags.png"
    },
    {
      "aliases": ["projeto"],
      "image": "https://example.com/project.png"
    }
  ]
}
```

Os aliases são normalizados para minúsculas, removendo espaços nas extremidades. `[PAGS]` e `[pags]` encontram o mesmo ícone. O título salvo permanece intacto, inclusive ao editar ou exportar os dados. Tags desconhecidas e imagens que falharem mostram o texto original. Os logos mantêm a proporção original, com altura de 24 px: imagens quadradas ficam quadradas e as retangulares ocupam mais largura, até 45% da linha ou 180 px, sem recorte.

Imagens da web usam HTTPS. Imagens locais aceitam caminhos absolutos de PNG, JPG, GIF e WebP, até 2 MB cada; a leitura ocorre somente no app desktop. Prefira barras `/` no JSON do Windows, ou escape cada `\` como `\\`. Arquivos não são copiados para a pasta do app; o caminho precisa continuar disponível. Para atualizar uma imagem local alterada, salve os ícones novamente ou reinicie o app. Caminhos de compartilhamento de rede não são lidos.

[src/config/task-icons.json](../src/config/task-icons.json) define o JSON inicial. Após a primeira configuração, a cópia editada em Settings é salva nas preferências. O ícone P de exemplo é uma ilustração genérica, substituível pela imagem desejada.

## Importar calendário

Use **Import calendar** no widget ou na tela expandida. São aceitos arquivos `.ics` do Google Calendar/Outlook e o `.zip` exportado pelo Google Calendar, contendo um ou mais `.ics`. O ZIP é lido em memória, sem extrair arquivos no PC. Limites: 8 agendas salvas, 2 MB por agenda, 8 MB descompactados por importação e 10 MB por arquivo de entrada.

O widget compacto mostra somente os compromissos da data selecionada. As setas no topo mudam um dia por vez; tocar na data volta para hoje. Quando o espaço tem largura e altura suficientes, o widget usa três dias lado a lado. O título Today das tarefas, seu contador, progresso e botão de adicionar compartilham uma linha; em espaços estreitos, o botão mostra apenas o símbolo +, com o mesmo nome acessível.

Ao expandir Calendar, a visão **Week** abre a semana de segunda a domingo. **Day** mostra um dia e **Month** mantém a visão mensal. As setas mudam o dia ou a semana, e tocar no cabeçalho de uma coluna abre esse dia. A grade cobre 00:00–24:00 e pode ser rolada; compromissos sobrepostos ocupam faixas separadas. Toque em um compromisso para ler os detalhes, abrir seu link ou remover uma atividade local.

Os intervalos **Free** são calculados pela união dos compromissos ocupados das agendas importadas e atividades locais. Eventos `TRANSP:TRANSPARENT` aparecem sem reservar horário; eventos ocupados de dia inteiro bloqueiam a data completa. A conta usa os limites locais de cada dia, sem supor duração fixa de 24 horas. Avisos que indiquem importação incompleta ocultam os indicadores de horário livre. A disponibilidade representa os dados carregados no app.

A lista de hoje acompanha o evento atual/próximo. Na grade, a linha do horário atual e a posição de rolagem acompanham o relógio. A consulta manual é preservada até mudar o compromisso ou intervalo livre atual. Datas escolhidas manualmente e a visão Month não são deslocadas para hoje. Na seleção padrão de hoje, a data avança à meia-noite. O relógio desperta nos horários de início/fim e atualiza ao voltar de uma janela suspensa, sem consultas de rede adicionais.

Os layouts Focus + 3 mantêm uma área principal e três widgets menores; também há versões acima/abaixo, três colunas, três faixas e duas grades de seis espaços. Spotify e Discord adaptam capa, controles e participantes para faixas horizontais ou espaços baixos. Os espaços adicionais começam vazios quando ainda não há outro tipo de widget disponível.

As agendas importadas são **cópias locais**, sem sincronização automática. Reimporte uma agenda com o mesmo nome para substituir sua cópia, sem acumular os eventos anteriores. O nome usado é `X-WR-CALNAME` do arquivo, quando existe, ou seu nome de arquivo. Agendas com nomes diferentes ficam separadas. Remover uma fonte não altera o calendário original.

Recorrências, exclusões, ocorrências remarcadas, dias inteiros, UTC, horários flutuantes, VTIMEZONE e fusos IANA são tratados por ICAL.js e Intl. Fusos desconhecidos e limites de processamento geram avisos, em vez de mostrar um horário presumido. A prévia vai de aproximadamente um mês atrás até um ano à frente, com até 6.000 ocorrências. O processamento de recorrências usa um worker e tem limites de tempo/iterações. Reuniões muito antigas e frequentes podem atingir esse limite; nesse caso, exporte um intervalo menor. A integração de conta Microsoft/Teams/Google continua para uma próxima etapa.

## Adicionar um widget ao repositório

Cada pasta `src/widgets/<id>/` é uma unidade de contribuição. Seu `index.tsx` exporta um `WidgetDefinition` como `default`. O registro usa `import.meta.glob` do Vite; não é necessário editar uma lista central. Um novo build passa a incluir a pasta e mostra o widget no seletor. Não há carregamento de código externo em tempo de execução.

Exemplo mínimo em `src/widgets/counter/index.tsx`:

```tsx
import { Hash, ArrowUpRight } from "lucide-react";
import { IconButton } from "../../IconButton";
import {
  useWidgetData,
  useWidgetHost,
  type WidgetDefinition,
  type WidgetProps,
} from "../host";

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value);

function Counter({ expanded }: WidgetProps) {
  const host = useWidgetHost();
  const [count, save] = useWidgetData("counter", 0, isCount);
  return (
    <section className="glass service-card" aria-label="Counter">
      <div className="card-heading">
        <strong>Counter</strong>
        {!expanded && (
          <IconButton label="Expand counter" onClick={() => host.expand("counter")}>
            <ArrowUpRight size={20} />
          </IconButton>
        )}
      </div>
      <button
        className="primary"
        disabled={!host.configReady}
        onClick={() => void save(previous => previous + 1).catch(e => host.setNotice(String(e)))}
      >
        {count}
      </button>
    </section>
  );
}

export default {
  id: "counter",
  name: "Counter",
  description: "A small persistent counter",
  icon: Hash,
  Component: Counter,
  expansion: "local",
} satisfies WidgetDefinition;
```

Use um ID único com letras minúsculas, números e hífens, começando com uma letra. `dashboard` e `tasks` são reservados. A prop `expanded` distingue a visualização no espaço da visualização completa. Os componentes internos podem ser divididos em arquivos Compact/Expanded/Settings conforme a complexidade; não precisam de binário próprio.

`useWidgetHost()` fornece dados e ações do app. `useWidgetData(id, fallback, validate)` guarda JSON próprio por ID e mantém os dados quando o widget é ocultado ou removido de um layout. Não salve funções, referências DOM ou credenciais nesse JSON. Componentes devem exibir erros de gravação e respeitar `configReady` e `allowInteraction()` ao abrir edição ou links. O host limita o documento inteiro a 16 MB e serializa as gravações.

Novas integrações nativas exigem código Rust revisado e uma ação explícita no host; uma pasta de widget não concede acesso arbitrário ao PC. Widgets do repositório são código confiável incluído no build. Contribuições devem incluir teste do comportamento específico e validação em 1024 × 600. Use o contêiner nomeado `widget` para adaptar o conteúdo ao tamanho do espaço e mantenha áreas roláveis internas para listas.

## Dados e testes

Tarefas e preferências anteriores continuam nos mesmos registros SQLite. Layouts, JSON de ícones, agendas, atividades e dados dos widgets ficam na chave de preferências `dashboard`. Na prévia web, usam `daylight.dashboard.v1` do localStorage. Dados inválidos não são substituídos automaticamente; as tarefas continuam disponíveis se apenas o novo documento de dashboard estiver com erro.

```sh
npm run build
npm run test:widgets
npm run test:dom
npm run test:storage
```

O último comando requer Rust e compila somente armazenamento/imagens, permitindo testar no Linux sem bibliotecas gráficas Tauri. Os testes DOM simulam a ponte nativa; testes de parsing usam arquivos de exemplo reais em memória. O contrato de mídia/voz e os testes anteriores continuam válidos. Verificação visual, áudio e contas reais dependem de execução no Windows.

## Dependências incluídas

`vendor/ical.js` contém fontes originais do tag upstream [v2.2.1](https://github.com/kewisch/ical.js/tree/v2.2.1), sob MPL-2.0, sem alterações nas fontes. Seu manifesto local aponta diretamente para `lib/ical/module.js`, dispensando o build upstream.

`vendor/fflate` contém a distribuição ESM browser e os tipos upstream [0.8.2](https://github.com/101arrowz/fflate/tree/v0.8.2), sob MIT. A importação usa streaming em blocos pequenos e limita a saída descompactada; não usa `unzipSync` nem extrai caminhos do arquivo para disco. Ambas as licenças acompanham os arquivos e as dependências são resolvidas localmente pelo npm.

## Edição e importação na 0.14.0

Crie atividades em New activity, escolhendo Repeat e uma data final opcional. Ao tocar em um compromisso na grade, Edit event / series e Delete event / series alteram a série inteira na cópia local, inclusive em agendas importadas. Keep imported recurrence preserva a regra original quando só o título/horário precisa mudar. Nenhuma alteração é enviada à conta externa.

Ao importar, confirme Add events, Replace events ou Compare and skip duplicates. Replace substitui o conteúdo das fontes de mesmo nome; outras fontes e atividades locais permanecem. Compare verifica as fontes carregadas e atividades locais, sem remover duplicatas anteriores. A comparação exige título e horários iguais, além de fuso e recorrência compatíveis.

Importação fica na tela expandida. O widget compacto tem título, navegação de datas e nomes/horários dos compromissos. Os títulos substituem os botões extras de expansão. Fechar a janela principal encerra o aplicativo; não oculta mais na bandeja.

Cabeçalhos priorizam os botões de ação. Quando falta espaço, o texto do título é ocultado automaticamente, preservando ícone, ações, nome acessível e gesto de segurar para escolher o widget. A diretriz está em AGENTS.md.

## Calendário e categorias na 0.15.0

Tocar no fundo de um dia na grade abre New activity naquele dia, arredondando o horário para intervalos de 15 minutos e sugerindo 30 minutos de duração. Tocar num compromisso existente continua abrindo os detalhes. O formulário mantém salvar visível e rola os campos, com opções de recorrência no próprio formulário.

Work/Personal é escolhido ao criar uma atividade e ao importar um arquivo. A categoria de eventos já existentes é preservada ao adicionar novos eventos na mesma fonte. O mês usa azul para trabalho, laranja para pessoal e degradê nos dias com ambos. Eventos antigos sem categoria usam Work nas fontes importadas e Personal nas atividades locais; a categoria pode ser alterada na edição. O mês não mostra datas dos meses vizinhos.

Os novos layouts têm quatro espaços: foco à esquerda com dois no meio e um vertical à direita; e foco à esquerda com um vertical no meio e dois à direita. Os ícones permanecem visíveis quando o texto do título precisa ser ocultado.

Na 0.15.1, Focus + 2 middle + tall usa proporções 1,25 : 1,4 : 1: a coluna central é 12% mais larga que a primeira, que continua ocupando toda a altura.

Focus + tall + 2 right usa 1,25 : 1 : 1,4 na 0.15.1: reduz o primeiro painel e amplia a coluna dos dois widgets à direita, simetricamente à variante com dois no meio.


## Layout e café na 0.16.0

Focus + wider tall + 2 right mantém o foco à esquerda e dois painéis à direita, com proporções 1,25 : 1,4 : 1. O painel vertical do meio é maior e a coluna direita menor. Focus + tall + 2 right continua disponível com as proporções anteriores.

O café ao lado de Game mode ativa Keep awake. O botão fica destacado quando ativo. Na 0.16.4, a ativação e a desativação mostram um toast opaco centralizado horizontalmente, com 6% de margem inferior (mínimo de 24 px), sem blur e com padding de 20–26 px, compartilhado com Game mode. A mensagem fecha em três segundos ou pelo X, sem exigir hover ou manter foco. Game mode explica que os controles não ativam a janela e que é preciso desligá-lo para digitar ou abrir apps. Usa a [API SetThreadExecutionState do Windows](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setthreadexecutionstate), com ES_CONTINUOUS, ES_DISPLAY_REQUIRED e ES_SYSTEM_REQUIRED na thread principal, sem consultas periódicas ou mudanças nas preferências do Windows. Desativar limpa a solicitação na mesma thread; encerrar o processo também a libera. A navegação entre widgets e webviews mantém o estado. Um novo início do aplicativo começa desativado.

Impede suspensão e desligamento da tela por inatividade, mas não cancela suspensão manual, fechamento da tampa ou proteção de tela. A confirmação do Windows controla o estado exibido; se a API falhar, o app informa o erro. O comportamento de energia real precisa ser validado no Windows.


## Foco maior na 0.16.1

Wider focus + tall + 2 right amplia o primeiro widget à esquerda, com proporções 1,65 : 1 : 1. O painel central continua vertical e os dois da direita compartilham a última coluna. Focus + wider tall + 2 right (centro maior) e Focus + tall + 2 right (original) continuam disponíveis, com suas distribuições salvas preservadas.


## Updates and application version (0.17.0)

Settings ends with the current package version. The startup update dialog belongs to the host, not to individual widgets. It waits for widget editors and layout/settings dialogs to close and for game mode/remote views to end. Installing an update flushes pending task, settings and dashboard writes. See [updates.md](updates.md) for packaging, signing and portable-copy behavior.

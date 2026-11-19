# Investigação do bloqueio do Daylight pelo Microsoft Defender

## Estado

**Detecções não resolvidas. A 0.6.1 teve relato de Bearfoos; na 0.11.0 o usuário informou Behavior:Win32/DefenseEvasion.A!ml. Nenhuma dessas ocorrências foi liberada por análise antimalware.**

O usuário informou a detecção `Trojan:Win32/Bearfoos.B!ml` no Microsoft Defender, afetando `%USERPROFILE%\Downloads\Daylight-0.6.1-x64.exe`. O primeiro alerta foi percebido após a integração do modal Bluetooth. Isso é uma correlação temporal, não uma causa demonstrada.

A [descrição oficial da Microsoft](https://www.microsoft.com/en-us/wdsi/threats/malware-encyclopedia-description?Name=Trojan%3AWin32%2FBearfoos.B%21ml) não publica detalhes técnicos suficientes para atribuir essa detecção a uma API específica. O sufixo do nome não demonstra que o arquivo seja um falso positivo.

## Evidências disponíveis

- O arquivo distribuído em `artifacts/windows/Daylight-0.6.1-x64.exe` não está mais presente no workspace. Não foi restaurado nem recriado durante a investigação. Não há confirmação independente de que o Windows o colocou em quarentena ou de qual era o hash da cópia em Downloads.
- O binário remanescente em `src-tauri/target/x86_64-pc-windows-msvc/release/mini-monitor.exe` é um PE x64 e não possui assinatura Authenticode: `CertificateTableRVA` e `CertificateTableSize` são zero.
- SHA-256 **dessa cópia do build**, que ainda não foi comparada à cópia bloqueada em Downloads: `3e0f3bb520d0db1948225fcfafb62b965ead9379ee37d4d315e1bd9024a16725`.
- As tabelas de importação dos executáveis 0.5.0, 0.6.0 e da cópia remanescente de 0.6.1 apresentam o mesmo conjunto de 26 DLLs e 396 símbolos. A integração Bluetooth é feita por APIs WinRT; portanto, a ausência de novas DLLs na tabela não exclui alterações de comportamento ou de código.
- Na revisão do módulo Bluetooth, os caminhos de enumeração, pareamento e rádio usam `DeviceWatcher`, `DeviceInformation.Pairing`, `BluetoothDevice`, `BluetoothLEDevice` e `Radio`, APIs documentadas do Windows. A busca é iniciada pelo modal e encerrada ao fechar ou após 30 segundos.
- O modo jogo usa `SetWindowSubclass` na própria janela do Daylight. Esse recurso já existia antes do modal Bluetooth. Essa observação não identifica o motivo do alerta.
- A revisão acima é estática e limitada; **não substitui análise antimalware, auditoria de dependências nem comprova que o arquivo esteja limpo**. Build e testes funcionais anteriores não eram verificações de segurança do executável.
- A tentativa de consultar o histórico do Defender pelo PowerShell do Windows foi bloqueada pela integração WSL neste ambiente (`UtilBindVsockAnyPort: socket failed 1`). O Defender não pôde ser executado ou consultado daqui.

## Próximos passos

1. Manter o arquivo bloqueado/em quarentena. Não criar exclusões nem desativar o Defender para abrir o aplicativo.
2. Atualizar as definições do Defender e executar uma verificação completa do Windows, conforme orientação da página oficial da ameaça.
3. Solicitar à Microsoft a análise da detecção pelo [portal Security Intelligence](https://www.microsoft.com/en-us/wdsi/filesubmission), identificando o envio como software desenvolvido pelo próprio usuário e suspeita de detecção incorreta. A confirmação de falso positivo depende do resultado dessa análise; não deve ser presumida.
4. Não restaurar o arquivo em quarentena apenas para obter seu hash. Se o portal permitir consultar/enviar por hash, distinguir o hash da cópia efetivamente detectada do hash da cópia de build acima. A existência de um binário com o mesmo nome não comprova identidade de conteúdo.
5. Antes de voltar a distribuir o aplicativo, gerar um build com procedência registrada e submetê-lo à verificação no Windows. Assinatura digital identifica o publicador, mas não substitui a análise da detecção nem garante que o Defender vá aceitá-lo.

Não foram enviados binários, código-fonte ou logs a serviços externos nesta investigação.

## Consulta opcional, somente leitura, no PowerShell do Windows

O comando abaixo consulta o histórico local e ajuda a verificar se o Defender informa execução da ameaça; não executa o Daylight nem altera a proteção:

```powershell
Get-MpThreat |
  Where-Object { $_.ThreatName -eq 'Trojan:Win32/Bearfoos.B!ml' } |
  Format-List ThreatName, IsActive, DidThreatExecute, Resources
```

Se houver mais de um registro, conferir os recursos/caminhos para identificar o Daylight. `IsActive = False` ou a remoção bem-sucedida não significam que o executável tenha sido considerado seguro.

Referências: [Get-MpThreat](https://learn.microsoft.com/en-us/powershell/module/defender/get-mpthreat), [tratamento de possíveis falsos positivos](https://learn.microsoft.com/en-us/defender-endpoint/defender-endpoint-false-positives-negatives), [Bluetooth no Windows](https://learn.microsoft.com/en-us/windows/win32/bluetooth/about-bluetooth).

## Atualização: rollback funcional 0.7.0

A pedido do usuário, a integração Bluetooth e a progressão do Spotify foram removidas, e o fluxo SMTC/contrato de eventos da versão 0.3 foi restaurado. A mudança funcional está no commit `5a7467d`.

O caminho de saída em `src-tauri/target/.../mini-monitor.exe` foi recompilado para a 0.7.0. Portanto, o hash `3e0f…6725` acima descreve a cópia 0.6.1 inspecionada no momento do relato, e não o arquivo atual nesse caminho.

SHA-256 do novo `Daylight-0.7.0-x64.exe`: `324ec21c49e3b16a739cd96a171a658aca82a427f34c102eb529859a1b45ad1e`. Esse build não foi submetido ao Defender neste ambiente. A remoção de recursos não comprova que o alerta anterior era falso positivo, e nenhum arquivo em quarentena foi restaurado.

## Atualização: remoção do ganho de áudio na 0.8.1

O usuário relatou que o antivírus do Windows detectou/fechou a versão 0.8.0 após a inclusão do ganho de áudio. Não informou neste relato um novo nome de ameaça, hash ou registro técnico, portanto não é possível confirmar se foi a mesma detecção anterior nem atribuir a causa ao recurso.

A pedido do usuário, foram removidos o ganho, suas configurações, comandos e o script de alteração dos grafos Web Audio. A barra de progresso, confirmada funcionando, permanece. A nova compilação 0.8.1 não foi verificada pelo Defender neste ambiente; a remoção não constitui confirmação de falso positivo ou garantia de aceitação. Nenhum arquivo em quarentena foi restaurado e nenhuma exclusão de proteção foi criada.


## Atualização: Behavior:Win32/DefenseEvasion.A!ml na 0.11.0

Em 17/11/2026, o usuário relatou bloqueio da versão 0.11.0. Após uma confirmação inicial à pergunta sobre Bearfoos, corrigiu o nome da detecção para **`Behavior:Win32/DefenseEvasion.A!ml`**. Este é o nome confirmado para a ocorrência atual; não atribuir automaticamente a ela a classificação anterior.

### Evidências e limites

- `artifacts/windows/Daylight-0.11.0-x64.exe` não está mais presente no workspace. A ausência é observável, mas não comprova por si só que houve quarentena; o arquivo não foi restaurado nem recriado.
- A cópia remanescente de compilação em `src-tauri/target/x86_64-pc-windows-msvc/release/mini-monitor.exe` tem SHA-256 `88931f00d3885ed6f5302fe9b5660c7931c9964694f3deb2ba5c7e34ec7aa2f1`, igual ao registro do build publicado. Isso não confirma o hash da cópia efetivamente apontada no Windows.
- Nessa cópia do build, a entrada da tabela de certificados Authenticode tem offset e tamanho zero. A falta de assinatura não demonstra a causa de uma detecção comportamental nem comprova falso positivo.
- O delta 0.10.0 → 0.11.0 adiciona o indicador de DMs, encaminhamento de links externos e controle de cliques das configurações Discord. Os lockfiles não alteram versões de dependências, apenas a versão do aplicativo.
- A abertura de links usa a dependência existente `webbrowser` 1.2.7. No código Windows dessa dependência, a associação do navegador é consultada com `AssocQueryStringW` e o executável configurado é iniciado com `std::process::Command`. O trecho examinado não usa PowerShell, `cmd.exe` ou `rundll32`. A criação de um processo de navegador é comportamento esperado dessa função, mas não há evidência de que ela tenha causado o alerta.
- A busca nos fontes ativos e scripts do projeto não encontrou comandos para modificar preferências/exclusões do Defender ou desabilitar AMSI/ETW. Essa busca limitada não constitui auditoria completa das dependências, análise dinâmica ou garantia de ausência de malware.
- A tentativa somente de leitura de consultar `Get-MpThreat` falhou novamente na integração WSL: `UtilBindVsockAnyPort:287: socket failed 1`.
- O log `Microsoft-Windows-Windows Defender%4Operational.evtx` também não pôde ser lido diretamente: o filesystem retornou `Permission denied`. Não foram alteradas permissões para acessar o arquivo.
- A consulta à [enciclopédia da Microsoft para esse nome](https://www.microsoft.com/en-us/wdsi/threats/malware-encyclopedia-description?Name=Behavior%3AWin32%2FDefenseEvasion.A%21ml) retornou a página de busca sem descrição técnica específica. Não há base, nessas evidências, para identificar a regra/ação exata que disparou o alerta.

### Dados ainda necessários

Copiar do Histórico de Proteção os **Itens afetados**, processo/caminho, horário e ação tomada. Informar se o alerta ocorreu ao iniciar o app, usar configurações, abrir um link ou em outro momento, sem reabrir o arquivo para reproduzir. Esses dados permitem distinguir o Daylight, o WebView2, um navegador iniciado ou outro processo relacionado.

Opcionalmente, consultar no PowerShell do próprio Windows os registros correspondentes, sem executar o Daylight nem modificar a proteção:

```powershell
$daylightThreatIds = @(Get-MpThreat |
  Where-Object ThreatName -eq 'Behavior:Win32/DefenseEvasion.A!ml' |
  Select-Object -ExpandProperty ThreatID)
if ($daylightThreatIds.Count -gt 0) {
  Get-MpThreatDetection -ThreatID $daylightThreatIds |
    Sort-Object InitialDetectionTime -Descending |
    Select-Object -First 5 InitialDetectionTime, LastThreatStatusChangeTime,
      ProcessName, Resources, ActionSuccess, ThreatID |
    Format-List
}
```

A [documentação de Get-MpThreatDetection](https://learn.microsoft.com/en-us/powershell/module/defender/get-mpthreatdetection) descreve a consulta a detecções atuais e anteriores. Os [eventos 1116/1117 e seus detalhes](https://learn.microsoft.com/en-us/defender-endpoint/troubleshoot-microsoft-defender-antivirus) também podem ser consultados no Visualizador de Eventos.

A 0.11.0 permanece com alerta pendente. Não foi feito outro build, renomeação, reempacotamento, upload de amostras, restauração de arquivo ou alteração de proteção para contornar a detecção. Uma correção funcional ou análise posterior deve partir dos registros; confirmação de detecção incorreta depende de análise, não de tentativas de fazer o arquivo passar pelo antivírus.

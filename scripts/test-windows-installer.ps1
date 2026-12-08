param([Parameter(Mandatory = $true)][string]$Installer)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($env:GITHUB_ACTIONS -ne 'true') {
    throw 'Run this smoke test only on a disposable GitHub Actions Windows runner.'
}
$installerPath = (Resolve-Path -LiteralPath $Installer).Path
$testDirectory = Join-Path $env:RUNNER_TEMP ('daylight-installer-' + [Guid]::NewGuid().ToString('N'))
$installDirectory = Join-Path $testDirectory 'Daylight with spaces'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$previous = Get-ItemProperty -LiteralPath $runKey -Name Daylight -ErrorAction SilentlyContinue
$previousValue = if ($null -ne $previous) { $previous.Daylight } else { $null }
function Invoke-Setup([string]$Executable, [string]$Arguments) {
    $process = Start-Process -FilePath $Executable -ArgumentList $Arguments -PassThru
    if (-not $process.WaitForExit(120000)) {
        $process.Kill()
        throw 'The installer operation timed out.'
    }
    if ($process.ExitCode -ne 0) { throw "Installer exited with code $($process.ExitCode)." }
}
function Get-DaylightStartup {
    $entry = Get-ItemProperty -LiteralPath $runKey -Name Daylight -ErrorAction SilentlyContinue
    if ($null -eq $entry) { return $null }
    return $entry.Daylight
}
try {
    New-Item -ItemType Directory -Force -Path $testDirectory | Out-Null
    New-Item -Path $runKey -Force | Out-Null
    Remove-ItemProperty -LiteralPath $runKey -Name Daylight -ErrorAction SilentlyContinue
    # NSIS requires /D= last and consumes the rest, including spaces.
    Invoke-Setup $installerPath "/S /D=$installDirectory"
    $app = Join-Path $installDirectory 'mini-monitor.exe'
    $uninstaller = Join-Path $installDirectory 'uninstall.exe'
    if (-not (Test-Path -LiteralPath $app) -or -not (Test-Path -LiteralPath $uninstaller)) {
        throw 'Silent installation did not produce the application and uninstaller.'
    }
    if ($null -ne (Get-DaylightStartup)) { throw 'A silent first installation unexpectedly enabled startup.' }
    # Simulate the choice made by the interactive checkbox, then verify update
    # and uninstall behavior against the actual installer (not a code mock).
    $enabled = '"' + $app + '"'
    New-ItemProperty -LiteralPath $runKey -Name Daylight -Value $enabled -PropertyType String -Force | Out-Null
    Invoke-Setup $installerPath "/S /UPDATE /D=$installDirectory"
    if ((Get-DaylightStartup) -cne $enabled) { throw 'Updating changed the existing startup choice.' }
    Invoke-Setup $uninstaller "/S _?=$installDirectory"
    if ($null -ne (Get-DaylightStartup)) { throw 'Uninstalling left the startup entry behind.' }
    Write-Host 'PASS: installer handles paths with spaces, keeps startup off by default, preserves it during an update and removes it on uninstall.'
} finally {
    if ($null -eq $previousValue) {
        Remove-ItemProperty -LiteralPath $runKey -Name Daylight -ErrorAction SilentlyContinue
    } else {
        New-ItemProperty -LiteralPath $runKey -Name Daylight -Value $previousValue -PropertyType String -Force | Out-Null
    }
    if (Test-Path -LiteralPath $testDirectory) {
        Remove-Item -LiteralPath $testDirectory -Recurse -Force -ErrorAction SilentlyContinue
    }
}

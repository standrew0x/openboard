param([switch]$NoBrowser, [switch]$NoDialog)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$projectFolder = $PSScriptRoot
$appUrl = 'http://127.0.0.1:47831'
try {
    $ready = $false
    try {
        $health = Invoke-RestMethod -Uri "$appUrl/api/health" -TimeoutSec 2
        if ($health.app -eq 'openboard-local') { $ready = $true }
    } catch {}
    if (-not $ready) {
        $nodePath = Join-Path $env:ProgramFiles 'nodejs\node.exe'
        if (-not (Test-Path -LiteralPath $nodePath)) { $nodePath = (Get-Command node -ErrorAction Stop).Source }
        if (-not (Test-Path -LiteralPath (Join-Path $projectFolder 'node_modules\express'))) { throw 'Dependencies are missing. Run Setup Openboard.cmd once, then launch again.' }
        $logFolder = Join-Path $projectFolder '.cache\logs'
        New-Item -ItemType Directory -Path $logFolder -Force | Out-Null
        $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
        $serverPath = Join-Path $projectFolder 'server.mjs'
        $appProcess = Start-Process -FilePath $nodePath -ArgumentList @('"' + $serverPath + '"') -WorkingDirectory $projectFolder -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logFolder "$stamp-out.log") -RedirectStandardError (Join-Path $logFolder "$stamp-error.log") -PassThru
        for ($attempt = 0; $attempt -lt 40; $attempt++) {
            Start-Sleep -Milliseconds 250
            try { $health = Invoke-RestMethod -Uri "$appUrl/api/health" -TimeoutSec 1; if ($health.app -eq 'openboard-local') { $ready = $true; break } } catch {}
            if ($appProcess.HasExited) { break }
        }
        if (-not $ready) { throw "Openboard could not start. Check the logs in $logFolder. Ports 47831 and 47832 must be available." }
    }
    if (-not $NoBrowser) {
        $desktopExe = Join-Path $projectFolder 'node_modules\electron\dist\electron.exe'
        $desktopEntry = Join-Path $projectFolder 'desktop\main.cjs'
        if (-not (Test-Path -LiteralPath $desktopExe)) { throw 'The desktop runtime is missing. Run Setup Openboard.cmd, then launch again.' }
        # This is the interactive app window; only its background service is hidden.
        Start-Process -FilePath $desktopExe -ArgumentList @('"' + $desktopEntry + '"') -WorkingDirectory $projectFolder -WindowStyle Normal
    }
} catch {
    $errorFolder = Join-Path $projectFolder '.cache\logs'
    New-Item -ItemType Directory -Path $errorFolder -Force | Out-Null
    $_ | Out-String | Set-Content -LiteralPath (Join-Path $errorFolder 'launch-error.log')
    if ($NoDialog) { throw }
    else { [System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'Openboard', 'OK', 'Error') | Out-Null }
}

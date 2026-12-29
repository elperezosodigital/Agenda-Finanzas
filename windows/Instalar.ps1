# Instala o actualiza Agenda Finanzas para que arranque sola con Windows.
# Clic derecho > Ejecutar con PowerShell. Los datos no se tocan al actualizar.
param([int]$Puerto = 8377, [switch]$SinPreguntas)
$ErrorActionPreference = 'Stop'
$programa = "$env:ProgramFiles\AgendaFinanzas"
$base = "$env:ProgramData\AgendaFinanzas"
$tarea = 'Agenda Finanzas'

$yo = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $yo.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Puerto $Puerto"
  exit
}
function Buscar-Node {
  $n = Get-Command node -ErrorAction SilentlyContinue
  if (-not $n) { return $null }
  $v = [version]((& $n.Source --version).TrimStart('v'))
  if ($v -ge [version]'22.13.0') { return $n.Source }
  return $null
}
try {
  $node = Buscar-Node
  if (-not $node) {
    Write-Host 'Falta Node.js 22.13 o más nuevo. Se instala la versión estable...'
    winget install --id OpenJS.NodeJS.LTS --exact --scope machine --accept-source-agreements --accept-package-agreements
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + $env:Path
    $node = Buscar-Node
    if (-not $node) { throw 'No se pudo instalar Node.js. Descárguelo de https://nodejs.org y vuelva a ejecutar este archivo.' }
  }
  if (Get-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $tarea; Start-Sleep 2 }
  # Por si quedó encendida la versión anterior de este programa (solo la de esta carpeta).
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains("$programa\servidor\servidor.js") } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }

  $origen = Split-Path $PSScriptRoot -Parent
  New-Item -ItemType Directory -Force $programa, "$base\datos" | Out-Null
  foreach ($c in 'servidor', 'web') {
    if (Test-Path "$programa\$c") { Remove-Item "$programa\$c" -Recurse -Force }
    Copy-Item "$origen\$c" $programa -Recurse
  }
  # Solo el sistema, los administradores y el servicio pueden leer las finanzas. Se usan SID porque los nombres cambian con el idioma.
  icacls $base /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-19:(OI)(CI)M' /Q | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'No se pudieron proteger los datos.' }
  # Lo de adentro hereda de la carpeta. Con /T en la línea de arriba, los archivos que ya existen quedarían sin permisos.
  icacls "$base\*" /reset /T /Q | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'No se pudieron proteger los datos.' }

  Set-Content "$programa\arrancar.cmd" -Encoding OEM -Value @(
    '@echo off', "set PUERTO=$Puerto", "set DATOS=$base\datos", "`"$node`" `"$programa\servidor\servidor.js`" >> `"$base\registro.txt`" 2>&1")
  $accion = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\cmd.exe" -Argument "/d /c `"`"$programa\arrancar.cmd`"`""
  $quien = New-ScheduledTaskPrincipal -UserId 'S-1-5-19' -LogonType ServiceAccount
  $ajustes = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
  Register-ScheduledTask -TaskName $tarea -Action $accion -Principal $quien -Settings $ajustes -Trigger (New-ScheduledTaskTrigger -AtStartup) -Force | Out-Null

  Get-NetFirewallRule -DisplayName $tarea -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  New-NetFirewallRule -DisplayName $tarea -Direction Inbound -Protocol TCP -LocalPort $Puerto -Action Allow -Profile Private | Out-Null
  Start-ScheduledTask -TaskName $tarea

  $listo = $false
  foreach ($n in 1..30) { try { Invoke-RestMethod "http://localhost:$Puerto/api/estado" -TimeoutSec 2 | Out-Null; $listo = $true; break } catch { Start-Sleep 1 } }
  if (-not $listo) { if (Test-Path "$base\registro.txt") { Get-Content "$base\registro.txt" -Tail 20 }; throw "El servidor no respondió. Revise $base\registro.txt" }

  Write-Host "`nListo. En este equipo: http://localhost:$Puerto" -ForegroundColor Green
  Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notmatch '^(127|169\.254)\.' } | ForEach-Object { Write-Host "Desde el teléfono o la Mac, en la misma red: http://$($_.IPAddress):$Puerto" }
  if (Get-NetConnectionProfile | Where-Object NetworkCategory -eq 'Public') { Write-Host 'Aviso: su red está marcada como Pública y Windows va a bloquear a los demás aparatos. Cámbiela a Privada en Configuración > Red.' -ForegroundColor Yellow }
  Write-Host "Datos y respaldos: $base\datos"
  if (-not $SinPreguntas) { Start-Process "http://localhost:$Puerto" }
} catch {
  Write-Host "`nNo se pudo instalar: $_" -ForegroundColor Red
  if ($SinPreguntas) { exit 1 }
}
if (-not $SinPreguntas) { Read-Host 'Presione Enter para cerrar' }

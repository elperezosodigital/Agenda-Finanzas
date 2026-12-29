# Conecta el servidor a internet con un túnel de Cloudflare propio, sin abrir puertos en el router.
# Usa un túnel solo para Agenda Finanzas; no toca otros túneles ni el servicio cloudflared que ya exista.
# Pide el token del túnel (Cloudflare > Networking > Tunnels). No se muestra ni queda en el historial.
param([string]$Cloudflared)
$ErrorActionPreference = 'Stop'
$tarea = 'Agenda Finanzas (tunel)'
$base = "$env:ProgramData\AgendaFinanzas"
$yo = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $yo.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Abra PowerShell como administrador.' }
if (-not (Test-Path "$base\datos")) { throw 'Primero instale el servidor con Instalar.ps1.' }

if (-not $Cloudflared) {
  $c = Get-Command cloudflared -ErrorAction SilentlyContinue
  $Cloudflared = @($(if ($c) { $c.Source }), "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}
if (-not $Cloudflared) { throw 'Falta cloudflared. Instálelo con: winget install --id Cloudflare.cloudflared' }
$ayuda = & $Cloudflared tunnel run --help 2>&1 | Out-String
if ($ayuda -notmatch 'token-file') { throw "Este cloudflared es muy viejo para usar --token-file: $Cloudflared" }

$secreto = Read-Host 'Pegue el token del túnel' -AsSecureString
$token = [Net.NetworkCredential]::new('', $secreto).Password.Trim()
if ($token -notmatch '^[A-Za-z0-9+/=_-]{100,}$') { throw 'Eso no parece un token de túnel.' }
# La carpeta ya solo la leen el sistema, los administradores y el servicio.
[IO.File]::WriteAllText("$base\tunel.token", $token)
$token = $null

$accion = New-ScheduledTaskAction -Execute $Cloudflared -Argument "tunnel --no-autoupdate --logfile `"$base\tunel.txt`" run --token-file `"$base\tunel.token`""
$quien = New-ScheduledTaskPrincipal -UserId 'S-1-5-19' -LogonType ServiceAccount
$ajustes = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
if (Get-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $tarea; Start-Sleep 2 }
Register-ScheduledTask -TaskName $tarea -Action $accion -Principal $quien -Settings $ajustes -Trigger (New-ScheduledTaskTrigger -AtStartup) -Force | Out-Null
Start-ScheduledTask -TaskName $tarea
Start-Sleep 8
if ((Get-ScheduledTask -TaskName $tarea).State -ne 'Running') { throw "El túnel no quedó encendido. Revise $base\tunel.txt" }
Write-Host 'Túnel encendido.' -ForegroundColor Green

# Quita el programa y deja de arrancar con Windows. Sus datos quedan en ProgramData\AgendaFinanzas.
$ErrorActionPreference = 'Stop'
$yo = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $yo.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  exit
}
$tarea = 'Agenda Finanzas'
if (Get-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $tarea; Unregister-ScheduledTask -TaskName $tarea -Confirm:$false; Start-Sleep 2 }
Get-NetFirewallRule -DisplayName $tarea -ErrorAction SilentlyContinue | Remove-NetFirewallRule
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains("$env:ProgramFiles\AgendaFinanzas\servidor\servidor.js") } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
if (Get-ScheduledTask -TaskName "$tarea (tunel)" -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName "$tarea (tunel)"; Unregister-ScheduledTask -TaskName "$tarea (tunel)" -Confirm:$false }
if (Test-Path "$env:ProgramFiles\AgendaFinanzas") { Remove-Item "$env:ProgramFiles\AgendaFinanzas" -Recurse -Force }
Write-Host "Programa quitado. Sus datos siguen en $env:ProgramData\AgendaFinanzas"

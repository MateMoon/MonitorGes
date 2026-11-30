param(
  [ValidateSet('export','verify','restore-demo','restore-real-empty')][string]$Action='verify',
  [string]$File,
  [string]$Directory=(Join-Path $env:USERPROFILE 'Documents\MonitorGES-Backups'),
  [string]$ProjectId,
  [string]$Authorization,
  [switch]$ApplicationStopped
)
$ErrorActionPreference='Stop'
if($Action-eq'export'-and$Authorization-ne'RESPALDAR_monges-4fb7c'){throw 'Falta autorizacion explicita para leer y respaldar MonGes real'}
if($Action-eq'restore-real-empty'-and($Authorization-ne'RESTAURAR_BASE_VACIA_EN_monges-4fb7c'-or-not$ApplicationStopped)){throw 'La restauracion real necesita autorizacion separada y la aplicacion detenida'}
$backupSecret=Read-Host 'Clave del respaldo (minimo 16 caracteres; custodiar fuera del archivo)' -AsSecureString
$backupPointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($backupSecret)
$backupProcess=$null
$backupBytes=$null
try{
  $backupPlain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($backupPointer)
  $backupInput=@{passphrase=$backupPlain;file=$File;directory=$Directory;projectId=$ProjectId;authorization=$Authorization;applicationStopped=[bool]$ApplicationStopped}|ConvertTo-Json -Compress
  # Windows PowerShell 5 can recode pipeline stdin using the host code page.
  # Write explicit UTF-8 bytes instead; passwords never become process arguments.
  $backupStart=New-Object System.Diagnostics.ProcessStartInfo
  $backupStart.FileName=(Get-Command node -CommandType Application -ErrorAction Stop).Source
  $backupStart.Arguments='"'+(Join-Path $PSScriptRoot 'backup-cli.mjs')+'" '+$Action
  $backupStart.UseShellExecute=$false
  $backupStart.CreateNoWindow=$true
  $backupStart.RedirectStandardInput=$true
  $backupStart.RedirectStandardOutput=$true
  $backupStart.RedirectStandardError=$true
  $backupStart.StandardOutputEncoding=New-Object System.Text.UTF8Encoding($false)
  $backupStart.StandardErrorEncoding=$backupStart.StandardOutputEncoding
  $backupProcess=New-Object System.Diagnostics.Process
  $backupProcess.StartInfo=$backupStart
  if(-not$backupProcess.Start()){throw 'No se pudo iniciar la herramienta de respaldo'}
  $backupBytes=[Text.Encoding]::UTF8.GetBytes($backupInput)
  $backupProcess.StandardInput.BaseStream.Write($backupBytes,0,$backupBytes.Length)
  $backupProcess.StandardInput.Close()
  $backupOutput=$backupProcess.StandardOutput.ReadToEnd()
  $backupError=$backupProcess.StandardError.ReadToEnd()
  $backupProcess.WaitForExit()
  if($backupOutput.Trim()){Write-Output $backupOutput.Trim()}
  if($backupProcess.ExitCode-ne 0){throw 'El respaldo o la recuperacion no se verifico; no continuar con uso real'}
}finally{
  if($backupProcess){$backupProcess.Dispose()}
  if($backupBytes){[Array]::Clear($backupBytes,0,$backupBytes.Length)}
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($backupPointer)
  $backupPlain=$null;$backupInput=$null;$backupSecret.Dispose()
}

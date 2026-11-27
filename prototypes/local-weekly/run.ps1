param(
  [switch]$Test,
  [switch]$Demo,
  [switch]$Weekly,
  [string]$At = '',
  [string]$PostgresBin = 'C:\Program Files\PostgreSQL\18\bin'
)
$ErrorActionPreference = 'Stop'
$prototypeRoot = [IO.Path]::GetFullPath($PSScriptRoot)
$repositoryRoot = [IO.Path]::GetFullPath((Join-Path $prototypeRoot '..\..'))
$stateRoot = [IO.Path]::GetFullPath((Join-Path $prototypeRoot '.state'))
$stateName = if ($Test) { 'test-' + [guid]::NewGuid().ToString('N') } else { 'demo' }
$statePath = [IO.Path]::GetFullPath((Join-Path $stateRoot $stateName))
if (-not $statePath.StartsWith($stateRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Ruta de estado fuera del prototipo.' }
$modes = @($Test, $Demo, $Weekly) | Where-Object { $_ }
if ($modes.Count -ne 1) { throw 'Selecciona exactamente -Test, -Demo o -Weekly.' }
foreach ($binary in @('initdb.exe','pg_ctl.exe','psql.exe','createdb.exe','pg_dump.exe','pg_restore.exe')) {
  if (-not (Test-Path -LiteralPath (Join-Path $PostgresBin $binary))) { throw ('Falta PostgreSQL: ' + $binary) }
}
New-Item -ItemType Directory -Path $statePath -Force | Out-Null
# Protect the synthetic credentials, database and reports locally; no cloud keys.
$custodian = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls.exe $statePath /inheritance:r /grant:r "*${custodian}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'No se pudo restringir el estado local.' }
$manifestPath = Join-Path $statePath 'database.json'
$clusterPath = [IO.Path]::GetFullPath((Join-Path $statePath 'postgres'))
if (-not $clusterPath.StartsWith($statePath + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Clúster fuera de su estado dedicado.' }
$startedHere = $false
$pgCtl = Join-Path $PostgresBin 'pg_ctl.exe'
$psql = Join-Path $PostgresBin 'psql.exe'
$control = Join-Path $repositoryRoot 'backend\scripts\postgres-test-control.cjs'
$oldEnv = @{}
foreach ($key in @('DATABASE_URL','GES_FREE_PROTOTYPE_DATABASE_URL','GES_FREE_PROTOTYPE_STATE','AUTO_EMAIL_ENABLED','EMAIL_DEDUP_ENABLED','PGPASSWORD','PGCLIENTENCODING','PGCONNECT_TIMEOUT')) { $oldEnv[$key] = [Environment]::GetEnvironmentVariable($key,'Process') }
Push-Location $prototypeRoot
try {
  if (-not (Test-Path -LiteralPath $manifestPath)) {
    if (Test-Path -LiteralPath $clusterPath) { throw 'Existe un clúster sin manifiesto; no se reemplaza.' }
    $port = 0
    for ($attempt = 0; $attempt -lt 50; $attempt++) {
      $candidate = Get-Random -Minimum 55000 -Maximum 60000
      $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$candidate)
      try { $probe.Start(); $probe.Stop(); $port = $candidate; break } catch { $probe.Stop() }
    }
    if ($port -eq 0) { throw 'No se encontró un puerto privado de prueba.' }
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $password = [Convert]::ToBase64String($bytes)
    $pwFile = Join-Path $statePath 'postgres-password.local'
    [IO.File]::WriteAllText($pwFile,$password,[Text.UTF8Encoding]::new($false))
    & (Join-Path $PostgresBin 'initdb.exe') -D $clusterPath -U ges_free_proto -A scram-sha-256 --pwfile $pwFile --no-locale -E UTF8 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo inicializar PostgreSQL aislado.' }
    Remove-Item -LiteralPath $pwFile
    $manifest = @{ database='ges_free_prototype'; cluster='ges_free_prototype'; user='ges_free_proto'; host='127.0.0.1'; port=$port; password=$password }
    [IO.File]::WriteAllText($manifestPath,($manifest | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
  }
  $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($manifest.database -ne 'ges_free_prototype' -or $manifest.cluster -ne 'ges_free_prototype' -or $manifest.user -ne 'ges_free_proto' -or $manifest.host -ne '127.0.0.1' -or [int]$manifest.port -lt 55000 -or [int]$manifest.port -gt 59999) { throw 'Manifiesto ajeno al prototipo; operación detenida.' }
  $port = [int]$manifest.port
  $env:PGPASSWORD = $manifest.password
  $env:PGCLIENTENCODING = 'UTF8'
  $env:PGCONNECT_TIMEOUT = '5'
  $env:AUTO_EMAIL_ENABLED = 'false'
  $env:EMAIL_DEDUP_ENABLED = 'true'
  $env:GES_FREE_PROTOTYPE_STATE = $statePath
  $prototypePassword = [Uri]::EscapeDataString($manifest.password)
  $env:GES_FREE_PROTOTYPE_DATABASE_URL = "postgresql://ges_free_proto:${prototypePassword}@127.0.0.1:${port}/ges_free_prototype?schema=public"
  $env:DATABASE_URL = $env:GES_FREE_PROTOTYPE_DATABASE_URL
  & node $control $pgCtl -D $clusterPath status
  if ($LASTEXITCODE -ne 0) {
    & node $control $pgCtl -D $clusterPath -l (Join-Path $statePath 'postgres.log') -o "-h 127.0.0.1 -p $port -c cluster_name=ges_free_prototype" -w -t 20 start
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo iniciar el clúster privado.' }
    $startedHere = $true
  }
  $pgArgs = @('-X','-h','127.0.0.1','-p',"$port",'-U','ges_free_proto','-v','ON_ERROR_STOP=1')
  $identity = & $psql @pgArgs -d postgres -At -c "SELECT current_setting('cluster_name') || '|' || inet_server_port()"
  if ($LASTEXITCODE -ne 0 -or $identity -ne "ges_free_prototype|$port") { throw 'No es el servidor privado del prototipo.' }
  $exists = & $psql @pgArgs -d postgres -At -c "SELECT 1 FROM pg_database WHERE datname='ges_free_prototype'"
  if ($exists -ne '1') {
    & (Join-Path $PostgresBin 'createdb.exe') -h 127.0.0.1 -p $port -U ges_free_proto ges_free_prototype
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la base ficticia.' }
  }
  & $psql @pgArgs -d ges_free_prototype -c 'CREATE TABLE IF NOT EXISTS prototype_migrations (nombre text PRIMARY KEY)' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar el historial aislado.' }
  foreach ($migration in (Get-ChildItem -LiteralPath (Join-Path $repositoryRoot 'backend\prisma\migrations') -Directory | Sort-Object Name)) {
    if ($migration.Name -notmatch '^\d{14}_[a-z_]+$') { throw 'Nombre de migración inesperado.' }
    $applied = & $psql @pgArgs -d ges_free_prototype -At -c "SELECT 1 FROM prototype_migrations WHERE nombre='$($migration.Name)'"
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo leer el historial aislado.' }
    if ($applied -ne '1') {
      $sourceSql = Get-Content -LiteralPath (Join-Path $migration.FullName 'migration.sql') -Raw -Encoding UTF8
      $isolatedSql = [regex]::Replace($sourceSql,'(?m)^(BEGIN|COMMIT);[ \t]*(?:\r?\n|$)','')
      $isolatedFile = Join-Path $statePath 'isolated-migration.sql'
      [IO.File]::WriteAllText($isolatedFile,$isolatedSql,[Text.UTF8Encoding]::new($false))
      & $psql @pgArgs -d ges_free_prototype --single-transaction -f $isolatedFile -c "INSERT INTO prototype_migrations VALUES ('$($migration.Name)')" | Out-Null
      if ($LASTEXITCODE -ne 0) { throw ('Falló el esquema ficticio: ' + $migration.Name) }
    }
  }
  & npm.cmd --prefix (Join-Path $repositoryRoot 'backend') run build
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo compilar la referencia PostgreSQL.' }
  if ($Test -or $Demo) {
    & node src/build-ui.mjs
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo compilar la interfaz aislada.' }
  }
  if ($Test) {
    & node --experimental-strip-types --test --test-concurrency=1 test/flow.test.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Fallaron las pruebas del prototipo.' }
    $backup = Join-Path $statePath 'synthetic-complete.dump'
    & (Join-Path $PostgresBin 'pg_dump.exe') -h 127.0.0.1 -p $port -U ges_free_proto -d ges_free_prototype -Fc -f $backup
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo respaldar el prototipo ficticio.' }
    & (Join-Path $PostgresBin 'createdb.exe') -h 127.0.0.1 -p $port -U ges_free_proto ges_free_prototype_restore
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el destino de restauración ficticio.' }
    & (Join-Path $PostgresBin 'pg_restore.exe') -h 127.0.0.1 -p $port -U ges_free_proto -d ges_free_prototype_restore --exit-on-error $backup
    if ($LASTEXITCODE -ne 0) { throw 'El respaldo no se pudo restaurar.' }
    $countsFile = Join-Path $statePath 'compare-counts.sql'
    [IO.File]::WriteAllText($countsFile,'SELECT json_build_array((SELECT count(*) FROM "Garantia"),(SELECT count(*) FROM "EventoGarantia"),(SELECT count(*) FROM "ResolucionFilaImportacion"),(SELECT count(*) FROM "PrototipoSimulacion"),(SELECT count(*) FROM "IntentoInformeIndividual"));',[Text.UTF8Encoding]::new($false))
    $originalCount = & $psql @pgArgs -d ges_free_prototype -At -f $countsFile
    $restoreCount = & $psql @pgArgs -d ges_free_prototype_restore -At -f $countsFile
    if ($LASTEXITCODE -ne 0 -or $restoreCount -ne $originalCount) { throw 'La restauración no conserva las garantías.' }
    Write-Output 'RESPALDO PERSONALIZADO Y RESTAURACIÓN AISLADA: APROBADOS'
    & node $control $pgCtl -D $clusterPath -m fast -w -t 20 stop
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo detener el clúster de prueba.' }
    & node $control $pgCtl -D $clusterPath -l (Join-Path $statePath 'postgres.log') -o "-h 127.0.0.1 -p $port -c cluster_name=ges_free_prototype" -w -t 20 start
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo reiniciar el clúster de prueba.' }
    & node src/cli.mjs verify-restart
    if ($LASTEXITCODE -ne 0) { throw 'Falló la comprobación de persistencia.' }
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $prototypeRoot 'export-task.ps1') -OutputDirectory $statePath
    if ($LASTEXITCODE -ne 0) { throw 'Falló la definición de programación semanal.' }
  } elseif ($Demo) {
    & node src/cli.mjs serve
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo ejecutar la interfaz aislada.' }
  } else {
    if ($At) { & node src/cli.mjs weekly --at $At } else { & node src/cli.mjs weekly }
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo simular el informe semanal.' }
  }
} finally {
  if ($startedHere) { & node $control $pgCtl -D $clusterPath -m fast -w -t 20 stop }
  foreach ($key in $oldEnv.Keys) { [Environment]::SetEnvironmentVariable($key,$oldEnv[$key],'Process') }
  Pop-Location
}

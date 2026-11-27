param([switch]$Test)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$javaExecutable = Get-Command java -ErrorAction SilentlyContinue
if (-not $javaExecutable) {
  $portable = Get-ChildItem -LiteralPath (Join-Path $projectRoot '.cache\firebase-java') -Directory -ErrorAction SilentlyContinue | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin\java.exe') } | Select-Object -First 1
  if (-not $portable) { throw 'Instala JDK 21 o configura JAVA_HOME antes de ejecutar los emuladores.' }
  $env:JAVA_HOME = $portable.FullName
  $env:Path = "$(Join-Path $portable.FullName 'bin');$env:Path"
}
$env:GCLOUD_PROJECT = 'demo-monitor-ges'
$env:AUTO_EMAIL_ENABLED = 'false'
Push-Location (Join-Path $projectRoot 'functions')
try {
  & npm.cmd run typecheck
  if ($LASTEXITCODE -ne 0) { throw 'TypeScript Firebase falló.' }
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw 'Compilación Firebase falló.' }
  if ($Test) {
    & npm.cmd run test:emulators
    $code = $LASTEXITCODE
    if ($code -eq 0) {
      $persisted = Get-Content -LiteralPath (Join-Path $projectRoot 'functions\.tmp-persistence-path.json') -Raw -Encoding UTF8 | ConvertFrom-Json
      & .\node_modules\.bin\firebase.cmd emulators:exec --config ..\firebase.json --project demo-monitor-ges --only auth,firestore --import $persisted.exportPath 'node scripts/persistence-probe.mjs verify'
      $code = $LASTEXITCODE
    }
  } else {
    & npm.cmd run emulators
    $code = $LASTEXITCODE
  }
} finally { Pop-Location }
exit $code

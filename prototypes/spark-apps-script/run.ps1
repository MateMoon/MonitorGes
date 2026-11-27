$ErrorActionPreference='Stop'
$prototypePreviousDebug=$env:DEBUG
$env:DEBUG=''
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$javaExecutable=Get-Command java -ErrorAction SilentlyContinue
if(-not $javaExecutable){
  $jdk=Get-ChildItem -LiteralPath (Join-Path $root '.cache\firebase-java') -Directory | Where-Object {Test-Path -LiteralPath (Join-Path $_.FullName 'bin\java.exe')} | Select-Object -First 1
  if(-not $jdk){throw 'Falta JDK 21 para emuladores'}
  $env:JAVA_HOME=$jdk.FullName;$env:Path="$(Join-Path $jdk.FullName 'bin');$env:Path"
}
Push-Location $PSScriptRoot
try{
  & node scripts/build.mjs
  if($LASTEXITCODE-ne 0){throw 'No se pudo generar el paquete V8'}
  & node scripts/run-tests.mjs
  if($LASTEXITCODE-ne 0){throw 'Falló el ensayo Apps Script/Firestore aislado'}
  $snapshot=Get-Content -LiteralPath (Join-Path $PSScriptRoot '.state\restart.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  Push-Location $root
  try{
    & .\functions\node_modules\.bin\firebase.cmd emulators:exec --project demo-ges-apps-script --config prototypes/spark-apps-script/firebase.json --only auth,firestore --import $snapshot.exportPath 'node prototypes/spark-apps-script/scripts/persistence.mjs verify'
    if($LASTEXITCODE-ne 0){throw 'Falló la persistencia del ensayo C'}
  }finally{Pop-Location}
}finally{Pop-Location;$env:DEBUG=$prototypePreviousDebug}

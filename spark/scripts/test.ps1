$ErrorActionPreference='Stop'
$sparkRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
if(-not (Get-Command java -ErrorAction SilentlyContinue)){
  $sparkJdk=Get-ChildItem -LiteralPath (Join-Path $sparkRoot '.cache\firebase-java') -Directory | Where-Object {Test-Path -LiteralPath (Join-Path $_.FullName 'bin\java.exe')} | Select-Object -First 1
  if(-not $sparkJdk){throw 'Se necesita JDK 21'}
  $env:JAVA_HOME=$sparkJdk.FullName;$env:Path="$(Join-Path $sparkJdk.FullName 'bin');$env:Path"
}
Push-Location $sparkRoot
try{
  & node spark/scripts/build.mjs
  if($LASTEXITCODE-ne 0){throw 'Fallo de compilacion Apps Script'}
  & node spark/scripts/build-client.mjs
  if($LASTEXITCODE-ne 0){throw 'Fallo de compilacion React Apps Script'}
  & node spark/scripts/run-tests.mjs
  if($LASTEXITCODE-ne 0){throw 'Fallaron las pruebas Spark'}
}finally{Pop-Location}

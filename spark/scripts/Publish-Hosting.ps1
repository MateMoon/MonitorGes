param(
  [Parameter(Mandatory=$true)][ValidateSet('monges-4fb7c')][string]$AuthorizedProject,
  [Parameter(Mandatory=$true)][string]$AppsScriptUrl
)
# Invoke ONLY after the user has authorized real publication. This script does
# not publish Apps Script, create users, activate triggers or enable billing.
$ErrorActionPreference='Stop'
$sparkWorkspace=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
Push-Location $sparkWorkspace
try{
  & npm.cmd run spark:build
  if($LASTEXITCODE-ne 0){throw 'La compilacion fallo; no se publica'}
  & node spark/scripts/prepare-hosting.mjs $AppsScriptUrl
  if($LASTEXITCODE-ne 0){throw 'URL de Apps Script no valida; no se publica'}
  & node functions/node_modules/firebase-tools/lib/bin/firebase.js deploy --project $AuthorizedProject --config spark/firebase.json --only hosting,firestore:rules,firestore:indexes
  if($LASTEXITCODE-ne 0){throw 'Revisar el despliegue; no activar correo ni facturacion'}
}finally{Pop-Location}

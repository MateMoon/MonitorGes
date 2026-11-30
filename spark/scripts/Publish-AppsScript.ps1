param(
  [Parameter(Mandatory=$true)][ValidateSet('monges-4fb7c')][string]$AuthorizedProject,
  [ValidateSet('Prepare','Deploy')][string]$Action='Prepare',
  [switch]$PrivateConfigurationVerified
)
# Run only after explicit publication approval. Does not enable APIs, change
# billing, configure properties, create Firebase users, send mail or add triggers.
$ErrorActionPreference='Stop'
$publishRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$publishAuth=Join-Path $publishRoot 'spark\.state\clasp-auth.json'
if($Action-eq'Deploy'-and-not$PrivateConfigurationVerified){throw 'Verificar la configuracion privada en el editor antes de Deploy'}
if($Action-eq'Deploy'){
  $publishApprovalFile=Join-Path $publishRoot 'spark\.state\publication-status.json'
  if(-not(Test-Path -LiteralPath $publishApprovalFile)){throw 'No consta autorizacion vigente para publicar'}
  $publishApproval=Get-Content -LiteralPath $publishApprovalFile -Raw -Encoding UTF8|ConvertFrom-Json
  if($publishApproval.publicationAuthorized-ne$true){throw 'El usuario mantiene la publicacion detenida; no se crea ninguna version ni despliegue'}
}
Push-Location $publishRoot
try{
  & node spark/scripts/preflight-google.mjs
  if($LASTEXITCODE-ne 0){throw 'El destino, la region o Spark no se verificaron'}
  if(-not(Test-Path -LiteralPath $publishAuth)){throw 'Falta autenticar clasp con la cuenta dedicada; consultar PRIMER_DESPLIEGUE.md'}
  $publishIdentity=(& npx.cmd --yes --package '@google/clasp@3.4.1' clasp -A $publishAuth show-authorized-user | Out-String)
  if($LASTEXITCODE-ne 0-or$publishIdentity-notmatch'pruebassmpt@gmail\.com'){throw 'No se verifico la identidad dedicada de Apps Script'}
  & npm.cmd run spark:build
  if($LASTEXITCODE-ne 0){throw 'La compilacion fallo; no se publica'}
  Push-Location (Join-Path $publishRoot 'spark\generated')
  try{
    if(-not(Test-Path -LiteralPath '.clasp.json')){
      if($Action-ne'Prepare'){throw 'Primero ejecutar Prepare y configurar el proyecto desde el editor'}
      & npx.cmd --yes --package '@google/clasp@3.4.1' clasp -A $publishAuth create-script --type webapp --title 'MonGes Spark - ensayo ficticio' --rootDir .
      if($LASTEXITCODE-ne 0){throw 'No se pudo crear Apps Script; no habilitar facturacion para corregirlo'}
    }
    $publishScript=Get-Content -LiteralPath '.clasp.json' -Raw -Encoding UTF8 | ConvertFrom-Json
    if(-not$publishScript.scriptId-or$publishScript.scriptId-notmatch'^[A-Za-z0-9_-]{20,200}$'){throw 'ID de script no valido'}
    # create-script may supply a default manifest; rebuild ours before upload.
    & node (Join-Path $publishRoot 'spark\scripts\build.mjs')
    if($LASTEXITCODE-ne 0){throw 'No se pudo preparar el manifiesto'}
    # Synchronize the exact release allowlist, removing temporary editor tools.
    & node (Join-Path $publishRoot 'spark\scripts\sync-apps-script.mjs') --runtime-only
    if($LASTEXITCODE-ne 0){throw 'No se pudo sincronizar y verificar el codigo sin lanzadores temporales'}
    if($Action-eq'Deploy'){
      if(-not$PrivateConfigurationVerified){throw 'Verificar primero proyecto Cloud, OAuth, propiedades privadas, IAM y primer administrador ficticio en el editor'}
      & node (Join-Path $publishRoot 'spark\scripts\sync-apps-script.mjs') --check-publication
      if($LASTEXITCODE-ne 0){throw 'Hay funciones publicas inesperadas o un lanzador temporal; no se publica'}
      $publishDeploymentFile=Join-Path $publishRoot 'spark\.state\google-deployment.json'
      $publishDeployArguments=@('create-deployment','--description','Ensayo MonGes Spark - sin correos reales','--json')
      if(Test-Path -LiteralPath $publishDeploymentFile){
        $publishPrevious=Get-Content -LiteralPath $publishDeploymentFile -Raw -Encoding UTF8|ConvertFrom-Json
        if($publishPrevious.projectId-ne$AuthorizedProject-or$publishPrevious.scriptId-ne$publishScript.scriptId-or$publishPrevious.deploymentId-notmatch'^[A-Za-z0-9_-]{30,200}$'){throw 'El despliegue registrado no corresponde a este proyecto y script'}
        $publishDeployArguments+=@('--deploymentId',$publishPrevious.deploymentId)
      }
      $publishDeploymentRaw=(& npx.cmd --yes --package '@google/clasp@3.4.1' clasp -A $publishAuth @publishDeployArguments | Out-String)
      if($LASTEXITCODE-ne 0){throw 'Revisar autorizacion OAuth y configuracion del proyecto en el editor'}
      $publishUtf8=New-Object System.Text.UTF8Encoding($false)
      [IO.File]::WriteAllText((Join-Path $publishRoot 'spark\.state\LastDeploymentResponse.json'),$publishDeploymentRaw,$publishUtf8)
      $publishDeployment=$publishDeploymentRaw|ConvertFrom-Json
      if($publishDeployment.deploymentId-notmatch'^[A-Za-z0-9_-]{30,200}$'-or-not$publishDeployment.versionNumber){throw 'No se verifico la respuesta de despliegue; revisar LastDeploymentResponse.json antes de repetir'}
      $publishRecord=@{projectId=$AuthorizedProject;account='pruebassmpt@gmail.com';scriptId=$publishScript.scriptId;deploymentId=$publishDeployment.deploymentId;versionNumber=$publishDeployment.versionNumber;url=('https://script.google.com/macros/s/'+$publishDeployment.deploymentId+'/exec');recordedAt=[DateTime]::UtcNow.ToString('o')}
      [IO.File]::WriteAllText($publishDeploymentFile,($publishRecord|ConvertTo-Json),$publishUtf8)
      Write-Output ('Aplicacion web publicada: '+$publishRecord.url)
    }else{
      Write-Output 'Codigo privado preparado; falta configurar y autorizar en el editor antes de Deploy. No se publico una aplicacion web.'
    }
  }finally{Pop-Location}
}finally{Pop-Location}

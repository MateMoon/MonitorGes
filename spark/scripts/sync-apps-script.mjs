import fs from 'node:fs';
import path from 'node:path';
import {appsScriptProject,sparkRoot,localRuntime,assertPublishable,assertEditorOnly} from './apps-script-project.mjs';
const mode=process.argv[2];
try{
 if(!['--prepare-initial-admin','--runtime-only','--check-publication'].includes(mode))throw new Error('EXPLICIT_SYNC_MODE_REQUIRED');
 const project=await appsScriptProject();
 if(mode==='--check-publication'){console.log(JSON.stringify({scriptId:project.scriptId,...assertPublishable(await project.content()),published:false}));}
 else{
  const files=localRuntime();
  if(mode==='--prepare-initial-admin'){
   const deployments=await project.deployments();
   assertEditorOnly(deployments);
   files.push({name:'InicioAdministracion',type:'SERVER_JS',source:fs.readFileSync(path.join(sparkRoot,'editor','InicioAdministracion.gs'),'utf8')});
  }
  const matches=saved=>saved.files?.length===files.length&&files.every(file=>saved.files.some(remote=>remote.name===file.name&&remote.type===file.type&&remote.source.replaceAll('\r\n','\n')===file.source.replaceAll('\r\n','\n')));
  const before=await project.content();let updated=false,providerResponseUncertain=false;
  if(!matches(before)){
   fs.writeFileSync(path.join(sparkRoot,'.state','private-source-before-sync.json'),JSON.stringify(before),{mode:0o600});
   try{await project.upload(files);updated=true;}catch(error){if(!/^APPS_SCRIPT_HTTP_(UNAVAILABLE|5\d\d)$/.test(error.message))throw error;providerResponseUncertain=true;}
  }
  // A timeout can occur after Google has accepted the code. Read it back;
  // never repeat a write merely because its response was lost.
  const saved=await project.content();if(!matches(saved))throw new Error('PRIVATE_SOURCE_UPLOAD_NOT_VERIFIED');
  if(mode==='--runtime-only')assertPublishable(saved);
  console.log(JSON.stringify({scriptId:project.scriptId,account:project.account,files:saved.files.length,editorLauncherIncluded:mode==='--prepare-initial-admin',sourceVerified:true,updated,providerResponseUncertain,published:false,administratorsCreated:0}));
 }
}catch(error){console.error(JSON.stringify({error:/^[A-Z_0-9]+$/.test(error.message)?error.message:'PRIVATE_APPS_SCRIPT_SYNC_FAILED',success:false}));process.exitCode=1;}

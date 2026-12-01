// Explicitly authorized publication/rollback; no data, mail or property writes.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
import {appsScriptProject,assertPublishable} from './apps-script-project.mjs';
import {googleSession} from './google-session.mjs';
const workspace=fileURLToPath(new URL('../../',import.meta.url)),folder=path.join(workspace,'spark/.state/performance-release');
const read=name=>JSON.parse(fs.readFileSync(path.join(folder,name),'utf8'));
const save=(name,value)=>fs.writeFileSync(path.join(folder,name),JSON.stringify(value,null,2),{mode:0o600});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const signature=files=>hash(JSON.stringify(files.map(f=>[f.name,f.type,f.source.replaceAll('\r\n','\n')]).sort((a,b)=>a[0].localeCompare(b[0]))));
export function instrumentRuntime(source,until){
 const matches=source.match(/var gesPerformancePilotUntil_\s*=\s*\d+;/g);if(matches?.length!==1||!Number.isSafeInteger(until)||until<0)throw Error('METRIC_EXPIRY_NOT_VERIFIED');
 return source.replace(/var gesPerformancePilotUntil_\s*=\s*\d+;/,'var gesPerformancePilotUntil_='+until+';');
}
export function verifyRollbackAssets(before){for(const file of before.manifest){const bytes=fs.readFileSync(path.join(folder,'hosting-v5',file.path.slice(1)));if(hash(bytes)!==file.sha256)throw Error('ROLLBACK_ASSET_HASH_MISMATCH');}return before.manifest.length;}
function stageHosting(before){
 verifyRollbackAssets(before);const dir=path.join(folder,'hosting-candidate');fs.mkdirSync(dir,{recursive:true});
 fs.cpSync(path.join(folder,'hosting-v5'),dir,{recursive:true});
 function copy(from,to){fs.mkdirSync(to,{recursive:true});for(const entry of fs.readdirSync(from,{withFileTypes:true})){if(entry.name.startsWith('.'))continue;const a=path.join(from,entry.name),b=path.join(to,entry.name);if(entry.isDirectory())copy(a,b);else{const bytes=fs.readFileSync(a);if(fs.existsSync(b)&&!fs.readFileSync(b).equals(bytes))throw Error('ASSET_NAME_COLLISION');fs.writeFileSync(b,bytes);}}}
 copy(path.join(workspace,'spark/generated/split/hosting/app'),path.join(dir,'app'));
 if(fs.existsSync(path.join(dir,'privacidad.html')))throw Error('PRIVACY_MUST_NOT_BE_PUBLISHED');
 const config=read('rollback-hosting.firebase.json');config.hosting.public=dir;save('candidate-hosting.firebase.json',config);
}
function hostingDeploy(config){execFileSync(process.execPath,[path.join(workspace,'functions/node_modules/firebase-tools/lib/bin/firebase.js'),'deploy','--account','pruebassmpt@gmail.com','--project','monges-4fb7c','--config',path.join(folder,config),'--only','hosting'],{cwd:workspace,env:{...process.env,DEBUG:''},stdio:'inherit',windowsHide:true});}
async function main(){
 const phase=process.argv[2];if(!['stage','baseline','candidate','metrics-off','rollback'].includes(phase))throw Error('EXPLICIT_RELEASE_PHASE_REQUIRED');
 const before=read('before.json');if(before.projectId!=='monges-4fb7c'||before.active.deploymentConfig.versionNumber!==5)throw Error('WRONG_ROLLBACK_PROJECT');
 verifyRollbackAssets(before);
 if(phase==='stage'){stageHosting(before);console.log(JSON.stringify({staged:true,rollbackAssetsVerified:before.manifest.length,providerWrites:0}));return;}
 if(!process.argv.includes('--authorized-performance-publication'))throw Error('EXPLICIT_PUBLICATION_AUTHORIZATION_REQUIRED');
 const p=await appsScriptProject(),d=await p.deployments(),record=JSON.parse(fs.readFileSync(path.join(workspace,'spark/.state/google-deployment.json'),'utf8'));
 const active=d.deployments.find(x=>x.deploymentId===before.record.deploymentId);if(active?.deploymentConfig.versionNumber!==record.versionNumber)throw Error('CONCURRENT_PUBLICATION_STOP');
 const expected=fs.existsSync(path.join(folder,'expected-head.json'))?read('expected-head.json'):before.head;
 const head=await p.content();if(signature(head.files)!==signature(expected.files))throw Error('CONCURRENT_EDITOR_CHANGE_STOP');
 const state=fs.existsSync(path.join(folder,'state.json'))?read('state.json'):{};
 if(phase==='baseline'&&state.phase)throw Error('BASELINE_ALREADY_STARTED');
 if(phase==='candidate'&&state.phase!=='baseline')throw Error('MEASURE_BASELINE_FIRST');
 if(phase==='metrics-off'&&!['candidate','baseline'].includes(state.phase))throw Error('NO_ACTIVE_MEASUREMENT_PHASE');
 const session=await googleSession();const billing=await fetch('https://cloudbilling.googleapis.com/v1/projects/monges-4fb7c/billingInfo',{headers:{Authorization:'Bearer '+session.accessToken}});
 if(!billing.ok||(await billing.json()).billingEnabled!==false)throw Error('SPARK_NOT_VERIFIED');
 const until=phase==='baseline'?Date.now()+45*60000:state.until;
 if(['baseline','candidate'].includes(phase)&&!(until>Date.now()))throw Error('METRICS_EXPIRED');
 let files;
 if(phase==='metrics-off')files=(await p.content(record.versionNumber)).files.map(({name,type,source})=>({name,type,source:name==='Runtime'?before.content.files.find(f=>f.name==='Runtime').source:source}));
 else files=before.content.files.map(({name,type,source})=>({name,type,source:name==='Runtime'&&phase!=='rollback'?instrumentRuntime(source,until):phase==='candidate'&&name==='Services'?fs.readFileSync(path.join(workspace,'spark/generated/Services.gs'),'utf8'):phase==='candidate'&&name==='Index'?fs.readFileSync(path.join(workspace,'spark/generated/split/Index.html'),'utf8'):source}));
 for(const name of ['Auth','Automation','Firestore','appsscript'])if(files.find(f=>f.name===name).source!==before.content.files.find(f=>f.name===name).source)throw Error('PROTECTED_RUNTIME_FILE_CHANGED');
 if(phase==='candidate'){stageHosting(before);hostingDeploy('candidate-hosting.firebase.json');}
 let published;
 try{
  await p.upload(files);const content=await p.content();assertPublishable(content);if(signature(content.files)!==signature(files))throw Error('SOURCE_UPLOAD_NOT_VERIFIED');
  published=await p.deployVersion(phase==='rollback'?5:undefined,'MonGES rendimiento: '+phase+'; reglas y correo intactos');
 }finally{
  const activeAfter=(await p.deployments()).deployments.find(x=>x.deploymentId===before.record.deploymentId);
  const live=await p.content(activeAfter.deploymentConfig.versionNumber);
  const restored=before.head.files.map(({name,type,source})=>({name,type,source:['Index','Services'].includes(name)?live.files.find(f=>f.name===name).source:source}));
  await p.upload(restored);const saved=await p.content();if(signature(saved.files)!==signature(restored))throw Error('PRIVATE_HEAD_RESTORE_NOT_VERIFIED');save('expected-head.json',saved);
 }
 if(phase==='rollback')hostingDeploy('rollback-hosting.firebase.json');
 save('state.json',{phase,version:published.versionNumber,until:phase==='metrics-off'||phase==='rollback'?0:until,updatedAt:new Date().toISOString()});
 console.log(JSON.stringify({published:true,phase,version:published.versionNumber,mailAutomationUnchanged:true,metricsExpireAt:phase==='metrics-off'||phase==='rollback'?null:new Date(until).toISOString()}));
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)main().catch(error=>{console.error(/^[A-Z_0-9]+$/.test(error.message)?error.message:'PERFORMANCE_RELEASE_FAILED_REVIEW_STATE');process.exitCode=1;});

// Authenticated code/metadata access to this one private Apps Script project.
// Never prints OAuth credentials or Script Properties; never deploys versions.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
process.env.DEBUG='';
export const sparkRoot=fileURLToPath(new URL('../',import.meta.url));
export const runtimeFiles=['appsscript.json','Auth.gs','Automation.gs','Firestore.gs','Index.html','Runtime.gs','Services.gs'];
export function assertEditorOnly(deployments){
 // Google auto-creates HEAD. Its metadata can use an /exec URL even though
 // HEAD requires project access; a numbered deployment is the public release.
 if(deployments.nextPageToken||(deployments.deployments||[]).some(d=>d.deploymentConfig?.versionNumber!=null))throw new Error('INITIAL_ADMIN_EDITOR_HELPER_REQUIRES_UNPUBLISHED_PROJECT');
}
export function assertPublishable(content){
 const expected=new Set(runtimeFiles.map(name=>name.replace(/\.(?:gs|html|json)$/,'')));
 if(content.files?.length!==expected.size||content.files.some(file=>!expected.has(file.name)))throw new Error('EDITOR_HELPER_MUST_BE_REMOVED_BEFORE_PUBLICATION');
 const publicFunctions=content.files.filter(file=>file.type==='SERVER_JS').flatMap(file=>(file.functionSet?.values||[]).map(fn=>fn.name)).filter(name=>!name.endsWith('_'));
 if(!publicFunctions.includes('doGet')||!publicFunctions.includes('gesRequest')||publicFunctions.some(name=>!['doGet','gesRequest'].includes(name)))throw new Error('UNEXPECTED_PUBLIC_RPC_FUNCTION');
 return {files:content.files.length,publicFunctions};
}
export function localRuntime(){return runtimeFiles.map(file=>({name:file.replace(/\.(?:gs|html|json)$/,''),type:file.endsWith('.gs')?'SERVER_JS':file.endsWith('.html')?'HTML':'JSON',source:fs.readFileSync(path.join(sparkRoot,'generated',file),'utf8')}));}
async function claspModule(){
 const cache=process.platform==='win32'?path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local'),'npm-cache','_npx'):path.join(os.homedir(),'.npm','_npx');
 for(const entry of fs.readdirSync(cache)){const base=path.join(cache,entry,'node_modules','@google','clasp'),manifest=path.join(base,'package.json');if(!fs.existsSync(manifest))continue;const metadata=JSON.parse(fs.readFileSync(manifest,'utf8'));if(metadata.name==='@google/clasp'&&metadata.version==='3.4.1')return import(pathToFileURL(path.join(base,'build','src','auth','auth.js')));}
 throw new Error('PINNED_CLASP_NOT_AVAILABLE');
}
export async function appsScriptProject(){
 const link=JSON.parse(fs.readFileSync(path.join(sparkRoot,'generated','.clasp.json'),'utf8')),checkpoint=JSON.parse(fs.readFileSync(path.join(sparkRoot,'.state','publication-status.json'),'utf8'));
 if(checkpoint.projectId!=='monges-4fb7c'||checkpoint.scriptId!==link.scriptId||!/^[A-Za-z0-9_-]{20,200}$/.test(link.scriptId))throw new Error('WRONG_APPS_SCRIPT_PROJECT');
 const {initAuth,getUserInfo}=await claspModule(),{credentials}=await initAuth({authFilePath:path.join(sparkRoot,'.state','clasp-auth.json')});
 if(!credentials)throw new Error('MISSING_DEDICATED_CLASP_CREDENTIALS');
 const identity=await getUserInfo(credentials);
 if(identity?.email!=='pruebassmpt@gmail.com')throw new Error('WRONG_APPS_SCRIPT_ACCOUNT');
 const base='https://script.googleapis.com/v1/projects/'+link.scriptId;
 async function request(suffix,method='GET',data){
  let status;
  try{
   const {token}=await credentials.getAccessToken();if(!token)throw new Error('MISSING_ACCESS_TOKEN');
   const response=await fetch(base+suffix,{method,headers:{Authorization:'Bearer '+token,...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(method==='PUT'?90000:30000)});
   status=response.status;if(!response.ok)throw new Error('PROVIDER_REQUEST_FAILED');
   return await response.json();
  }catch{throw new Error('APPS_SCRIPT_HTTP_'+(status||'UNAVAILABLE'));}
 }
 const metadata=await request('');if(metadata.creator?.email!==identity.email)throw new Error('UNEXPECTED_SCRIPT_CREATOR');
 return {scriptId:link.scriptId,account:identity.email,content:(version)=>{if(version!==undefined&&(!Number.isSafeInteger(version)||version<1))throw new Error('INVALID_SCRIPT_VERSION');return request('/content'+(version===undefined?'':'?versionNumber='+version));},deployments:()=>request('/deployments'),upload:files=>request('/content','PUT',{files}),
  async processes(){try{return(await credentials.request({url:'https://script.googleapis.com/v1/processes:listScriptProcesses',params:{scriptId:link.scriptId,pageSize:50,'scriptProcessFilter.functionName':'doGet'},timeout:30000})).data;}catch(error){throw new Error('PROCESS_HISTORY_HTTP_'+(error.response?.status||'UNAVAILABLE'));}}
  ,async deployVersion(version,description='Rendimiento MonGES; sin cambios de correo ni reglas'){
   const file=path.join(sparkRoot,'.state','google-deployment.json'),record=JSON.parse(fs.readFileSync(file,'utf8'));
   if(record.scriptId!==link.scriptId||record.projectId!=='monges-4fb7c'||!/^[\w-]{30,200}$/.test(record.deploymentId))throw new Error('DEPLOYMENT_RECORD_MISMATCH');
   if(version===undefined){assertPublishable(await request('/content'));version=(await request('/versions','POST',{description})).versionNumber;}
   if(!Number.isSafeInteger(version)||version<1)throw new Error('INVALID_VERSION');
   assertPublishable(await request('/content?versionNumber='+version));
   await request('/deployments/'+record.deploymentId,'PUT',{deploymentConfig:{versionNumber:version,manifestFileName:'appsscript',description}});
   record.versionNumber=version;record.recordedAt=new Date().toISOString();fs.writeFileSync(file,JSON.stringify(record,null,2));return record;
  }
  ,async minimalAccessProbe(){
   // A separate, fixed static project: no Firebase, secrets, RPC or admin tools.
   // Persist each identifier before continuing, preventing duplicate resources.
   const recordFile=path.join(sparkRoot,'.state','minimal-access-probe.json');
   let record=fs.existsSync(recordFile)?JSON.parse(fs.readFileSync(recordFile,'utf8')):{account:identity.email,title:'MonGES - prueba aislada de acceso',marker:'MONGES_ACCESS_PROBE_OK'};
   if(record.account!==identity.email||record.marker!=='MONGES_ACCESS_PROBE_OK')throw new Error('UNEXPECTED_PROBE_PROJECT');
   const save=()=>fs.writeFileSync(recordFile,JSON.stringify(record,null,2),{mode:0o600});
   async function probeRequest(url,method='GET',data){try{return(await credentials.request({url,method,timeout:30000,...(data?{data}:{})})).data;}catch(e){throw new Error('PROBE_HTTP_'+(e.response?.status||'UNAVAILABLE'));}}
   if(record.creationUncertain)throw new Error('PROBE_CREATION_UNCERTAIN_REVIEW_BEFORE_RETRY');
   if(!record.scriptId){record.creationUncertain=true;save();const created=await probeRequest('https://script.googleapis.com/v1/projects','POST',{title:record.title});record.scriptId=created.scriptId;record.creationUncertain=false;save();}
   if(record.scriptId===link.scriptId)throw new Error('PROBE_MUST_BE_ISOLATED');
   const probeBase='https://script.googleapis.com/v1/projects/'+record.scriptId;
   if(!record.versionNumber){
    const files=[{name:'appsscript',type:'JSON',source:JSON.stringify({timeZone:'America/Santiago',runtimeVersion:'V8',exceptionLogging:'NONE',oauthScopes:[],webapp:{executeAs:'USER_DEPLOYING',access:'ANYONE_ANONYMOUS'}})},{name:'Code',type:'SERVER_JS',source:'function doGet(){console.log("MONGES_ACCESS_PROBE_OK");return HtmlService.createHtmlOutput("<!doctype html><html><head><meta charset=utf-8><title>Prueba aislada MonGES</title></head><body><h1>MONGES_ACCESS_PROBE_OK</h1><p>Prueba de acceso. Sin datos, autenticacion ni operaciones administrativas.</p></body></html>");}'}];
    await probeRequest(probeBase+'/content','PUT',{files});const saved=await probeRequest(probeBase+'/content');if(saved.files.length!==2||!files.every(f=>saved.files.some(s=>s.name===f.name&&s.source===f.source)))throw new Error('PROBE_SOURCE_NOT_VERIFIED');
    const version=await probeRequest(probeBase+'/versions','POST',{description:'Prueba estatica aislada; sin datos ni servicios externos'});record.versionNumber=version.versionNumber;save();
   }
   if(!record.deploymentId){
    const existing=await probeRequest(probeBase+'/deployments');let deployment=existing.deployments?.find(d=>d.deploymentConfig?.versionNumber===record.versionNumber);
    if(!deployment)deployment=await probeRequest(probeBase+'/deployments','POST',{versionNumber:record.versionNumber,manifestFileName:'appsscript',description:'Prueba estatica aislada de acceso'});
    record.deploymentId=deployment.deploymentId;record.url=deployment.entryPoints?.find(e=>e.entryPointType==='WEB_APP')?.webApp?.url;
    if(!record.url||!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(record.url))throw new Error('PROBE_URL_NOT_VERIFIED');save();
   }
   return record;
  }
 };
}

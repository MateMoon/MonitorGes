import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID,createHash,createHmac} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const base=new URL('../',import.meta.url);
export const project='demo-ges-spark';
if(process.env.GCLOUD_PROJECT!==project||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9199')throw new Error('Solo se admite el proyecto demo Spark y ambos emuladores loopback.');
export function runtime(at='2026-11-27T12:00:00Z', options={}){
  let instant=at;const properties={GES_PROJECT_ID:project,GES_WEB_API_KEY:'demo-key',GES_SESSION_KEY:Buffer.alloc(32,23).toString('base64url'),GES_MAIL_MODE:'SIMULACION',GES_AUTOMATION_ENABLED:'false',GES_EMAIL_AUTHORIZED:'false',GES_INCLUDE_IDENTIFIERS:'false'},triggers=[];
  class Clock extends Date{constructor(...args){super(...(args.length?args:[instant]));}static now(){return Date.now();}}
  const utilities={DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},getUuid:randomUUID,sleep:ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms),computeDigest:(_algo,text)=>Array.from(createHash('sha256').update(text).digest()),computeHmacSha256Signature:(text,key)=>Array.from(createHmac('sha256',key).update(text).digest()),base64EncodeWebSafe:bytes=>Buffer.from(bytes).toString('base64url'),base64DecodeWebSafe:s=>Array.from(Buffer.from(s,'base64url')),newBlob:bytes=>({getDataAsString:()=>Buffer.from(bytes).toString('utf8')}),formatDate(date,_zone,format){
    const v=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));return format==='HH:mm'?`${v.hour}:${v.minute}`:`${v.year}-${v.month}-${v.day}`;
  }};
  let mailCalls=0,quota=100,failCollection=null;
  const context=vm.createContext({Date:Clock,Intl,console:{log:()=>{}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties[k]??null,setProperty:(k,v)=>{properties[k]=v},deleteProperty:k=>{delete properties[k]}})},Utilities:utilities,
    Session:{getEffectiveUser:()=>({getEmail:()=> 'pruebassmpt@gmail.com'}),getActiveUser:()=>({getEmail:()=> 'pruebassmpt@gmail.com'})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
    MailApp:{getRemainingDailyQuota:()=>quota,sendEmail:()=>{mailCalls++;throw new Error('El arnés prohíbe todo correo real');}},
    ScriptApp:{getOAuthToken:()=> 'owner',AuthMode:{FULL:'FULL'},getAuthorizationInfo:()=>({getAuthorizationStatus:()=> 'NOT_REQUIRED'}),WeekDay:{MONDAY:'MONDAY'},getProjectTriggers:()=>triggers,
      deleteTrigger:t=>{const i=triggers.indexOf(t);if(i>=0)triggers.splice(i,1);},newTrigger(name){const id=randomUUID(),schedule={};const trigger={getHandlerFunction:()=>name,getUniqueId:()=>id,getEventType:()=> 'CLOCK',schedule};const chain={};for(const method of ['timeBased','onWeekDay','atHour','inTimezone','everyHours','everyDays','everyWeeks','after'])chain[method]=value=>{schedule[method]=value;return chain;};chain.create=()=>{triggers.push(trigger);return trigger;};return chain;}},
    UrlFetchApp:{fetchAll(requests){
      const jobs=requests.map(r=>{if(!r.url.startsWith('https://firestore.googleapis.com/v1/'))throw Error('EXTERNAL_BATCH_FORBIDDEN');return {url:r.url.replace('https://firestore.googleapis.com','http://127.0.0.1:8180'),options:{method:r.method,headers:{'Content-Type':r.contentType,...r.headers},body:r.payload}}});
      const result=spawnSync(process.execPath,[fileURLToPath(new URL('../prototypes/spark-apps-script/scripts/fetch-batch-worker.mjs',base))],{input:JSON.stringify(jobs),encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024});
      if(result.status!==0)throw Error('EMULATOR_BATCH_FAILED');return JSON.parse(result.stdout).map(r=>({getResponseCode:()=>r.status,getContentText:()=>r.text}));
    },fetch(url,options){
      if(failCollection&&url.endsWith(':runQuery')&&JSON.parse(options.payload||'{}').structuredQuery?.from?.[0]?.collectionId===failCollection){failCollection=null;throw Object.assign(new Error('Fallo ficticio de lectura'),{code:'REPORT_SNAPSHOT_CHANGED'});}
      let local;if(url.startsWith('https://firestore.googleapis.com/v1/'))local=url.replace('https://firestore.googleapis.com','http://127.0.0.1:8180');else if(url.startsWith('https://identitytoolkit.googleapis.com/v1/'))local=url.replace('https://identitytoolkit.googleapis.com','http://127.0.0.1:9199/identitytoolkit.googleapis.com');else throw new Error('Destino externo prohibido');
      const response=spawnSync(process.execPath,[fileURLToPath(new URL('../prototypes/spark-apps-script/scripts/fetch-worker.mjs',base))],{input:JSON.stringify({url:local,options:{method:options.method,headers:{'Content-Type':options.contentType,...options.headers},...(options.payload!==undefined?{body:options.payload}:{})}}),encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024});
      if(response.status!==0)throw new Error('EMULATOR_UNAVAILABLE');const result=JSON.parse(response.stdout);return {getResponseCode:()=>result.status,getContentText:()=>result.text};
    }}
  });
  for(const name of ['Firestore.gs','Auth.gs','Services.gs','Runtime.gs','Automation.gs'])vm.runInContext(name==='Services.gs'&&options.servicesSource?options.servicesSource:fs.readFileSync(new URL('generated/'+name,base),'utf8'),context,{filename:name});
  const plain=value=>JSON.parse(JSON.stringify(value)),diagnostics=[];
  context.gesInit_();context.GES_PLATFORM.diagnostics=e=>diagnostics.push(String(e.stack));
  return {request:input=>plain(context.gesRequest(JSON.stringify(input))),bootstrap:input=>{properties.GES_BOOTSTRAP_JSON=JSON.stringify({...input,confirmation:'CREAR_ADMIN_EN_'+project});return plain(context.crearPrimerAdministrador_());},weekly:()=>plain(context.simularInformeSemanal_()),scheduled:()=>plain(context.ejecutarInformeSemanal_()),install:()=>plain(context.instalarActivadores_()),cleanup:()=>context.mantenimientoGes_(),clock:value=>{instant=value},failQuery:value=>{failCollection=value},properties,triggers,diagnostics,get mailCalls(){return mailCalls;},set quota(value){quota=value},context};
}

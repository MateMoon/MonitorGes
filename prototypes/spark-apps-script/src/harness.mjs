import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const base=fileURLToPath(new URL('../',import.meta.url));
export const project='demo-ges-apps-script';
if(process.env.GCLOUD_PROJECT!==project||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9199')throw new Error('El prototipo solo admite su proyecto demo y ambos emuladores locales.');
export function harness(at='2026-11-27T12:00:00Z'){
  let instant=at;
  class Clock extends Date{constructor(...args){super(...(args.length?args:[instant]));}static now(){return Date.now();}}
  const props={GES_PROJECT_ID:project,GES_WEB_API_KEY:'demo-key',GES_MODE:'SIMULACION'};
  const utilities={DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},getUuid:randomUUID,computeDigest:(_algo,text)=>Array.from(createHash('sha256').update(text).digest()),base64DecodeWebSafe:s=>Array.from(Buffer.from(s,'base64url')),newBlob:bytes=>({getDataAsString:()=>Buffer.from(bytes).toString('utf8')}),formatDate(date,_zone,format){
    const values=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));return format==='HH:mm'?`${values.hour}:${values.minute}`:`${values.year}-${values.month}-${values.day}`;
  }};
  const context=vm.createContext({Date:Clock,console:{log:()=>{}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})},Utilities:utilities,ScriptApp:{getOAuthToken:()=> 'owner'},UrlFetchApp:{fetch(url,options){
    let local;
    if(url.startsWith('https://firestore.googleapis.com/v1/'))local=url.replace('https://firestore.googleapis.com','http://127.0.0.1:8180');
    else if(url.startsWith('https://identitytoolkit.googleapis.com/v1/'))local=url.replace('https://identitytoolkit.googleapis.com','http://127.0.0.1:9199/identitytoolkit.googleapis.com');
    else throw new Error('Ninguna solicitud externa está permitida');
    const response=spawnSync(process.execPath,[path.join(base,'scripts/fetch-worker.mjs')],{input:JSON.stringify({url:local,options:{method:options.method,headers:{'Content-Type':options.contentType,...options.headers},...(options.payload!==undefined?{body:options.payload}:{})}}),encoding:'utf8',windowsHide:true,maxBuffer:4*1024*1024});
    if(response.status!==0)throw new Error('EMULATOR_UNAVAILABLE');const result=JSON.parse(response.stdout);return {getResponseCode:()=>result.status,getContentText:()=>result.text};
  }}});
  for(const file of ['generated/Rules.gs','src/Prototype.gs','src/Adapter.gs'])vm.runInContext(fs.readFileSync(path.join(base,file),'utf8'),context,{filename:file});
  return {call:request=>JSON.parse(JSON.stringify(context.api(JSON.stringify(request)))),weekly:()=>JSON.parse(JSON.stringify(context.weeklyPrototype_())),clock:value=>{instant=value},rules:context.GESRules};
}

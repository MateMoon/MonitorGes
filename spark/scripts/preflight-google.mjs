// Metadata only: no user listing, clinical reads, service enablement or writes.
import fs from 'node:fs';
import {googleSession,targetProject as project} from './google-session.mjs';
process.env.DEBUG='';
const session=await googleSession();
async function get(url){const r=await fetch(url,{headers:{Authorization:'Bearer '+session.accessToken},signal:AbortSignal.timeout(20000)});if(!r.ok)return {status:r.status};return {status:r.status,data:await r.json()};}
const [metadata,billing,database,authentication]=await Promise.all([
 get('https://firebase.googleapis.com/v1beta1/projects/'+project),
 get('https://cloudbilling.googleapis.com/v1/projects/'+project+'/billingInfo'),
 get('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)'),
 get('https://identitytoolkit.googleapis.com/admin/v2/projects/'+project+'/config')
]);
if(metadata.status!==200||metadata.data.projectId!==project)throw new Error('No se pudo verificar el destino MonGes.');
const number=metadata.data.projectNumber;
const apis=Object.fromEntries(await Promise.all(['script.googleapis.com','firestore.googleapis.com','identitytoolkit.googleapis.com','firebasehosting.googleapis.com'].map(async api=>{const r=await get('https://serviceusage.googleapis.com/v1/projects/'+number+'/services/'+api);return [api,r.data?.state||'NO_VERIFICADO_'+r.status];})));
const [release,indexes]=await Promise.all([get('https://firebaserules.googleapis.com/v1/projects/'+project+'/releases/cloud.firestore'),get('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/collectionGroups/-/indexes')]);
let rulesStatus='NO_VERIFICADO_'+release.status;
if(release.data?.rulesetName?.startsWith('projects/'+project+'/rulesets/')){
 const ruleset=await get('https://firebaserules.googleapis.com/v1/'+release.data.rulesetName),files=ruleset.data?.source?.files||[];
 if(ruleset.status===200&&files.length===1){const source=files[0].content.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,''),clauses=[...source.matchAll(/\ballow\s+[^:]+:\s*if\s+([^;]+);/g)];rulesStatus=clauses.length>0&&clauses.every(c=>c[1].trim()==='false')?'DENY_ALL':'REQUIERE_REVISION';}
}
const prepared=JSON.parse(fs.readFileSync(new URL('../../firestore.indexes.json',import.meta.url),'utf8'));
const key=index=>JSON.stringify([index.collectionGroup||index.name?.split('/collectionGroups/')[1]?.split('/')[0],index.queryScope,index.fields.filter(f=>f.fieldPath!=='__name__').map(f=>[f.fieldPath,f.order||f.arrayConfig])]);
const desired=new Set(prepared.indexes.map(key)),remote=indexes.data?.indexes||[],remoteKeys=new Set(remote.map(key));
const indexReview=indexes.status===200?{status:'READ_ONLY',deployed:remote.length,prepared:desired.size,additions:prepared.indexes.filter(i=>!remoteKeys.has(key(i))).length,unexpectedRemote:remote.filter(i=>!desired.has(key(i))).length,notReady:remote.filter(i=>i.state!=='READY').length,paginationPending:!!indexes.data.nextPageToken}:{status:'NO_VERIFICADO_'+indexes.status};
const result={checkedAt:new Date().toISOString(),projectId:project,projectNumber:number,dedicatedAccount:session.email,billingEnabled:billing.data?.billingEnabled??null,billingStatus:billing.status,plan:billing.data?.billingEnabled===false?'SIN_FACTURACION_SPARK':billing.data?.billingEnabled===true?'CON_FACTURACION':'NO_VERIFICADO',database:database.data?.name?.split('/').pop()||null,location:database.data?.locationId||null,type:database.data?.type||null,edition:database.data?.databaseEdition||null,passwordProviderEnabled:authentication.data?.signIn?.email?.enabled??null,apis,rulesStatus,indexReview,mutationsPerformed:false};
const state=new URL('../.state/',import.meta.url);fs.mkdirSync(state,{recursive:true});fs.writeFileSync(new URL('google-preflight.json',state),JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
if(result.billingEnabled!==false||result.location!=='southamerica-west1'||result.database!=='(default)'||result.rulesStatus!=='DENY_ALL'||indexReview.status!=='READ_ONLY'||indexReview.unexpectedRemote||indexReview.paginationPending)process.exitCode=2;

import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {project,runtime} from './harness.mjs';
const require=createRequire(new URL('../../functions/package.json',import.meta.url));
const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore'),{getAuth}=require('firebase-admin/auth');
const app=initializeApp({projectId:project}),db=getFirestore(app),root=fileURLToPath(new URL('../../',import.meta.url)),state=fileURLToPath(new URL('../.state/',import.meta.url));
fs.mkdirSync(state,{recursive:true});
async function snapshot(){
 const docs=[];
 async function collection(ref){const rows=await ref.get();for(const doc of rows.docs){docs.push({path:doc.ref.path,data:doc.data()});for(const sub of await doc.ref.listCollections())await collection(sub);}}
 for(const ref of await db.listCollections())await collection(ref);
 const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
 const users=(await getAuth(app).listUsers()).users.map(u=>({uid:u.uid,email:u.email,disabled:u.disabled})).sort((a,b)=>a.uid.localeCompare(b.uid));
 return {documents:docs.length,users:users.length,hash:createHash('sha256').update(JSON.stringify(canonical({docs:docs.sort((a,b)=>a.path.localeCompare(b.path)),users}))).digest('hex')};
}
try{
 const current=await snapshot();if(current.documents<20||current.users!==4)throw new Error('Instantánea ficticia incompleta');
 if(process.argv[2]==='export'){
  fs.writeFileSync(path.join(state,'expected.json'),JSON.stringify(current));
  const previous=new Set(fs.readdirSync(root).filter(n=>n.startsWith('firebase-export-'))),destination=fs.mkdtempSync(path.join(state,'restart-')),exportPath=path.join(destination,'export');
  const cli=path.join(root,'functions/node_modules/firebase-tools/lib/bin/firebase.js');
  const result=spawnSync(process.execPath,[cli,'emulators:export',exportPath,'--project',project],{cwd:root,env:process.env,windowsHide:true,stdio:'inherit'});
  if(result.status!==0){
   const fresh=fs.readdirSync(root).filter(n=>n.startsWith('firebase-export-')&&!previous.has(n));if(process.platform!=='win32'||fresh.length!==1||fs.existsSync(exportPath))throw new Error('No se pudo exportar la instantánea local');
   const source=path.join(root,fresh[0]),meta=JSON.parse(fs.readFileSync(path.join(source,'firebase-export-metadata.json'),'utf8'));
   if(meta.firestore?.path!=='firestore_export'||meta.auth?.path!=='auth_export')throw new Error('Instantánea incompleta');fs.cpSync(source,exportPath,{recursive:true,errorOnExist:true,force:false});
  }
  fs.writeFileSync(path.join(state,'restart.json'),JSON.stringify({exportPath}));
 }else{
  const expected=JSON.parse(fs.readFileSync(path.join(state,'expected.json'),'utf8'));
  if(JSON.stringify(current)!==JSON.stringify(expected))throw new Error('Cambió el contenido después de reiniciar los emuladores');
  if(runtime('2026-12-14T12:00:00Z').weekly().simulados!==0)throw new Error('Se duplicaron informes después de reiniciar');
  console.log('SPARK: REINICIO, CONTENIDO ÍNTEGRO, AUTH Y DEDUPLICACIÓN APROBADOS');
 }
}finally{await db.terminate();}

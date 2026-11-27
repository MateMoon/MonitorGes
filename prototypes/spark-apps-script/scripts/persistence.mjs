import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {harness,project} from '../src/harness.mjs';
const require=createRequire(new URL('../../../functions/package.json',import.meta.url));
const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore'),{getAuth}=require('firebase-admin/auth');
const app=initializeApp({projectId:project}),db=getFirestore(app);
const base=fileURLToPath(new URL('../',import.meta.url)),root=fileURLToPath(new URL('../../../',import.meta.url));
const folder=path.join(base,'.state');fs.mkdirSync(folder,{recursive:true});
try{
  const catalog=(await db.doc('prototype/catalog').get()).data();
  const reports=(await db.collection('prototypeReports').get()).docs.map(d=>d.data()).sort((a,b)=>a.id.localeCompare(b.id));
  const users=(await getAuth(app).listUsers()).users.map(u=>({uid:u.uid,email:u.email,disabled:u.disabled})).sort((a,b)=>a.uid.localeCompare(b.uid));
  const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
  const digest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
  const current={guarantees:catalog?.garantias.length,reports:reports.length,users:users.length,catalogHash:digest(catalog),reportsHash:digest(reports),usersHash:digest(users)};
  if(current.guarantees!==2||current.reports!==10||current.users!==5)throw new Error('La instantánea ficticia no tiene los resultados esperados');
  if(process.argv[2]==='export'){
    fs.writeFileSync(path.join(folder,'expected.json'),JSON.stringify(current));
    const previous=new Set(fs.readdirSync(root).filter(n=>n.startsWith('firebase-export-')));
    const destination=fs.mkdtempSync(path.join(folder,'restart-')),exportPath=path.join(destination,'export');
    const cli=path.join(root,'functions/node_modules/firebase-tools/lib/bin/firebase.js');
    const result=spawnSync(process.execPath,[cli,'emulators:export',exportPath,'--project',project],{cwd:root,env:process.env,windowsHide:true,stdio:'inherit'});
    if(result.status!==0){
      const fresh=fs.readdirSync(root).filter(n=>n.startsWith('firebase-export-')&&!previous.has(n));
      if(process.platform!=='win32'||fresh.length!==1||fs.existsSync(exportPath))throw new Error('No se pudo exportar la instantánea local');
      const source=path.join(root,fresh[0]),meta=JSON.parse(fs.readFileSync(path.join(source,'firebase-export-metadata.json'),'utf8'));
      if(meta.firestore?.path!=='firestore_export'||meta.auth?.path!=='auth_export')throw new Error('La instantánea está incompleta');
      fs.cpSync(source,exportPath,{recursive:true,errorOnExist:true,force:false});
    }
    fs.writeFileSync(path.join(folder,'restart.json'),JSON.stringify({exportPath}));
  }else{
    const expected=JSON.parse(fs.readFileSync(path.join(folder,'expected.json'),'utf8'));
    if(JSON.stringify(current)!==JSON.stringify(expected))throw new Error('Se perdieron datos durante el reinicio');
    if(harness('2026-12-01T12:00:00Z').weekly().simulated!==0)throw new Error('Se duplicaron informes tras el reinicio');
    console.log('FIRESTORE/AUTH: PERSISTENCIA Y DEDUPLICACIÓN TRAS REINICIAR APROBADAS');
  }
}finally{await db.terminate();}

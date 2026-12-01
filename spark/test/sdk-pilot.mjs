import {createRequire} from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {project} from './harness.mjs'; // refuses any non-loopback configuration
await import('./performance-safety.mjs');
const require=createRequire(new URL('../../functions/package.json',import.meta.url));
const {initializeApp:adminApp}=require('firebase-admin/app'),{getFirestore:adminDb}=require('firebase-admin/firestore'),{getAuth:adminAuth}=require('firebase-admin/auth');
const {initializeApp,deleteApp}=require('firebase/app'),{getAuth,connectAuthEmulator,signInWithEmailAndPassword}=require('firebase/auth');
const {getFirestore,connectFirestoreEmulator,doc,getDoc,setDoc,collection,query,where,limit,getDocs,terminate}=require('firebase/firestore');
const admin=adminApp({projectId:project}),db=adminDb(admin),auth=adminAuth(admin);
const rulesURL=`http://127.0.0.1:8180/emulator/v1/projects/${project}:securityRules`;
async function rules(source){const r=await fetch(rulesURL,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({rules:{files:[{name:'firestore.rules',content:source}]}})});assert.ok(r.ok,await r.text());}
let passed=0;const clients=[];
function client(name){const app=initializeApp({projectId:project,apiKey:'demo-key',authDomain:project+'.firebaseapp.com'},name),a=getAuth(app),d=getFirestore(app);connectAuthEmulator(a,'http://127.0.0.1:9199',{disableWarnings:true});connectFirestoreEmulator(d,'127.0.0.1',8180);clients.push({app,db:d});return {a,d};}
async function denied(action){await assert.rejects(action,e=>e.code==='permission-denied');passed++;}
try{
 await rules(fs.readFileSync(new URL('../pilot/firestore.rules',import.meta.url),'utf8'));
 await db.doc('pilotoLecturas/visible').set({fechaLimite:'2026-12-10',nombre:'Garantia ficticia',allowedUids:['sdk-LECTOR']});
 await db.doc('pilotoLecturas/oculta').set({fechaLimite:'2026-12-11',nombre:'Otra garantia ficticia',allowedUids:[]});
 const anon=client('anon');await denied(getDoc(doc(anon.d,'pilotoLecturas/visible')));
 for(const role of ['ADMIN','COORDINADOR_SOME','PROFESIONAL','LECTOR']){
  const uid='sdk-'+role,email=uid.toLowerCase()+'@example.invalid',password='Solo-Ficticio-SDK!2026';
  await auth.createUser({uid,email,password});await auth.setCustomUserClaims(uid,{gesEpoch:0});
  const ref=db.doc('pilotoPerfiles/'+uid);await ref.set({rol:role,activo:true,authEpoch:0,authChangePending:false});
  const {a,d}=client(role);await signInWithEmailAndPassword(a,email,password);
  assert.ok((await getDoc(doc(d,'pilotoLecturas/visible'))).exists());passed++;
  const q=role==='LECTOR'?query(collection(d,'pilotoLecturas'),where('allowedUids','array-contains',uid),limit(50)):query(collection(d,'pilotoLecturas'),limit(50));
  assert.equal((await getDocs(q)).size,role==='LECTOR'?1:2);passed++;
  await denied(setDoc(doc(d,'pilotoLecturas/visible'),{nombre:'No permitido'}));
  await denied(getDoc(doc(d,'garantias/00000000-0000-4000-8000-000000000001')));
  if(role==='LECTOR'){await denied(getDoc(doc(d,'pilotoLecturas/oculta')));await denied(getDocs(query(collection(d,'pilotoLecturas'),limit(50))));}
  await ref.update({activo:false});await denied(getDoc(doc(d,'pilotoLecturas/visible')));
  await ref.update({activo:true,authEpoch:1});await denied(getDoc(doc(d,'pilotoLecturas/visible')));
 }
 console.log(JSON.stringify({sdkPilotSecurityChecks:passed,emulatorOnly:true,realRulesChanged:false,comparisonTiming:'NOT_MEASURED_SAME_PAYLOAD_NOT_IMPLEMENTED'}));
 fs.writeFileSync(new URL('../.state/sdk-pilot-result.json',import.meta.url),JSON.stringify({checks:passed,emulatorOnly:true,productionReady:false}));
}finally{
 await rules(fs.readFileSync(new URL('../../firestore.rules',import.meta.url),'utf8'));
 for(const c of clients){await terminate(c.db);await deleteApp(c.app);}await db.terminate();
}

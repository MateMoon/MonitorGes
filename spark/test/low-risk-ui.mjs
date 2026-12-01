// Runs only with real loopback Auth/Firestore emulators. No production access.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {runtime,project} from './harness.mjs';
const require=createRequire(new URL('../../functions/package.json',import.meta.url));
const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
const db=getFirestore(initializeApp({projectId:project}));

for(const url of [`http://127.0.0.1:8180/emulator/v1/projects/${project}/databases/(default)/documents`,`http://127.0.0.1:9199/emulator/v1/projects/${project}/accounts`])assert.ok((await fetch(url,{method:'DELETE'})).ok);
const r=runtime(),password='Ficticio-Rendimiento!2026';
const admin=r.bootstrap({username:'rendimiento.admin',nombre:'Administrador ficticio',apellido:'Prueba',email:'perf-admin@example.invalid',password}).id;
function login(run,email){const result=run.request({method:'POST',path:'/api/auth/login',body:{username:email,password}});assert.equal(result.status,200);return result.session;}
const session=login(r,'perf-admin@example.invalid');
const emails=['perf-admin@example.invalid'];
for(const [index,rol]of ['COORDINADOR_SOME','PROFESIONAL','LECTOR'].entries()){
 const email=`perf-${index}@example.invalid`;emails.push(email);
 const result=r.request({method:'POST',path:'/api/usuarios',session,body:{username:'rendimiento.'+index,nombre:'Usuario ficticio',apellido:'Prueba',email,password,rol,activo:true,reglasAsignacion:[{problemaSalud:'Problema ficticio 0',establecimiento:'',tipoGarantia:''}]}});assert.equal(result.status,201);
}
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const dates=['2026-11-01','2026-11-26','2026-11-27','2026-12-04','2026-12-05','2026-12-12','2026-12-13','2026-12-27','2026-12-28'];
let batch=db.batch();let n=0;
for(let i=0;i<5;i++)batch.set(db.doc('pacientes/p-'+i),{id:'p-'+i,nombre:'Paciente ficticio '+i,rutNumero:'5500000'+i,dv:'0',version:1});
for(let c=0;c<7;c++){
 const cat={id:'cat-'+c,problemaSalud:'Problema ficticio '+c,nombreGarantia:'Garantia ficticia',responsable:'Centro ficticio'};batch.set(db.doc('categorias/'+cat.id),cat);
 for(const state of ['SIN_GESTION','EN_GESTION','PENDIENTE_RESOLUCION','CUMPLIDA'])for(const date of dates){const id=uuid(++n);batch.set(db.doc('garantias/'+id),{...cat,id,categoriaId:cat.id,pacienteId:'p-'+n%5,fechaInicio:'2026-10-01',fechaLimite:date,estadoGestion:state,version:1,revisionGestion:0,createdAt:'2026-10-01T12:00:00Z',updatedAt:'2026-10-01T12:00:00Z',gestionadaAt:null,gestionadaPor:null});batch.set(db.doc('estadisticas/'+id),{categoriaId:cat.id,fechaLimite:date,estadoGestion:state,cantidad:1});}
 await batch.commit();batch=db.batch();
}
await db.doc('controles/catalogo').set({version:1});
await db.doc('importaciones/import-ficticia').set({id:'import-ficticia',nombreArchivo:'ficticio.xlsx',fechaImportacion:'2026-11-26T12:00:00Z',estado:'COMPLETADA',registrosLeidos:n,registrosConError:0});
const {startServer}=await import('./browser-server.mjs'),{googleBrowser}=await import('../scripts/google-browser.mjs');process.env.SPARK_SPLIT_TEST='1';const {server,origin}=await startServer();const page=await googleBrowser();
const nav=async(name,label)=>{await page.evaluate(`document.querySelector('nav button[title="${label}"]').click()`);await page.until(`!!document.querySelector('[data-screen="${name}"]:not([hidden])')&&!document.querySelector('[data-screen="${name}"]:not([hidden]) .animate-pulse,[data-screen="${name}"]:not([hidden]) .animate-spin')`,120000)};
try{
 await page.navigate(origin);await page.find(30000,true);await page.until('!!document.querySelector("input[type=password]")');
 await page.evaluate(`(()=>{const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [sel,value]of [['input[autocomplete=username]','perf-admin@example.invalid'],['input[type=password]','Ficticio-Rendimiento!2026']]){const e=document.querySelector(sel);s.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('button[type=submit]').click()})()`);await page.until('!!document.querySelector("main")&&!document.querySelector("input[type=password]")',120000);
 await nav('garantias','Garant\u00edas');
 await page.evaluate(`(()=>{globalThis.__routes=[];const original=window.fetch;window.fetch=(url,opts)=>{if(String(url)==='/rpc'){const req=JSON.parse(opts.body);__routes.push(req.path.split('?')[0]);if(req.path.startsWith('/api/garantias/00000000'))return new Promise(r=>setTimeout(r,1000)).then(()=>original(url,opts));}return original(url,opts)};return true})()`);
 await page.evaluate(`document.querySelector('[data-screen="garantias"] tbody button').click()`);await page.until(`document.body.innerText.includes('Vista de solo lectura')`,1000);assert.equal(await page.evaluate(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Registrar gesti\u00f3n')`),false);await page.until(`!!document.querySelector('section[aria-label="Seguimiento de la garant\u00eda"]')`,120000);console.log('PASS immediate read-only detail, fresh management gate');
 const count=await page.evaluate('__routes.length');await nav('garantias','Garant\u00edas');assert.equal(await page.evaluate('__routes.length'),count);console.log('PASS list return keeps data without RPC');
 await nav('supervision','Supervisi\u00f3n SOME');await page.evaluate(`Array.from(document.querySelectorAll('[role=tab]')).find(b=>b.textContent==='Gestiones y cambios').click()`);await page.until(`!!document.querySelector('section[aria-label="Actividad de supervisi\u00f3n"]')`,120000);
 const before=await page.evaluate(`__routes.filter(p=>p==='/api/supervision/resumen').length`);await page.evaluate(`window.dispatchEvent(new Event('ges:data-invalidated'))`);await page.until(`!document.querySelector('[data-screen="supervision"] [role=tabpanel]:not([hidden]) .animate-spin')`,120000);assert.equal(await page.evaluate(`__routes.filter(p=>p==='/api/supervision/resumen').length`),before);await page.evaluate(`Array.from(document.querySelectorAll('[role=tab]')).find(b=>b.textContent==='Resumen').click()`);await page.until(`__routes.filter(p=>p==='/api/supervision/resumen').length===${before+1}&&!document.querySelector('[data-screen="supervision"] [aria-busy=true]')`,120000);console.log('PASS inactive SOME waits; one refresh on activation');
}finally{await page.close();await new Promise(r=>server.close(r));await db.terminate();}

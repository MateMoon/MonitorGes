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
const audit=db.batch();for(let i=0;i<20;i++){
 const id=uuid(1000+i),garantiaId=uuid(1+i%5),createdAt='2026-11-27T10:00:00Z';
 audit.set(db.doc('eventos/'+id),{id,garantiaId,createdAt,secuencia:i,usuarioId:admin,autorNombre:'Usuario ficticio',tipo:'GESTION'});
 audit.set(db.doc('resolucionesImportacion/'+id),{id,garantiaResultadoId:garantiaId,createdAt,decision:'MISMA',justificacion:'Ensayo ficticio',usuario:{id:admin,nombre:'Usuario ficticio'},origen:{importacionId:'import-ficticia',hoja:'Ficticia',numeroFila:i+1}});
}await audit.commit();

const rows=[];
for(let sample=0;sample<3;sample++){
 const run=runtime();
 function measure(name,path,body){const started=performance.now();const result=run.request({method:body?'POST':'GET',path,session:token,body});assert.equal(result.status,200);const calls=run.context.gesPerformance_.calls;rows.push({sample,name,ms:Math.round(performance.now()-started),http:calls.length,firestore:calls.filter(c=>c.provider==='firestore').length,body:result.body});return result;}
 let token;token=measure('login','/api/auth/login',{username:'perf-admin@example.invalid',password}).session;
 for(const [name,path] of [['dashboard','/api/dashboard'],['options','/api/garantias/opciones-filtros'],['list','/api/garantias?estado=vencida,critica,proxima,atencion,normal&limit=12'],['detail','/api/garantias/'+uuid(1)],['someSummary','/api/supervision/resumen'],['someResponsibilities','/api/supervision/responsabilidades'],['someActivity','/api/supervision/eventos']])measure(name,path);
}
const phase=process.argv.includes('--after')?'after':'before';fs.writeFileSync(new URL('../.state/low-risk/'+phase+'.json',import.meta.url),JSON.stringify(rows));console.log(JSON.stringify(rows.map(({body,...r})=>r)));if(phase==='after'){const before=JSON.parse(fs.readFileSync(new URL('../.state/low-risk/before.json',import.meta.url)));const clean=x=>JSON.stringify(x,(k,v)=>['generadoAt','expiresAt','cacheScope','revision'].includes(k)?undefined:typeof v==='string'?v.replace(/(?!00000000)[0-9a-f]{8}-[0-9a-f-]{27}/g,'ACTOR'):v);for(let i=0;i<rows.length;i++)if(rows[i].name!=='login')assert.equal(clean(rows[i].body),clean(before[i].body),rows[i].name);}await db.terminate();

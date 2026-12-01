// Runs only with real loopback Auth/Firestore emulators. No production access.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {runtime,project} from './harness.mjs';
const require=createRequire(new URL('../../functions/package.json',import.meta.url));
const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
const db=getFirestore(initializeApp({projectId:project}));
const baseline=fs.readFileSync(new URL('../.state/perf-baseline/Services.gs',import.meta.url),'utf8');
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
function meter(run,path,token){
 const calls=[];const original=run.context.gesHttp_;
 run.context.gesHttp_=function(url,method,body,privileged){const start=performance.now(),response=original(url,method,body,privileged);if(url.startsWith('https://firestore.googleapis.com/')){const rows=Array.isArray(response.data)?response.data:[];const returned=rows.filter(x=>x.document||x.found).length;calls.push({action:url.split(':').at(-1),ms:performance.now()-start,returned,missing:rows.filter(x=>x.missing).length,writes:body?.writes?.length||0,query:url.endsWith(':runQuery'),aggregation:url.endsWith(':runAggregationQuery')});}return response;};
 const start=performance.now(),result=run.request({method:'GET',path,session:token}),wallMs=performance.now()-start;
 run.context.gesHttp_=original;assert.equal(result.status,200,JSON.stringify(result.body));
 return {body:result.body,metrics:{http:calls.length,counts:calls.filter(c=>c.aggregation).length,returnedDocuments:calls.reduce((s,c)=>s+c.returned,0),readLowerBound:calls.reduce((s,c)=>s+c.returned+c.missing+(c.query&&!c.returned?1:0)+(c.aggregation?1:0),0),writes:calls.reduce((s,c)=>s+c.writes,0),firestoreMs:Math.round(calls.reduce((s,c)=>s+c.ms,0)),wallMs:Math.round(wallMs)}};
}
const output=[];
for(const [index,email]of emails.entries()){
 const old=runtime(undefined,{servicesSource:baseline}),current=runtime(),ot=login(old,email),nt=login(current,email);
 const paths=['/api/dashboard','/api/garantias?estado=vencida,critica,proxima,atencion,normal&fechaLimiteDesde=2026-11-26&fechaLimiteHasta=2026-12-27'];
 if(index<2)paths.push('/api/supervision/resumen','/api/supervision/eventos','/api/calidad-datos/decisiones');
 for(const path of paths){const a=meter(old,path,ot),b=meter(current,path,nt);assert.deepEqual(b.body,a.body,path);output.push({role:['ADMIN','COORDINADOR_SOME','PROFESIONAL','LECTOR'][index],path,before:a.metrics,after:b.metrics});}
 if(index===3){assert.equal(current.request({method:'GET',path:'/api/supervision/resumen',session:nt}).status,403);assert.equal(current.request({method:'GET',path:'/api/calidad-datos/decisiones',session:nt}).status,403);}
 for(const at of ['2026-11-28T02:59:00Z','2026-11-28T03:01:00Z']){old.clock(at);current.clock(at);assert.deepEqual(meter(current,'/api/dashboard',nt).body,meter(old,'/api/dashboard',ot).body);}
}
fs.writeFileSync(new URL('../.state/performance-comparison.json',import.meta.url),JSON.stringify({environment:'LOOPBACK_EMULATORS',patients:5,guarantees:n,samplesPerRoute:1,readLowerBoundNotBilling:true,output},null,2));
console.log(JSON.stringify(output));await db.terminate();

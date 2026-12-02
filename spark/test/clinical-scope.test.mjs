// Real Auth/Firestore emulators only; every account and record is fictitious.
import {before,after,test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {createRequire} from 'node:module';
import {runtime,project} from './harness.mjs';
const require=createRequire(new URL('../../functions/package.json',import.meta.url));const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');const db=getFirestore(initializeApp({projectId:project}));
const r=runtime(),password='Ficticio-Alcance!2026',users={},tokens={};let adminToken,guarantees=[],pending=[];
const headers=['Problema de salud','RUT','DV','Nombre','Fecha de Inicio','Fecha Limite','Dias que faltan para el Vencimiento de la Garantia','Nombre de la garantia','Responsable de la garantia'];
const dv=n=>{let sum=0,f=2;for(const c of [...n].reverse()){sum+=Number(c)*f;f=f===7?2:f+1;}const d=11-sum%11;return d===11?'0':d===10?'K':String(d);};
const row=(n,problem='Problema A ficticio',center='Centro A ficticio',type='Tipo A ficticio',start='2026-11-01',limit='2026-12-04')=>[problem,String(n),dv(String(n)),'Paciente ficticio '+n,start,limit,0,type,center];
const rows=[row(55000101),row(55000102,'Problema B ficticio','Centro B ficticio','Tipo B ficticio'),row(55000103,'Problema A ficticio','Centro B ficticio'),row(55000104,'Sin asignacion ficticia','Centro C ficticio','Tipo C ficticio')];
const rule=(problem='',center='',type='')=>({problemaSalud:problem,establecimiento:center,tipoGarantia:type});
const file=rows=>({filename:'alcance-ficticio.xlsx',matrix:[headers,...rows],sheet:'Prueba ficticia',date1904:false});
const call=(path,token=adminToken,body,method=body?'POST':'GET')=>r.request({method,path,session:token,...(body?{body}:{})});
const ok=(res,status=200)=>{assert.equal(res.status,status,JSON.stringify(res.body)+' '+r.diagnostics.at(-1));return res.body;};
function upload(rows,token=adminToken){const id=randomUUID();let result;do{result=r.request({method:'POST',path:'/api/importaciones',session:token,requestId:id,file:file(rows)});}while(result.status===202);return result;}
const login=name=>{const result=call('/api/auth/login',null,{username:users[name].email,password});ok(result);tokens[name]=result.session;return result.session;};
before(async()=>{
 for(const url of [`http://127.0.0.1:8180/emulator/v1/projects/${project}/databases/(default)/documents`,`http://127.0.0.1:9199/emulator/v1/projects/${project}/accounts`])assert.ok((await fetch(url,{method:'DELETE'})).ok);
 r.bootstrap({username:'admin.scope',nombre:'Admin ficticio',apellido:'Prueba',email:'scope-admin@example.invalid',password});adminToken=call('/api/auth/login',null,{username:'scope-admin@example.invalid',password}).session;
 for(const [name,rol,rules]of [['coordA','COORDINADOR_SOME',[rule('Problema A ficticio','Centro A ficticio')]],['coordB','COORDINADOR_SOME',[rule('Problema B ficticio')]],['coordNone','COORDINADOR_SOME',[]],['prof','PROFESIONAL',[]],['lector','LECTOR',[rule('Problema A ficticio','Centro B ficticio')]]]){users[name]=ok(call('/api/usuarios',adminToken,{username:'scope.'+name,nombre:'Usuario ficticio '+name,apellido:'Prueba',email:name.toLowerCase()+'@example.invalid',password,rol,activo:true,recibirInformeAutomatico:true,reglasAsignacion:rules}),201).data;login(name);}
 ok(upload(rows),201);guarantees=ok(call('/api/garantias')).data;
 for(const g of guarantees)ok(call('/api/garantias/'+g.id+'/gestion',adminToken,{tipoActuacion:'CITACION',comentario:'Gestion ficticia de alcance',revisionGestion:0}));
});
after(async()=>db.terminate());
const ownA=()=>guarantees.find(g=>g.paciente.rut.startsWith('55000101-'));
const ownB=()=>guarantees.find(g=>g.paciente.rut.startsWith('55000102-'));
test('ADMIN global; coordinadores y LECTOR solo asignaciones; PROFESIONAL conserva politica actual',()=>{
 assert.equal(ok(call('/api/garantias')).pagination.total,4);
 for(const name of ['coordA','coordB','lector'])assert.equal(ok(call('/api/garantias',tokens[name])).pagination.total,1,name);
 assert.equal(ok(call('/api/garantias',tokens.coordNone)).pagination.total,0);
 assert.equal(ok(call('/api/garantias',tokens.prof)).pagination.total,4);
});
test('Dashboard, urgentes, SOME y filtros no incluyen otra responsabilidad',()=>{
 for(const name of ['coordA','coordB']){
  const token=tokens[name],expected=name==='coordA'?ownA():ownB();
  assert.equal(ok(call('/api/dashboard',token)).data.total,1);
  assert.deepEqual(ok(call('/api/dashboard',token)).data.garantiasUrgentes.map(g=>g.id),[expected.id]);
  assert.equal(ok(call('/api/supervision/resumen',token)).data.indicadores.totalGarantias,1);
  assert.deepEqual(ok(call('/api/supervision/eventos',token)).data.eventos.map(e=>e.garantia.id),[expected.id]);
  assert.equal(ok(call('/api/garantias?limit=1&page=2',token)).data.length,0);
 }
 assert.equal(ok(call('/api/garantias?nombre=55000102',tokens.coordA)).pagination.total,0);
 assert.equal(ok(call('/api/garantias?rut=55000102-'+dv('55000102'),tokens.coordA)).pagination.total,0);
 assert.equal(ok(call('/api/garantias?fechaLimiteDesde=2026-12-04&fechaLimiteHasta=2026-12-04',tokens.coordA)).pagination.total,1);
 assert.deepEqual(ok(call('/api/garantias/opciones-filtros',tokens.coordA)).data.responsables,['Centro A ficticio']);
 for(const token of [tokens.prof,tokens.lector])assert.equal(call('/api/supervision/resumen',token).status,403);
});
test('IDs directos y escrituras manipuladas fuera de alcance son rechazadas',()=>{
 for(const token of [tokens.coordA,tokens.coordNone,tokens.lector]){
  assert.equal(call('/api/garantias/'+ownB().id,token).status,404);
  for(const [suffix,body]of [['gestion',{tipoActuacion:'CITACION',comentario:'No autorizado',revisionGestion:1}],['estado-gestion',{estadoGestion:'PENDIENTE_RESOLUCION',revisionGestion:1}],['reabrir',{motivo:'No autorizado',revisionGestion:1}]])assert.ok([403,404].includes(call('/api/garantias/'+ownB().id+'/'+suffix,token,body).status),suffix);
 }
 assert.equal(call('/api/usuarios/'+users.coordA.id,tokens.coordA,{nombre:users.coordA.nombre,email:users.coordA.email,rol:'ADMIN',activo:true,reglasAsignacion:[rule('Problema B ficticio')]},'PUT').status,403);
});
test('importacion y comparacion fuera de alcance no escriben ni revelan candidatas',async()=>{
 const count=(await db.collection('importaciones').get()).size;
 assert.equal(upload([rows[0],rows[1]],tokens.coordA).status,403);
 const preview=r.request({method:'POST',path:'/api/importaciones/comparar',session:tokens.coordA,file:file([rows[1]])});assert.equal(preview.status,403);
 assert.equal((await db.collection('importaciones').get()).size,count);
});
test('informes usan responsabilidades del coordinador y no habilitan cuentas sin reglas',async()=>{
 const user=(await db.doc('usuarios/'+users.coordA.id).get()).data();const report=r.context.GesServices.reportRows(user,'2026-11-27');assert.deepEqual(Array.from(report,g=>g.id),[ownA().id]);
 const empty=(await db.doc('usuarios/'+users.coordNone.id).get()).data();assert.notEqual(r.context.GesServices.recipientEligibility({...empty,tipos:[]}),null);
});
test('Calidad filtra filas, comparaciones, decisiones e historial; conserva MISMA, ACTUALIZAR y DISTINTA',()=>{
 ok(upload([row(55000102,'Problema B ficticio','Centro B ficticio','Tipo B ficticio','2026-11-03'),row(55000102,'Problema B ficticio','Centro B ficticio','Tipo B ficticio','2026-11-04'),row(55000102,'Problema B ficticio','Centro B ficticio','Tipo B ficticio','2026-11-05'),row(55000101,'Problema A ficticio','Centro A ficticio','Tipo A ficticio','2026-11-03')]),201);
 const all=ok(call('/api/calidad-datos/pendientes')).data,b=ok(call('/api/calidad-datos/pendientes',tokens.coordB));
 assert.equal(b.pendientesTotales,3);assert.equal(ok(call('/api/calidad-datos/pendientes',tokens.coordA)).pendientesTotales,1);assert.equal(ok(call('/api/calidad-datos/pendientes',tokens.coordNone)).pendientesTotales,0);
 const outside=all.find(p=>p.problemaSalud==='Problema A ficticio');assert.equal(call('/api/calidad-datos/pendientes/'+outside.id,tokens.coordB).status,404);
 assert.equal(call('/api/calidad-datos/pendientes/'+outside.id+'/resolver',tokens.coordB,{decision:'DISTINTA',confirmaDistintaDeTodas:true,version:1,solicitudId:randomUUID(),huellaRevision:'0'.repeat(64),justificacion:'Solicitud manipulada ficticia'}).status,404);
 for(const [index,kind]of ['MISMA','ACTUALIZAR','DISTINTA'].entries()){
  const p=b.data[index],review=ok(call('/api/calidad-datos/pendientes/'+p.id,tokens.coordB)).data;
  const body={decision:kind==='DISTINTA'?'DISTINTA':'MISMA',...(kind==='DISTINTA'?{confirmaDistintaDeTodas:true}:{garantiaExistenteId:ownB().id}),...(kind==='ACTUALIZAR'?{actualizarDatos:true}:{}),version:review.version,huellaRevision:review.huellaRevision,solicitudId:randomUUID(),justificacion:'Revision ficticia dentro de responsabilidades'};
  const result=ok(call('/api/calidad-datos/pendientes/'+p.id+'/resolver',tokens.coordB,body));assert.equal(result.data.resolucion.decision,body.decision);
  assert.equal(ok(call('/api/calidad-datos/pendientes/'+p.id+'/resolver',tokens.coordB,body)).data.repetida,true);
 }
 assert.equal(ok(call('/api/calidad-datos/decisiones',tokens.coordB)).pagination.total,3);assert.equal(ok(call('/api/calidad-datos/decisiones',tokens.coordA)).pagination.total,0);
 assert.ok(ok(call('/api/supervision/eventos',tokens.coordB)).data.eventos.every(e=>e.garantia.problemaSalud==='Problema B ficticio'));
 assert.equal(ok(call('/api/garantias/'+ownB().id,tokens.coordB)).data.estadoGestion,'EN_GESTION');
});
test('Coordinador importa su alcance; historial no expone otras nominas; paciente transversal exige ADMIN',async()=>{
 ok(upload([row(55000110)],tokens.coordA),201);assert.equal(ok(call('/api/importaciones',tokens.coordA)).pagination.total,1);
 ok(upload([row(55000111,'Problema B ficticio','Centro B ficticio','Tipo B ficticio')]),201);
 const before=(await db.collection('importaciones').get()).size;assert.equal(upload([row(55000111)],tokens.coordA).status,403);assert.equal((await db.collection('importaciones').get()).size,before);
});
test('historial busca eventos propios aunque los 100 mas recientes sean de otra responsabilidad',async()=>{
 const batch=db.batch();for(let i=0;i<105;i++){const id=randomUUID();batch.set(db.doc('eventos/'+id),{id,garantiaId:ownB().id,secuencia:100+i,tipo:'ACTUACION',tipoActuacion:'CITACION',comentario:'Evento ficticio fuera de alcance',estadoAnterior:'EN_GESTION',estadoNuevo:'EN_GESTION',respaldo:null,usuarioId:users.coordB.id,autorNombre:'Autor ficticio',createdAt:'2026-11-28T12:00:00Z'});}await batch.commit();
 const events=ok(call('/api/supervision/eventos',tokens.coordA)).data.eventos;assert.ok(events.length>0);assert.ok(events.every(e=>e.garantia.problemaSalud==='Problema A ficticio'&&e.garantia.establecimiento==='Centro A ficticio'));
});
test('comparador de Calidad bloquea familias con otra candidata fuera de responsabilidad',()=>{
 const ownPending=ok(call('/api/calidad-datos/pendientes',tokens.coordA)).data.find(p=>p.numeroFila);
 ok(upload([row(55000101,'Problema A ficticio','Centro B ficticio','Tipo A ficticio','2026-11-07')]),201);
 const candidate=ok(call('/api/calidad-datos/pendientes')).data.find(p=>p.nombre==='Paciente ficticio 55000101'&&p.id!==ownPending.id);
 const review=ok(call('/api/calidad-datos/pendientes/'+candidate.id)).data;
 ok(call('/api/calidad-datos/pendientes/'+candidate.id+'/resolver',adminToken,{decision:'DISTINTA',confirmaDistintaDeTodas:true,version:review.version,huellaRevision:review.huellaRevision,solicitudId:randomUUID(),justificacion:'Episodio ficticio transversal revisado por ADMIN'}));
 assert.equal(call('/api/calidad-datos/pendientes/'+ownPending.id,tokens.coordA).status,404);
 assert.ok(ok(call('/api/calidad-datos/decisiones',tokens.coordA)).data.every(d=>d.garantia.establecimiento==='Centro A ficticio'));
});
test('responsabilidades no permiten autoasignarse y el ADMIN revoca sesiones previas al cambiarlas',()=>{
 const staff=ok(call('/api/supervision/responsabilidades')).data.funcionarios.find(u=>u.id===users.coordA.id);
 const body={reglasAsignacion:[rule('Problema B ficticio')],revision:staff.revision};
 assert.equal(call('/api/supervision/responsabilidades/'+staff.id,tokens.coordA,body,'PUT').status,403);
 ok(call('/api/supervision/responsabilidades/'+staff.id,adminToken,body,'PUT'));
 assert.equal(call('/api/auth/me',tokens.coordA).status,401);login('coordA');assert.ok(ok(call('/api/garantias',tokens.coordA)).data.every(g=>g.problemaSalud==='Problema B ficticio'));
});
test('reglas multiples son OR; criterios de una regla son AND; quitar todas no da alcance global',()=>{
 let staff=ok(call('/api/supervision/responsabilidades')).data.funcionarios.find(u=>u.id===users.coordNone.id);
 const rules=[rule('Problema A ficticio','Centro A ficticio'),rule('Problema B ficticio','','Tipo B ficticio')];
 ok(call('/api/supervision/responsabilidades/'+staff.id,adminToken,{reglasAsignacion:rules,revision:staff.revision},'PUT'));assert.equal(call('/api/auth/me',tokens.coordNone).status,401);login('coordNone');
 const rows=ok(call('/api/garantias',tokens.coordNone)).data;assert.ok(rows.length>=3);assert.ok(rows.every(g=>(g.problemaSalud==='Problema A ficticio'&&g.responsable==='Centro A ficticio')||(g.problemaSalud==='Problema B ficticio'&&g.nombreGarantia==='Tipo B ficticio')));
 staff=ok(call('/api/supervision/responsabilidades')).data.funcionarios.find(u=>u.id===users.coordNone.id);
 assert.equal(call('/api/supervision/responsabilidades/'+staff.id,adminToken,{reglasAsignacion:[rule()],revision:staff.revision},'PUT').status,400);
 ok(call('/api/supervision/responsabilidades/'+staff.id,adminToken,{reglasAsignacion:[],revision:staff.revision},'PUT'));login('coordNone');assert.equal(ok(call('/api/garantias',tokens.coordNone)).pagination.total,0);
});
test('desactivacion y cambio de rol invalidan sesiones y capacidades previas',()=>{
 const edit=(name,rol,activo)=>ok(call('/api/usuarios/'+users[name].id,adminToken,{nombre:users[name].nombre,email:users[name].email,rol,activo},'PUT'));
 edit('prof','PROFESIONAL',false);assert.equal(call('/api/auth/me',tokens.prof).status,401);edit('prof','PROFESIONAL',true);login('prof');
 edit('coordB','LECTOR',true);assert.equal(call('/api/auth/me',tokens.coordB).status,401);login('coordB');assert.equal(call('/api/calidad-datos/pendientes',tokens.coordB).status,403);assert.equal(call('/api/supervision/resumen',tokens.coordB).status,403);
 edit('coordB','COORDINADOR_SOME',true);login('coordB');assert.equal(call('/api/supervision/resumen',tokens.coordB).status,200);
});
test('sesiones antiguas del coordinador requieren nuevo login al cambiar politica',async()=>{
 const ref=db.doc('sesiones/'+r.context.GES_PLATFORM.digest(tokens.coordNone)),data=(await ref.get()).data();delete data.clinicalScopePolicy;await ref.set(data);
 assert.equal(call('/api/auth/me',tokens.coordNone).status,401);login('coordNone');assert.equal(call('/api/auth/me',tokens.coordNone).status,200);
});
test('notificaciones: configuracion global solo ADMIN; vista previa limitada y fechas invalidas controladas',()=>{
 const read=call('/api/notificaciones/configuracion-correo',tokens.coordA),write=call('/api/notificaciones/configuracion-correo',tokens.coordA,{emails:['informe-ficticio@example.invalid']},'PUT');
 assert.deepEqual([read.status,write.status],[403,403]);
 const preview=ok(call('/api/notificaciones/vista-previa-individual',tokens.coordA));assert.equal(preview.data.usuarios.length,1);
 assert.equal(call('/api/notificaciones/vista-previa-individual?fecha=2026-99-99').status,400);
});
test('concurrencia: revocar un perfil global durante una consulta retira toda la respuesta',()=>{
 const store=r.context.GES_PLATFORM.db,original=store.getAll;let changed=false;
 store.getAll=function(...refs){const result=original.apply(this,refs);if(!changed&&refs.some(ref=>ref.path.startsWith('pacientes/'))){changed=true;const ref=store.doc('usuarios/'+users.prof.id),before=ref.get().data();ref.update({rol:'LECTOR',reglasAsignacion:[],revision:before.revision+1,authEpoch:before.authEpoch+1});}return result;};
 try{const result=call('/api/garantias',tokens.prof);assert.equal(changed,true);assert.equal(result.status,401);assert.equal(result.body.data,undefined);}finally{store.getAll=original;}
});

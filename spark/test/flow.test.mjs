import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {runtime,project} from './harness.mjs';
const require=createRequire(new URL('../../functions/package.json',import.meta.url));
const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore'),{getAuth}=require('firebase-admin/auth');
const app=initializeApp({projectId:project}),db=getFirestore(app),auth=getAuth(app),r=runtime();
const password='Solo-Ficticio-Spark-2026!';let admin,session,guarantee,pending,users={};
const headers=['Problema de salud','RUT','DV','Nombre','Fecha de Inicio','Fecha Limite','Dias que faltan para el Vencimiento de la Garantia','Nombre de la garantia','Responsable de la garantia'];
const row=(start='2026-11-01',limit='2026-11-30',responsable='Centro ficticio')=>['Problema ficticio','10000000','8','Paciente ficticio',start,limit,0,'Garantía ficticia',responsable];
const file=rows=>({filename:'nomina-ficticia.xlsx',matrix:[headers,...rows],sheet:'Nómina ficticia',date1904:false});
const call=(path,body,method=body?'POST':'GET',sess=session)=>r.request({method,path,...(body?{body}:{}),session:sess});
const upload=(rows,id=randomUUID())=>r.request({method:'POST',path:'/api/importaciones',file:file(rows),requestId:id,session});
const ok=(res,status=200)=>{assert.equal(res.status,status,JSON.stringify(res.body)+'\n'+r.diagnostics.at(-1));return res.body;};
const child=input=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,['spark/test/child.mjs'],{env:process.env,windowsHide:true,stdio:['pipe','pipe','pipe']});let out='',err='';p.stdout.on('data',c=>{out+=c});p.stderr.on('data',c=>{err+=c});p.on('error',reject);p.on('exit',code=>code===0?resolve(JSON.parse(out)):reject(new Error(err)));p.stdin.end(JSON.stringify(input));});
before(async()=>{for(const url of [`http://127.0.0.1:8180/emulator/v1/projects/${project}/databases/(default)/documents`,`http://127.0.0.1:9199/emulator/v1/projects/${project}/accounts`])assert.ok((await fetch(url,{method:'DELETE'})).ok);});
after(async()=>{await db.terminate();});
test('bootstrap privado crea ADMIN y elimina el secreto temporal',()=>{admin=r.bootstrap({username:'admin.ficticio',nombre:'Administrador ficticio',apellido:'Prueba',email:'admin@example.invalid',password}).id;assert.ok(admin);assert.equal(r.properties.GES_BOOTSTRAP_JSON,undefined);});
test('no hay endpoints privilegiados sin sesión ni bootstrap público',()=>{assert.equal(call('/api/usuarios',undefined,'GET',null).status,401);assert.equal(call('/api/bootstrap',{},'POST',null).status,404);});
test('inicio de sesión verifica correo/contraseña en Authentication',()=>{const res=call('/api/auth/login',{username:'admin@example.invalid',password},'POST',null);assert.equal(ok(res).data.user.id,admin);session=res.session;assert.match(session,/^[-_A-Za-z0-9]{43}$/);assert.equal(ok(call('/api/auth/me')).data.user.rol,'ADMIN');assert.equal(call('/api/auth/login',{username:'admin@example.invalid',password:'Incorrecta'},'POST',null).status,401);});
test('un segundo bootstrap no crea otro ADMIN',()=>{assert.throws(()=>r.bootstrap({username:'otro.admin',nombre:'Otro ficticio',apellido:'Prueba',email:'otro-admin@example.invalid',password}));});
test('creación de los otros tres roles mediante los servicios originales',()=>{for(const [index,rol]of ['COORDINADOR_SOME','PROFESIONAL','LECTOR'].entries()){
 const res=ok(call('/api/usuarios',{username:'ficticio.'+index,nombre:'Funcionario ficticio '+index,apellido:'Prueba',email:'ficticio.'+index+'@example.invalid',password,rol,activo:true,recibirInformeAutomatico:true,reglasAsignacion:[{problemaSalud:'Problema ficticio',establecimiento:'',tipoGarantia:''}]}),201);users[rol]=res.data;
}assert.equal(ok(call('/api/usuarios')).resumen.total,4);});
test('validación, errores y comparación previa no escriben garantías',async()=>{
 const invalid=row();invalid[2]='9';const res=r.request({method:'POST',path:'/api/importaciones/validar',file:file([invalid]),session});assert.equal(ok(res).data.filasConErrores,1);assert.equal((await db.collection('garantias').get()).size,0);
 const preview=r.request({method:'POST',path:'/api/importaciones/comparar',file:file([row()]),session});assert.equal(ok(preview).data.filasValidas,1);
});
test('importa garantías, pacientes, progreso e historial persistentes',()=>{const result=ok(upload([row()]),201).data;assert.equal(result.registrosNuevos,1);assert.equal(result.formatoHuellaArchivo,'CELDAS_CANONICAS_SPARK_V1');const list=ok(call('/api/garantias'));assert.equal(list.pagination.total,1);guarantee=list.data[0].id;assert.equal(ok(call('/api/importaciones')).pagination.total,1);});
test('dashboard, búsquedas, filtros y paginación conservan el contrato',()=>{assert.equal(ok(call('/api/dashboard')).data.total,1);for(const query of ['nombre=Paciente','rut=10000000-8','sort=responsable&fechaLimiteDesde=2026-11-01','sort=fechaInicio&order=desc','page=2&limit=1'])ok(call('/api/garantias?'+query));assert.equal(ok(call('/api/garantias?rut=10000000-9')).pagination.total,0);});
test('gestión y rechazo de una revisión obsoleta',()=>{const body={tipoActuacion:'CITACION',comentario:'Gestión ficticia',revisionGestion:0};assert.equal(ok(call('/api/garantias/'+guarantee+'/gestion',body)).data.estadoGestion,'EN_GESTION');assert.equal(call('/api/garantias/'+guarantee+'/gestion',body).status,409);});
test('actualización segura conserva gestión, eventos e identificadores',()=>{assert.equal(ok(upload([row('2026-11-01','2026-12-01','Otro centro ficticio')]),201).data.registrosActualizados,1);const detail=ok(call('/api/garantias/'+guarantee)).data;assert.equal(detail.estadoGestion,'EN_GESTION');assert.equal(detail.eventos.length,1);assert.equal(detail.id,guarantee);});
test('idempotencia de solicitud, repeticiones y conflictos de archivo',()=>{const id=randomUUID(),rows=[row('2026-11-01','2026-12-01','Otro centro ficticio')];const first=ok(upload(rows,id),201);assert.deepEqual(ok(upload(rows,id),201),first);assert.equal(upload([row()],id).status,409);assert.equal(ok(upload([...rows,...rows]),201).data.registrosRepetidosOmitidos,1);});
test('retención previa de contradicciones sin sobrescribir por el orden',()=>{const res=ok(upload([row('2026-11-01','2026-12-04'),row('2026-11-01','2026-12-05')]),201);assert.equal(res.data.registrosPendientesRevision,2);assert.equal(ok(call('/api/garantias/'+guarantee)).data.fechaLimite,'2026-12-01');});
test('fecha distinta abre comparación real con evidencia y versión',()=>{assert.equal(ok(upload([row('2026-11-03','2026-12-03')]),201).data.registrosPendientesRevision,1);pending=ok(call('/api/calidad-datos/pendientes')).data[0].id;const review=ok(call('/api/calidad-datos/pendientes/'+pending)).data;assert.equal(review.candidatas.length,1);assert.ok(review.huellaRevision);});
test('MISMA justificada resuelve sin perder gestión y es idempotente',()=>{const review=ok(call('/api/calidad-datos/pendientes/'+pending)).data;const body={decision:'MISMA',garantiaExistenteId:guarantee,version:review.version,huellaRevision:review.huellaRevision,solicitudId:randomUUID(),justificacion:'Coincidencia revisada con datos ficticios'};assert.equal(ok(call('/api/calidad-datos/pendientes/'+pending+'/resolver',body)).data.resolucion.garantiaResultadoId,guarantee);assert.equal(ok(call('/api/calidad-datos/pendientes/'+pending+'/resolver',body)).data.repetida,true);});
test('ACTUALIZAR conserva gestión, auditoría y revisión de importación',()=>{const p=ok(call('/api/calidad-datos/pendientes')).data[0];const v=ok(call('/api/calidad-datos/pendientes/'+p.id)).data;ok(call('/api/calidad-datos/pendientes/'+p.id+'/resolver',{decision:'MISMA',actualizarDatos:true,garantiaExistenteId:guarantee,version:v.version,huellaRevision:v.huellaRevision,solicitudId:randomUUID(),justificacion:'Actualización ficticia conservando seguimiento'}));assert.equal(ok(call('/api/garantias/'+guarantee)).data.estadoGestion,'EN_GESTION');});
test('DISTINTA crea otra garantía y no modifica la anterior',()=>{const p=ok(call('/api/calidad-datos/pendientes')).data[0],v=ok(call('/api/calidad-datos/pendientes/'+p.id)).data;const result=ok(call('/api/calidad-datos/pendientes/'+p.id+'/resolver',{decision:'DISTINTA',confirmaDistintaDeTodas:true,version:v.version,huellaRevision:v.huellaRevision,solicitudId:randomUUID(),justificacion:'Episodio independiente totalmente ficticio'}));assert.notEqual(result.data.resolucion.garantiaResultadoId,guarantee);assert.equal(ok(call('/api/garantias')).pagination.total,2);});
test('Supervisión conserva resumen, responsabilidades y gestiones/revisiones',()=>{assert.equal(ok(call('/api/supervision/resumen')).data.indicadores.totalGarantias,2);assert.equal(ok(call('/api/supervision/responsabilidades')).data.funcionarios.length,3);const events=ok(call('/api/supervision/eventos')).data.eventos;assert.ok(events.some(e=>e.tipo==='REVISION_IMPORTACION'));assert.ok(events.some(e=>e.tipo!=='REVISION_IMPORTACION'));assert.equal(ok(call('/api/calidad-datos/decisiones')).pagination.total,3);});
test('LECTOR no importa ni resuelve ni administra; PROFESIONAL no entra a calidad',()=>{for(const rol of ['LECTOR','PROFESIONAL']){const person=users[rol],res=call('/api/auth/login',{username:person.email,password},'POST',null);const token=ok(res)&&res.session;assert.equal(call('/api/calidad-datos/pendientes',undefined,'GET',token).status,403);assert.equal(call('/api/usuarios',undefined,'GET',token).status,403);if(rol==='LECTOR'){assert.equal(r.request({method:'POST',path:'/api/importaciones',file:file([row()]),session:token}).status,403);ok(call('/api/garantias',undefined,'GET',token));}}});
test('protege administrador activo y último administrador',()=>{assert.equal(call('/api/usuarios/'+admin,{nombre:'Administrador ficticio',email:'admin@example.invalid',rol:'ADMIN',activo:false},'PUT').status,409);});
test('COORDINADOR_SOME revisa y asigna responsabilidades con control de versión',()=>{
 const token=call('/api/auth/login',{username:users.COORDINADOR_SOME.email,password},'POST',null).session;
 ok(call('/api/supervision/resumen',undefined,'GET',token));ok(call('/api/calidad-datos/pendientes',undefined,'GET',token));assert.equal(call('/api/usuarios',undefined,'GET',token).status,403);
 const target=ok(call('/api/supervision/responsabilidades',undefined,'GET',token)).data.funcionarios.find(u=>u.id===users.PROFESIONAL.id);
 const body={revision:target.revision,reglasAsignacion:[{problemaSalud:'Problema ficticio',establecimiento:'',tipoGarantia:''}]};
 ok(call('/api/supervision/responsabilidades/'+target.id,body,'PUT',token));assert.equal(call('/api/supervision/responsabilidades/'+target.id,body,'PUT',token).status,409);
});
test('cambio de contraseña revoca sesión y permite el nuevo acceso',()=>{const user=users.PROFESIONAL,login=call('/api/auth/login',{username:user.email,password},'POST',null);ok(call('/api/usuarios/'+user.id+'/contrasena',{password:password+'Nueva'},'PUT'),204);assert.equal(call('/api/auth/me',undefined,'GET',login.session).status,401);ok(call('/api/auth/login',{username:user.email,password:password+'Nueva'},'POST',null));});
test('desactivación de cuenta bloquea el acceso y conserva el perfil',()=>{const user=users.LECTOR;ok(call('/api/usuarios/'+user.id,{nombre:user.nombre,email:user.email,rol:user.rol,activo:false},'PUT'));assert.equal(call('/api/auth/login',{username:user.email,password},'POST',null).status,401);ok(call('/api/usuarios/'+user.id,{nombre:user.nombre,email:user.email,rol:user.rol,activo:true},'PUT'));});
test('Firestore deniega acceso directo con credencial de usuario',async()=>{const response=await fetch('http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'admin@example.invalid',password,returnSecureToken:true})});const token=(await response.json()).idToken;assert.equal((await fetch(`http://127.0.0.1:8180/v1/projects/${project}/databases/(default)/documents/garantias/${guarantee}`,{headers:{Authorization:'Bearer '+token}})).status,403);});
test('automatización desactivada, instalación explícita e idempotente',()=>{assert.equal(r.scheduled().status,'DISABLED');assert.throws(()=>r.install());r.properties.GES_AUTOMATION_ENABLED='true';r.install();r.install();assert.equal(r.triggers.length,3);r.properties.GES_AUTOMATION_ENABLED='false';});
test('informe semanal HTML por responsabilidades, persistente y sin correo real',async()=>{const result=r.weekly();assert.equal(result.simulados,3);assert.equal(r.mailCalls,0);const reports=(await db.collection('informes').get()).docs.map(d=>d.data());assert.equal(reports.filter(x=>x.estado==='SIMULADO').length,3);assert.ok(reports.filter(x=>x.estado==='SIMULADO').every(x=>!x.htmlSimulado.includes('10000000')&&!x.htmlSimulado.includes('Paciente ficticio')));assert.equal(ok(call('/api/notificaciones/ultimos-resultados-individuales')).data.length,4);});
test('otro proceso/runtime y día de la semana no duplican resultados',()=>{const other=runtime('2026-11-28T12:00:00Z');assert.equal(other.weekly().simulados,0);assert.equal(other.mailCalls,0);});
test('modo REAL está prohibido en emuladores incluso con interruptores',()=>{r.properties.GES_MAIL_MODE='REAL';r.properties.GES_EMAIL_AUTHORIZED='true';r.properties.GES_AUTOMATION_ENABLED='true';assert.throws(()=>r.scheduled());assert.equal(r.mailCalls,0);r.properties.GES_MAIL_MODE='SIMULACION';r.properties.GES_AUTOMATION_ENABLED='false';});
test('cierre de sesión persistente y recuperación con otro runtime',()=>{const login=call('/api/auth/login',{username:'admin@example.invalid',password},'POST',null);ok(login);ok(call('/api/auth/logout',{},'POST',login.session),204);assert.equal(runtime().request({method:'GET',path:'/api/auth/me',session:login.session}).status,401);});
test('dos importaciones concurrentes de la misma garantía no crean duplicados',async()=>{
 const sample=row();sample[1]='20000000';let sum=0,factor=2;for(const n of [...sample[1]].reverse()){sum+=Number(n)*factor;factor=factor===7?2:factor+1;}const d=11-sum%11;sample[2]=d===11?'0':d===10?'K':String(d);
 const request=()=>({method:'POST',path:'/api/importaciones',session,requestId:randomUUID(),file:file([sample])});
 const results=await Promise.all([child({request:request()}),child({request:request()})]);results.forEach(x=>ok(x,201));assert.equal(results.reduce((n,x)=>n+x.body.data.registrosNuevos,0),1);assert.equal((await db.collection('garantias').get()).size,3);
});
test('resolución simultánea permite una sola decisión y una sola garantía nueva',async()=>{
 ok(upload([row('2026-11-06','2026-12-06')]),201);const p=ok(call('/api/calidad-datos/pendientes')).data[0],v=ok(call('/api/calidad-datos/pendientes/'+p.id)).data;
 const request=()=>({method:'POST',path:'/api/calidad-datos/pendientes/'+p.id+'/resolver',session,body:{decision:'DISTINTA',confirmaDistintaDeTodas:true,version:v.version,huellaRevision:v.huellaRevision,solicitudId:randomUUID(),justificacion:'Resolución ficticia simultánea controlada'}});
 const results=await Promise.all([child({request:request()}),child({request:request()})]);assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);assert.equal((await db.collection('garantias').get()).size,4);
});
test('dos ejecuciones semanales concurrentes comparten reservas persistentes',async()=>{const results=await Promise.all([child({at:'2026-11-30T12:00:00Z',weekly:true}),child({at:'2026-11-30T12:00:00Z',weekly:true})]);assert.equal(results.reduce((n,x)=>n+x.simulados,0),3);});
test('fallo previo al envío conserva intento y permite reintento controlado',async()=>{
 r.clock('2026-12-07T12:00:00Z');r.failQuery('garantias');assert.equal(r.weekly().fallidos,1);
 const saved=(await db.collection('informes').where('estado','==','FALLIDO').get()).docs[0];assert.ok(saved);await saved.ref.update({finalizadoAt:'2026-01-01T00:00:00Z'});assert.equal(r.weekly().simulados,1);assert.equal((await saved.ref.collection('intentos').get()).size,2);
});
test('una reserva abandonada queda incierta y nunca se reenvía automáticamente',async()=>{
 r.clock('2026-12-14T12:00:00Z');const user=users.COORDINADOR_SOME,id=r.context.GES_PLATFORM.digest(['semanal','2026-12-14','SIMULACION',user.id]),ref=db.collection('informes').doc(id);
 await ref.set({id,usuarioId:user.id,fechaInforme:'2026-12-14',estado:'EN_PROCESO',iniciadoAt:'2026-01-01T00:00:00Z',intentos:1});await ref.collection('intentos').doc('1').set({estado:'EN_PROCESO'});await db.collection('usuarios').doc(user.id).update({envioEnCurso:id});
 r.weekly();r.weekly();assert.equal((await ref.get()).data().estado,'INCIERTO');assert.equal((await db.collection('usuarios').doc(user.id).get()).data().envioEnCurso,null);assert.equal(r.mailCalls,0);
});
test('cumplimiento exige respaldo y reapertura conserva el historial',()=>{
 const revision=ok(call('/api/garantias/'+guarantee)).data.revisionGestion;
 assert.equal(call('/api/garantias/'+guarantee+'/estado-gestion',{estadoGestion:'CUMPLIDA',revisionGestion:revision}).status,400);
 ok(call('/api/garantias/'+guarantee+'/estado-gestion',{estadoGestion:'CUMPLIDA',revisionGestion:revision,respaldo:'Respaldo completamente ficticio'}));
 const updated=ok(call('/api/garantias/'+guarantee)).data;assert.equal(updated.estadoGestion,'CUMPLIDA');
 ok(call('/api/garantias/'+guarantee+'/reabrir',{revisionGestion:updated.revisionGestion,motivo:'Reapertura ficticia con antecedentes suficientes'}));assert.equal(ok(call('/api/garantias/'+guarantee)).data.eventos.length,3);
});
test('una reserva de la semana anterior no bloquea permanentemente los informes nuevos',async()=>{
 r.clock('2026-12-28T12:00:00Z');const user=users.COORDINADOR_SOME,id=r.context.GES_PLATFORM.digest(['semanal','2026-12-21','SIMULACION',user.id]),ref=db.collection('informes').doc(id);
 await ref.set({id,usuarioId:user.id,fechaInforme:'2026-12-21',estado:'EN_PROCESO',iniciadoAt:'2026-01-01T00:00:00Z',intentos:1});await ref.collection('intentos').doc('1').set({estado:'EN_PROCESO'});await db.collection('usuarios').doc(user.id).update({envioEnCurso:id});
 r.weekly();assert.equal((await ref.get()).data().estado,'INCIERTO');assert.equal(r.weekly().simulados,1);assert.equal(r.mailCalls,0);
});
test('Chrome recorre React original: login, Excel, consulta y modal aprobado',async()=>{
 const {startServer}=await import('./browser-server.mjs'),{browser}=await import('../../functions/test/browser-helper.ts');const {server,origin}=await startServer(),page=await browser();
 const ExcelJS=require('exceljs'),book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Nómina ficticia');sheet.addRow(headers);sheet.addRow(row('2026-11-10','2026-12-10'));
 const folder=new URL('../.state/',import.meta.url);fs.mkdirSync(folder,{recursive:true});const filename=fileURLToPath(new URL('browser-ficticio.xlsx',folder));await book.xlsx.writeFile(filename);
 try{
  await page.call('Page.navigate',{url:origin});await page.until(`!!document.querySelector('input[autocomplete="username"]')`);
  await page.evaluate(`(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [selector,value]of [['input[autocomplete="username"]','admin@example.invalid'],['input[type="password"]',${JSON.stringify(password)}]]){const el=document.querySelector(selector);set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
  await page.evaluate(`document.querySelector('button[type="submit"]').click()`);await page.until(`document.body.innerText.includes('Dashboard')&&!document.querySelector('input[type="password"]')`);
  await page.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Importar nómina'||b.title==='Importar nómina').click()`);await page.until(`!!document.querySelector('input[type="file"]')`);
  const {root}=await page.call('DOM.getDocument'),{nodeId}=await page.call('DOM.querySelector',{nodeId:root.nodeId,selector:'input[type="file"]'});await page.call('DOM.setFileInputFiles',{nodeId,files:[filename]});
  await page.until(`document.body.innerText.includes('Archivo seleccionado')`);await page.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Validar archivo').click()`);
  await page.until(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Confirmar e importar')`);await page.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Confirmar e importar').click()`);
  await page.until(`document.body.innerText.includes('Resultado de la importación')||document.body.innerText.includes('Importación completada')`);
  await page.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Calidad de datos'||b.title==='Calidad de datos').click()`);await page.until(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Revisar')`);
  await page.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Revisar').click()`);await page.until(`!!document.querySelector('dialog[open] input[value="MISMA"]')`);
  assert.equal(await page.evaluate(`document.querySelectorAll('dialog input[type="radio"]:checked').length`),0);assert.equal(await page.evaluate(`document.querySelector('dialog').innerText.includes('Garantía existente')&&document.querySelector('dialog').innerText.includes('Nueva nómina')`),true);
  const screenshot=await page.call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(new URL('modal-ficticio.png',folder),Buffer.from(screenshot.data,'base64'));
  await page.call('Page.reload');await page.until(`!!document.body&&document.body.innerText.includes('Dashboard')&&!document.querySelector('input[type="password"]')`);
 }finally{await page.close();await new Promise(resolve=>server.close(resolve));}
});
test('informe individual respeta responsabilidades y configuración persistente',async()=>{
 const sample=row('2026-11-01','2026-11-29');sample[0]='Otro problema ficticio';ok(upload([sample]),201);
 const coordinator=(await db.collection('usuarios').doc(users.COORDINADOR_SOME.id).get()).data(),professional=(await db.collection('usuarios').doc(users.PROFESIONAL.id).get()).data();
 const all=r.context.GesServices.reportRows(coordinator,'2026-11-27'),scoped=r.context.GesServices.reportRows(professional,'2026-11-27');assert.equal(all.length,scoped.length+1);
 ok(call('/api/notificaciones/configuracion-correo',{emails:[users.COORDINADOR_SOME.email]},'PUT'));assert.deepEqual(ok(call('/api/notificaciones/configuracion-correo')).data.emails,[users.COORDINADOR_SOME.email]);
 r.clock('2026-11-28T02:00:00Z');assert.equal(r.context.GES_PLATFORM.today(),'2026-11-27');r.clock('2026-11-27T12:00:00Z');
});
const syntheticRut=(number)=>{let sum=0,factor=2;for(const n of [...number].reverse()){sum+=Number(n)*factor;factor=factor===7?2:factor+1;}const dv=11-sum%11;return dv===11?'0':dv===10?'K':String(dv);};
test('importación interrumpida reanuda por paciente sin repetir escrituras confirmadas',async()=>{
 const make=number=>{const value=row();value[1]=number;value[2]=syntheticRut(number);return value;},rows=[make('70000000'),row('2026-11-20','2026-12-20'),make('70000001')],id=randomUUID();
 const hex=r.context.GES_PLATFORM.digest([id,'Nómina ficticia',3]),key=`${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`,collision=db.collection('filasImportacion').doc(key);
 const before=(await db.collection('garantias').get()).size;await collision.set({colisionFicticia:true});assert.notEqual(upload(rows,id).status,201);assert.equal((await db.collection('garantias').get()).size,before+1);await collision.delete();
 const result=ok(upload(rows,id),201).data;assert.equal(result.registrosNuevos,2);assert.equal(result.registrosPendientesRevision,1);assert.equal((await db.collection('garantias').get()).size,before+2);
});
test('nómina de 150 filas ficticias y reimportación mediante REST Apps Script',async()=>{
 const rows=Array.from({length:150},(_,i)=>{const number=String(40000000+i),value=row();value[0]='Volumen ficticio';value[1]=number;value[2]=syntheticRut(number);value[3]='Paciente de volumen ficticio '+i;return value;});
 const start=performance.now(),first=ok(upload(rows),201).data,middle=performance.now(),second=ok(upload(rows),201).data;
 assert.equal(first.registrosNuevos,150);assert.equal(second.registrosNuevos,0);assert.equal(second.registrosSinCambios,150);
 console.log(JSON.stringify({syntheticRows:150,firstImportMs:Math.round(middle-start),reimportMs:Math.round(performance.now()-middle)}));
});

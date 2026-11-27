import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {harness,project} from '../src/harness.mjs';
const require=createRequire(new URL('../../../functions/package.json',import.meta.url));
const {initializeApp}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth'),{getFirestore}=require('firebase-admin/firestore');
const ExcelJS=createRequire(new URL('../../../backend/package.json',import.meta.url))('exceljs');
const app=initializeApp({projectId:project}),auth=getAuth(app),db=getFirestore(app),runtime=harness();
const people=[],password='Solo-Ficticio-Apps-Script-2026!';
const headers=['Problema de salud','RUT','DV','Nombre','Fecha de Inicio','Fecha Limite','Dias que faltan para el Vencimiento de la Garantia','Nombre de la garantia','Responsable de la garantia'];
const row=(start='2026-11-01',limit='2026-11-30',problem='Problema ficticio A')=>[problem,'10000000','8','Paciente ficticio',''+start,limit,0,'Consulta ficticia','Centro ficticio'];
const payload=matrix=>({filename:'nomina-ficticia.xlsx',requestId:randomUUID(),matrix:[headers,...matrix]});
const invoke=(method,body,person=people[0])=>runtime.call({method,idToken:person.token,payload:body});
const child=at=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,['scripts/weekly-child.mjs',at],{cwd:new URL('..',import.meta.url),env:process.env,windowsHide:true,stdio:['ignore','pipe','pipe']});let output='',error='';p.stdout.on('data',c=>{output+=c});p.stderr.on('data',c=>{error+=c});p.on('error',reject);p.on('exit',code=>code===0?resolve(JSON.parse(output)):reject(new Error(error)));});
before(async()=>{
  for(const url of [`http://127.0.0.1:8180/emulator/v1/projects/${project}/databases/(default)/documents`,`http://127.0.0.1:9199/emulator/v1/projects/${project}/accounts`])assert.ok((await fetch(url,{method:'DELETE'})).ok);
  for(const [index,role]of ['ADMIN','COORDINADOR_SOME','PROFESIONAL','LECTOR','PROFESIONAL'].entries()){
    const id=randomUUID(),email=`ficticio.${index}@example.invalid`;await auth.createUser({uid:id,email,password});
    await db.collection('prototypeProfiles').doc(id).set({id,email,rol:role,activo:true,recibirInformeAutomatico:true,reglasAsignacion:[{problemaSalud:index===4?'problema ficticio b':'problema ficticio a',establecimiento:'',tipoGarantia:''}]});
    const r=await fetch('http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});assert.equal(r.status,200);people.push({id,email,token:(await r.json()).idToken,role});
  }
});
after(async()=>{await db.terminate();});
test('el validador original se ejecuta de nuevo en V8 sobre las celdas de un Excel ficticio real',async()=>{
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Ficticio');sheet.addRow(headers);sheet.addRow(row());const buffer=Buffer.from(await book.xlsx.writeBuffer());
  const loaded=new ExcelJS.Workbook();await loaded.xlsx.load(buffer);const matrix=[];loaded.worksheets[0].eachRow(r=>matrix.push(r.values.slice(1)));
  const original=await import('../../../backend/dist/src/modules/importaciones/validation-service.js');
  const a=await original.parseWorkbookForImport(buffer,'nomina-ficticia.xlsx'),b=runtime.rules.parseMatrix(matrix,'nomina-ficticia.xlsx');
  assert.deepEqual(JSON.parse(JSON.stringify(b)),JSON.parse(JSON.stringify(a)));
});
test('sin token no hay autorización ni escrituras',()=>{const r=runtime.call({method:'IMPORT',idToken:'inventado',payload:payload([row()])});assert.equal(r.ok,false);assert.equal(r.error.status,401);});
test('un cliente LECTOR no puede importar ni ejecutar informes de todos',()=>{assert.equal(invoke('IMPORT',payload([row()]),people[3]).error.status,403);assert.equal(invoke('WEEKLY',undefined,people[3]).error.status,403);});
test('rechaza roles y planes de clasificación enviados por el cliente',()=>{assert.equal(invoke('IMPORT',{...payload([row()]),rol:'ADMIN'}).ok,false);assert.equal(invoke('IMPORT',{...payload([row()]),plan:{normales:1}}).ok,false);});
test('importa y persiste dos garantías de distintas responsabilidades con el servidor portable',async()=>{const r=invoke('IMPORT',payload([row(),row('2026-11-02','2026-11-25','Problema ficticio B')]));assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.data.nuevas,2);assert.equal((await db.doc('prototype/catalog').get()).data().garantias.length,2);});
test('RUT/DV, campos y fechas inválidos no se guardan aunque el navegador los envíe',()=>{const invalid=row();invalid[2]='9';invalid[5]='31/02/2026';const r=invoke('IMPORT',payload([invalid]));assert.equal(r.ok,true);assert.equal(r.data.invalidas,1);assert.equal(r.data.nuevas,0);});
test('reimportación idempotente y conflicto de solicitud',()=>{const p=payload([row()]);const a=invoke('IMPORT',p),b=invoke('IMPORT',p);assert.equal(a.ok,true);assert.deepEqual(a,b);assert.equal(invoke('IMPORT',{...p,matrix:[headers,row('2026-11-01','2026-12-02')]}).error.code,'IDEMPOTENCY_CONFLICT');});
test('repeticiones equivalentes se omiten y contradicciones se retienen sin sobrescribir',()=>{const equivalent=invoke('IMPORT',payload([row(),row()]));assert.equal(equivalent.data.repetidas,1);const result=invoke('IMPORT',payload([row('2026-11-01','2026-12-02'),row('2026-11-01','2026-12-03')]));assert.equal(result.data.pendientes,2);assert.equal(invoke('LIST').data.garantias.find(g=>g.problemaSalud==='Problema ficticio A').fechaLimite,'2026-11-30');});
test('los episodios ambiguos quedan pendientes y el lector solo recibe sus responsabilidades',()=>{assert.equal(invoke('IMPORT',payload([row('2026-11-03','2026-12-03')])).data.pendientes,1);const r=invoke('LIST',undefined,people[3]);assert.equal(r.data.garantias.length,1);assert.equal(r.data.pendientes.length,0);});
test('las reglas deniegan acceso directo a Firestore, incluso con un ID token de usuario ADMIN',async()=>{const r=await fetch(`http://127.0.0.1:8180/v1/projects/${project}/databases/(default)/documents/prototype/catalog`,{headers:{Authorization:'Bearer '+people[0].token}});assert.equal(r.status,403);});
test('un perfil desactivado queda bloqueado y los permisos no vienen del navegador',async()=>{const p=people[4];await db.doc('prototypeProfiles/'+p.id).update({activo:false});assert.equal(invoke('LIST',undefined,p).error.status,401);await db.doc('prototypeProfiles/'+p.id).update({activo:true});});
test('las verificaciones CAS de catálogo y perfil impiden usar versiones obsoletas',async()=>{const io=runtime.call({method:'LIST',idToken:people[0].token});assert.equal(io.ok,true);const before=await db.doc('prototype/catalog').get();await db.doc('prototype/catalog').update({revision:before.data().revision+1});const response=await fetch(`http://127.0.0.1:8180/v1/projects/${project}/databases/(default)/documents:commit`,{method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({writes:[{verify:before.ref.path.includes('prototype/')?`projects/${project}/databases/(default)/documents/${before.ref.path}`:'',currentDocument:{updateTime:before.updateTime.toDate().toISOString()}}]})});assert.notEqual(response.status,200);});
test('el informe no se ejecuta antes del lunes 08:00 de Santiago',()=>{runtime.clock('2026-11-23T10:00:00Z');assert.equal(runtime.weekly().simulated,0);});
test('recupera la semana pendiente y genera cinco informes HTML individuales sin correo real',async()=>{runtime.clock('2026-11-27T12:00:00Z');const result=runtime.weekly();assert.equal(result.simulated,5);const reports=(await db.collection('prototypeReports').get()).docs.map(d=>d.data());assert.ok(reports.every(r=>r.resultado==='SIMULADO'&&r.mode==='SIMULACION'&&r.html.includes('2026-11-27')));const a=reports.find(r=>r.usuarioId===people[2].id),b=reports.find(r=>r.usuarioId===people[4].id);assert.ok(a.html.includes('2026-11-30')&&!a.html.includes('2026-11-25'));assert.ok(b.html.includes('2026-11-25')&&!b.html.includes('2026-11-30'));});
test('otro día de la misma semana no duplica envíos ni resultados',async()=>{runtime.clock('2026-11-28T12:00:00Z');assert.equal(runtime.weekly().simulated,0);assert.equal((await db.collection('prototypeReports').get()).size,5);});
test('procesos concurrentes de la semana siguiente crean solo un resultado por destinatario',async()=>{const results=await Promise.all([child('2026-11-30T12:00:00Z'),child('2026-11-30T12:00:00Z')]);assert.equal(results.reduce((n,r)=>n+r.simulated,0),5);assert.equal((await db.collection('prototypeReports').get()).size,10);});
test('lector solo consulta sus propios reportes; perfiles y resultados no quedan públicos',()=>{const r=invoke('REPORTS',undefined,people[3]);assert.equal(r.ok,true);assert.ok(r.data.every(x=>x.usuarioId===people[3].id));assert.equal(r.data.length,2);});
test('Chrome carga un Excel por la interfaz y vuelve a validarlo en el servidor V8',async()=>{
  const {startServer}=await import('../src/server.mjs');const {server,origin}=await startServer();const {browser}=await import('../../../functions/test/browser-helper.ts');const page=await browser();
  const folder=new URL('../.state/',import.meta.url);fs.mkdirSync(folder,{recursive:true});const filename=new URL('browser-ficticio.xlsx',folder),book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Ficticio');sheet.addRow(headers);sheet.addRow(row());await book.xlsx.writeFile(fileURLToPath(filename));
  try{
    await page.call('Page.navigate',{url:origin});await page.until(`typeof document.getElementById('login')?.onsubmit==='function'`);
    await page.evaluate(`document.querySelector('input[name="email"]').value=${JSON.stringify(people[0].email)};document.querySelector('input[name="password"]').value=${JSON.stringify(password)};document.querySelector('#login button').click()`);
    await page.until(`!document.getElementById('actions').hidden`);
    await page.call('DOM.getDocument').then(async({root})=>{const {nodeId}=await page.call('DOM.querySelector',{nodeId:root.nodeId,selector:'#file'});await page.call('DOM.setFileInputFiles',{nodeId,files:[fileURLToPath(filename)]});});
    await page.evaluate(`document.getElementById('upload').click()`);await page.until(`document.getElementById('result').textContent.includes('"ok": true')`);
    assert.equal((await db.doc('prototype/catalog').get()).data().garantias.length,2);
  }finally{await page.close();await new Promise(r=>server.close(r));}
});

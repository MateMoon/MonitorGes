// Explicitly authorized, synthetic-only trial against the versioned release.
// Never reads local emulator data or prints credentials/session tokens.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import ExcelJS from 'exceljs';
import {googleBrowser} from './google-browser.mjs';
import {googleSession} from './google-session.mjs';
const folder=fileURLToPath(new URL('../.state/',import.meta.url));
const read=name=>JSON.parse(fs.readFileSync(path.join(folder,name),'utf8'));
const approval=read('publication-status.json');
assert.equal(approval.publicationAuthorized,true,'PUBLICATION_APPROVAL_REQUIRED');
assert.equal(approval.projectId,'monges-4fb7c');
assert.ok(process.argv.includes('--authorized-fictitious-trial'),'EXPLICIT_FICTITIOUS_TRIAL_REQUIRED');
const release=read('google-deployment.json'),admin=read('FirstAdmin.fictitious.json');
assert.equal(release.projectId,approval.projectId);assert.equal(release.scriptId,approval.scriptId);
assert.ok(Number(release.versionNumber)>0);assert.match(release.url,/^https:\/\/script\.google\.com\/macros\/s\/[\w-]{30,200}\/exec$/);
assert.equal(admin.email,'admin.ensayo@example.invalid');
const regression=process.argv.includes('--regression');
const reportFile=path.join(folder,regression?'google-regression-result.json':'google-pilot-result.json');
if(fs.existsSync(reportFile))throw new Error('PILOT_ALREADY_STARTED_REVIEW_PRIVATE_RESULT_BEFORE_RETRY');
const run=randomUUID().slice(0,8),problem='Ensayo Google ficticio '+run,password='Piloto!'+randomBytes(24).toString('base64url');
const result={projectId:approval.projectId,run,startedAt:new Date().toISOString(),checks:[],completed:false,realEmailsSent:0,otherNetworkVerified:false};
const checkpoint=()=>fs.writeFileSync(reportFile,JSON.stringify(result,null,2),{mode:0o600});
const stage=name=>{result.stage=name;checkpoint();};
const checked=name=>{result.checks.push(name);checkpoint();console.log('OK '+name);};
checkpoint();
const page=await googleBrowser();
const evaluate=expression=>page.evaluate(expression);
const rpc=async(p,body,method=body?'POST':'GET')=>page.rpc({method,path:p,...(body?{body}:{})});
function ok(r,status=200){assert.equal(r.status,status,'RPC_STATUS_'+(r.body?.error?.code||r.status));return r.body;}
async function login(email=admin.email,pass=admin.password){
 for(let attempt=0;attempt<20;attempt++){await page.navigate(release.url);await page.find();if(!regression||await evaluate('document.querySelector(\'meta[name="ges-release"]\')?.content===\'performance-final-20261130\''))break;if(attempt===19)throw Error('FINAL_RELEASE_NOT_VISIBLE');await new Promise(r=>setTimeout(r,1500));}
 await page.until('!!document.querySelector("input[autocomplete=username]")');
 await evaluate(`(()=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [selector,value]of [['input[autocomplete=username]',${JSON.stringify(email)}],['input[type=password]',${JSON.stringify(pass)}]]){const e=document.querySelector(selector);setter.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('button[type=submit]').click();})()`);
 await page.until('document.body.innerText.includes("Dashboard")&&!document.querySelector("input[type=password]")',120000);
}
async function logout(){await evaluate(`document.querySelector('button[title="Cerrar sesión"]').click()`);await page.until('!!document.querySelector("input[type=password]")');}
const headers=['Problema de salud','RUT','DV','Nombre','Fecha de Inicio','Fecha Limite','Dias que faltan para el Vencimiento de la Garantia','Nombre de la garantia','Responsable de la garantia'];
const dv=rut=>{let n=0,f=2;for(const c of [...rut].reverse()){n+=Number(c)*f;f=f===7?2:f+1;}const d=11-n%11;return d===11?'0':d===10?'K':String(d);};
const number=String(55000000+Math.floor(Math.random()*100000)),other=String(Number(number)+1);
const row=(rut,start='2026-11-01')=>[problem,rut,dv(rut),'Paciente ficticio '+run,start,'2026-12-10',0,'Garantía ficticia Google','Centro ficticio Google'];
async function upload(name,rows){
 const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Nómina ficticia');sheet.addRow(headers);rows.forEach(r=>sheet.addRow(r));const file=path.join(folder,name);await book.xlsx.writeFile(file);
 stage('IMPORT_NAVIGATION');await evaluate(`document.querySelector('button[title="Importar nómina"]').click()`);await page.until('!!document.querySelector("input[type=file]")');stage('IMPORT_SELECT_FILE');await page.setFile(file);
 await page.until('document.body.innerText.includes("Archivo seleccionado")');stage('IMPORT_VALIDATE');await evaluate('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Validar archivo").click()');
 await page.until('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="Confirmar e importar")');stage('IMPORT_CONFIRM');await evaluate('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Confirmar e importar").click()');
 await page.until('document.body.innerText.includes("Importación completada")',240000);
}
try{
 // Hosting is a normal link, not a cross-origin application iframe.
 const hosting=await fetch('https://monges-4fb7c.web.app');assert.equal(hosting.status,200);const html=await hosting.text();assert.ok(html.includes(release.url));assert.ok(!/<iframe/i.test(html));checked('Hosting enlaza la versión publicada');
 await login();const me=await rpc('/api/auth/me');assert.equal(ok(me).data.user.rol,'ADMIN');if(regression)assert.equal(me.performance,undefined);checked('Login real mediante Apps Script');
 const owner=await googleSession();
 // Avoid changing even an orphan patient previously present in Google.
 for(const rut of [number,other]){
  const id=createHash('sha256').update(JSON.stringify({dv:dv(rut),rutNumero:rut})).digest('hex');
  const response=await fetch('https://firestore.googleapis.com/v1/projects/monges-4fb7c/databases/(default)/documents/pacientes/'+id,{headers:{Authorization:'Bearer '+owner.accessToken},signal:AbortSignal.timeout(30000)});
  assert.equal(response.status,404,'EXISTING_PATIENT_OR_UNVERIFIED_ACCESS_ABORT');await response.body?.cancel();
 }
 checked('Identidades ficticias ausentes antes de importar');
 await upload('base-google-'+run+'.xlsx',[row(number),row(other)]);
 const guarantees=async rut=>ok(await rpc('/api/garantias?rut='+rut+'-'+dv(rut))).data;
 const initial=await guarantees(number),second=await guarantees(other);assert.equal(initial.length,1);assert.equal(second.length,1);const a=initial[0];result.guaranteeIds=[a.id,second[0].id];checked('Excel ficticio importado y consultado');
 const documentUrl='https://firestore.googleapis.com/v1/projects/monges-4fb7c/databases/(default)/documents/garantias/'+a.id;
 const actual=await fetch(documentUrl,{headers:{Authorization:'Bearer '+owner.accessToken},signal:AbortSignal.timeout(30000)});assert.equal(actual.status,200);assert.equal((await actual.json()).fields.problemaSalud.stringValue,problem);checked('Documento confirmado por REST en Firestore real');
 const anonymous=await fetch(documentUrl,{signal:AbortSignal.timeout(30000)});assert.equal(anonymous.status,403);await anonymous.body?.cancel();checked('Lectura pública de Firestore denegada');
 await upload('reimportacion-google-'+run+'.xlsx',[row(number),row(other)]);assert.equal((await guarantees(number)).length,1);assert.equal((await guarantees(other)).length,1);checked('Reimportación sin duplicados');
 ok(await rpc('/api/garantias/'+a.id+'/gestion',{tipoActuacion:'CITACION',comentario:'Gestión de ensayo Google completamente ficticia',revisionGestion:0}));checked('Gestión persistida');
 await upload('coincidencias-google-'+run+'.xlsx',[row(number,'2026-11-03'),row(other,'2026-11-04')]);
 const pending=ok(await rpc('/api/calidad-datos/pendientes?limit=100')).data.filter(p=>p.problemaSalud===problem);assert.equal(pending.length,2);result.pendingIds=pending.map(p=>p.id);checked('Retención de dos filas dudosas');
 await evaluate(`document.querySelector('button[title="Calidad de datos"]').click()`);await page.until('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="Revisar")');await evaluate(`Array.from(document.querySelectorAll('li')).find(li=>li.textContent.includes(${JSON.stringify(problem)})).querySelector('button').click()`);await page.until('!!document.querySelector("dialog[open] input[value=MISMA]")');assert.equal(await evaluate('document.querySelectorAll("dialog input[type=radio]:checked").length'),0);
 if(!regression)fs.writeFileSync(path.join(folder,'google-pilot-modal.png'),Buffer.from((await page.screenshot()).data,'base64'));checked('Modal real sin decisión preseleccionada');
 for(const [i,p]of pending.entries()){
  const review=ok(await rpc('/api/calidad-datos/pendientes/'+p.id)).data;
  const body={decision:i===0?'MISMA':'DISTINTA',...(i===0?{garantiaExistenteId:review.candidatas[0].id}:{confirmaDistintaDeTodas:true}),version:review.version,huellaRevision:review.huellaRevision,solicitudId:randomUUID(),justificacion:'Revisión completamente ficticia del piloto Google'};
  ok(await rpc('/api/calidad-datos/pendientes/'+p.id+'/resolver',body));assert.equal(ok(await rpc('/api/calidad-datos/pendientes/'+p.id+'/resolver',body)).data.repetida,true);
 }
 assert.equal((await guarantees(number)).length,1);assert.equal((await guarantees(other)).length,2);checked('MISMA y DISTINTA con reintento idempotente');
 const detail=ok(await rpc('/api/garantias/'+a.id)).data;assert.equal(detail.estadoGestion,'EN_GESTION');assert.equal(detail.eventos.length,1);
 ok(await rpc('/api/supervision/resumen'));ok(await rpc('/api/supervision/responsabilidades'));assert.ok(ok(await rpc('/api/supervision/eventos')).data.eventos.some(e=>e.tipo==='REVISION_IMPORTACION'));checked('Supervisión SOME e historial de revisión');
 const users={};
 // Keep recovery information even if the trial stops between user creations.
 const saveUsers=()=>fs.writeFileSync(path.join(folder,regression?'google-regression-users.private.json':'google-pilot-users.private.json'),JSON.stringify({run,users,password}),{mode:0o600});saveUsers();
 for(const [i,rol]of ['COORDINADOR_SOME','PROFESIONAL','LECTOR'].entries()){
  users[rol]=ok(await rpc('/api/usuarios',{username:'piloto.'+run+'.'+i,nombre:'Usuario ficticio '+run+' '+i,apellido:'Piloto',email:'piloto.'+run+'.'+i+'@example.invalid',password,rol,activo:true,recibirInformeAutomatico:false,reglasAsignacion:[]}),201).data;saveUsers();
 }
 await logout();for(const rol of ['LECTOR','PROFESIONAL','COORDINADOR_SOME']){await login(users[rol].email,password);ok(await rpc('/api/usuarios'),403);ok(await rpc('/api/calidad-datos/pendientes'),rol==='COORDINADOR_SOME'?200:403);await logout();}checked('Autorización de los otros tres roles');
 await login();assert.equal((await guarantees(number))[0].id,a.id);assert.equal(ok(await rpc('/api/garantias/'+a.id)).data.eventos.length,1);checked('Persistencia después de cerrar sesión');
 ok(await rpc('/api/notificaciones/vista-previa-individual'));assert.equal(ok(await rpc('/api/notificaciones/configuracion-correo')).data.automaticEnabled,false);checked('Vista previa y automatización deshabilitada');
 result.completed=true;result.finishedAt=new Date().toISOString();checkpoint();
}catch(error){result.failure=/^[A-Z_0-9]+$/.test(error.message)?error.message:'PILOT_ASSERTION_FAILED';if(!regression)try{result.visibleControls=await evaluate('Array.from(document.querySelectorAll("button")).map(b=>({title:b.title,text:b.textContent,disabled:b.disabled}))');fs.writeFileSync(path.join(folder,'google-pilot-failure.png'),Buffer.from((await page.screenshot()).data,'base64'));}catch{}checkpoint();throw new Error(result.failure);}
finally{await page.close();}

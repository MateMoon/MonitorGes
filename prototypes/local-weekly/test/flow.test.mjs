import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {prisma,state,snapshot,prototypeRoot} from '../src/runtime.mjs';
import {seed,workbook,fakeRow} from '../src/fixtures.mjs';
import {runWeekly,weeklyPeriod} from '../src/weekly.mjs';
import {startServer} from '../src/server.mjs';

let server,origin,cookie,credentials,guaranteeId,distinctId;
const request=async(url,method='GET',body,session=cookie)=>{
  const response=await fetch(origin+url,{method,headers:{origin,...(session?{cookie:session}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data=response.status===204?null:await response.json();return {response,status:response.status,data};
};
async function upload(rows,id=randomUUID(),buffer) {
  const bytes=buffer||await workbook(rows);const form=new FormData();form.append('archivo',new Blob([Uint8Array.from(bytes)]),'nomina-ficticia.xlsx');
  const response=await fetch(origin+'/api/importaciones',{method:'POST',headers:{origin,cookie,'x-import-request-id':id},body:form});return {status:response.status,data:await response.json()};
}
const detail=async id=>(await request(`/api/garantias/${id}`)).data.data;
async function retained(start,limit,decision,extra={}) {
  await upload([fakeRow(start,limit)]);
  const list=await request('/api/calidad-datos/pendientes');const row=list.data.data.find(r=>r.importacionId);
  // Find the specifically imported row, not an older unresolved contradiction.
  const pending=await prisma.filaImportacion.findFirstOrThrow({where:{estado:'PENDIENTE',datosValidados:{path:['fechaInicio'],equals:start}},orderBy:{createdAt:'desc'}});
  const review=(await request(`/api/calidad-datos/pendientes/${pending.id}`)).data.data;
  const input={version:review.version,solicitudId:randomUUID(),huellaRevision:review.huellaRevision,justificacion:'Revisión completamente ficticia del prototipo',decision,...extra};
  if(decision==='MISMA')input.garantiaExistenteId=guaranteeId;else input.confirmaDistintaDeTodas=true;
  const result=await request(`/api/calidad-datos/pendientes/${pending.id}/resolver`,'POST',input);
  assert.equal(result.status,200,JSON.stringify(result.data));return result.data.data;
}
async function childWeekly(at) {
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['src/cli.mjs','weekly','--at',at],{cwd:prototypeRoot,env:process.env,windowsHide:true,stdio:['ignore','pipe','pipe']});let out='',err='';
    child.stdout.on('data',v=>{out+=v});child.stderr.on('data',v=>{err+=v});child.on('error',reject);child.on('exit',code=>code===0||code===2?resolve(JSON.parse(out)):reject(new Error('Proceso semanal ficticio falló: '+err)));
  });
}
before(async()=>{
  credentials=await seed();
  const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
  const started=await startServer(port);server=started.app;origin=started.origin;
  const login=await request('/api/auth/login','POST',{username:credentials.username,password:credentials.password},'');assert.equal(login.status,200,JSON.stringify(login.data));cookie=login.response.headers.get('set-cookie').split(';')[0];
});
after(async()=>{
  await server?.close();fs.writeFileSync(path.join(state,'test-expectations.json'),JSON.stringify(await snapshot()));await prisma.$disconnect();
});

test('rechaza apuntar a QA antes de inicializar Prisma',async()=>{
  const result=await new Promise(resolve=>{const child=spawn(process.execPath,['src/cli.mjs','weekly'],{cwd:prototypeRoot,env:{...process.env,GES_FREE_PROTOTYPE_DATABASE_URL:'postgresql://fake:fake@127.0.0.1:5432/monitor_garantias_qa?schema=public'},windowsHide:true,stdio:['ignore','ignore','ignore']});child.on('exit',code=>resolve(code));});assert.notEqual(result,0);
});
test('sirve el React existente y el panel de simulación solo para ADMIN',async()=>{const r=await fetch(origin);assert.equal(r.status,200);const html=await r.text();assert.match(html,/id="root"/);assert.match(html,/PROTOTIPO AISLADO/);assert.equal((await fetch(origin+'/prototype',{headers:{cookie}})).status,200);assert.equal((await fetch(origin+'/prototype')).status,401);});
test('importa Excel mediante el endpoint original y conserva PostgreSQL persistente',async()=>{
  const buffer=fs.readFileSync(path.join(state,'base-ficticia.xlsx')),result=await upload([],randomUUID(),buffer);assert.equal(result.status,201);assert.equal(result.data.data.registrosNuevos,3);
  const list=await request('/api/garantias');assert.equal(list.data.pagination.total,3);guaranteeId=list.data.data.find(g=>g.problemaSalud==='Problema ficticio A').id;
});
test('conserva búsqueda POST privada y exige autenticación',async()=>{
  assert.equal((await request('/api/garantias/buscar','POST',{rut:'10000000-8'})).data.pagination.total,3);
  assert.equal((await request('/api/garantias/buscar','POST',{rut:'10000000-8'},'')).status,401);
});
test('registra una gestión real del backend en la base ficticia',async()=>{const r=await request(`/api/garantias/${guaranteeId}/gestion`,'POST',{tipoActuacion:'CITACION',comentario:'Citación ficticia',revisionGestion:0});assert.equal(r.status,200);assert.equal((await detail(guaranteeId)).estadoGestion,'EN_GESTION');});
test('una coincidencia segura actualiza plazo/responsable y conserva gestión e historial',async()=>{
  const result=await upload([fakeRow('2026-11-01','2026-12-02','Centro ficticio actualizado')]);assert.equal(result.status,201);assert.equal(result.data.data.registrosActualizados,1);
  const g=await detail(guaranteeId);assert.equal(g.estadoGestion,'EN_GESTION');assert.equal(g.revisionGestion,1);assert.equal(g.eventos.length,1);
});
test('reintentar una importación y repetir filas equivalentes no duplica garantías',async()=>{
  const id=randomUUID(),r=fakeRow('2026-11-01','2026-12-02','Centro ficticio actualizado'),buffer=await workbook([r,r]);
  const first=await upload([],id,buffer),again=await upload([],id,buffer);assert.equal(first.status,201);assert.equal(again.status,201);assert.equal(first.data.data.id,again.data.data.id);assert.equal(first.data.data.registrosRepetidosOmitidos,1);assert.equal(await prisma.garantia.count(),3);
});
test('retiene contradicciones antes de que alguna sobrescriba la garantía',async()=>{
  const before=await detail(guaranteeId);const result=await upload([fakeRow('2026-11-01','2026-12-05'),fakeRow('2026-11-01','2026-12-06')]);
  assert.equal(result.data.data.registrosPendientesRevision,2);assert.equal((await detail(guaranteeId)).fechaLimite,before.fechaLimite);
});
test('conserva la decisión MISMA y la justificación auditada',async()=>{const count=await prisma.garantia.count();await retained('2026-11-04','2026-12-04','MISMA');assert.equal(await prisma.garantia.count(),count);assert.equal((await detail(guaranteeId)).estadoGestion,'EN_GESTION');});
test('ACTUALIZAR modifica fuentes y mantiene gestiones',async()=>{
  await retained('2026-11-05','2026-12-05','MISMA',{actualizarDatos:true});const g=await detail(guaranteeId);assert.equal(g.fechaInicio,'2026-11-05');assert.equal(g.estadoGestion,'EN_GESTION');assert.equal(g.eventos.length,1);
});
test('DISTINTA crea exactamente una garantía adicional',async()=>{const count=await prisma.garantia.count();const r=await retained('2026-11-06','2026-12-06','DISTINTA');distinctId=r.resolucion.garantiaResultadoId;assert.equal(await prisma.garantia.count(),count+1);});
test('mantiene cumplimiento con respaldo y auditoría SOME de las tres decisiones',async()=>{
  const fulfilled=await request(`/api/garantias/${distinctId}/estado-gestion`,'POST',{estadoGestion:'CUMPLIDA',respaldo:'Respaldo exclusivamente ficticio',comentario:'Cumplimiento ficticio',revisionGestion:0});assert.equal(fulfilled.status,200);
  assert.equal((await request('/api/calidad-datos/decisiones')).data.pagination.total,3);
  assert.equal((await request('/api/supervision/resumen')).status,200);assert.equal((await request('/api/supervision/responsabilidades')).status,200);assert.equal((await request('/api/supervision/eventos')).status,200);
});
test('LECTOR mantiene alcance por responsabilidades y no revisa ni modifica',async()=>{
  const login=await request('/api/auth/login','POST',{username:'lector.prototipo',password:credentials.password},'');assert.equal(login.status,200);const reader=login.response.headers.get('set-cookie').split(';')[0];
  const list=await request('/api/garantias','GET',undefined,reader);assert.ok(list.data.data.every(g=>g.problemaSalud==='Problema ficticio A'));
  assert.equal((await request('/api/calidad-datos/pendientes','GET',undefined,reader)).status,403);
  assert.equal((await request('/prototype/weekly','POST',undefined,reader)).status,403);
});
test('Chrome abre el Monitor original y su modal de Calidad contra PostgreSQL aislado',async()=>{
  const {browser}=await import('../../../functions/test/browser-helper.ts');const page=await browser();
  try {
    await page.call('Page.navigate',{url:origin});await page.until(`!!document.querySelector('input[autocomplete="username"]')`);
    await page.evaluate(`(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [selector,value]of [['input[autocomplete="username"]',${JSON.stringify(credentials.username)}],['input[type="password"]',${JSON.stringify(credentials.password)}]]){const el=document.querySelector(selector);set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
    await page.evaluate(`document.querySelector('button[type="submit"]').click()`);await page.until(`document.body.innerText.includes('Dashboard')&&!document.querySelector('input[type="password"]')`);
    await page.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Calidad de datos'||b.title==='Calidad de datos').click()`);
    await page.until(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Revisar')`);
    await page.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Revisar').click()`);await page.until(`!!document.querySelector('dialog[open] input[value="MISMA"]')`);
    assert.equal(await page.evaluate(`document.querySelectorAll('dialog input[type="radio"]:checked').length`),0);
    assert.equal(await page.evaluate(`document.querySelector('dialog').innerText.includes('Garantía existente')&&document.querySelector('dialog').innerText.includes('Nueva nómina')`),true);
  } finally {await page.close();}
});
test('calcula semanas y horario Santiago, incluida la transición de año',()=>{
  assert.equal(weeklyPeriod(new Date('2026-11-23T10:00:00Z')).due,false);assert.equal(weeklyPeriod(new Date('2026-11-23T11:00:00Z')).due,true);
  assert.equal(weeklyPeriod(new Date('2027-01-01T12:00:00Z')).week,'2026-12-28');
});
test('antes del horario semanal no reserva ni simula envíos',async()=>{const result=await runWeekly(new Date('2026-11-23T10:00:00Z'));assert.equal(result.simulated,0);assert.equal((await snapshot()).semanas,0);});
test('recupera el inicio tardío, genera HTML por responsabilidad y excluye cumplidas/plazos lejanos',async()=>{
  const messages=[];const result=await runWeekly(new Date('2026-11-27T12:00:00Z'),{afterSimulation:m=>messages.push(m)});
  assert.equal(result.mode,'SIMULACION');assert.equal(result.week,'2026-11-23');assert.equal(result.reportDate,'2026-11-27');assert.equal(result.simulated,2);
  const professional=messages.find(m=>m.to==='profesional.prototipo@example.invalid'),coordinator=messages.find(m=>m.to==='coordinador.prototipo@example.invalid');
  assert.ok(professional&&coordinator);assert.match(professional.text,/2026-12-05/);assert.doesNotMatch(professional.text,/2026-11-25|2027-03-01|2026-12-06/);
  assert.match(coordinator.text,/2026-11-25/);assert.match(coordinator.text,/vencida/i);assert.doesNotMatch(coordinator.text,/2027-03-01|2026-12-06/);
  assert.match(professional.html,/2026-12-05/);const journal=await prisma.$queryRawUnsafe('SELECT resultado,archivo FROM "PrototipoSimulacion"');
  assert.equal(journal.length,2);assert.ok(journal.every(r=>r.resultado==='SIMULADO'&&fs.readFileSync(path.join(state,'reports',r.archivo),'utf8').includes('NO SE HA ENVIADO')));
});
test('otro proceso sin navegador no repite los informes de la misma semana, ni otro día',async()=>{
  const before=await snapshot();const result=await childWeekly('2026-11-28T12:00:00Z');assert.equal(result.simulated,0);assert.equal(result.reportDate,'2026-11-27');assert.equal((await snapshot()).simulaciones,before.simulaciones);
});
test('dos procesos concurrentes de la semana siguiente no duplican destinatarios',async()=>{
  const before=await snapshot();const results=await Promise.all([childWeekly('2026-11-30T12:00:00Z'),childWeekly('2026-11-30T12:00:00Z')]);assert.equal(results.reduce((n,r)=>n+r.simulated,0),2);assert.equal((await snapshot()).simulaciones,before.simulaciones+2);
});
test('un fallo transitorio queda registrado y solo se reintenta el destinatario fallido',async()=>{
  const recipient='profesional.prototipo@example.invalid',date='2026-12-07';
  const first=await runWeekly(new Date(date+'T12:00:00Z'),{failure:'transient',failRecipient:recipient});assert.equal(first.failed,1);assert.equal(first.simulated,1);
  const user=await prisma.usuario.findUniqueOrThrow({where:{username:'profesional.prototipo'}});await prisma.envioInformeIndividual.updateMany({where:{usuarioId:user.id,fechaInforme:new Date(date)},data:{updatedAt:new Date(Date.now()-600000)}});
  const retry=await runWeekly(new Date('2026-12-08T12:00:00Z'));assert.equal(retry.simulated,1);
  const record=await prisma.envioInformeIndividual.findFirstOrThrow({where:{usuarioId:user.id,fechaInforme:new Date(date)},include:{intentosDetalle:true}});assert.equal(record.intentosDetalle.length,2);
});
test('un resultado incierto no se reenvía automáticamente',async()=>{
  const recipient='coordinador.prototipo@example.invalid',before=await snapshot();
  const first=await runWeekly(new Date('2026-12-14T12:00:00Z'),{failure:'uncertain',failRecipient:recipient});assert.equal(first.uncertain,1);
  const again=await runWeekly(new Date('2026-12-15T12:00:00Z'));assert.equal(again.simulated,0);assert.equal((await snapshot()).simulaciones,before.simulaciones+2);
});
test('la simulación deja resultados persistentes y no exige tener abierta la interfaz',async()=>{
  assert.equal((await request('/prototype/results')).data.mode,'SIMULACION');
  const attempts=await prisma.intentoInformeIndividual.count();assert.ok(attempts>=8);assert.ok((await snapshot()).gestiones>=2);
});

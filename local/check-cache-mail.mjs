// Focused Chrome checks against the real local backend/emulators; no real mail.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { googleBrowser } from '../spark/scripts/google-browser.mjs';
import { startServer } from '../spark/test/browser-server.mjs';
import { runtime, project } from '../spark/test/harness.mjs';
const folder = path.resolve('local/.state/cache-mail');
fs.mkdirSync(folder, { recursive: true });
assert.equal(project, 'demo-ges-spark');
const seed = runtime(); seed.bootstrap({username:'admin.local',nombre:'Administrador ficticio cache',apellido:'Ensayo',email:'admin.local@example.invalid',password:'MonGesLocal!2026'});
process.env.SPARK_SPLIT_TEST='1';
const {server,origin}=await startServer();
const requireTools=createRequire(new URL('../functions/package.json',import.meta.url));
await requireTools('esbuild').build({stdin:{contents: "export {apiRequest} from './src/services/api.ts';export {importFile} from './src/services/importaciones.ts';export {registrarGestionGarantia} from './src/services/garantias.ts';",resolveDir:process.cwd()},outfile:path.join(folder,'test-tools.js'),bundle:true,format:'esm',platform:'browser',define:{'import.meta.env.VITE_RUNTIME':JSON.stringify('apps-script'),'import.meta.env.VITE_API_URL':JSON.stringify('')}});
const baseHandler=server.listeners('request')[0];server.removeAllListeners('request');server.on('request',(req,res)=>{if(req.url==='/test-tools.js'){res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(path.join(folder,'test-tools.js')))}else baseHandler(req,res)});
async function browser(){const p=await googleBrowser();return {evaluate:e=>p.evaluate(e,undefined,180000),until:e=>p.until(e,180000),rpc:p.rpc,close:p.close,call:async(m,a)=>{if(m==='Page.navigate'){await p.navigate(a.url);await new Promise(r=>setTimeout(r,300));await p.find(30000,true,'body');return;}return p.call(m,a,p.root,180000)}}}
const run = randomUUID().slice(0, 8), problem = 'Cache ficticia ' + run, password = 'Ficticio-Cache!2026';
const page = await browser(), adminPage = await browser(), created = [], checks = [];
const checked = name => { checks.push(name); console.log('OK ' + name) };
const rpc = (p,url,body,method=body?'POST':'GET') => p.rpc({method,path:url,...(body?{body}:{})});
function ok(r, status = 200) { assert.equal(r.status, status, r.body?.error?.code); return r.body }
async function login(p, email = 'admin.local@example.invalid', pass = 'MonGesLocal!2026') {
  await p.call('Page.navigate', { url: origin }); await p.until('!!document.querySelector("input[type=password]")');
  await p.evaluate(`(()=>{const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [sel,v]of [['input[autocomplete=username]',${JSON.stringify(email)}],['input[type=password]',${JSON.stringify(pass)}]]){const e=document.querySelector(sel);s.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('button[type=submit]').click();})()`);
  await p.until('!!document.querySelector("main")&&!document.querySelector("input[type=password]")');
}
const active = name => `[data-screen="${name}"]:not([hidden])`;
async function navigate(name, label) { await page.evaluate(`document.querySelector('nav button[title=${JSON.stringify(label)}]').click()`); await page.until(`!!document.querySelector(${JSON.stringify(active(name))})&&!document.querySelector(${JSON.stringify(active(name))})?.querySelector('.animate-pulse,.animate-spin')`); }
const count = prefix => page.evaluate(`__cacheCalls.filter(p=>p.startsWith(${JSON.stringify(prefix)})).length`);
async function screenshot(name) { const image = await page.call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(folder, name + '.png'), Buffer.from(image.data, 'base64')) }
let htmlServer;
try {
  await login(page); await login(adminPage);
  await page.evaluate(`globalThis.__cacheCalls=[];const realFetch=window.fetch;window.fetch=(input,init)=>{const p=new URL(typeof input==='string'?input:input.url,location.href).pathname;if(p==='/rpc'){const r=JSON.parse(init.body);__cacheCalls.push(r.path.split('?')[0]);}return realFetch(input,init);};`);
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Ficticio');
  sheet.addRow(['Problema de salud','RUT','DV','Nombre','Fecha de Inicio','Fecha Limite','Dias que faltan para el Vencimiento de la Garantia','Nombre de la garantia','Responsable de la garantia']);
  const dv = n => { let sum=0,f=2;for(const c of [...String(n)].reverse()){sum+=+c*f;f=f===7?2:f+1}const d=11-sum%11;return d===11?'0':d===10?'K':String(d) };
  const start = 56000000 + Math.floor(Math.random()*100000);
  for(let i=0;i<20;i++) sheet.addRow([problem,start+i,dv(start+i),'Paciente ficticio cache '+i,'2026-11-01','2026-12-20',0,'Garantia ficticia cache','Centro ficticio']);
  const bytes = Buffer.from(await book.xlsx.writeBuffer()).toString('base64');
  await page.evaluate(`(async()=>{const {importFile,apiRequest}=await import('/test-tools.js');await apiRequest('/api/auth/me');const bytes=Uint8Array.from(atob(${JSON.stringify(bytes)}),c=>c.charCodeAt(0));await importFile(new File([bytes],'cache-ficticia.xlsx'));return true})()`);
  await navigate('garantias', 'Garantías');
  await page.evaluate(`(()=>{const e=document.querySelector('${active('garantias')} select[aria-label="Filtrar por problema de salud"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(problem)});e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await page.until(`document.querySelector('${active('garantias')}').innerText.includes('de 20')&&!document.querySelector('${active('garantias')} .animate-pulse')`);
  await page.evaluate(`document.querySelector('${active('garantias')}').querySelectorAll('button')[document.querySelector('${active('garantias')}').querySelectorAll('button').length-1].click()`);
  await page.until(`document.querySelector('${active('garantias')}').innerText.includes('Página 2 de 2')&&!document.querySelector('${active('garantias')} .animate-pulse')`);
  const before = await count('/api/garantias');
  await navigate('dashboard','Dashboard'); const time = performance.now(); await navigate('garantias','Garantías'); const returnMs = Math.round(performance.now()-time);
  assert.equal(await count('/api/garantias'),before); assert.equal(await page.evaluate(`document.querySelector('${active('garantias')} select[aria-label="Filtrar por problema de salud"]').value`),problem);
  assert.equal(await page.evaluate(`document.querySelector('${active('garantias')}').innerText.includes('Página 2 de 2')`),true); checked('Garantías inmediata, sin HTTP, filtro y página conservados ('+returnMs+' ms)');
  await screenshot('navegacion-escritorio');
  for(const [name,label,prefix]of [['supervision','Supervisión SOME','/api/supervision'],['calidad','Calidad de datos','/api/calidad-datos'],['dashboard','Dashboard','/api/dashboard']]){
    await navigate(name,label);const n=await count(prefix);await navigate('garantias','Garantías');await navigate(name,label);assert.equal(await count(prefix),n);checked(label+' conserva datos sin repetir consultas');
  }
  const guarantee = ok(await rpc(page,'/api/garantias/buscar',{problemaSalud:problem})).data[0];
  await navigate('garantias','Garantías');const beforeWrite=await count('/api/garantias/buscar');
  await page.evaluate(`(async()=>{const {registrarGestionGarantia}=await import('/test-tools.js');await registrarGestionGarantia(${JSON.stringify(guarantee.id)},{tipoActuacion:'CITACION',comentario:'Gestion ficticia de prueba cache',revisionGestion:0});return true})()`);
  await page.until(`!!document.querySelector('${active('garantias')} .animate-pulse')`);
  await page.until(`__cacheCalls.filter(p=>p==='/api/garantias/buscar').length>${beforeWrite}&&!document.querySelector('${active('garantias')} .animate-pulse')`);
  assert.equal(await page.evaluate(`document.querySelector('${active('garantias')}').innerText.includes('Página 2 de 2')`),true);
  checked('Gestión real actualiza Garantías sin reiniciar página 2');
  await page.evaluate(`(()=>{const b=document.querySelector('${active('garantias')}').querySelectorAll('button');b[b.length-2].click()})()`);
  await page.until(`document.querySelector('${active('garantias')}').innerText.includes('Página 1 de 2')&&!document.querySelector('${active('garantias')} .animate-pulse')`);
  const firstPageBefore=await count('/api/garantias/buscar');
  await page.evaluate(`(async()=>{const {registrarGestionGarantia}=await import('/test-tools.js');await registrarGestionGarantia(${JSON.stringify(guarantee.id)},{tipoActuacion:'CITACION',comentario:'Prueba ficticia cache página 1',revisionGestion:1});return true})()`);
  await page.until(`!!document.querySelector('${active('garantias')} .animate-pulse')`);
  await page.until(`__cacheCalls.filter(p=>p==='/api/garantias/buscar').length>${firstPageBefore}&&!document.querySelector('${active('garantias')} .animate-pulse')`);
  checked('Gestión en página 1 también fuerza la consulta');
  const oldDashboard=await count('/api/dashboard');await navigate('dashboard','Dashboard');assert.equal(await count('/api/dashboard'),oldDashboard+1);checked('Pantalla inactiva se actualiza solo al regresar tras gestión');
  await page.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await navigate('garantias','Garantías');await screenshot('navegacion-movil');
  await page.call('Emulation.clearDeviceMetricsOverride');
  for(const [i,rol]of ['COORDINADOR_SOME','PROFESIONAL','LECTOR'].entries()) created.push(ok(await rpc(adminPage,'/api/usuarios',{username:'cache.'+run+'.'+i,nombre:'Usuario ficticio cache '+run,apellido:'Ensayo',email:'cache.'+run+'.'+i+'@example.invalid',password,rol,activo:true,recibirInformeAutomatico:false,reglasAsignacion:[{problemaSalud:problem,establecimiento:'',tipoGarantia:''}]}),201).data);
  await page.evaluate(`document.querySelector('button[title="Cerrar sesión"]').click()`);await page.until('!!document.querySelector("input[type=password]")');assert.equal(await page.evaluate('document.querySelectorAll("[data-screen]").length'),0);checked('Cerrar sesión elimina todas las pantallas clínicas');
  for(const u of created){await login(page,u.email,password);assert.equal(ok(await rpc(page,'/api/auth/me')).data.user.rol,u.rol);ok(await rpc(page,'/api/usuarios'),403);ok(await rpc(page,'/api/supervision/resumen'),u.rol==='COORDINADOR_SOME'?200:403);if(u.rol!=='LECTOR'){await page.evaluate(`document.querySelector('button[title="Cerrar sesión"]').click()`);await page.until('!!document.querySelector("input[type=password]")');}}
  const reader=created[2];ok(await rpc(adminPage,'/api/usuarios/'+reader.id,{nombre:reader.nombre,email:reader.email,rol:reader.rol,activo:false},'PUT'));
  await page.evaluate(`window.dispatchEvent(new Event('ges:session-recheck'))`);await page.until('!!document.querySelector("input[type=password]")');assert.equal(await page.evaluate('document.querySelectorAll("[data-screen]").length'),0);checked('Cuatro roles y revocación real eliminan la caché');

  const require=createRequire(new URL('../functions/package.json',import.meta.url));const {build}=require('esbuild');
  await build({entryPoints:['functions/src/report-html.ts'],outfile:path.join(folder,'report.mjs'),bundle:true,platform:'node',format:'esm'});
  await build({entryPoints:['backend/src/modules/notificaciones/report-service.ts'],outfile:path.join(folder,'desktop.mjs'),bundle:true,platform:'node',format:'esm'});
  const {formatGuaranteeReportHtml:responsive}=await import(pathToFileURL(path.join(folder,'report.mjs'))),{formatGuaranteeReportHtml:desktop}=await import(pathToFileURL(path.join(folder,'desktop.mjs')));
  const rows=[{id:'ficticio',nombreGarantia:'Garantía completamente ficticia con una descripción extensa',rut:'55.555.555-5',nombrePaciente:'Paciente ficticio de ejemplo',fechaLimite:'2026-12-10',responsable:'Centro ficticio de responsabilidad con nombre extenso',estado:'critica',diasRestantes:2}];
  const old=desktop(rows,'2026-12-08'),html=responsive(rows,'2026-12-08');fs.writeFileSync(path.join(folder,'correo.html'),html);
  htmlServer=createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(req.url==='/old'?old:html)});await new Promise(r=>htmlServer.listen(0,'127.0.0.1',r));const mailOrigin='http://127.0.0.1:'+htmlServer.address().port;
  const geometry=()=>page.evaluate(`JSON.stringify([...document.querySelectorAll('table,td')].map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}))`);
  await page.call('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});await page.call('Page.navigate',{url:mailOrigin+'/old'});await page.until('!!document.querySelector("table")');const original=await geometry();
  await page.call('Page.navigate',{url:mailOrigin});await page.until('!!document.querySelector(".ges-mobile-key")');assert.equal(await geometry(),original);await screenshot('correo-escritorio');checked('Correo escritorio: misma geometría que el original');
  for(const width of [375,390]){await page.call('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await page.evaluate(`document.documentElement.scrollWidth<=window.innerWidth&&[...document.querySelectorAll('tbody td')].every(e=>e.getBoundingClientRect().right<=innerWidth&&getComputedStyle(e).fontSize==='16px')`),true);assert.equal(await page.evaluate(`document.querySelectorAll('tbody td').length`),7);await screenshot('correo-movil-'+width)}checked('Correo móvil: 7 campos legibles, sin desborde a 375/390 px');
  fs.writeFileSync(path.join(folder,'result.json'),JSON.stringify({checks,returnMs,emailsSent:0,project:'demo-ges-spark',realEmailClientTested:false},null,2));
} finally {
  for(const u of created)try{ok(await rpc(adminPage,'/api/usuarios/'+u.id,{nombre:u.nombre,email:u.email,rol:u.rol,activo:false},'PUT'))}catch{}
  htmlServer?.close();await page.close();await adminPage.close();await new Promise(r=>server.close(r));
}

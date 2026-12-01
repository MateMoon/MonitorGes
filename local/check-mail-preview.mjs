import fs from 'node:fs';import assert from 'node:assert/strict';import path from 'node:path';import {createRequire} from 'node:module';import {createServer} from 'node:http';import {pathToFileURL} from 'node:url';import {browser} from '../functions/test/browser-helper.ts';
const folder=path.resolve('local/.state/cache-mail');fs.mkdirSync(folder,{recursive:true});const page=await browser();let htmlServer;const checked=console.log;const screenshot=async name=>{const r=await page.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(folder,name+'.png'),Buffer.from(r.data,'base64'));};
try{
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

  assert.ok(responsive(Array(150).fill(rows[0]), '2026-12-08').length < 180000);
  checked('150 garantías ficticias conservan el límite HTML existente');
}finally{htmlServer?.close();await page.close();}

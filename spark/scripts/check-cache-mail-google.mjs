// Authorized postpublication check. No screenshots or clinical response dumps.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { googleBrowser } from './google-browser.mjs';
const admin = JSON.parse(fs.readFileSync(new URL('../.state/FirstAdmin.fictitious.json', import.meta.url)));
const old = JSON.parse(fs.readFileSync(new URL('../.state/performance-release/post-publication-trial.json', import.meta.url)));
const record = JSON.parse(fs.readFileSync(new URL('../.state/google-deployment.json', import.meta.url)));
assert.equal(admin.email, 'admin.ensayo@example.invalid');
assert.equal(old.completed, true);
const problem = 'Ensayo rendimiento ficticio ' + old.run;
const page = await googleBrowser({ countPosts: true }), results = [], timings = {};
const managementOnly = process.argv.includes('--management-only');
let traceAvailable = false;
const active = name => `[data-screen="${name}"]:not([hidden])`;
const checked = name => { results.push(name); console.log('OK ' + name); fs.writeFileSync(new URL('../.state/cache-mail-release/google-check.json',import.meta.url),JSON.stringify({version:record.versionNumber,results,returnMs:timings,emailsSent:0,clinicalDataRecorded:false},null,2)); };
async function navigate(name, label) {
  await page.evaluate(`document.querySelector('nav button[title=${JSON.stringify(label)}]').click()`);
  await page.until(`!!document.querySelector(${JSON.stringify(active(name))})&&!document.querySelector(${JSON.stringify(active(name))})?.querySelector('.animate-pulse,.animate-spin')&&!document.querySelector('main[hidden]')`, 180000);
}
try {
  await page.navigate('https://monges-4fb7c.web.app');
  for (let i = 0; i < 60; i++) { const r = await page.call('Runtime.evaluate', { expression: '!!document.querySelector("a")', returnByValue: true }, page.root); if (r.result.value) break; await new Promise(r => setTimeout(r, 100)) }
  await page.call('Runtime.evaluate', { expression: 'document.querySelector("a").click()' }, page.root);
  await page.find(120000); await page.until('!!document.querySelector("input[type=password]")');
  await page.evaluate(`(()=>{const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [sel,v]of [['input[autocomplete=username]',${JSON.stringify(admin.email)}],['input[type=password]',${JSON.stringify(admin.password)}]]){const e=document.querySelector(sel);s.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('button[type=submit]').click();})()`);
  await page.until(`!!document.querySelector('${active('dashboard')}')&&!document.querySelector('${active('dashboard')} .animate-pulse')`, 180000); checked('Apertura y login publicados');
  await navigate('garantias', 'Garantías');
  await page.evaluate(`(()=>{const e=document.querySelector('${active('garantias')} select[aria-label="Filtrar por problema de salud"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(problem)});e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await page.until(`document.querySelector('${active('garantias')} select[aria-label="Filtrar por problema de salud"]').value===${JSON.stringify(problem)}&&!document.querySelector('${active('garantias')} .animate-pulse')`, 180000);
  const probeCount = page.networkPosts(); await page.rpc({method:'GET',path:'/api/auth/me'}); traceAvailable = page.networkPosts() > probeCount;
  if (!managementOnly) { await navigate('supervision','Supervisión SOME'); await navigate('calidad','Calidad de datos'); }
  for (const [name,label] of (managementOnly ? [['dashboard','Dashboard'],['garantias','Garantías']] : [['garantias','Garantías'],['dashboard','Dashboard'],['supervision','Supervisión SOME'],['calidad','Calidad de datos']])) {
    const count = page.networkPosts(), start = performance.now(); await navigate(name,label);
    await page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
    timings[name] = Math.round(performance.now() - start); if(traceAvailable)assert.equal(page.networkPosts(), count, 'REPEATED_GOOGLE_RPC'); assert.ok(timings[name]<1000,'CACHED_NAVIGATION_SLOW'); checked(label + ' inmediato' + (traceAvailable?' sin POST Google':''));
  }
  await navigate('garantias','Garantías'); assert.equal(await page.evaluate(`document.querySelector('${active('garantias')} select[aria-label="Filtrar por problema de salud"]').value`),problem); checked('Filtro conservado');
  const detailResponse = await page.rpc({method:'GET',path:'/api/garantias/'+old.guaranteeIds[0]}); assert.equal(detailResponse.status,200);
  const detail = detailResponse.body.data;
  assert.equal(detail.problemaSalud,problem); assert.equal(detail.nombreGarantia,'Garantia ficticia de rendimiento'); assert.ok(detail.paciente.nombre.startsWith('Paciente ficticio '+old.run));
  const oldEvents = detail.eventos.length;
  await page.evaluate(`(()=>{const row=Array.from(document.querySelectorAll('${active('garantias')} tbody tr')).find(e=>e.cells[2]?.textContent.replace(/[.\s]/g,'')===${JSON.stringify(detail.paciente.rut.replace(/[.\s]/g,''))});if(!row)throw Error('FICTITIOUS_ROW_NOT_VISIBLE');row.querySelector('button').click();})()`);
  await page.until(`!!document.querySelector('section[aria-label="Seguimiento de la garantía"] textarea')`,180000);
  await page.evaluate(`(()=>{const area=document.querySelector('section[aria-label="Seguimiento de la garantía"] textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(area,'Gestión ficticia para comprobar invalidación de caché');area.dispatchEvent(new Event('input',{bubbles:true}));Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Registrar gestión').click();})()`);
  await page.until(`document.body.innerText.includes('Gestión registrada correctamente.')`,180000);
  await page.evaluate(`document.querySelector('nav button[title="Garantías"]').click()`);
  await page.until(`!!document.querySelector('${active('garantias')} .animate-pulse')`,15000);
  await page.until(`!document.querySelector('${active('garantias')} .animate-pulse')`,180000);
  checked('Gestión real por interfaz invalida y recarga el listado');
  const after = await page.rpc({method:'GET',path:'/api/garantias/'+old.guaranteeIds[0]}); assert.equal(after.status,200); assert.equal(after.body.data.eventos.length,oldEvents+1);
  await page.evaluate(`document.querySelector('button[title="Cerrar sesión"]').click()`); await page.until('!!document.querySelector("input[type=password]")',120000);
  assert.equal(await page.evaluate('document.querySelectorAll("[data-screen]").length'),0); checked('Logout retira todos los datos conservados');
  fs.writeFileSync(new URL('../.state/cache-mail-release/google-check.json',import.meta.url),JSON.stringify({version:record.versionNumber,results,returnMs:timings,emailsSent:0,clinicalDataRecorded:false},null,2));
  console.log(JSON.stringify({version:record.versionNumber,returnMs:timings,checks:results.length}));
} finally { await page.close() }

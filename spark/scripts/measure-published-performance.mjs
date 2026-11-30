// Real Chrome measurements. Persist timings only, never DOM/clinical payloads.
import fs from 'node:fs';import assert from 'node:assert/strict';import {googleBrowser} from './google-browser.mjs';
const state=new URL('../.state/',import.meta.url),read=n=>JSON.parse(fs.readFileSync(new URL(n,state),'utf8'));
const admin=read('FirstAdmin.fictitious.json'),release=read('google-deployment.json');assert.equal(admin.email,'admin.ensayo@example.invalid');
const baseline=process.argv.includes('--baseline'),output=baseline?'published-performance-baseline-v2.json':'published-performance-result.json';
const page=await googleBrowser(),report={version:release.versionNumber,checkedAt:new Date().toISOString(),productionClinicalDataPersisted:false,measurements:{}};
const measure=async(name,action)=>{const start=performance.now();await action();report.measurements[name]=Math.round(performance.now()-start);console.log('OK '+name+' '+report.measurements[name]+' ms');fs.writeFileSync(new URL(output,state),JSON.stringify(report,null,2));};
const useful=()=>page.until(`!!document.querySelector('main')&&!document.querySelector('main').innerText.includes('Cargando')&&!document.querySelector('main').innerText.includes('No se pudo')`,180000);
try{
 await measure('hostingToForm',async()=>{await page.navigate('https://monges-4fb7c.web.app');for(let i=0;i<40;i++){const r=await page.call('Runtime.evaluate',{expression:'!!document.querySelector("a")',returnByValue:true},page.root);if(r.result.value)break;await new Promise(r=>setTimeout(r,100));}await page.call('Runtime.evaluate',{expression:'document.querySelector("a").click()'},page.root);await page.find();await page.until('!!document.querySelector("input[type=password]")');});
 await page.evaluate(`globalThis.__gesTimings=[];window.addEventListener('ges:performance',e=>globalThis.__gesTimings.push(e.detail));`);
 report.resources=await page.evaluate(`performance.getEntriesByType('resource').filter(r=>r.name.startsWith('https://monges-4fb7c.web.app/app/assets/')).map(r=>({file:r.name.split('/').pop(),ms:r.duration,bytes:r.encodedBodySize}))`);
 assert.ok(!report.resources.some(r=>r.file.includes('exceljs')));
 await measure('loginUntilDashboardShell',async()=>{await page.evaluate(`(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [sel,value]of [['input[autocomplete=username]',${JSON.stringify(admin.email)}],['input[type=password]',${JSON.stringify(admin.password)}]]){const e=document.querySelector(sel);set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('button[type=submit]').click();})()`);await page.until('!!document.querySelector("main")&&!document.querySelector("input[type=password]")',180000);});
 await measure('dashboardAfterLogin',useful);
 await measure('navigateGuarantees',async()=>{await page.evaluate(`document.querySelector('button[title="Garantías"]').click()`);await page.until(`document.querySelector('header h1')?.textContent==='Garantías'`,180000);if(!baseline)await page.until(`__gesTimings.some(m=>m.route==='guarantees')`,180000);await useful();});
 await measure('navigateSupervision',async()=>{await page.evaluate(`document.querySelector('button[title="Supervisión SOME"]').click()`);await page.until(`document.querySelector('header h1')?.textContent==='Supervisión SOME'`,180000);if(!baseline)await page.until(`__gesTimings.some(m=>m.route==='supervision')`,180000);await useful();});
 report.calls=await page.evaluate('__gesTimings');if(!baseline)assert.ok(report.calls.length>0,'METRICS_NOT_ACTIVE');
 await measure('restoreSessionToDashboardShell',async()=>{await page.call('Page.reload',{},page.root);await page.find();await page.until('!!document.querySelector("main")&&!document.querySelector("input[type=password]")',180000);});
 await measure('dashboardAfterSessionRestore',useful);
 await page.evaluate(`document.querySelector('button[title="Cerrar sesión"]').click()`);await page.until('!!document.querySelector("input[type=password]")',180000);
 await measure('reloadToForm',async()=>{await page.call('Page.reload',{},page.root);await page.find();await page.until('!!document.querySelector("input[type=password]")');});
 report.completed=true;fs.writeFileSync(new URL(output,state),JSON.stringify(report,null,2));
}catch(e){report.failure=/^[A-Z_0-9]+$/.test(e.message)?e.message:'MEASUREMENT_FAILED';fs.writeFileSync(new URL(output,state),JSON.stringify(report,null,2));throw Error(report.failure);}finally{await page.close();}

// Real Google measurements; returns/stores only timing/status/aggregate metadata.
// Never serializes clinical response bodies, DOM, screenshots or credentials.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {googleBrowser} from './google-browser.mjs';import {googleSession} from './google-session.mjs';
const folder=fileURLToPath(new URL('../.state/performance-release/',import.meta.url));
const phase=process.argv[2];if(!['baseline','candidate'].includes(phase))throw Error('EXPLICIT_MEASUREMENT_PHASE_REQUIRED');
const state=JSON.parse(fs.readFileSync(path.join(folder,'state.json'),'utf8'));if(state.phase!==phase||!(state.until>Date.now()))throw Error('METRICS_NOT_ACTIVE');
const admin=JSON.parse(fs.readFileSync(new URL('../.state/FirstAdmin.fictitious.json',import.meta.url),'utf8'));if(admin.email!=='admin.ensayo@example.invalid')throw Error('WRONG_FICTITIOUS_ADMIN');
const report={phase,version:state.version,protocolVersion:2,startedAt:new Date().toISOString(),completed:false,measurements:{},clinicalDataRecorded:false};
const checkpoint=()=>fs.writeFileSync(path.join(folder,phase+'-google.json'),JSON.stringify(report,null,2),{mode:0o600});
async function volumes(){
 const {accessToken}=await googleSession();const base='https://firestore.googleapis.com/v1/projects/monges-4fb7c/databases/(default)/documents';
 async function post(suffix,body){const r=await fetch(base+suffix,{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('VOLUME_READ_FAILED');return r.json();}
 const controls=await post(':batchGet',{documents:['catalogo','usuarios'].map(id=>'projects/monges-4fb7c/databases/(default)/documents/controles/'+id)});
 const versions=Object.fromEntries(controls.map(r=>[(r.found?.name||r.missing).split('/').at(-1),Number(r.found?.fields?.version?.integerValue||0)]).sort((a,b)=>a[0].localeCompare(b[0])));
 const counts={};for(const collectionId of ['garantias','categorias','resolucionesImportacion','eventos']){const rows=await post(':runAggregationQuery',{structuredAggregationQuery:{structuredQuery:{from:[{collectionId}]},aggregations:[{alias:'n',count:{}}]}});counts[collectionId]=Number(rows[0]?.result?.aggregateFields?.n?.integerValue||0);}
 return {versions,counts};
}
report.before=await volumes();checkpoint();const page=await googleBrowser();
function safeMetrics(calls){return calls.map(m=>{const f=m.server.calls.filter(c=>c.provider==='firestore');return {route:m.route,roundTripMs:Math.round(m.roundTripMs),serverMs:m.server.serverMs,authorizationMs:m.server.authorizationMs,handlerMs:m.server.handlerMs,firestoreRequests:f.length,firestoreMs:f.reduce((sum,c)=>sum+c.ms,0),firestoreActions:f.reduce((out,c)=>(out[c.action]=(out[c.action]||0)+1,out),{}),errors:m.server.calls.filter(c=>c.status>=400).map(c=>({provider:c.provider,action:c.action,status:c.status}))};});}
async function measure(name,action,route){
 await page.evaluate(`globalThis.__gesStep=${JSON.stringify(name)}`);const start=performance.now();await action();
 await page.until(`__gesSafePerf.some(m=>m.step===${JSON.stringify(name)}&&m.route===${JSON.stringify(route)})&&!!document.querySelector('main')&&!document.querySelector('main .animate-pulse')&&!document.querySelector('main').innerText.includes('Cargando')&&!document.querySelector('main').innerText.includes('No se pudo')`,180000);
 const visibleMs=Math.round(performance.now()-start);const calls=await page.evaluate(`__gesSafePerf.filter(m=>m.step===${JSON.stringify(name)})`);
 report.measurements[name]={visibleMs,calls:safeMetrics(calls)};checkpoint();console.log('MEASURED '+name+' '+visibleMs+' ms');
}
try{
 let start=performance.now();await page.navigate('https://monges-4fb7c.web.app');
 for(let i=0;i<60;i++){const r=await page.call('Runtime.evaluate',{expression:'!!document.querySelector("a")',returnByValue:true},page.root);if(r.result.value)break;await new Promise(r=>setTimeout(r,100));}
 await page.call('Runtime.evaluate',{expression:'document.querySelector("a").click()'},page.root);await page.find(120000);await page.until('!!document.querySelector("input[type=password]")',120000);report.measurements.firstForm={visibleMs:Math.round(performance.now()-start)};checkpoint();
 start=performance.now();await page.call('Page.reload',{},page.root);await page.find(120000);await page.until('!!document.querySelector("input[type=password]")',120000);report.measurements.reloadForm={visibleMs:Math.round(performance.now()-start)};
 await page.evaluate(`globalThis.__gesSafePerf=[];globalThis.__gesStep='login';window.addEventListener('ges:performance',e=>__gesSafePerf.push({step:__gesStep,...e.detail}));`);
 await page.evaluate(`(()=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [sel,value]of [['input[autocomplete=username]',${JSON.stringify(admin.email)}],['input[type=password]',${JSON.stringify(admin.password)}]]){const el=document.querySelector(sel);setter.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
 await measure('loginAndDashboard',async()=>{const clickedAt=performance.now();await page.evaluate('document.querySelector("button[type=submit]").click()');await page.until('!!document.querySelector("main")&&!document.querySelector("input[type=password]")',120000);report.measurements.loginShell={visibleMs:Math.round(performance.now()-clickedAt)};},'dashboard');
 await measure('dashboard',()=>page.evaluate(`document.querySelector('button[title="Dashboard"]').click()`),'dashboard');
 await measure('guarantees',()=>page.evaluate(`document.querySelector('button[title="Garantías"]').click()`),'guarantees');
 await measure('dateFilter',()=>page.evaluate(`(()=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [label,value]of [['Fecha límite desde','2026-11-01'],['Fecha límite hasta','2026-12-31']]){const el=document.querySelector('input[aria-label="'+label+'"]');setter.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));}})()`),'guarantees');
 await measure('someSummary',()=>page.evaluate(`document.querySelector('button[title="Supervisión SOME"]').click()`),'supervision');
 await measure('someActivity',()=>page.evaluate(`Array.from(document.querySelectorAll('[role=tab]')).find(b=>b.textContent.trim()==='Gestiones y cambios').click()`),'supervision');
 await measure('quality',()=>page.evaluate(`document.querySelector('button[title="Calidad de datos"]').click()`),'other');
 await measure('qualityHistory',()=>page.evaluate(`document.querySelector('details summary').click()`),'other');
 // Isolate the history endpoint from the pending list, returning NO body to Node.
 const isolated=await page.evaluate(`new Promise((resolve,reject)=>{const start=performance.now(),session=sessionStorage.getItem('ges.spark.session');google.script.run.withSuccessHandler(r=>resolve({status:r.status,roundTripMs:performance.now()-start,performance:r.performance})).withFailureHandler(()=>reject(Error('RPC_MEASUREMENT_FAILED'))).gesRequest(JSON.stringify({method:'GET',path:'/api/calidad-datos/decisiones?page=1&limit=10',session}));})`,undefined,180000);
 if(isolated.status!==200||!isolated.performance)throw Error('HISTORY_MEASUREMENT_FAILED');report.measurements.qualityHistoryRpc={status:isolated.status,calls:safeMetrics([{route:'quality-history',roundTripMs:isolated.roundTripMs,server:isolated.performance}])};
 await page.evaluate(`document.querySelector('button[title="Cerrar sesión"]').click()`);await page.until('!!document.querySelector("input[type=password]")',120000);
 report.after=await volumes();report.stableDataset=JSON.stringify(report.before)===JSON.stringify(report.after);report.completed=true;checkpoint();
 if(!report.stableDataset)throw Error('DATASET_CHANGED_NO_COMPARISON');
 console.log(JSON.stringify({phase,version:state.version,completed:true,stableDataset:true,measurements:report.measurements}));
}catch(error){report.failure=/^[A-Z_0-9]+$/.test(error.message)?error.message:'GOOGLE_MEASUREMENT_FAILED';checkpoint();throw Error(report.failure);}finally{await page.close();}

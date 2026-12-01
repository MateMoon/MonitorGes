import {fork} from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {googleBrowser} from '../scripts/google-browser.mjs';
import {project} from './harness.mjs';
assert.equal(project,'demo-ges-spark');const results=[];
for(const mode of ['before','after']){
 const child=fork(fileURLToPath(new URL('./browser-performance-server.mjs',import.meta.url)),mode==='before'?['--before']:[],{env:process.env,windowsHide:true,stdio:['ignore','ignore','inherit','ipc']});
 const {origin}=await new Promise((resolve,reject)=>{child.once('message',resolve);child.once('exit',code=>reject(Error('LOCAL_SERVER_'+code)));});
 const page=await googleBrowser(),times={};
 async function measure(name,action,condition){const start=performance.now();await action();if(condition)await page.until(condition,120000);times[name]=Math.round(performance.now()-start);}
 try{
  const start=performance.now();await page.navigate(origin);await page.find(30000,true);await page.until('!!document.querySelector("input[type=password]")');times.firstFormMs=Math.round(performance.now()-start);
  await page.evaluate(`(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [selector,value]of [['input[autocomplete="username"]','perf-admin@example.invalid'],['input[type="password"]','Ficticio-Rendimiento!2026']]){const el=document.querySelector(selector);set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
  await measure('loginAndDashboardMs',()=>page.evaluate('document.querySelector("button[type=submit]").click()'),'!document.querySelector("input[type=password]")&&!!document.querySelector("tbody tr td:nth-child(2)")');
  const navigate=async(label,ready)=>measure(label+'Ms',()=>page.evaluate(`Array.from(document.querySelectorAll('nav button')).find(b=>b.title===${JSON.stringify(label)}).click()`),ready);
  await navigate('Garantías',`!!document.querySelector('tbody button')`);
  await navigate('Supervisión SOME',`document.body.innerText.includes('Garantías totales')||document.body.innerText.includes('Total de garantías')||document.body.innerText.includes('Sin profesional')`);
  await navigate('Dashboard',`!!document.querySelector('tbody tr td:nth-child(2)')`);
  results.push({mode,...times});
 }finally{await page.close();child.send('stop');await new Promise(resolve=>child.once('exit',resolve));}
}
fs.writeFileSync(new URL('../.state/browser-performance-comparison.json',import.meta.url),JSON.stringify({environment:'REAL_CHROME_LOCAL_RPC_AND_EMULATORS_NOT_GOOGLE',samplesPerMode:1,results},null,2));console.log(JSON.stringify(results));

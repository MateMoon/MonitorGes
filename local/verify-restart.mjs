import fs from 'node:fs';
import assert from 'node:assert/strict';
import {browser} from '../functions/test/browser-helper.ts';
const saved=JSON.parse(fs.readFileSync('local/.state/verification.json','utf8')),page=await browser();
try{
 const environment=await(await fetch('http://localhost:8443/api/local/environment')).json();assert.equal(environment.project,'demo-ges-local');assert.equal(environment.firestoreEmulator,'127.0.0.1:8280');
 await page.call('Page.navigate',{url:'http://localhost:8443'});await page.until(`!!document.querySelector('input[autocomplete="username"]')`);
 await page.evaluate(`(()=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [sel,value]of [['input[autocomplete="username"]','admin.local@example.invalid'],['input[type=password]','MonGesLocal!2026']]){const e=document.querySelector(sel);setter.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('button[type=submit]').click();})()`);
 await page.until(`document.body.innerText.includes('Dashboard')&&!document.querySelector('input[type=password]')`);
 const get=url=>page.evaluate(`fetch(${JSON.stringify(url)},{credentials:'include'}).then(async r=>({status:r.status,body:await r.json()}))`);
 const detail=await get('/api/garantias/'+saved.guaranteeId);assert.equal(detail.status,200);assert.equal(detail.body.data.estadoGestion,'EN_GESTION');assert.equal(detail.body.data.eventos.length,1);
 const history=await get('/api/importaciones?limit=100');assert.equal(history.body.data.filter(f=>f.nombreArchivo.includes(saved.run)).length,2);
 const decisions=await get('/api/calidad-datos/decisiones?limit=100');assert.equal(decisions.body.data.filter(d=>d.origen.archivo.includes(saved.run)).length,2);
 const users=await get('/api/usuarios');assert.equal(users.body.data.filter(u=>u.username.includes(saved.run)).length,3);
 const reports=await get('/api/notificaciones/ultimos-resultados-individuales');assert.ok(reports.body.data.some(r=>r.estado==='SIMULADO'));
 await page.call('Page.reload');await page.until(`document.body.innerText.includes('Dashboard')&&!document.querySelector('input[type=password]')`);
 console.log(JSON.stringify({chromeRestartVerified:true,auth:true,guarantee:true,management:true,importHistory:true,decisions:true,users:true,simulatedReports:true,reloadSession:true}));
}finally{await page.close();}

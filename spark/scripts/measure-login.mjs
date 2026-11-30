// Fictitious account only. Never prints credentials, tokens or patient data.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {googleBrowser} from './google-browser.mjs';
const state=new URL('../.state/',import.meta.url),read=name=>JSON.parse(fs.readFileSync(new URL(name,state),'utf8'));
const admin=read('FirstAdmin.fictitious.json'),release=read('google-deployment.json');
assert.equal(admin.email,'admin.ensayo@example.invalid');assert.equal(admin.username,'admin.ensayo');assert.equal(release.projectId,'monges-4fb7c');
assert.equal(read('publication-status.json').publicationAuthorized,true);
const page=await googleBrowser(),report={phase:'after',version:release.versionNumber};
try{
 let start=performance.now();await page.navigate(release.url);await page.find();await page.until('!!document.querySelector("input[autocomplete=username]")');report.openFormMs=Math.round(performance.now()-start);
 start=performance.now();await page.evaluate(`(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [sel,value]of [['input[autocomplete=username]',${JSON.stringify(admin.username)}],['input[type=password]',${JSON.stringify(admin.password)}]]){const e=document.querySelector(sel);set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('button[type=submit]').click();})()`);
 await page.until('document.body.innerText.includes("Dashboard")&&!document.querySelector("input[type=password]")',150000);report.loginMs=Math.round(performance.now()-start);report.aliasLoginPassed=true;
 start=performance.now();await page.until('!document.body.innerText.includes("Cargando")',180000);report.dashboardAfterLoginMs=Math.round(performance.now()-start);assert.equal(await page.evaluate('document.body.innerText.includes("No se pudo cargar el dashboard")'),false);
 const me=await page.rpc({method:'GET',path:'/api/auth/me'});assert.equal(me.status,200);assert.equal(me.body.data.user.rol,'ADMIN');report.liveSessionValidationPassed=true;
 await page.call('Page.reload',{},page.root);await page.find();await page.until('document.body.innerText.includes("Dashboard")&&!document.querySelector("input[type=password]")',120000);report.restoredSessionPassed=true;
 const logout=await page.rpc({method:'POST',path:'/api/auth/logout'});assert.equal(logout.status,204);assert.equal((await page.rpc({method:'GET',path:'/api/auth/me'})).status,401);report.revokedSessionRejected=true;
 report.verifiedAt=new Date().toISOString();fs.writeFileSync(new URL('login-performance-after.json',state),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await page.close();}

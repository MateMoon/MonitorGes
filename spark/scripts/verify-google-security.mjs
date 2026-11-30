// Run only for the explicitly authorized pilot; no existing document writes.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {googleBrowser} from './google-browser.mjs';
const state=new URL('../.state/',import.meta.url),read=name=>JSON.parse(fs.readFileSync(new URL(name,state),'utf8'));
const approval=read('publication-status.json'),release=read('google-deployment.json');
assert.equal(approval.publicationAuthorized,true);assert.equal(approval.projectId,'monges-4fb7c');assert.equal(release.scriptId,approval.scriptId);
assert.ok(process.argv.includes('--authorized-security-check'));
const admin=read('FirstAdmin.fictitious.json'),config=read('ScriptProperties.monges.json');assert.equal(admin.email,'admin.ensayo@example.invalid');assert.equal(config.GES_PROJECT_ID,approval.projectId);
const report={projectId:approval.projectId,checkedAt:new Date().toISOString(),checks:[],completed:false};
const checked=name=>{report.checks.push(name);fs.writeFileSync(new URL('google-security-result.json',state),JSON.stringify(report,null,2));console.log('OK '+name);};
const signed=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(config.GES_WEB_API_KEY),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:admin.email,password:admin.password,returnSecureToken:true}),signal:AbortSignal.timeout(30000)});
assert.equal(signed.status,200);const token=(await signed.json()).idToken;assert.ok(token);
const base='https://firestore.googleapis.com/v1/projects/monges-4fb7c/databases/(default)/documents/';
for(const authenticated of [false,true]){
 const headers=authenticated?{Authorization:'Bearer '+token}:{};
 const read=await fetch(base+'controles/usuarios',{headers,signal:AbortSignal.timeout(30000)});assert.equal(read.status,403);await read.body?.cancel();
 // A create-only precondition guarantees that this probe can never overwrite.
 const write=await fetch(base+'securityProbes/'+randomUUID()+'?currentDocument.exists=false',{method:'PATCH',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({fields:{fictitious:{booleanValue:true}}}),signal:AbortSignal.timeout(30000)});assert.equal(write.status,403);await write.body?.cancel();
 checked(authenticated?'Firestore deniega lectura y escritura directa al usuario autenticado':'Firestore deniega lectura y escritura anónima');
}
const page=await googleBrowser();
try{
 await page.navigate(release.url);await page.find();await page.until('!!document.querySelector("input[type=password]")');
 for(const request of [{method:'GET',path:'/api/usuarios'},{method:'GET',path:'/api/calidad-datos/pendientes'},{method:'POST',path:'/api/usuarios',body:{}}]){
  const response=await page.evaluate(`new Promise(resolve=>google.script.run.withSuccessHandler(r=>resolve({status:r.status})).withFailureHandler(()=>resolve({status:599})).gesRequest(JSON.stringify(${JSON.stringify(request)})))`,undefined,180000);
  assert.equal(response.status,401);
 }
 checked('RPC real rechaza lectura y operación privilegiada sin sesión');
 report.completed=true;fs.writeFileSync(new URL('google-security-result.json',state),JSON.stringify(report,null,2));
}finally{await page.close();}

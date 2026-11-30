import assert from 'node:assert/strict';
import fs from 'node:fs';
import {googleBrowser} from './google-browser.mjs';
const state=new URL('../.state/',import.meta.url),read=name=>JSON.parse(fs.readFileSync(new URL(name,state),'utf8'));
const approval=read('publication-status.json'),release=read('google-deployment.json'),fixtures=read('google-pilot-users.private.json');
assert.equal(approval.publicationAuthorized,true);assert.equal(approval.projectId,'monges-4fb7c');assert.equal(release.scriptId,approval.scriptId);assert.ok(process.argv.includes('--authorized-security-check'));
for(const user of Object.values(fixtures.users))assert.match(user.email,/^piloto\.[a-f0-9]{8}\.[0-2]@example\.invalid$/);
const page=await googleBrowser(),report={projectId:approval.projectId,completed:false,checks:[]};
// Sessions remain inside Chrome and are never returned through CDP or logs.
async function request(input){return page.evaluate(`new Promise(resolve=>google.script.run.withFailureHandler(()=>resolve({status:599})).withSuccessHandler(r=>{if(r.session!==undefined)globalThis.__gesRoleTrialSession=r.session;resolve({status:r.status});}).gesRequest(JSON.stringify({...${JSON.stringify(input)},session:globalThis.__gesRoleTrialSession})))`,undefined,180000);}
try{
 await page.navigate(release.url);await page.find();await page.until('!!document.querySelector("input[type=password]")');
 for(const rol of ['LECTOR','PROFESIONAL','COORDINADOR_SOME']){
  assert.equal((await request({method:'POST',path:'/api/auth/login',body:{username:fixtures.users[rol].email,password:fixtures.password}})).status,200);
  assert.equal((await request({method:'GET',path:'/api/supervision/resumen'})).status,rol==='COORDINADOR_SOME'?200:403);
  assert.equal((await request({method:'POST',path:'/api/usuarios',body:{}})).status,403);
  assert.equal((await request({method:'POST',path:'/api/auth/logout'})).status,204);
  report.checks.push(rol+': Supervisión SOME y alta de usuarios autorizadas por rol');console.log('OK '+rol+' limites de permisos');
 }
 report.completed=true;report.checkedAt=new Date().toISOString();
}finally{fs.writeFileSync(new URL('google-role-boundaries-result.json',state),JSON.stringify(report,null,2));await page.close();}

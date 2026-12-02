// Run in fresh demo-ges-spark Auth/Firestore emulators after a split client build.
// Real credential checks and persistence; only the deliberately broken RPC
// response below is injected to reproduce HTML Service callback failures.
import assert from 'node:assert/strict';
import { startServer } from './browser-server.mjs';
import { googleBrowser } from '../scripts/google-browser.mjs';
import { runtime } from './harness.mjs';
const fixture=runtime(),password='Ficticio-Alcance!2026';
fixture.bootstrap({username:'scope.admin',nombre:'Administrador ficticio',apellido:'Prueba',email:'scope-admin@example.invalid',password});
const signed=fixture.request({method:'POST',path:'/api/auth/login',body:{username:'scope-admin@example.invalid',password}});
assert.equal(signed.status,200);
for(const [username,email,rules]of [['coord.none','coordnone@example.invalid',[]],['coord.a','coorda@example.invalid',[{problemaSalud:'problema ficticio',establecimiento:'',tipoGarantia:''}]]]) {
 const result=fixture.request({method:'POST',path:'/api/usuarios',session:signed.session,body:{username,nombre:'Coordinador ficticio',apellido:'Prueba',email,password,rol:'COORDINADOR_SOME',activo:true,reglasAsignacion:rules,recibirInformeAutomatico:false}});
 assert.equal(result.status,201);
}
process.env.SPARK_SPLIT_TEST='1';
const {server,origin}=await startServer(),browser=await googleBrowser();
const submit=identifier=>browser.evaluate(`(()=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [selector,value] of ${JSON.stringify([['input[autocomplete=username]',identifier],['input[type=password]',password]])}){const input=document.querySelector(selector);setter.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('button[type=submit]').click();})()`);
try {
 await browser.navigate(origin);await browser.find(30000,true);
 await browser.until('!!document.querySelector("input[type=password]")');
 await browser.evaluate(`(()=>{const original=google.script.run;globalThis.__originalRunner=original;function runner(ok,bad){return {withSuccessHandler:fn=>runner(fn,bad),withFailureHandler:fn=>runner(ok,fn),gesRequest:json=>original.withSuccessHandler(result=>ok(JSON.parse(json).path==='/api/auth/login'?null:result)).withFailureHandler(bad).gesRequest(json)}}google.script.run=runner(()=>{},()=>{});})()`);
 await submit('coordnone@example.invalid');
 await browser.until(`document.querySelector('[role=alert]')?.textContent.includes('respuesta del servicio de acceso')`,60000);
 assert.equal(await browser.evaluate(`document.querySelector('button[type=submit]').disabled`),false);
 assert.equal(await browser.evaluate(`!!document.querySelector('main')`),false);
 await browser.evaluate('google.script.run=globalThis.__originalRunner;delete globalThis.__originalRunner');
 console.log('PASS Chrome: null RPC response leaves login retryable and shows no protected screen');
 for(const [identifier,label]of [['coordnone@example.invalid','Coordinador'],['scope-admin@example.invalid','Administrador'],['coorda@example.invalid','Coordinador']]) {
  await submit(identifier);
  await browser.until('!!document.querySelector("main")&&!document.querySelector("input[type=password]")',60000);
  await browser.until(`!document.querySelector('[data-screen=dashboard]').textContent.includes('Cargando')`,60000);
  assert.equal(await browser.evaluate(`document.querySelector('aside').textContent.includes(${JSON.stringify(label)})`),true);
  assert.equal(await browser.evaluate(`document.querySelector('[data-screen=dashboard]').textContent.includes('No se pudo cargar')`),false);
  if(identifier==='coordnone@example.invalid')assert.equal(await browser.evaluate(`document.querySelector('[data-screen=dashboard]').textContent.includes('No hay garantías que requieran atención.')`),true);
  console.log(JSON.stringify({role:label,noAssignments:identifier==='coordnone@example.invalid',login:true,dashboardLoaded:true}));
  await browser.evaluate(`document.querySelector('aside button[title="Cerrar sesión"]').click()`);
  await browser.until('!!document.querySelector("input[type=password]")',60000);
 }
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../../src/services/spark-transport.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function transport(stored,reply,{deferred=false}={}){
 const values=new Map(stored?[['ges.spark.session',stored]]:[]);const requests=[],timers=new Set();
 const runner={withSuccessHandler(fn){this.success=fn;return this;},withFailureHandler(fn){this.failure=fn;return this;},gesRequest(raw){requests.push(JSON.parse(raw));if(!deferred)this.success(reply);}};
 const context=vm.createContext({exports:{},require:()=>({}),window:{google:{script:{run:runner}}},sessionStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},performance,Response,Headers,FormData,File,DOMException,setTimeout:fn=>{timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn)});
 vm.runInContext(compiled,context);return {request:context.exports.sparkRequest,requests,values,runner,timers};
}
test('sin sesión guardada muestra login sin iniciar RPC ni afirmar autenticación',async()=>{
 const t=transport();const r=await t.request('/api/auth/me');assert.equal(r.status,401);assert.equal((await r.json()).error.code,'UNAUTHENTICATED');assert.equal(t.requests.length,0);
});
test('una sesión guardada siempre se valida en el servidor y la revocada se elimina',async()=>{
 const t=transport('token-ficticio',{status:401,body:{error:{code:'UNAUTHENTICATED'}}});assert.equal((await t.request('/api/auth/me')).status,401);assert.equal(t.requests[0].session,'token-ficticio');assert.equal(t.values.has('ges.spark.session'),false);
});
test('iniciar sesión conserva la verificación real por RPC aunque no haya sesión anterior',async()=>{
 const t=transport(undefined,{status:401,body:{error:{code:'INVALID_CREDENTIALS'}}});const r=await t.request('/api/auth/login',{method:'POST',body:JSON.stringify({username:'usuario-ficticio',password:'clave-ficticia'})});assert.equal(r.status,401);assert.equal(t.requests.length,1);assert.equal(t.requests[0].path,'/api/auth/login');
});

test('respuesta nula o inválida del acceso rechaza la promesa en vez de dejarla pendiente',async()=>{
 for(const reply of [null,undefined,{}, {status:200}, {status:200,body:{},session:123}]){
  const t=transport(undefined,undefined,{deferred:true});
  const pending=t.request('/api/auth/login',{method:'POST',body:JSON.stringify({username:'coordinador-ficticio',password:'clave-ficticia'})});
  const rejected=assert.rejects(pending,/respuesta del servicio de acceso/i);
  assert.doesNotThrow(()=>t.runner.success(reply));
  await rejected;assert.equal(t.values.has('ges.spark.session'),false);assert.equal(t.timers.size,0);
 }
});

test('un acceso sin respuesta vence y una respuesta tardía no restaura su sesión',async()=>{
 const t=transport(undefined,undefined,{deferred:true});
 const pending=t.request('/api/auth/login',{method:'POST',body:JSON.stringify({username:'coordinador-ficticio',password:'clave-ficticia'})});
 const rejected=assert.rejects(pending,/no respondió a tiempo/i);
 assert.equal(t.timers.size,1);[...t.timers][0]();await rejected;
 t.runner.success({status:200,session:'sesion-ficticia-tardia',body:{data:{user:{id:'coordinador-ficticio'}}}});
 assert.equal(t.values.has('ges.spark.session'),false);assert.equal(t.timers.size,0);
});

test('fallo del puente termina el acceso y cancelar retira el temporizador',async()=>{
 const t=transport(undefined,undefined,{deferred:true});
 const pending=t.request('/api/auth/login',{method:'POST',body:'{}'});
 const rejected=assert.rejects(pending,/No se pudo completar el inicio de sesión/);t.runner.failure();await rejected;assert.equal(t.timers.size,0);
 const other=transport('sesion-ficticia',undefined,{deferred:true}),controller=new AbortController();
 const cancelled=other.request('/api/auth/me',{signal:controller.signal});
 const aborted=assert.rejects(cancelled,e=>e.name==='AbortError');controller.abort();await aborted;assert.equal(other.timers.size,0);
});

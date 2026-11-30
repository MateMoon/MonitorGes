import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../../src/services/spark-transport.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function transport(stored,reply){
 const values=new Map(stored?[['ges.spark.session',stored]]:[]);const requests=[];
 const runner={withSuccessHandler(fn){this.success=fn;return this;},withFailureHandler(){return this;},gesRequest(raw){requests.push(JSON.parse(raw));this.success(reply);}};
 const context=vm.createContext({exports:{},require:()=>({}),window:{google:{script:{run:runner}}},sessionStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},performance,Response,Headers,FormData,File,DOMException});
 vm.runInContext(compiled,context);return {request:context.exports.sparkRequest,requests,values};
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

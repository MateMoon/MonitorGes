import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../editor/DiagnosticoCorreo.gs',import.meta.url),'utf8');
test('diagnóstico de correo solo lee propiedades permitidas y no devuelve secretos',()=>{
 const logs=[],props={GES_PROJECT_ID:'monges-4fb7c',GES_MAIL_MODE:'SIMULACION',GES_AUTOMATION_ENABLED:'false',GES_EMAIL_AUTHORIZED:'false',GES_SESSION_KEY:'secreto-solo-ficticio'};
 const c=vm.createContext({gesAssertEditorOwner_:()=>{},Session:{getEffectiveUser:()=>({getEmail:()=> 'pruebassmpt@gmail.com'})},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null})},MailApp:{getRemainingDailyQuota:()=>99},ScriptApp:{AuthMode:{FULL:'FULL'},getAuthorizationInfo:()=>({getAuthorizationStatus:()=> 'NOT_REQUIRED'}),getProjectTriggers:()=>[]},console:{log:s=>logs.push(s)}});vm.runInContext(source,c);const r=c.verificarCorreoMonGes();assert.equal(r.soloLectura,true);assert.equal(r.cuotaDestinatariosDisponible,99);assert.equal(r.enviosRealizados,0);assert.ok(!logs.join('').includes(props.GES_SESSION_KEY));
});
test('una identidad no autorizada falla antes de consultar propiedades o cuota',()=>{
 const c=vm.createContext({gesAssertEditorOwner_:()=>{throw Error('DEDICATED_EDITOR_ACCOUNT_REQUIRED');}});vm.runInContext(source,c);assert.throws(()=>c.verificarCorreoMonGes(),/DEDICATED_EDITOR_ACCOUNT_REQUIRED/);
});

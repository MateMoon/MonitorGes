import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../src/Runtime.gs',import.meta.url),'utf8');
const config=()=>({GES_PROJECT_ID:'monges-4fb7c',GES_WEB_API_KEY:'AIza'+'x'.repeat(30),GES_SESSION_KEY:'x'.repeat(43),GES_MAIL_MODE:'SIMULACION',GES_AUTOMATION_ENABLED:'false',GES_EMAIL_AUTHORIZED:'false',GES_INCLUDE_IDENTIFIERS:'false',GES_TEST_MAIL_AUTHORIZED:'false',GES_BOOTSTRAP_JSON:JSON.stringify({email:'admin.ficticio@example.invalid',confirmation:'CREAR_ADMIN_EN_monges-4fb7c'})});
function isolated(input,existing={}){const properties={...existing,GES_CONFIG_JSON:JSON.stringify(input)},context=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:key=>properties[key],deleteProperty:key=>{delete properties[key]},setProperties:values=>Object.assign(properties,values)})}});vm.runInContext(source,context);return {properties,run:()=>context.configurarMonGes_()};}
test('configuración privada inicial valida destino, consume entrada y conserva correos apagados sin red',()=>{
 const local=isolated(config());assert.equal(local.run().configured,true);assert.equal(local.properties.GES_CONFIG_JSON,undefined);assert.equal(local.properties.GES_EMAIL_AUTHORIZED,'false');assert.equal(local.properties.GES_PROJECT_ID,'monges-4fb7c');
 assert.throws(()=>local.run(),/CONFIG_ALREADY_INITIALIZED/);
});
test('configuración privada rechaza correo activo, proyecto ajeno y bootstrap no ficticio antes de escribir',()=>{
 for(const override of [{GES_EMAIL_AUTHORIZED:'true'},{GES_PROJECT_ID:'otro-proyecto'},{GES_MAIL_MODE:'REAL'},{GES_SESSION_KEY:'corta'},{DESCONOCIDA:'no'},{GES_BOOTSTRAP_JSON:JSON.stringify({email:'no-es-ficticio@dominio.test',confirmation:'CREAR_ADMIN_EN_monges-4fb7c'})}]){
  const local=isolated({...config(),...override});assert.throws(()=>local.run());assert.equal(local.properties.GES_PROJECT_ID,undefined);assert.ok(local.properties.GES_CONFIG_JSON);
 }
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {assertPublishable,assertEditorOnly,runtimeFiles} from '../scripts/apps-script-project.mjs';
const owner='pruebassmpt@gmail.com',source=fs.readFileSync(new URL('../src/Runtime.gs',import.meta.url),'utf8'),launcher=fs.readFileSync(new URL('../editor/InicioAdministracion.gs',import.meta.url),'utf8');
function isolated({active=owner,effective=owner,admins=0,authExists=false,fails=false,busy=false}={}){
 const properties={GES_PROJECT_ID:'monges-4fb7c',GES_WEB_API_KEY:'AIza'+'x'.repeat(30),GES_SESSION_KEY:'x'.repeat(43),GES_MAIL_MODE:'SIMULACION',GES_AUTOMATION_ENABLED:'false',GES_EMAIL_AUTHORIZED:'false',GES_BOOTSTRAP_JSON:JSON.stringify({email:'admin.ensayo@example.invalid',confirmation:'CREAR_ADMIN_EN_monges-4fb7c',password:'Solo-ficticio-nunca-se-envia'})};let attempts=0,releases=0,queries=0;
 const context=vm.createContext({Session:{getActiveUser:()=>({getEmail:()=>active}),getEffectiveUser:()=>({getEmail:()=>effective})},PropertiesService:{getScriptProperties:()=>({getProperty:key=>properties[key],setProperty:(key,value)=>{properties[key]=value},setProperties:values=>Object.assign(properties,values),deleteProperty:key=>{delete properties[key]}})},LockService:{getScriptLock:()=>({tryLock:()=>!busy,releaseLock:()=>{releases++}})},console:{log:()=>{}}});
 vm.runInContext(source,context);vm.runInContext(launcher,context);
 context.GES_PLATFORM={environment:{demo:false},db:{collection:name=>({doc:()=>({get:()=>{queries++;return {data:()=>({administradores:admins})};}}),where:()=>({limit:()=>({get:()=>{queries++;return {empty:admins===0};}})})})}};
 context.gesInit_=()=>{context.gesAssertExecutor_();return context.GES_PLATFORM;};context.gesHttp_=()=>{queries++;return {status:200,data:{users:authExists?[{}]:[]}};};context.GesServices={bootstrap:()=>{attempts++;if(fails)throw new Error('Fallo ficticio despues de aprovisionar');return {id:'id-ficticio'};}};
 return {properties,context,run:()=>context.ejecutarAltaInicialMonGes(),get attempts(){return attempts;},get releases(){return releases;},get queries(){return queries;}};
}
test('lanzador temporal ejecuta un solo intento, consume credencial y bloquea repetir',()=>{
 const local=isolated();assert.equal(local.run().estado,'COMPLETADO');assert.equal(local.attempts,1);assert.equal(local.properties.GES_BOOTSTRAP_JSON,undefined);assert.equal(local.properties.GES_EDITOR_BOOTSTRAP_STATE,'COMPLETADO');assert.throws(()=>local.run(),/BOOTSTRAP_ALREADY_ATTEMPTED/);assert.equal(local.attempts,1);assert.equal(local.releases,2);
});
test('RPC anónimo, cuenta ajena y ejecución con otro propietario se rechazan antes de acceder a datos',()=>{
 for(const identities of [{active:''},{active:'otro@example.invalid'},{effective:'otro@example.invalid'},{effective:''}]){const local=isolated(identities);assert.throws(()=>local.run());assert.equal(local.attempts,0);assert.equal(local.queries,0);assert.ok(local.properties.GES_BOOTSTRAP_JSON);}
});
test('ADMIN ya existente, Auth preexistente y ejecución simultánea no crean otra cuenta',()=>{
 for(const options of [{admins:1},{authExists:true},{busy:true}]){const local=isolated(options);assert.throws(()=>local.run());assert.equal(local.attempts,0);}
});
test('un fallo incierto exige revisión y nunca se reintenta automáticamente',()=>{
 const local=isolated({fails:true});assert.throws(()=>local.run(),/BOOTSTRAP_REQUIRES_OWNER_REVIEW/);assert.equal(local.properties.GES_EDITOR_BOOTSTRAP_STATE,'REVISION_NECESARIA');assert.throws(()=>local.run(),/BOOTSTRAP_ALREADY_ATTEMPTED/);assert.equal(local.attempts,1);
});
test('el verificador de publicación rechaza el lanzador y cualquier RPC adicional',()=>{
 const files=runtimeFiles.map(file=>({name:file.replace(/\.(?:gs|json|html)$/,''),type:file.endsWith('.gs')?'SERVER_JS':file.endsWith('.json')?'JSON':'HTML',functionSet:{values:file==='Runtime.gs'?[{name:'doGet'},{name:'gesRequest'},{name:'crearPrimerAdministrador_'}]:[]}}));assert.equal(assertPublishable({files}).files,7);
 assert.throws(()=>assertPublishable({files:[...files,{name:'InicioAdministracion',type:'SERVER_JS'}]}),/EDITOR_HELPER/);
 files.find(f=>f.name==='Runtime').functionSet.values.push({name:'ejecutarAltaInicialMonGes'});assert.throws(()=>assertPublishable({files}),/UNEXPECTED_PUBLIC_RPC/);
});
test('los informes exigen identidad efectiva prevista y la instalación exige además el propietario activo',()=>{
 const local=isolated({active:'',effective:owner});vm.runInContext(fs.readFileSync(new URL('../src/Automation.gs',import.meta.url),'utf8'),local.context);assert.equal(local.context.gesAssertExecutor_(),owner);assert.throws(()=>local.context.instalarActivadores_(),/DEDICATED_EDITOR_ACCOUNT_REQUIRED/);
 const wrong=isolated({effective:'otro@example.invalid'});vm.runInContext(fs.readFileSync(new URL('../src/Automation.gs',import.meta.url),'utf8'),wrong.context);assert.throws(()=>wrong.context.ejecutarInformeSemanal_(),/UNEXPECTED_GOOGLE_EXECUTOR/);assert.equal(wrong.queries,0);
});
test('el lanzador solo se prepara en HEAD; una versión numerada o lista incompleta bloquea la carga',()=>{
 assert.doesNotThrow(()=>assertEditorOnly({deployments:[{deploymentConfig:{},entryPoints:[{webApp:{url:'https://script.google.com/macros/s/ficticio/exec'}}]}]}));
 assert.throws(()=>assertEditorOnly({deployments:[{deploymentConfig:{versionNumber:1}}]}),/REQUIRES_UNPUBLISHED/);
 assert.throws(()=>assertEditorOnly({nextPageToken:'otra-pagina'}),/REQUIRES_UNPUBLISHED/);
});
test('los visitantes de la aplicación no necesitan identidad Google activa para el despachador normal',()=>{
 const local=isolated({active:''});local.context.GesServices.dispatch=()=>({status:200,body:{data:{fake:true}}});assert.equal(local.context.gesRequest('{}').status,200);assert.equal(local.queries,0);
});
test('el error identifica cada propiedad incorrecta y no consume el bootstrap ni intenta el alta',()=>{
 for(const key of ['GES_PROJECT_ID','GES_MAIL_MODE','GES_AUTOMATION_ENABLED','GES_EMAIL_AUTHORIZED']){
  for(const value of [undefined,' false ','FALSE','"false"']){const local=isolated();if(value===undefined)delete local.properties[key];else local.properties[key]=value;assert.throws(()=>local.run(),error=>error.message.includes('INITIAL_ADMIN_SAFE_SETTINGS_REQUIRED: '+key));assert.equal(local.attempts,0);assert.equal(local.queries,0);assert.ok(local.properties.GES_BOOTSTRAP_JSON);assert.equal(local.properties.GES_EDITOR_BOOTSTRAP_STATE,undefined);}
 }
});
test('diagnóstico de propiedades es de solo lectura y no imprime contraseñas, claves ni el JSON privado',()=>{
 const local=isolated(),before=JSON.stringify(local.properties),logs=[];local.context.console.log=value=>logs.push(value);
 const result=local.context.verificarAltaInicialMonGes();assert.equal(result.GES_MAIL_MODE,'OK');assert.equal(result.GES_BOOTSTRAP_JSON,'FICTICIO_PREPARADO');assert.equal(JSON.stringify(local.properties),before);assert.equal(local.attempts,0);assert.equal(local.queries,0);
 for(const value of [local.properties.GES_WEB_API_KEY,local.properties.GES_SESSION_KEY,JSON.parse(local.properties.GES_BOOTSTRAP_JSON).password,local.properties.GES_BOOTSTRAP_JSON])assert.ok(!logs.join('').includes(value));
 delete local.properties.GES_MAIL_MODE;local.properties.GES_CONFIG_JSON='NO_LEER_NI_IMPRIMIR';local.properties.GES_BOOTSTRAP_JSON='json roto';const invalid=local.context.verificarAltaInicialMonGes();assert.equal(invalid.GES_MAIL_MODE,'FALTA');assert.equal(invalid.GES_BOOTSTRAP_JSON,'JSON_INVALIDO');assert.match(invalid.GES_CONFIG_JSON,/CONTENEDOR_PRESENTE/);assert.ok(!logs.join('').includes('NO_LEER_NI_IMPRIMIR'));
});
test('el aplicador visible expande solo una configuración segura sin crear cuentas; conserva una entrada inválida',()=>{
 const local=isolated(),config={...local.properties,GES_INCLUDE_IDENTIFIERS:'false',GES_TEST_MAIL_AUTHORIZED:'false'};for(const key of Object.keys(local.properties))delete local.properties[key];local.properties.GES_CONFIG_JSON=JSON.stringify(config);
 const result=local.context.aplicarConfiguracionInicialMonGes();assert.equal(result.GES_PROJECT_ID,'OK');assert.equal(result.GES_BOOTSTRAP_JSON,'FICTICIO_PREPARADO');assert.equal(local.attempts,0);assert.equal(local.queries,0);assert.equal(local.properties.GES_CONFIG_JSON,undefined);assert.throws(()=>local.context.aplicarConfiguracionInicialMonGes());assert.equal(local.attempts,0);
 const invalid=isolated();for(const key of Object.keys(invalid.properties))delete invalid.properties[key];invalid.properties.GES_CONFIG_JSON=JSON.stringify({...config,GES_EMAIL_AUTHORIZED:'true'});assert.throws(()=>invalid.context.aplicarConfiguracionInicialMonGes(),/INVALID_PRIVATE_CONFIG/);assert.ok(invalid.properties.GES_CONFIG_JSON);assert.equal(invalid.properties.GES_PROJECT_ID,undefined);assert.equal(invalid.attempts,0);
});

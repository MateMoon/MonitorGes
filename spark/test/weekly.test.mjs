// Real Firestore emulator persistence; MailApp is a local transport test double.
// harness.mjs rejects every network destination except the two loopback emulators.
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import vm from 'node:vm';
import {runtime,project} from './harness.mjs';
const require=createRequire(new URL('../../functions/package.json',import.meta.url));
const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
const db=getFirestore(initializeApp({projectId:project}));
const ids=['54c1f97f-5213-4f35-896a-0833933282de','a717ce5b-a611-4ac6-a604-611fc3a8b601'];
const people=['26be7141386abe7dadbad6d0003d84fc47f0a8f9e1fd1bc488cdbf2cf0d04491','eb177b2abba3b0c49ce4036313b76f550754e3fcb94312f623a5bcc0ad79849d'];
const base={problemaSalud:'Ensayo Google ficticio 1efe5b04',nombreGarantia:'Garantía ficticia Google',fechaLimite:'2026-12-10',estadoGestion:'SIN_GESTION'};
before(async()=>{
 await Promise.all(ids.map((id,i)=>db.doc('garantias/'+id).set({...base,id,pacienteId:people[i]})));
 await Promise.all(people.map(id=>db.doc('pacientes/'+id).set({nombre:'Paciente ficticio 1efe5b04',rutNumero:'55123456'})));
});
after(async()=>{await db.terminate();});
function pilot(at='2026-12-01T12:00:00Z'){
 const r=runtime(at);r.context.gesPrepareWeeklyPilot_();return r;
}
// Only the transport branch is enabled in tests: the DB remains demo-ges-spark,
// all URLs stay loopback, and this MailApp implementation cannot send any mail.
function transport(r,{fail=false,beforeSend}={}){
 assert.equal(r.context.GES_PLATFORM.environment.projectId,project);
 r.context.GES_PLATFORM.environment.demo=false;
 Object.assign(r.properties,{GES_MAIL_MODE:'REAL',GES_EMAIL_AUTHORIZED:'true',GES_AUTOMATION_ENABLED:'true'});
 const messages=[];r.context.MailApp.sendEmail=m=>{messages.push(m);beforeSend?.();if(fail)throw Error('resultado local incierto');};return messages;
}
const reportId=(r,week,mode='REAL')=>r.context.GES_PLATFORM.digest(['semanal-piloto',week,mode,'piloto-semanal-monges']);

test('una prueba autónoma autorizada envía una sola vez, comprueba deduplicación y se elimina',async()=>{
 const r=pilot('2027-03-01T12:00:00Z'),messages=transport(r);
 Object.assign(r.properties,{GES_OAUTH_PRODUCTION_CONFIRMED:'true',GES_WEEKLY_PROBE_AUTHORIZED:'true',GES_WEEKLY_AUTONOMOUS_TEST_AUTHORIZED:'true'});
 const probe=r.context.gesInstallWeeklyProbe_({sendFirst:true});
 assert.equal(probe.modo,'ENVIO_UNICO_AUTONOMO');assert.equal(messages.length,0);assert.equal(r.triggers.length,1);
 assert.equal(r.context.gesInstallWeeklyProbe_({sendFirst:true}).created,false);
 const result=r.context.probarAutonomiaSemanal_({triggerUid:probe.id});
 assert.equal(result.estado,'FINALIZADA');assert.equal(result.envio.aceptadosProveedor,1);assert.equal(result.resultado.aceptadosProveedor,0);
 assert.equal(messages.length,1);assert.equal(messages[0].to,'pruebassmpt@gmail.com');assert.equal(r.triggers.length,0);
 assert.equal(r.properties.GES_WEEKLY_AUTONOMOUS_TEST_AUTHORIZED,undefined);
 assert.throws(()=>r.context.probarAutonomiaSemanal_({triggerUid:probe.id}),/INVALID_WEEKLY_PROBE/);
 const saved=(await db.doc('informes/'+reportId(r,'2027-03-01')).get()).data();assert.equal(saved.estado,'ACEPTADO_PROVEEDOR');assert.equal(saved.intentos,1);
});
test('envío autónomo exige autorización propia y no reutiliza una semana ya intentada',()=>{
 const r=pilot('2027-03-08T12:00:00Z');transport(r);Object.assign(r.properties,{GES_OAUTH_PRODUCTION_CONFIRMED:'true',GES_WEEKLY_PROBE_AUTHORIZED:'true'});
 assert.throws(()=>r.context.gesInstallWeeklyProbe_({sendFirst:true}),/AUTONOMOUS_TEST_NOT_AUTHORIZED/);
 r.properties.GES_WEEKLY_MANUAL_AUTHORIZED='true';r.context.gesSendWeeklyPilot_();r.properties.GES_WEEKLY_AUTONOMOUS_TEST_AUTHORIZED='true';
 assert.throws(()=>r.context.gesInstallWeeklyProbe_({sendFirst:true}),/WEEKLY_TEST_ALREADY_ATTEMPTED/);assert.equal(r.triggers.length,0);
});
test('un resultado autónomo incierto no admite reenvío ni instala el lunes',async()=>{
 const r=pilot('2027-03-15T12:00:00Z'),messages=transport(r,{fail:true});Object.assign(r.properties,{GES_OAUTH_PRODUCTION_CONFIRMED:'true',GES_WEEKLY_PROBE_AUTHORIZED:'true',GES_WEEKLY_AUTONOMOUS_TEST_AUTHORIZED:'true'});
 const probe=r.context.gesInstallWeeklyProbe_({sendFirst:true});assert.throws(()=>r.context.probarAutonomiaSemanal_({triggerUid:probe.id}),/WEEKLY_PROBE_FAILED/);
 assert.equal(messages.length,1);assert.equal(r.triggers.length,0);assert.equal((await db.doc('informes/'+reportId(r,'2027-03-15')).get()).data().estado,'INCIERTO');
 r.properties.GES_WEEKLY_INSTALL_AUTHORIZED='true';assert.throws(()=>r.install(),/AUTONOMOUS_PILOT_VALIDATION_REQUIRED/);
 r.properties.GES_WEEKLY_AUTONOMOUS_TEST_AUTHORIZED='true';r.properties.GES_WEEKLY_PROBE_AUTHORIZED='true';assert.throws(()=>r.context.gesInstallWeeklyProbe_({sendFirst:true}),/WEEKLY_TEST_ALREADY_ATTEMPTED/);
});

test('piloto se prepara apagado sin editar usuarios, destinatarios ni crear activadores',async()=>{
 const before=(await db.collection('usuarios').get()).docs.map(d=>d.data()),r=pilot();
 assert.equal(r.properties.GES_AUTOMATION_ENABLED,'false');assert.equal(r.properties.GES_WEEKLY_OPERATIONAL_AUTHORIZED,'false');assert.equal(r.triggers.length,0);
 assert.deepEqual((await db.collection('usuarios').get()).docs.map(d=>d.data()),before);
 assert.throws(()=>r.context.gesSendWeeklyPilot_(),/MANUAL_PILOT_NOT_AUTHORIZED/);
});
test('piloto bloquea destinatario distinto e identificadores antes de reservar',async()=>{
 const r=pilot(),count=(await db.collection('informes').get()).size;
 for(const change of [{GES_WEEKLY_PILOT_RECIPIENT:'otra@example.invalid'},{GES_INCLUDE_IDENTIFIERS:'true'}]){
  const old={...r.properties};Object.assign(r.properties,change);assert.throws(()=>r.weekly(),/PILOT_SAFE_SETTINGS_REQUIRED/);Object.assign(r.properties,old);
 }
 assert.equal((await db.collection('informes').get()).size,count);
});
test('simulación semanal usa solo documentos ficticios conocidos y calcula fecha/plazos de Santiago',async()=>{
 const r=pilot('2026-12-07T10:59:00Z');r.properties.GES_AUTOMATION_ENABLED='true';assert.equal(r.scheduled().status,'NOT_DUE');
 const storage=r.context.GES_PLATFORM.db,original=storage.collection;
 storage.collection=function(name){assert.notEqual(name,'usuarios');const col=original.call(this,name);if(['garantias','pacientes'].includes(name))col.get=()=>{throw Error('No se permiten barridos');};return col;};
 const result=r.context.gesSimulateWeeklyPilot_();assert.equal(result.simulados,1);assert.equal(r.mailCalls,0);
 const saved=(await db.doc('informes/'+reportId(r,'2026-12-07','SIMULACION')).get()).data();assert.equal(saved.cantidadGarantias,2);assert.equal(saved.fechaInforme,'2026-12-07');assert.match(saved.htmlSimulado,/3 día\(s\) restantes/);
 for(const privateValue of ['55123456','Paciente ficticio 1efe5b04','Ensayo Google ficticio 1efe5b04'])assert.ok(!saved.htmlSimulado.includes(privateValue));
 assert.equal(r.context.GES_PLATFORM.today(),'2026-12-07');r.clock('2026-12-08T02:00:00Z');assert.equal(r.context.GES_PLATFORM.today(),'2026-12-07');
});
test('garantías cumplidas quedan excluidas también en el piloto',async()=>{
 const r=pilot('2026-12-14T12:00:00Z');await db.doc('garantias/'+ids[0]).update({estadoGestion:'CUMPLIDA'});
 try{assert.equal(r.weekly().simulados,1);const saved=(await db.doc('informes/'+reportId(r,'2026-12-14','SIMULACION')).get()).data();assert.equal(saved.cantidadGarantias,1);assert.match(saved.htmlSimulado,/4 día\(s\) vencida/);}finally{await db.doc('garantias/'+ids[0]).update({estadoGestion:'SIN_GESTION'});}
});
test('cambios en la procedencia ficticia bloquean el transporte y conservan el fallo',async()=>{
 const r=pilot('2026-12-21T12:00:00Z'),messages=transport(r);await db.doc('pacientes/'+people[0]).update({nombre:'Ficticio alterado'});
 try{assert.equal(r.scheduled().fallidos,1);assert.equal(messages.length,0);const report=(await db.doc('informes/'+reportId(r,'2026-12-21')).get()).data();assert.equal(report.codigoResultado,'PILOT_PATIENT_CHANGED');assert.equal(report.reintentable,true);}finally{await db.doc('pacientes/'+people[0]).update({nombre:'Paciente ficticio 1efe5b04'});}
});
test('aceptación de transporte, intentos y repetición semanal no duplican; simulación está separada',async()=>{
 const r=pilot('2026-12-28T12:00:00Z'),messages=transport(r);assert.equal(r.weekly().simulados,1);assert.equal(r.scheduled().aceptadosProveedor,1);assert.equal(r.scheduled().aceptadosProveedor,0);assert.equal(messages.length,1);assert.equal(messages[0].to,'pruebassmpt@gmail.com');
 const report=db.doc('informes/'+reportId(r,'2026-12-28'));assert.equal((await report.get()).data().estado,'ACEPTADO_PROVEEDOR');assert.equal((await report.collection('intentos').get()).size,1);
 const invocations=(await db.doc('ejecucionesSemanales/2026-12-28-REAL-PILOTO').collection('ejecuciones').get()).docs;assert.equal(invocations.length,2);assert.ok(invocations.every(d=>d.data().estado==='FINALIZADA'));
 const other=pilot('2026-12-29T12:00:00Z'),otherMessages=transport(other);assert.equal(other.scheduled().aceptadosProveedor,0);assert.equal(otherMessages.length,0);
});
test('una excepción de MailApp queda INCIERTO y nunca se reenvía',async()=>{
 const r=pilot('2027-01-04T12:00:00Z'),messages=transport(r,{fail:true});assert.equal(r.scheduled().fallidos,1);assert.equal(r.scheduled().fallidos,0);assert.equal(messages.length,1);
 const saved=(await db.doc('informes/'+reportId(r,'2027-01-04')).get()).data();assert.equal(saved.estado,'INCIERTO');assert.equal(saved.reintentable,false);
});
test('cuota agotada no reserva ni llama al transporte; se puede recuperar en la misma semana',async()=>{
 const r=pilot('2027-01-11T12:00:00Z'),messages=transport(r);r.quota=0;assert.equal(r.scheduled().aceptadosProveedor,0);assert.equal(messages.length,0);assert.equal((await db.doc('informes/'+reportId(r,'2027-01-11')).get()).exists,false);r.quota=1;assert.equal(r.scheduled().aceptadosProveedor,1);assert.equal(messages.length,1);
});
test('modo operativo REAL exige autorización independiente del piloto',()=>{
 const r=pilot();transport(r);r.properties.GES_WEEKLY_SCOPE='OPERATIVO';assert.throws(()=>r.scheduled(),/OPERATIONAL_EMAIL_NOT_AUTHORIZED/);
});
test('instalador exige OAuth continuo, autorización única y crea solo un lunes registrado',()=>{
 const r=pilot();r.properties.GES_AUTOMATION_ENABLED='true';assert.throws(()=>r.install(),/OAUTH_CONTINUITY_NOT_CONFIRMED/);r.properties.GES_OAUTH_PRODUCTION_CONFIRMED='true';assert.throws(()=>r.install(),/TRIGGER_INSTALL_NOT_AUTHORIZED/);
 r.properties.GES_WEEKLY_INSTALL_AUTHORIZED='true';const first=r.install();assert.equal(first.created,true);assert.equal(r.properties.GES_WEEKLY_INSTALL_AUTHORIZED,undefined);assert.equal(r.install().created,false);assert.equal(r.triggers.length,1);assert.equal(JSON.parse(r.properties.GES_WEEKLY_TRIGGER_JSON).id,r.triggers[0].getUniqueId());
 assert.equal(r.triggers[0].schedule.everyWeeks,1);assert.equal(r.triggers[0].schedule.onWeekDay,'MONDAY');assert.equal(r.triggers[0].schedule.atHour,8);assert.equal(r.triggers[0].schedule.inTimezone,'America/Santiago');
});
test('activadores previos sin registro, duplicados o recuperadores requieren revisión y no se borran',()=>{
 for(const handler of ['ejecutarInformeSemanal_','recuperarInformes_','mantenimientoGes_']){const r=pilot();Object.assign(r.properties,{GES_AUTOMATION_ENABLED:'true',GES_OAUTH_PRODUCTION_CONFIRMED:'true',GES_WEEKLY_INSTALL_AUTHORIZED:'true'});r.context.ScriptApp.newTrigger(handler).create();assert.throws(()=>r.install(),/EXISTING_TRIGGER_REQUIRES_REVIEW/);assert.equal(r.triggers.length,1);}
 const r=pilot();Object.assign(r.properties,{GES_AUTOMATION_ENABLED:'true',GES_OAUTH_PRODUCTION_CONFIRMED:'true',GES_WEEKLY_INSTALL_AUTHORIZED:'true'});r.install();r.context.ScriptApp.newTrigger('ejecutarInformeSemanal_').create();assert.throws(()=>r.install(),/EXISTING_TRIGGER_REQUIRES_REVIEW/);assert.equal(r.triggers.length,2);
});
test('prueba autónoma reutiliza la reserva manual, registra invocación y elimina solo su activador',async()=>{
 const r=pilot('2027-01-18T12:00:00Z'),messages=transport(r);Object.assign(r.properties,{GES_WEEKLY_MANUAL_AUTHORIZED:'true',GES_OAUTH_PRODUCTION_CONFIRMED:'true',GES_WEEKLY_PROBE_AUTHORIZED:'true'});
 assert.equal(r.context.gesSendWeeklyPilot_().aceptadosProveedor,1);assert.equal(r.properties.GES_WEEKLY_MANUAL_AUTHORIZED,undefined);assert.throws(()=>r.context.gesSendWeeklyPilot_(),/MANUAL_PILOT_NOT_AUTHORIZED/);
 const probe=r.context.gesInstallWeeklyProbe_();assert.equal(r.context.gesInstallWeeklyProbe_().created,false);assert.equal(r.triggers.length,1);assert.equal(r.triggers[0].schedule.after,120000);r.context.ScriptApp.newTrigger('ajeno').create();
 assert.throws(()=>r.context.probarAutonomiaSemanal_({triggerUid:'incorrecto'}),/INVALID_WEEKLY_PROBE/);
 const result=r.context.probarAutonomiaSemanal_({triggerUid:probe.id});assert.equal(result.estado,'FINALIZADA');assert.equal(messages.length,1);assert.equal(r.triggers.length,1);assert.equal(r.triggers[0].getHandlerFunction(),'ajeno');
 const invocations=(await db.doc('ejecucionesSemanales/2027-01-18-REAL-PILOTO').collection('ejecuciones').get()).docs;assert.ok(invocations.some(d=>d.data().origen==='ACTIVADOR_TEMPORAL'));assert.equal(r.context.gesInstallWeeklyProbe_().created,false);
});
test('prueba temporal exige aceptación previa y no crea un activador si el manual falta',()=>{
 const r=pilot('2027-01-25T12:00:00Z');transport(r);Object.assign(r.properties,{GES_OAUTH_PRODUCTION_CONFIRMED:'true',GES_WEEKLY_PROBE_AUTHORIZED:'true'});assert.throws(()=>r.context.gesInstallWeeklyProbe_(),/MANUAL_PILOT_SUCCESS_REQUIRED/);assert.equal(r.triggers.length,0);
});
test('el activador semanal REAL exige antes la validación autónoma del piloto',()=>{
 const r=pilot();transport(r);Object.assign(r.properties,{GES_OAUTH_PRODUCTION_CONFIRMED:'true',GES_WEEKLY_INSTALL_AUTHORIZED:'true'});assert.throws(()=>r.install(),/AUTONOMOUS_PILOT_VALIDATION_REQUIRED/);assert.equal(r.triggers.length,0);
});
test('borrar la reserva después de instalar la prueba no permite enviar otro correo',async()=>{
 const r=pilot('2027-02-08T12:00:00Z'),messages=transport(r);Object.assign(r.properties,{GES_WEEKLY_MANUAL_AUTHORIZED:'true',GES_OAUTH_PRODUCTION_CONFIRMED:'true',GES_WEEKLY_PROBE_AUTHORIZED:'true'});
 r.context.gesSendWeeklyPilot_();const probe=r.context.gesInstallWeeklyProbe_();await db.doc('informes/'+reportId(r,'2027-02-08')).delete();
 assert.throws(()=>r.context.probarAutonomiaSemanal_({triggerUid:probe.id}),/WEEKLY_PROBE_FAILED/);assert.equal(messages.length,1);assert.equal(JSON.parse(r.properties.GES_WEEKLY_PROBE_JSON).estado,'FALLIDA');assert.equal(r.triggers.length,0);
});
test('el cambio de semana caduca la prueba temporal sin envíos ni reprogramación',()=>{
 const r=pilot('2027-02-15T12:00:00Z'),messages=transport(r);Object.assign(r.properties,{GES_WEEKLY_MANUAL_AUTHORIZED:'true',GES_OAUTH_PRODUCTION_CONFIRMED:'true',GES_WEEKLY_PROBE_AUTHORIZED:'true'});
 r.context.gesSendWeeklyPilot_();const probe=r.context.gesInstallWeeklyProbe_();r.clock('2027-02-22T12:00:00Z');assert.throws(()=>r.context.probarAutonomiaSemanal_({triggerUid:probe.id}),/WEEKLY_PROBE_FAILED/);assert.equal(messages.length,1);assert.equal(r.triggers.length,0);
});
test('interruptor de emergencia impide envíos y conserva auditoría y activadores ajenos',async()=>{
 const r=pilot();Object.assign(r.properties,{GES_AUTOMATION_ENABLED:'true',GES_OAUTH_PRODUCTION_CONFIRMED:'true',GES_WEEKLY_INSTALL_AUTHORIZED:'true'});r.install();r.context.ScriptApp.newTrigger('ajeno').create();const count=(await db.collection('informes').get()).size;
 const result=r.context.gesDisableWeekly_();assert.equal(result.triggersRemoved,1);assert.equal(r.scheduled().status,'DISABLED');assert.equal(r.properties.GES_EMAIL_AUTHORIZED,'false');assert.equal(r.triggers.length,1);assert.equal(r.triggers[0].getHandlerFunction(),'ajeno');assert.equal((await db.collection('informes').get()).size,count);
});
test('otra cuenta Google no puede preparar, enviar, instalar o desactivar el piloto',()=>{
 const r=pilot();r.context.Session.getActiveUser=()=>({getEmail:()=> 'otra@example.invalid'});
 for(const name of ['gesPrepareWeeklyPilot_','gesSimulateWeeklyPilot_','gesSendWeeklyPilot_','gesInstallWeeklyProbe_','instalarActivadores_','gesDisableWeekly_'])assert.throws(()=>r.context[name](),/DEDICATED_EDITOR_ACCOUNT_REQUIRED/);
});
test('herramienta temporal no se publica y diagnóstico no imprime secretos ni escribe',async()=>{
 const {assertPublishable}=await import('../scripts/apps-script-project.mjs');assert.throws(()=>assertPublishable({files:[{name:'AutomatizacionSemanal'}]}),/EDITOR_HELPER_MUST_BE_REMOVED/);
 const r=pilot(),logs=[];r.context.console.log=value=>logs.push(value);r.properties.GES_SESSION_KEY='S'.repeat(43);
 vm.runInContext(fs.readFileSync(new URL('../editor/AutomatizacionSemanal.gs',import.meta.url),'utf8'),r.context);
 const result=r.context.verificarInformesSemanalesMonGes();assert.equal(result.soloLectura,true);assert.equal(result.enviosRealizados,0);assert.ok(!logs.join('').includes('S'.repeat(43)));assert.equal(r.triggers.length,0);
});
test('dos runtimes concurrentes del piloto comparten una reserva persistente',async()=>{
 const child=()=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,['spark/test/child.mjs'],{env:process.env,windowsHide:true,stdio:['pipe','pipe','pipe']});let out='',err='';p.stdout.on('data',c=>out+=c);p.stderr.on('data',c=>err+=c);p.on('error',reject);p.on('exit',code=>code===0?resolve(JSON.parse(out)):reject(Error(err)));p.stdin.end(JSON.stringify({at:'2027-02-01T12:00:00Z',weekly:true,pilot:true}));});
 const results=await Promise.all([child(),child()]);assert.equal(results.reduce((sum,r)=>sum+r.simulados,0),1);const r=pilot();assert.equal((await db.doc('informes/'+reportId(r,'2027-02-01','SIMULACION')).collection('intentos').get()).size,1);
});

test('flujo privado exige OAuth y prueba finalizada, luego instala un lunes idempotente',()=>{
 const r=pilot('2027-03-22T12:00:00Z'),messages=transport(r);
 Object.assign(r.properties,{GES_MAIL_MODE:'SIMULACION',GES_EMAIL_AUTHORIZED:'false',GES_AUTOMATION_ENABLED:'false'});
 const properties=r.context.PropertiesService.getScriptProperties();properties.setProperties=values=>Object.entries(values).forEach(([key,value])=>properties.setProperty(key,value));
 r.context.PropertiesService.getScriptProperties=()=>properties;
 vm.runInContext(fs.readFileSync('spark/editor/AutomatizacionSemanal.gs','utf8'),r.context);
 assert.throws(()=>r.context.programarUnicaPruebaFicticiaMonGes(),/OAUTH_CONTINUITY_NOT_CONFIRMED/);
 r.context.confirmarOAuthProduccionMonGes();const probe=r.context.programarUnicaPruebaFicticiaMonGes();
 assert.equal(r.context.programarUnicaPruebaFicticiaMonGes().created,false);assert.equal(r.triggers.length,1);
 assert.throws(()=>r.context.confirmarRecepcionEInstalarLunesMonGes(),/AUTONOMOUS_PILOT_VALIDATION_REQUIRED/);
 r.context.probarAutonomiaSemanal_({triggerUid:probe.id});assert.equal(messages.length,1);assert.equal(r.triggers.length,0);
 assert.equal(r.context.confirmarRecepcionEInstalarLunesMonGes().created,true);
 assert.equal(r.context.confirmarRecepcionEInstalarLunesMonGes().created,false);assert.equal(r.triggers.length,1);
 assert.equal(r.properties.GES_WEEKLY_INSTALL_AUTHORIZED,undefined);assert.equal(r.properties.GES_WEEKLY_OPERATIONAL_AUTHORIZED,'false');
 assert.equal(r.triggers[0].schedule.onWeekDay,'MONDAY');assert.equal(r.triggers[0].schedule.atHour,8);
});

test('DEMO inmediata envía una vez y conserva la validación autónoma posterior sin otro correo',()=>{
 const r=pilot('2027-04-05T12:00:00Z'),messages=transport(r);
 Object.assign(r.properties,{GES_MAIL_MODE:'SIMULACION',GES_EMAIL_AUTHORIZED:'false',GES_AUTOMATION_ENABLED:'false',GES_OAUTH_PRODUCTION_CONFIRMED:'true'});
 const properties=r.context.PropertiesService.getScriptProperties();properties.setProperties=values=>Object.entries(values).forEach(([key,value])=>properties.setProperty(key,value));r.context.PropertiesService.getScriptProperties=()=>properties;
 vm.runInContext(fs.readFileSync('spark/editor/AutomatizacionSemanal.gs','utf8'),r.context);
 const first=r.context.DEMO_ENVIAR_CORREO_MONGES();assert.equal(first.estado,'ACEPTADO_PROVEEDOR');assert.equal(first.envioManual,true);assert.equal(first.recepcionEnBuzonConfirmada,false);assert.equal(first.cantidadGarantias,2);
 assert.equal(messages.length,1);assert.equal(messages[0].to,'pruebassmpt@gmail.com');assert.equal(r.triggers.length,0);assert.equal(r.properties.GES_MAIL_MODE,'SIMULACION');assert.equal(r.properties.GES_EMAIL_AUTHORIZED,'false');assert.equal(r.properties.GES_AUTOMATION_ENABLED,'false');
 assert.equal(r.context.DEMO_ENVIAR_CORREO_MONGES().nuevoEnvio,false);assert.equal(messages.length,1);
 const probe=r.context.programarUnicaPruebaFicticiaMonGes();assert.equal(probe.modo,undefined);
 assert.throws(()=>r.context.DEMO_ENVIAR_CORREO_MONGES(),/EXISTING_TRIGGER_REQUIRES_REVIEW/);
 r.context.probarAutonomiaSemanal_({triggerUid:probe.id});assert.equal(messages.length,1);assert.equal(r.triggers.length,0);
 assert.equal(r.context.confirmarRecepcionEInstalarLunesMonGes().created,true);assert.equal(r.triggers.length,1);
});
test('DEMO incierta queda bloqueada contra reenvíos y no activa la automatización',()=>{
 const r=pilot('2027-04-12T12:00:00Z'),messages=transport(r,{fail:true});
 Object.assign(r.properties,{GES_MAIL_MODE:'SIMULACION',GES_EMAIL_AUTHORIZED:'false',GES_AUTOMATION_ENABLED:'false',GES_OAUTH_PRODUCTION_CONFIRMED:'true'});
 const properties=r.context.PropertiesService.getScriptProperties();properties.setProperties=values=>Object.entries(values).forEach(([key,value])=>properties.setProperty(key,value));r.context.PropertiesService.getScriptProperties=()=>properties;
 vm.runInContext(fs.readFileSync('spark/editor/AutomatizacionSemanal.gs','utf8'),r.context);
 assert.equal(r.context.DEMO_ENVIAR_CORREO_MONGES().estado,'INCIERTO');assert.equal(r.context.DEMO_ENVIAR_CORREO_MONGES().nuevoEnvio,false);assert.equal(messages.length,1);
 assert.throws(()=>r.context.programarUnicaPruebaFicticiaMonGes(),/WEEKLY_TEST_ALREADY_ATTEMPTED/);assert.equal(r.triggers.length,0);assert.equal(r.properties.GES_EMAIL_AUTHORIZED,'false');assert.equal(r.properties.GES_AUTOMATION_ENABLED,'false');
});

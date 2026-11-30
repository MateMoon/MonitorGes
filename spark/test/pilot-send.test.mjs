import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../editor/EnvioPiloto.gs',import.meta.url),'utf8');
function isolated(fail=false,changed=false){
 const docs=new Map();let sends=0;
 const ref=path=>({path,collection:n=>({doc:id=>ref(path+'/'+n+'/'+id)}),get:()=>({exists:docs.has(path),data:()=>docs.get(path)})});
 const db={collection:n=>({doc:id=>ref(n+'/'+id)}),getAll:(...refs)=>refs.map(r=>({data:()=>r.path.startsWith('garantias/')?{id:r.path.split('/')[1],problemaSalud:'Ensayo Google ficticio 1efe5b04',nombreGarantia:'Garantía ficticia Google',fechaLimite:changed?'2030-01-01':'2026-12-10',estadoGestion:'SIN_GESTION',pacienteId:'26be7141386abe7dadbad6d0003d84fc47f0a8f9e1fd1bc488cdbf2cf0d04491'}:{nombre:'Paciente ficticio 1efe5b04',rutNumero:'55123456'}})),runTransaction:fn=>fn({get:r=>r.get(),create:(r,d)=>{assert.ok(!docs.has(r.path));docs.set(r.path,d);},update:(r,d)=>docs.set(r.path,{...docs.get(r.path),...d})})};
 const props={GES_MAIL_MODE:'SIMULACION',GES_AUTOMATION_ENABLED:'false',GES_EMAIL_AUTHORIZED:'false',GES_INCLUDE_IDENTIFIERS:'false'};
 const c=vm.createContext({Date,console:{log:()=>{}},gesAssertEditorOwner_:()=>{},gesAssertAvailable_:()=>{},gesBudget_:()=>{},gesSettings_:()=>({project:'monges-4fb7c',p:{getProperty:k=>props[k]}}),gesInit_:()=>({environment:{demo:false},today:()=> '2026-11-30',db}),GesServices:{formatGuaranteeReport:()=> 'Texto ficticio',formatGuaranteeReportHtml:()=> '<p>Ficticio</p>'},MailApp:{getRemainingDailyQuota:()=>100,sendEmail:m=>{assert.equal(m.to,'pruebassmpt@gmail.com');sends++;if(fail)throw Error('uncertain');}}});vm.runInContext(source,c);return{c,docs,sends:()=>sends};
}
for(const failed of [false,true])test(failed?'resultado incierto no se reenvía':'envío aceptado se registra y no se duplica',()=>{const t=isolated(failed),r=t.c.enviarCorreoPilotoMonGes();assert.equal(r.estado,failed?'INCIERTO':'ACEPTADO_PROVEEDOR');assert.equal(t.sends(),1);assert.equal(t.c.enviarCorreoPilotoMonGes().repetida,true);assert.equal(t.sends(),1);assert.equal(t.docs.size,2);});
test('datos modificados bloquean el envío antes de reservar',()=>{const t=isolated(false,true);assert.throws(()=>t.c.enviarCorreoPilotoMonGes(),/PILOT_GUARANTEE_CHANGED/);assert.equal(t.sends(),0);assert.equal(t.docs.size,0);});
test('otra identidad no puede ejecutar el envío',()=>{const c=vm.createContext({gesAssertEditorOwner_:()=>{throw Error('OWNER_REQUIRED');}});vm.runInContext(source,c);assert.throws(()=>c.enviarCorreoPilotoMonGes(),/OWNER_REQUIRED/);});

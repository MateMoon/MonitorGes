// Read-only Google inspection. Never sends, creates triggers or changes users.
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {randomUUID,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {googleSession} from './google-session.mjs';
const state=new URL('../.state/',import.meta.url),read=name=>JSON.parse(fs.readFileSync(new URL(name,state),'utf8'));
const pilot=read('google-pilot-result.json');if(!pilot.completed||pilot.projectId!=='monges-4fb7c')throw Error('VERIFIED_PILOT_REQUIRED');
const session=await googleSession(),base='https://firestore.googleapis.com/v1/projects/monges-4fb7c/databases/(default)/documents/';
function decode(v){if(v.mapValue)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,v])=>[k,decode(v)]));if(v.arrayValue)return(v.arrayValue.values||[]).map(decode);if(v.integerValue!==undefined)return Number(v.integerValue);if(v.booleanValue!==undefined)return v.booleanValue;return v.stringValue??v.timestampValue??null;}
async function document(collection,id){if(!/^[\w-]+$/.test(id))throw Error('INVALID_DOCUMENT_ID');const r=await fetch(base+collection+'/'+id,{headers:{Authorization:'Bearer '+session.accessToken},signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('READ_ONLY_INSPECTION_FAILED');const d=await r.json();return{id,...Object.fromEntries(Object.entries(d.fields||{}).map(([k,v])=>[k,decode(v)]))};}
if(pilot.guaranteeIds?.length!==2)throw Error('EXPECTED_ORIGINAL_PILOT_IDS');
// The remainder of the database may contain real information. Never scan it.
const guarantees=await Promise.all(pilot.guaranteeIds.map(id=>document('garantias',id)));
const patients=await Promise.all([...new Set(guarantees.map(g=>g.pacienteId))].map(id=>document('pacientes',id)));
const expected='Ensayo Google ficticio '+pilot.run,patientName='Paciente ficticio '+pilot.run;
if(patients.length!==2||guarantees.length!==2||patients.some(p=>p.nombre!==patientName||!/^55\d{6}$/.test(p.rutNumero))||guarantees.some(g=>g.problemaSalud!==expected||g.nombreGarantia!=='Garantía ficticia Google'||!patients.some(p=>p.id===g.pacienteId)))throw Error('PILOT_ROWS_CHANGED_OR_NOT_FICTITIOUS');
const require=createRequire(new URL('../../functions/package.json',import.meta.url)),{build}=require('esbuild');
await build({entryPoints:[fileURLToPath(new URL('../../backend/src/modules/notificaciones/report-service.ts',import.meta.url))],outfile:fileURLToPath(new URL('mail-renderer.mjs',state)),bundle:true,platform:'node',format:'esm'}).catch(()=>{throw Error('RENDERER_BUILD_FAILED');});
const {buildGuaranteeReport,formatGuaranteeReportHtml}=await import(new URL('mail-renderer.mjs',state));
const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const rows=buildGuaranteeReport(guarantees.filter(g=>g.estadoGestion!=='CUMPLIDA').map(g=>({id:g.id,nombreGarantia:'Garantía GES ficticia',nombrePaciente:'No incluido',rut:'No incluido',responsable:'No incluido',fechaLimite:g.fechaLimite})),date);
const html=formatGuaranteeReportHtml(rows,date).replaceAll('Informe diario','Informe de prueba ficticio').replaceAll('Incluye el RUT y el nombre del paciente; no incluye su diagnóstico.','Prueba limitada a dos garantías ficticias verificadas. Identificadores y antecedentes clínicos omitidos.');
fs.writeFileSync(new URL('mail-pilot-preview.html',state),html);
const previous=fs.existsSync(new URL('mail-pilot-plan.json',state))?read('mail-pilot-plan.json'):null;
const plan={projectId:'monges-4fb7c',owner:'pruebassmpt@gmail.com',recipient:'pruebassmpt@gmail.com',requestId:previous?.requestId||randomUUID(),date,verifiedFictitiousSubset:true,entireDatabaseVerifiedFictitious:false,scope:'ONLY_TWO_ORIGINAL_PILOT_IDS',patients:patients.length,guarantees:guarantees.length,reportRows:rows.length,states:Object.fromEntries([...new Set(rows.map(r=>r.estado))].map(s=>[s,rows.filter(r=>r.estado===s).length])),guaranteeIds:guarantees.map(g=>g.id).sort(),patientIds:patients.map(p=>p.id).sort(),pilotRun:pilot.run,previewSha256:createHash('sha256').update(html).digest('hex'),sent:false};
fs.writeFileSync(new URL('mail-pilot-plan.json',state),JSON.stringify(plan,null,2));console.log(JSON.stringify(plan));

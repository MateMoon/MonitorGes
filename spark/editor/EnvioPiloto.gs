// TEMPORARY OWNER EDITOR TOOL. Never include in a published version.
// Authorized once for the two original synthetic rows; no weekly settings changed.
function enviarCorreoPilotoMonGes(){
  gesAssertEditorOwner_();
  const platform=gesInit_(),cfg=gesSettings_(),recipient='pruebassmpt@gmail.com',id='6ab4e010-5e6b-4b70-b9a0-88245551092f';
  if(platform.environment.demo||cfg.project!=='monges-4fb7c'||cfg.p.getProperty('GES_MAIL_MODE')!=='SIMULACION'||['GES_AUTOMATION_ENABLED','GES_EMAIL_AUTHORIZED','GES_INCLUDE_IDENTIFIERS'].some(k=>cfg.p.getProperty(k)!=='false'))throw new Error('PILOT_SAFE_SETTINGS_REQUIRED');
  gesAssertAvailable_();
  const ref=platform.db.collection('pruebasCorreo').doc(id),prior=ref.get();
  if(prior.exists){const result={id,estado:prior.data().estado,repetida:true,reenviado:false};console.log(JSON.stringify(result));return result;}
  if(platform.today()!=='2026-11-30')throw new Error('PILOT_PREVIEW_DATE_EXPIRED');
  const ids=['54c1f97f-5213-4f35-896a-0833933282de','a717ce5b-a611-4ac6-a604-611fc3a8b601'];
  const patientIds=['26be7141386abe7dadbad6d0003d84fc47f0a8f9e1fd1bc488cdbf2cf0d04491','eb177b2abba3b0c49ce4036313b76f550754e3fcb94312f623a5bcc0ad79849d'];
  const rows=platform.db.getAll(...ids.map(i=>platform.db.collection('garantias').doc(i))).map(s=>s.data());
  if(rows.some(g=>!g||g.problemaSalud!=='Ensayo Google ficticio 1efe5b04'||g.nombreGarantia!=='Garantía ficticia Google'||g.fechaLimite!=='2026-12-10'||g.estadoGestion==='CUMPLIDA'||!patientIds.includes(g.pacienteId)))throw new Error('PILOT_GUARANTEE_CHANGED');
  const patients=platform.db.getAll(...patientIds.map(i=>platform.db.collection('pacientes').doc(i))).map(s=>s.data());
  if(patients.some(p=>!p||p.nombre!=='Paciente ficticio 1efe5b04'||!/^55\d{6}$/.test(p.rutNumero)))throw new Error('PILOT_PATIENT_CHANGED');
  const visible=rows.map(g=>({id:g.id,nombreGarantia:'Garantía GES ficticia',rut:'No incluido',nombrePaciente:'No incluido',responsable:'No incluido',fechaLimite:g.fechaLimite,diasRestantes:10,estado:'proxima'}));
  const redact=s=>s.replaceAll('Informe diario','Informe de prueba ficticio').replaceAll('Incluye el RUT y el nombre del paciente; no incluye su diagnóstico.','Prueba limitada a dos garantías ficticias verificadas. Identificadores y antecedentes clínicos omitidos.');
  const body=redact(GesServices.formatGuaranteeReport(visible,platform.today())),htmlBody=redact(GesServices.formatGuaranteeReportHtml(visible,platform.today()));
  if(MailApp.getRemainingDailyQuota()<1)throw new Error('EMAIL_QUOTA');
  platform.db.runTransaction(tx=>{gesAssertAvailable_(tx);if(tx.get(ref).exists)throw new Error('PILOT_ALREADY_CLAIMED');const at=new Date().toISOString();tx.create(ref,{id,estado:'EN_PROCESO',destinatario:recipient,datos:'DOS_GARANTIAS_FICTICIAS_VERIFICADAS',garantiaIds:ids,cantidadGarantias:2,intentos:1,createdAt:at});tx.create(ref.collection('intentos').doc('1'),{estado:'EN_PROCESO',createdAt:at});});
  // Never send from a transaction callback. An uncertain outcome is not retried.
  let outcome;
  try{gesBudget_();MailApp.sendEmail({to:recipient,subject:'[PRUEBA FICTICIA] Informe MonGES — 30/11/2026',body,htmlBody,name:'Monitor GES — prueba ficticia'});outcome={estado:'ACEPTADO_PROVEEDOR',codigoResultado:'MAILAPP_SOLICITUD_ACEPTADA'};}
  catch{outcome={estado:'INCIERTO',codigoResultado:'RESULTADO_NO_CONFIRMADO'};}
  platform.db.runTransaction(tx=>{tx.get(ref);const terminal={...outcome,finalizadoAt:new Date().toISOString(),reintentable:false};tx.update(ref,terminal);tx.update(ref.collection('intentos').doc('1'),terminal);});
  const result={id,estado:outcome.estado,destinatario:recipient,cantidadGarantias:2,entregaEnBuzonConfirmada:false};console.log(JSON.stringify(result));return result;
}

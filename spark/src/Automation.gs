function gesWeek_(){
  const local=Utilities.formatDate(new Date(),'America/Santiago','yyyy-MM-dd'),time=Utilities.formatDate(new Date(),'America/Santiago','HH:mm');
  const day=new Date(local+'T00:00:00Z'),offset=(day.getUTCDay()+6)%7;day.setUTCDate(day.getUTCDate()-offset);
  return {week:day.toISOString().slice(0,10),date:local,due:offset!==0||time>='08:00'};
}
function gesWeekly_(forceSimulation){
  const platform=gesInit_(),cfg=gesSettings_(),calendar=gesWeek_();
  if(platform.db.collection('controlesRuntime').doc('recuperacion').get().data()?.blocked)return {status:'MAINTENANCE'};
  if(!calendar.due)return {status:'NOT_DUE'};
  if(!forceSimulation&&cfg.p.getProperty('GES_AUTOMATION_ENABLED')!=='true')return {status:'DISABLED'};
  const mode=forceSimulation?'SIMULACION':cfg.p.getProperty('GES_MAIL_MODE')||'SIMULACION';
  if(!['SIMULACION','REAL'].includes(mode)||mode==='REAL'&&(platform.environment.demo||cfg.p.getProperty('GES_EMAIL_AUTHORIZED')!=='true'))throw new Error('EMAIL_NOT_AUTHORIZED');
  const db=platform.db,job=db.collection('ejecucionesSemanales').doc(calendar.week+'-'+mode);
  const execution=db.runTransaction(tx=>{const saved=tx.get(job).data();if(saved)return saved;const record={id:job.id,semana:calendar.week,fechaInforme:calendar.date,modo:mode,createdAt:new Date().toISOString()};tx.create(job,record);return record;});
  const result={simulados:0,aceptadosProveedor:0,fallidos:0,omitidos:0,aplazados:0};
  const users=db.collection('usuarios').get().docs;
  for(const initial of users){
    if(Date.now()-gesStartedAt_>230000){result.aplazados++;break;}
    const ref=db.collection('informes').doc(platform.digest(['semanal',calendar.week,mode,initial.id])),reservation=Utilities.getUuid();
    let enabled=false;try{enabled=!platform.auth.getUser(initial.id).disabled;}catch{}
    const claim=db.runTransaction(tx=>{
      const [userSnap,recordSnap]=tx.getAll(initial.ref,ref),user=userSnap.data(),saved=recordSnap.data();
      if(user.envioEnCurso&&user.envioEnCurso!==ref.id){
        const previousRef=db.collection('informes').doc(user.envioEnCurso),previous=tx.get(previousRef).data();
        if(previous?.estado==='EN_PROCESO'&&Date.now()-Date.parse(previous.iniciadoAt)>15*60000){const terminal={estado:'INCIERTO',codigoResultado:'INTENTO_ABANDONADO',finalizadoAt:new Date().toISOString(),reintentable:false};tx.update(previousRef,terminal);tx.update(previousRef.collection('intentos').doc(String(previous.intentos)),terminal);tx.update(userSnap.ref,{envioEnCurso:null});}
        return null;
      }
      if(saved&&['SIMULADO','ACEPTADO_PROVEEDOR','OMITIDO','INCIERTO'].includes(saved.estado))return null;
      if(saved?.estado==='EN_PROCESO'){
        if(Date.now()-Date.parse(saved.iniciadoAt)>15*60000){const terminal={estado:'INCIERTO',codigoResultado:'INTENTO_ABANDONADO',finalizadoAt:new Date().toISOString(),reintentable:false};tx.update(ref,terminal);tx.update(ref.collection('intentos').doc(String(saved.intentos)),terminal);if(user.envioEnCurso===ref.id)tx.update(userSnap.ref,{envioEnCurso:null});}
        return null;
      }
      if(user.envioEnCurso||user.authChangePending)return null;
      const recipient={...user,tipos:user.tiposGarantia.map(t=>t.claveNormalizada)};
      const reason=!enabled?'AUTH_DISABLED':GesServices.recipientEligibility(recipient);
      if(reason){tx.set(ref,{id:ref.id,usuarioId:user.id,semana:calendar.week,fechaInforme:execution.fechaInforme,modo:mode,estado:'OMITIDO',cantidadGarantias:0,codigoResultado:reason,finalizadoAt:new Date().toISOString()});return null;}
      const fingerprint=GesServices.configurationFingerprint(recipient);
      if(saved&&(saved.huellaConfiguracion!==fingerprint||saved.intentos>=5||!saved.reintentable||Date.now()-Date.parse(saved.finalizadoAt)<5*60000))return null;
      if(mode==='REAL'&&MailApp.getRemainingDailyQuota()<1)return null;
      const attempt=(saved?.intentos||0)+1,record={id:ref.id,usuarioId:user.id,semana:calendar.week,fechaInforme:execution.fechaInforme,modo:mode,estado:'EN_PROCESO',destinatario:user.email,huellaConfiguracion:fingerprint,tokenReserva:reservation,intentos:attempt,iniciadoAt:new Date().toISOString(),cantidadGarantias:0,reintentable:false};
      tx.set(ref,record);tx.create(ref.collection('intentos').doc(String(attempt)),{numero:attempt,estado:'EN_PROCESO',iniciadoAt:record.iniciadoAt});tx.update(userSnap.ref,{envioEnCurso:ref.id});
      return {user,attempt,fingerprint};
    });
    if(!claim){result.aplazados++;continue;}
    let outcome,sending=false;
    try{
      const rows=GesServices.reportRows(claim.user,execution.fechaInforme),current=initial.ref.get().data();
      const fingerprint=GesServices.configurationFingerprint({...current,tipos:current.tiposGarantia.map(t=>t.claveNormalizada)});
      if(platform.auth.getUser(current.id).disabled||!current.activo||current.authChangePending||fingerprint!==claim.fingerprint)outcome={estado:'OMITIDO',codigoResultado:'CONFIGURACION_CAMBIADA',cantidadGarantias:0,reintentable:false};
      else if(!rows.length)outcome={estado:'OMITIDO',codigoResultado:'SIN_GARANTIAS',cantidadGarantias:0,reintentable:false};
      else{
        const identifiers=cfg.p.getProperty('GES_INCLUDE_IDENTIFIERS')==='true'&&cfg.p.getProperty('GES_EMAIL_AUTHORIZED')==='true';
        const visibleRows=identifiers?rows:rows.map(row=>({...row,nombreGarantia:'Garantía GES',rut:'No incluido',nombrePaciente:'No incluido',responsable:'No incluido'}));
        const privacy=identifiers?'Incluye el RUT y el nombre del paciente; no incluye su diagnóstico.':'Identificadores y antecedentes clínicos omitidos. Consulta el detalle autorizado en el Monitor GES.';
        const html=GesServices.formatGuaranteeReportHtml(visibleRows,execution.fechaInforme).replaceAll('Informe diario','Informe semanal').replace('Incluye el RUT y el nombre del paciente; no incluye su diagnóstico.',privacy);
        const text=GesServices.formatGuaranteeReport(visibleRows,execution.fechaInforme).replaceAll('Informe diario','Informe semanal').replace('Incluye el RUT y el nombre del paciente; no incluye su diagnóstico.',privacy);
        if(html.length>180000)throw Object.assign(new Error('REPORT_SIZE_LIMIT'),{code:'REPORT_SIZE_LIMIT'});
        if(mode==='SIMULACION')outcome={estado:'SIMULADO',cantidadGarantias:rows.length,codigoResultado:'NO_ENVIADO',reintentable:false,htmlSimulado:html};
        else{
          if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(current.email)||current.email.endsWith('.invalid'))throw new Error('INVALID_RECIPIENT');
          if(MailApp.getRemainingDailyQuota()<1)throw Object.assign(new Error('EMAIL_QUOTA'),{code:'EMAIL_QUOTA'});
          gesBudget_();sending=true;
          MailApp.sendEmail({to:current.email,subject:'Informe semanal de garantías GES — '+execution.fechaInforme,body:text,htmlBody:html,name:'Monitor GES'});
          outcome={estado:'ACEPTADO_PROVEEDOR',cantidadGarantias:rows.length,codigoResultado:'MAILAPP_SOLICITUD_ACEPTADA',reintentable:false,aceptadoProveedorAt:new Date().toISOString()};
        }
      }
    }catch(e){outcome={estado:sending?'INCIERTO':'FALLIDO',cantidadGarantias:0,codigoResultado:/^[A-Z_]+$/.test(e.code||'')?e.code:'RESULTADO_NO_CONFIRMADO',reintentable:!sending};}
    db.runTransaction(tx=>{const [saved,user]=tx.getAll(ref,initial.ref);if(saved.data()?.tokenReserva!==reservation||saved.data()?.estado!=='EN_PROCESO')return;const terminal={...outcome,finalizadoAt:new Date().toISOString()};tx.update(ref,terminal);tx.update(ref.collection('intentos').doc(String(claim.attempt)),{...terminal,htmlSimulado:null});if(user.data()?.envioEnCurso===ref.id)tx.update(initial.ref,{envioEnCurso:null});});
    if(outcome.estado==='SIMULADO')result.simulados++;else if(outcome.estado==='ACEPTADO_PROVEEDOR')result.aceptadosProveedor++;else if(outcome.estado==='OMITIDO')result.omitidos++;else result.fallidos++;
  }
  db.runTransaction(tx=>{tx.get(job);tx.update(job,{ultimoIntentoAt:new Date().toISOString(),ultimoResultado:result});});
  return result;
}
function simularInformeSemanal_(){return gesWeekly_(true);}
function ejecutarInformeSemanal_(){return gesWeekly_(false);}
function instalarActivadores_(){
  gesAssertEditorOwner_();
  gesInit_();if(gesSettings_().p.getProperty('GES_AUTOMATION_ENABLED')!=='true')throw new Error('AUTOMATION_NOT_AUTHORIZED');
  const names=['ejecutarInformeSemanal_','recuperarInformes_','mantenimientoGes_'];
  const existing=ScriptApp.getProjectTriggers();
  // Create missing triggers first; do not destroy unrelated owner triggers.
  if(!existing.some(t=>t.getHandlerFunction()===names[0]))ScriptApp.newTrigger(names[0]).timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).inTimezone('America/Santiago').create();
  if(!existing.some(t=>t.getHandlerFunction()===names[1]))ScriptApp.newTrigger(names[1]).timeBased().everyHours(1).create();
  if(!existing.some(t=>t.getHandlerFunction()===names[2]))ScriptApp.newTrigger(names[2]).timeBased().everyDays(1).atHour(3).inTimezone('America/Santiago').create();
  return {weekly:'Lunes, ventana 08:00–09:00 America/Santiago',retry:'Cada hora; misma reserva semanal',mailMode:gesSettings_().p.getProperty('GES_MAIL_MODE')||'SIMULACION'};
}
function recuperarInformes_(){return gesWeekly_(false);}
function mantenimientoGes_(){gesInit_();GesServices.cleanupTransient();}
// Editor-only, one-shot transport check. Never reads patients or weekly report
// recipients and never changes the weekly SIMULACION/REAL switches.
function enviarPruebaFicticia_(){
  gesAssertEditorOwner_();
  const platform=gesInit_(),cfg=gesSettings_(),raw=cfg.p.getProperty('GES_TEST_MAIL_JSON'),authorized=cfg.p.getProperty('GES_TEST_MAIL_AUTHORIZED');
  cfg.p.deleteProperty('GES_TEST_MAIL_JSON');cfg.p.deleteProperty('GES_TEST_MAIL_AUTHORIZED');
  if(platform.environment.demo||cfg.project!=='monges-4fb7c'||authorized!=='true')throw new Error('TEST_EMAIL_NOT_AUTHORIZED');
  gesAssertAvailable_();
  const input=JSON.parse(raw||'{}');
  if(input.confirmation!=='ENVIAR_PRUEBA_FICTICIA_EN_'+cfg.project||typeof input.email!=='string'||input.email.length>254||!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(input.email)||input.email.endsWith('.invalid')||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.requestId||''))throw new Error('INVALID_TEST_EMAIL');
  if(MailApp.getRemainingDailyQuota()<1)throw new Error('EMAIL_QUOTA');
  const ref=platform.db.collection('pruebasCorreo').doc(input.requestId);
  platform.db.runTransaction(tx=>{gesAssertAvailable_(tx);if(tx.get(ref).exists)throw new Error('TEST_EMAIL_ALREADY_ATTEMPTED');tx.create(ref,{id:ref.id,estado:'EN_PROCESO',destinatario:input.email,datos:'SOLO_FICTICIOS',createdAt:new Date().toISOString()});});
  const date=platform.today(),row={id:'prueba-ficticia',nombreGarantia:'Garantía ficticia de prueba',rut:'Ficticio',nombrePaciente:'Paciente ficticio',responsable:'Centro ficticio',fechaLimite:date,diasRestantes:0,estado:'critica'};
  let outcome;
  try{
    gesBudget_();
    MailApp.sendEmail({to:input.email,subject:'[PRUEBA FICTICIA] Monitor GES',body:GesServices.formatGuaranteeReport([row],date),htmlBody:GesServices.formatGuaranteeReportHtml([row],date),name:'Monitor GES — prueba ficticia'});
    outcome={estado:'ACEPTADO_PROVEEDOR',codigoResultado:'MAILAPP_SOLICITUD_ACEPTADA'};
  }catch{outcome={estado:'INCIERTO',codigoResultado:'RESULTADO_NO_CONFIRMADO'};}
  ref.update({...outcome,finalizadoAt:new Date().toISOString()});
  return {id:ref.id,estado:outcome.estado};
}

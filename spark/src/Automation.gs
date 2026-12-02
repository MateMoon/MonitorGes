function gesWeek_(){
  const local=Utilities.formatDate(new Date(),'America/Santiago','yyyy-MM-dd'),time=Utilities.formatDate(new Date(),'America/Santiago','HH:mm');
  const day=new Date(local+'T00:00:00Z'),offset=(day.getUTCDay()+6)%7;day.setUTCDate(day.getUTCDate()-offset);
  return {week:day.toISOString().slice(0,10),date:local,due:offset!==0||time>='08:00'};
}
// A pilot is a separate delivery scope, never an edit to a user's role or email.
function gesWeeklyScope_(p,mode){
  const scope=p.getProperty('GES_WEEKLY_SCOPE')||'OPERATIVO';
  if(!['PILOTO','OPERATIVO'].includes(scope))throw new Error('INVALID_WEEKLY_SCOPE');
  if(mode==='REAL'&&scope==='OPERATIVO'&&p.getProperty('GES_WEEKLY_OPERATIONAL_AUTHORIZED')!=='true')throw new Error('OPERATIONAL_EMAIL_NOT_AUTHORIZED');
  if(scope==='PILOTO'&&(p.getProperty('GES_WEEKLY_PILOT_RECIPIENT')!=='pruebassmpt@gmail.com'||p.getProperty('GES_INCLUDE_IDENTIFIERS')!=='false'))throw new Error('PILOT_SAFE_SETTINGS_REQUIRED');
  return scope;
}
function gesPilotRecipient_(saved){
  return {id:'piloto-semanal-monges',email:'pruebassmpt@gmail.com',rol:'COORDINADOR_SOME',activo:true,recibirInformeAutomatico:true,reglasAsignacion:[{problemaSalud:'ensayo google ficticio 1efe5b04',establecimiento:'',tipoGarantia:''}],tiposGarantia:[],envioEnCurso:saved?.envioEnCurso||null};
}
function gesPilotReportRows_(db,date){
  // Only point reads of the original synthetic fixture. No collection query.
  const ids=['54c1f97f-5213-4f35-896a-0833933282de','a717ce5b-a611-4ac6-a604-611fc3a8b601'];
  const patients=['26be7141386abe7dadbad6d0003d84fc47f0a8f9e1fd1bc488cdbf2cf0d04491','eb177b2abba3b0c49ce4036313b76f550754e3fcb94312f623a5bcc0ad79849d'];
  const rows=db.getAll(...ids.map(id=>db.collection('garantias').doc(id))).map(s=>s.data());
  if(rows.some((g,i)=>!g||g.id!==ids[i]||g.problemaSalud!=='Ensayo Google ficticio 1efe5b04'||g.nombreGarantia!=='Garantía ficticia Google'||g.fechaLimite!=='2026-12-10'||!['SIN_GESTION','EN_GESTION','PENDIENTE_RESOLUCION','CUMPLIDA'].includes(g.estadoGestion)||!patients.includes(g.pacienteId)))throw Object.assign(new Error('PILOT_GUARANTEE_CHANGED'),{code:'PILOT_GUARANTEE_CHANGED'});
  const people=db.getAll(...patients.map(id=>db.collection('pacientes').doc(id))).map(s=>s.data());
  if(people.some(p=>!p||p.nombre!=='Paciente ficticio 1efe5b04'||!/^55\d{6}$/.test(p.rutNumero)))throw Object.assign(new Error('PILOT_PATIENT_CHANGED'),{code:'PILOT_PATIENT_CHANGED'});
  return GesServices.buildGuaranteeReport(rows.filter(g=>g.estadoGestion!=='CUMPLIDA').map(g=>({id:g.id,nombreGarantia:'Garantía GES ficticia',fechaLimite:g.fechaLimite,rut:'No incluido',nombrePaciente:'No incluido',responsable:'No incluido'})),date);
}
function gesWeekly_(forceSimulation,options){
  const platform=gesInit_(),cfg=gesSettings_(),calendar=gesWeek_();
  if(platform.db.collection('controlesRuntime').doc('recuperacion').get().data()?.blocked)return {status:'MAINTENANCE'};
  const manualPilot=options?.manualPilot===true&&cfg.p.getProperty('GES_WEEKLY_SCOPE')==='PILOTO';
  if(!calendar.due&&!manualPilot)return {status:'NOT_DUE'};
  if(!forceSimulation&&!manualPilot&&cfg.p.getProperty('GES_AUTOMATION_ENABLED')!=='true')return {status:'DISABLED'};
  const mode=forceSimulation?'SIMULACION':cfg.p.getProperty('GES_MAIL_MODE')||'SIMULACION';
  if(!['SIMULACION','REAL'].includes(mode)||mode==='REAL'&&(platform.environment.demo||cfg.p.getProperty('GES_EMAIL_AUTHORIZED')!=='true'))throw new Error('EMAIL_NOT_AUTHORIZED');
  const scope=gesWeeklyScope_(cfg.p,mode),pilot=scope==='PILOTO';
  const db=platform.db,job=db.collection('ejecucionesSemanales').doc(calendar.week+'-'+mode+(pilot?'-PILOTO':''));
  const execution=db.runTransaction(tx=>{const saved=tx.get(job).data();if(saved)return saved;const record={id:job.id,semana:calendar.week,fechaInforme:calendar.date,modo:mode,alcance:scope,createdAt:new Date().toISOString()};tx.create(job,record);return record;});
  const invocation=job.collection('ejecuciones').doc(Utilities.getUuid());
  invocation.set({estado:'EN_PROCESO',iniciadoAt:new Date().toISOString(),origen:options?.origin||'MANUAL',alcance:scope});
  const result={simulados:0,aceptadosProveedor:0,fallidos:0,omitidos:0,aplazados:0};
  try{
  const pilotRef=db.collection('controlesRuntime').doc('informeSemanalPiloto');
  const users=pilot?[{id:'piloto-semanal-monges',ref:pilotRef}]:db.collection('usuarios').get().docs;
  for(const initial of users){
    if(Date.now()-gesStartedAt_>230000){result.aplazados++;break;}
    const ref=db.collection('informes').doc(platform.digest([pilot?'semanal-piloto':'semanal',calendar.week,mode,initial.id])),reservation=Utilities.getUuid();
    let enabled=pilot;if(!pilot)try{enabled=!platform.auth.getUser(initial.id).disabled;}catch{}
    const claim=db.runTransaction(tx=>{
      const [userSnap,recordSnap]=tx.getAll(initial.ref,ref),user=pilot?gesPilotRecipient_(userSnap.data()):userSnap.data(),saved=recordSnap.data();
      if(!user)return null;
      // An autonomy probe is allowed to observe the accepted reservation only.
      // A missing/deleted/changed record must never turn that probe into a send.
      if(options?.dedupProbe&&saved?.estado!=='ACEPTADO_PROVEEDOR')throw new Error('PROBE_ACCEPTANCE_CHANGED');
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
      const attempt=(saved?.intentos||0)+1,record={id:ref.id,usuarioId:user.id,semana:calendar.week,fechaInforme:execution.fechaInforme,modo:mode,alcance:scope,estado:'EN_PROCESO',destinatario:user.email,huellaConfiguracion:fingerprint,tokenReserva:reservation,intentos:attempt,iniciadoAt:new Date().toISOString(),cantidadGarantias:0,reintentable:false};
      tx.set(ref,record);tx.create(ref.collection('intentos').doc(String(attempt)),{numero:attempt,estado:'EN_PROCESO',iniciadoAt:record.iniciadoAt});
      if(pilot)tx.set(initial.ref,{envioEnCurso:ref.id});else tx.update(userSnap.ref,{envioEnCurso:ref.id});
      return {user,attempt,fingerprint};
    });
    if(!claim){result.aplazados++;continue;}
    let outcome,sending=false;
    try{
      const rows=pilot?gesPilotReportRows_(db,execution.fechaInforme):GesServices.reportRows(claim.user,execution.fechaInforme),snapshot=initial.ref.get().data(),current=pilot?gesPilotRecipient_(snapshot):snapshot;
      const fingerprint=GesServices.configurationFingerprint({...current,tipos:current.tiposGarantia.map(t=>t.claveNormalizada)});
      if((!pilot&&platform.auth.getUser(current.id).disabled)||!current.activo||current.authChangePending||fingerprint!==claim.fingerprint)outcome={estado:'OMITIDO',codigoResultado:'CONFIGURACION_CAMBIADA',cantidadGarantias:0,reintentable:false};
      else if(!rows.length)outcome={estado:'OMITIDO',codigoResultado:'SIN_GARANTIAS',cantidadGarantias:0,reintentable:false};
      else{
        const identifiers=!pilot&&cfg.p.getProperty('GES_INCLUDE_IDENTIFIERS')==='true'&&cfg.p.getProperty('GES_EMAIL_AUTHORIZED')==='true';
        const visibleRows=identifiers?rows:rows.map(row=>({...row,nombreGarantia:'Garantía GES',rut:'No incluido',nombrePaciente:'No incluido',responsable:'No incluido'}));
        const privacy=identifiers?'Incluye el RUT y el nombre del paciente; no incluye su diagnóstico.':'Identificadores y antecedentes clínicos omitidos. Consulta el detalle autorizado en el Monitor GES.';
        const html=GesServices.formatGuaranteeReportHtml(visibleRows,execution.fechaInforme).replaceAll('Informe diario','Informe semanal').replace('Incluye el RUT y el nombre del paciente; no incluye su diagnóstico.',privacy);
        const text=GesServices.formatGuaranteeReport(visibleRows,execution.fechaInforme).replaceAll('Informe diario','Informe semanal').replace('Incluye el RUT y el nombre del paciente; no incluye su diagnóstico.',privacy);
        if(html.length>180000)throw Object.assign(new Error('REPORT_SIZE_LIMIT'),{code:'REPORT_SIZE_LIMIT'});
        if(mode==='SIMULACION')outcome={estado:'SIMULADO',cantidadGarantias:rows.length,codigoResultado:'NO_ENVIADO',reintentable:false,htmlSimulado:html};
        else{
          // Re-read the kill switch and the exact scope immediately before MailApp.
          if((!manualPilot&&cfg.p.getProperty('GES_AUTOMATION_ENABLED')!=='true')||cfg.p.getProperty('GES_MAIL_MODE')!=='REAL'||cfg.p.getProperty('GES_EMAIL_AUTHORIZED')!=='true'||gesWeeklyScope_(cfg.p,'REAL')!==scope)throw Object.assign(new Error('EMAIL_SETTINGS_CHANGED'),{code:'EMAIL_SETTINGS_CHANGED'});
          if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(current.email)||current.email.endsWith('.invalid'))throw new Error('INVALID_RECIPIENT');
          if(MailApp.getRemainingDailyQuota()<1)throw Object.assign(new Error('EMAIL_QUOTA'),{code:'EMAIL_QUOTA'});
          gesAssertAvailable_();
          gesBudget_();sending=true;
          MailApp.sendEmail({to:current.email,subject:(pilot?'[PILOTO FICTICIO] ':'')+'Informe semanal de garantías GES — '+execution.fechaInforme,body:text,htmlBody:html,name:'Monitor GES'});
          outcome={estado:'ACEPTADO_PROVEEDOR',cantidadGarantias:rows.length,codigoResultado:'MAILAPP_SOLICITUD_ACEPTADA',reintentable:false,aceptadoProveedorAt:new Date().toISOString()};
        }
      }
    }catch(e){outcome={estado:sending?'INCIERTO':'FALLIDO',cantidadGarantias:0,codigoResultado:/^[A-Z_]+$/.test(e.code||'')?e.code:'RESULTADO_NO_CONFIRMADO',reintentable:!sending};}
    db.runTransaction(tx=>{const [saved,user]=tx.getAll(ref,initial.ref);if(saved.data()?.tokenReserva!==reservation||saved.data()?.estado!=='EN_PROCESO')return;const terminal={...outcome,finalizadoAt:new Date().toISOString()};tx.update(ref,terminal);tx.update(ref.collection('intentos').doc(String(claim.attempt)),{...terminal,htmlSimulado:null});if(user.data()?.envioEnCurso===ref.id)tx.update(initial.ref,{envioEnCurso:null});});
    if(outcome.estado==='SIMULADO')result.simulados++;else if(outcome.estado==='ACEPTADO_PROVEEDOR')result.aceptadosProveedor++;else if(outcome.estado==='OMITIDO')result.omitidos++;else result.fallidos++;
  }
  db.runTransaction(tx=>{tx.get(job);tx.update(job,{ultimoIntentoAt:new Date().toISOString(),ultimoResultado:result});});
  invocation.update({estado:'FINALIZADA',finalizadoAt:new Date().toISOString(),resultado:result});
  return result;
  }catch(e){
    // Never log exception messages, report bodies, patient data or credentials.
    invocation.update({estado:'INTERRUMPIDA',finalizadoAt:new Date().toISOString(),codigoResultado:/^[A-Z_]+$/.test(e.code||'')?e.code:'EJECUCION_INTERRUMPIDA',resultado:result});
    throw e;
  }
}
function simularInformeSemanal_(){return gesWeekly_(true);}
function ejecutarInformeSemanal_(event){return gesWeekly_(false,{origin:event?.triggerUid?'ACTIVADOR_SEMANAL':'MANUAL'});}
function gesWeeklyOAuthReady_(p){
  if(p.getProperty('GES_OAUTH_PRODUCTION_CONFIRMED')!=='true'||String(ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL).getAuthorizationStatus())!=='NOT_REQUIRED')throw new Error('OAUTH_CONTINUITY_NOT_CONFIRMED');
}
function instalarActivadores_(){
  gesAssertEditorOwner_();
  const platform=gesInit_(),p=gesSettings_().p,mode=p.getProperty('GES_MAIL_MODE')||'SIMULACION';
  if(p.getProperty('GES_AUTOMATION_ENABLED')!=='true')throw new Error('AUTOMATION_NOT_AUTHORIZED');
  if(!['SIMULACION','REAL'].includes(mode)||mode==='REAL'&&(platform.environment.demo||p.getProperty('GES_EMAIL_AUTHORIZED')!=='true'))throw new Error('EMAIL_NOT_AUTHORIZED');
  const scope=gesWeeklyScope_(p,mode);
  gesWeeklyOAuthReady_(p);
  if(mode==='REAL'&&scope==='PILOTO'&&JSON.parse(p.getProperty('GES_WEEKLY_PROBE_JSON')||'null')?.estado!=='FINALIZADA')throw new Error('AUTONOMOUS_PILOT_VALIDATION_REQUIRED');
  const lock=LockService.getScriptLock();if(!lock.tryLock(10000))throw new Error('TRIGGER_INSTALL_BUSY');
  try{
    const existing=ScriptApp.getProjectTriggers(),related=existing.filter(t=>['ejecutarInformeSemanal_','recuperarInformes_','mantenimientoGes_'].includes(t.getHandlerFunction()));
    const saved=JSON.parse(p.getProperty('GES_WEEKLY_TRIGGER_JSON')||'null');
    if(related.length){
      if(related.length!==1||!saved||saved.id!==related[0].getUniqueId()||saved.owner!=='pruebassmpt@gmail.com'||saved.timeZone!=='America/Santiago'||saved.hour!==8||saved.day!=='MONDAY'||saved.everyWeeks!==1)throw new Error('EXISTING_TRIGGER_REQUIRES_REVIEW');
      return {...saved,created:false};
    }
    if(p.getProperty('GES_WEEKLY_INSTALL_AUTHORIZED')!=='true')throw new Error('TRIGGER_INSTALL_NOT_AUTHORIZED');
    // Consume the explicit permission even if Google fails after creation.
    p.deleteProperty('GES_WEEKLY_INSTALL_AUTHORIZED');
    const trigger=ScriptApp.newTrigger('ejecutarInformeSemanal_').timeBased().everyWeeks(1).onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).inTimezone('America/Santiago').create();
    const record={id:trigger.getUniqueId(),handler:'ejecutarInformeSemanal_',owner:'pruebassmpt@gmail.com',timeZone:'America/Santiago',day:'MONDAY',hour:8,everyWeeks:1,window:'08:00–09:00',createdAt:new Date().toISOString()};
    p.setProperty('GES_WEEKLY_TRIGGER_JSON',JSON.stringify(record));return {...record,created:true};
  }finally{lock.releaseLock();}
}
function gesWeeklyPilotSettings_(){
  gesAssertEditorOwner_();const cfg=gesSettings_();
  if(cfg.project!=='monges-4fb7c'&&!cfg.project.startsWith('demo-'))throw new Error('WRONG_WEEKLY_PROJECT');
  if(cfg.p.getProperty('GES_WEEKLY_SCOPE')!=='PILOTO')throw new Error('PILOT_SCOPE_REQUIRED');
  gesWeeklyScope_(cfg.p,cfg.p.getProperty('GES_MAIL_MODE')||'SIMULACION');return cfg.p;
}
function gesPrepareWeeklyPilot_(){
  gesAssertEditorOwner_();const cfg=gesSettings_(),p=cfg.p;
  if(cfg.project!=='monges-4fb7c'&&!cfg.project.startsWith('demo-'))throw new Error('WRONG_WEEKLY_PROJECT');
  if(p.getProperty('GES_AUTOMATION_ENABLED')!=='false'||p.getProperty('GES_EMAIL_AUTHORIZED')!=='false'||p.getProperty('GES_MAIL_MODE')!=='SIMULACION'||ScriptApp.getProjectTriggers().some(t=>['ejecutarInformeSemanal_','recuperarInformes_','probarAutonomiaSemanal_'].includes(t.getHandlerFunction())))throw new Error('WEEKLY_SETUP_REQUIRES_DISABLED_STATE');
  p.setProperty('GES_WEEKLY_SCOPE','PILOTO');p.setProperty('GES_WEEKLY_PILOT_RECIPIENT','pruebassmpt@gmail.com');p.setProperty('GES_INCLUDE_IDENTIFIERS','false');p.setProperty('GES_WEEKLY_OPERATIONAL_AUTHORIZED','false');
  return {scope:'PILOTO',recipient:'pruebassmpt@gmail.com',automation:false,emailsSent:0};
}
function gesSimulateWeeklyPilot_(){gesWeeklyPilotSettings_();return gesWeekly_(true,{manualPilot:true,origin:'PILOTO_MANUAL'});}
function gesSendWeeklyPilot_(){
  const p=gesWeeklyPilotSettings_();
  if(p.getProperty('GES_WEEKLY_MANUAL_AUTHORIZED')!=='true')throw new Error('MANUAL_PILOT_NOT_AUTHORIZED');
  p.deleteProperty('GES_WEEKLY_MANUAL_AUTHORIZED');
  if(p.getProperty('GES_MAIL_MODE')!=='REAL'||p.getProperty('GES_EMAIL_AUTHORIZED')!=='true')throw new Error('EMAIL_NOT_AUTHORIZED');
  return gesWeekly_(false,{manualPilot:true,origin:'PILOTO_MANUAL'});
}
function gesInstallWeeklyProbe_(options){
  const p=gesWeeklyPilotSettings_();gesWeeklyOAuthReady_(p);
  if(p.getProperty('GES_AUTOMATION_ENABLED')!=='true')throw new Error('AUTOMATION_NOT_AUTHORIZED');
  const lock=LockService.getScriptLock();if(!lock.tryLock(10000))throw new Error('TRIGGER_INSTALL_BUSY');
  try{
    const saved=JSON.parse(p.getProperty('GES_WEEKLY_PROBE_JSON')||'null'),existing=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='probarAutonomiaSemanal_');
    if(existing.length){if(existing.length!==1||saved?.id!==existing[0].getUniqueId())throw new Error('EXISTING_TRIGGER_REQUIRES_REVIEW');return {...saved,created:false};}
    if(saved?.estado==='FINALIZADA')return {...saved,created:false};
    if(p.getProperty('GES_WEEKLY_PROBE_AUTHORIZED')!=='true')throw new Error('PROBE_TRIGGER_NOT_AUTHORIZED');
    // The existing probe verifies a previous manual delivery. The explicitly
    // authorized send-first probe instead sends once from the temporary trigger.
    const platform=gesInit_(),week=gesWeek_().week,report=platform.db.collection('informes').doc(platform.digest(['semanal-piloto',week,'REAL','piloto-semanal-monges'])).get().data();
    const sendFirst=options?.sendFirst===true;
    if(p.getProperty('GES_MAIL_MODE')!=='REAL')throw new Error('EMAIL_NOT_AUTHORIZED');
    if(sendFirst){
      if(p.getProperty('GES_WEEKLY_AUTONOMOUS_TEST_AUTHORIZED')!=='true')throw new Error('AUTONOMOUS_TEST_NOT_AUTHORIZED');
      if(report)throw new Error('WEEKLY_TEST_ALREADY_ATTEMPTED');
      if(!gesPilotReportRows_(platform.db,gesWeek_().date).length)throw new Error('PILOT_HAS_NO_PENDING_GUARANTEES');
      p.deleteProperty('GES_WEEKLY_AUTONOMOUS_TEST_AUTHORIZED');
    }else if(report?.estado!=='ACEPTADO_PROVEEDOR')throw new Error('MANUAL_PILOT_SUCCESS_REQUIRED');
    p.deleteProperty('GES_WEEKLY_PROBE_AUTHORIZED');
    const trigger=ScriptApp.newTrigger('probarAutonomiaSemanal_').timeBased().after(120000).create();
    const record={id:trigger.getUniqueId(),handler:'probarAutonomiaSemanal_',semana:week,estado:'PREPARADA',...(sendFirst?{modo:'ENVIO_UNICO_AUTONOMO'}:{}),createdAt:new Date().toISOString()};p.setProperty('GES_WEEKLY_PROBE_JSON',JSON.stringify(record));return {...record,created:true};
  }finally{lock.releaseLock();}
}
function probarAutonomiaSemanal_(event){
  gesAssertExecutor_();const p=gesSettings_().p,saved=JSON.parse(p.getProperty('GES_WEEKLY_PROBE_JSON')||'null');
  if(!saved||saved.estado!=='PREPARADA'||event?.triggerUid!==saved.id)throw new Error('INVALID_WEEKLY_PROBE');
  let record;
  try{
    if(saved.semana!==gesWeek_().week||p.getProperty('GES_WEEKLY_SCOPE')!=='PILOTO')throw new Error('EXPIRED_WEEKLY_PROBE');
    let delivery;
    if(saved.modo==='ENVIO_UNICO_AUTONOMO'){
      delivery=gesWeekly_(false,{origin:'ACTIVADOR_TEMPORAL'});
      if(delivery.aceptadosProveedor!==1||delivery.fallidos!==0)throw new Error('AUTONOMOUS_SEND_NOT_VERIFIED');
    }
    const result=gesWeekly_(false,{origin:'ACTIVADOR_TEMPORAL',dedupProbe:true});
    if(result.aceptadosProveedor!==0||result.fallidos!==0)throw new Error('WEEKLY_PROBE_NOT_VERIFIED');
    record={...saved,estado:'FINALIZADA',finalizadoAt:new Date().toISOString(),...(delivery?{envio:delivery}:{}),resultado:result};
  }catch{record={...saved,estado:'FALLIDA',finalizadoAt:new Date().toISOString()};throw new Error('WEEKLY_PROBE_FAILED');}
  finally{
    p.setProperty('GES_WEEKLY_PROBE_JSON',JSON.stringify(record));
    for(const trigger of ScriptApp.getProjectTriggers())if(trigger.getUniqueId()===saved.id&&trigger.getHandlerFunction()==='probarAutonomiaSemanal_')ScriptApp.deleteTrigger(trigger);
  }
  return record;
}
function gesDisableWeekly_(){
  gesAssertEditorOwner_();const p=gesSettings_().p;
  // Stop delivery first, even if Google fails while removing a trigger.
  p.setProperty('GES_AUTOMATION_ENABLED','false');p.setProperty('GES_EMAIL_AUTHORIZED','false');
  for(const key of ['GES_WEEKLY_MANUAL_AUTHORIZED','GES_WEEKLY_INSTALL_AUTHORIZED','GES_WEEKLY_PROBE_AUTHORIZED','GES_WEEKLY_AUTONOMOUS_TEST_AUTHORIZED'])p.deleteProperty(key);
  const stored=['GES_WEEKLY_TRIGGER_JSON','GES_WEEKLY_PROBE_JSON'].map(key=>({key,record:JSON.parse(p.getProperty(key)||'null')}));
  let removed=0;for(const trigger of ScriptApp.getProjectTriggers())if(stored.some(s=>s.record?.id===trigger.getUniqueId()&&s.record?.handler===trigger.getHandlerFunction())){ScriptApp.deleteTrigger(trigger);removed++;}
  for(const {key,record}of stored)if(record)p.setProperty(key,JSON.stringify({...record,estado:'DESACTIVADA',disabledAt:new Date().toISOString()}));
  return {automation:false,emailAuthorized:false,triggersRemoved:removed};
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

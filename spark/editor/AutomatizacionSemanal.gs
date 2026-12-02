// PRIVATE EDITOR TOOL. Never include this file in a numbered web deployment.
// Every entry point checks the active AND effective dedicated Google identity.
function DEMO_ENVIAR_CORREO_MONGES(){
  gesAssertEditorOwner_();const cfg=gesSettings_(),p=cfg.p;
  gesWeeklyOAuthReady_(p);
  // A demonstration must not interrupt an autonomous probe or a live schedule.
  if(ScriptApp.getProjectTriggers().some(t=>['ejecutarInformeSemanal_','recuperarInformes_','probarAutonomiaSemanal_'].includes(t.getHandlerFunction())))throw new Error('EXISTING_TRIGGER_REQUIRES_REVIEW');
  gesPrepareWeeklyPilot_();
  const platform=gesInit_(),ref=platform.db.collection('informes').doc(platform.digest(['semanal-piloto',gesWeek_().week,'REAL','piloto-semanal-monges'])),previous=ref.get().data();
  if(previous){const result={estado:previous.estado,yaIntentado:true,nuevoEnvio:false,destinatario:'pruebassmpt@gmail.com'};console.log(JSON.stringify(result));return result;}
  if(!gesPilotReportRows_(platform.db,gesWeek_().date).length)throw new Error('PILOT_HAS_NO_PENDING_GUARANTEES');
  if(MailApp.getRemainingDailyQuota()<1)throw new Error('EMAIL_QUOTA');
  p.setProperties({GES_MAIL_MODE:'REAL',GES_EMAIL_AUTHORIZED:'true',GES_WEEKLY_MANUAL_AUTHORIZED:'true'});
  try{
    const result=gesSendWeeklyPilot_(),saved=ref.get().data();
    const evidence={envioManual:true,estado:saved?.estado||'SIN_ENVIO',destinatario:'pruebassmpt@gmail.com',cantidadGarantias:saved?.cantidadGarantias||0,resultado:result,recepcionEnBuzonConfirmada:false,activadoresCreados:0};
    console.log(JSON.stringify(evidence));return evidence;
  }finally{p.setProperties({GES_MAIL_MODE:'SIMULACION',GES_EMAIL_AUTHORIZED:'false'});p.deleteProperty('GES_WEEKLY_MANUAL_AUTHORIZED');}
}
function verificarInformesSemanalesMonGes(){
  gesAssertEditorOwner_();const cfg=gesSettings_(),p=cfg.p;
  const flag=key=>{const value=p.getProperty(key);return value===null?'FALTA':['true','false'].includes(value)?value:'VALOR_INVALIDO';};
  let firestore={acceso:'NO_VERIFICADO',ficticiasVerificadas:false};
  try{const platform=gesInit_(),rows=gesPilotReportRows_(platform.db,gesWeek_().date),saved=platform.db.collection('informes').doc(platform.digest(['semanal-piloto',gesWeek_().week,'REAL','piloto-semanal-monges'])).get().data();firestore={acceso:'OK',ficticiasVerificadas:true,cantidadGarantiasFicticiasPendientes:rows.length,reservaPiloto:saved?{estado:saved.estado,intentos:saved.intentos,cantidadGarantias:saved.cantidadGarantias,destinatarioCorrecto:saved.destinatario==='pruebassmpt@gmail.com'}:null};}catch{firestore={acceso:'NO_VERIFICADO',ficticiasVerificadas:false};}
  const result={soloLectura:true,ejecutor:Session.getEffectiveUser().getEmail(),proyectoCorrecto:cfg.project==='monges-4fb7c',
    modo:p.getProperty('GES_MAIL_MODE')||'FALTA',alcance:p.getProperty('GES_WEEKLY_SCOPE')||'SIN_CONFIGURAR',
    propiedades:Object.fromEntries(['GES_AUTOMATION_ENABLED','GES_EMAIL_AUTHORIZED','GES_INCLUDE_IDENTIFIERS','GES_OAUTH_PRODUCTION_CONFIRMED','GES_WEEKLY_OPERATIONAL_AUTHORIZED','GES_WEEKLY_MANUAL_AUTHORIZED','GES_WEEKLY_INSTALL_AUTHORIZED','GES_WEEKLY_PROBE_AUTHORIZED'].map(key=>[key,flag(key)])),
    destinatarioPilotoCorrecto:p.getProperty('GES_WEEKLY_PILOT_RECIPIENT')==='pruebassmpt@gmail.com',
    cuotaDestinatariosDisponible:MailApp.getRemainingDailyQuota(),autorizacion:String(ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL).getAuthorizationStatus()),
    activadores:ScriptApp.getProjectTriggers().map(t=>({id:t.getUniqueId(),funcion:t.getHandlerFunction(),tipo:String(t.getEventType())})),
    firestore,
    pruebaAutonoma:JSON.parse(p.getProperty('GES_WEEKLY_PROBE_JSON')||'null'),
    programacion:JSON.parse(p.getProperty('GES_WEEKLY_TRIGGER_JSON')||'null'),
    oauthAudience:'VERIFICAR_MANUALMENTE_EN_GOOGLE_AUTH_PLATFORM',enviosRealizados:0};
  console.log(JSON.stringify(result));return result;
}
function prepararPilotoSemanalMonGes(){const result=gesPrepareWeeklyPilot_();console.log(JSON.stringify(result));return result;}
function simularInformeSemanalPilotoMonGes(){const result=gesSimulateWeeklyPilot_();console.log(JSON.stringify(result));return result;}
function enviarInformeSemanalPilotoMonGes(){const result=gesSendWeeklyPilot_();console.log(JSON.stringify(result));return result;}
function instalarPruebaAutonomaMonGes(){const result=gesInstallWeeklyProbe_();console.log(JSON.stringify(result));return result;}
function instalarLunesMonGes(){const result=instalarActivadores_();console.log(JSON.stringify(result));return result;}
function desactivarInformesSemanalesMonGes(){const result=gesDisableWeekly_();console.log(JSON.stringify(result));return result;}

// Execute only AFTER checking the linked Cloud project and its Audience page.
// This records the owner's confirmation; it cannot inspect Google's Console UI.
function confirmarOAuthProduccionMonGes(){
  gesAssertEditorOwner_();const cfg=gesSettings_();
  if(cfg.project!=='monges-4fb7c'&&!cfg.project.startsWith('demo-'))throw new Error('WRONG_WEEKLY_PROJECT');
  if(String(ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL).getAuthorizationStatus())!=='NOT_REQUIRED')throw new Error('OWNER_CONSENT_REQUIRED');
  cfg.p.setProperty('GES_OAUTH_PRODUCTION_CONFIRMED','true');
  cfg.p.setProperty('GES_OAUTH_CONFIRMATION_SOURCE','OWNER_CHECKED_GOOGLE_AUTH_PLATFORM');
  console.log(JSON.stringify({confirmacionDelPropietario:true,verificacionAutomaticaDeAudience:false,ejecutor:Session.getEffectiveUser().getEmail(),enviosRealizados:0}));
}
function programarUnicaPruebaFicticiaMonGes(){
  gesAssertEditorOwner_();const cfg=gesSettings_(),p=cfg.p;
  gesWeeklyOAuthReady_(p);
  const saved=JSON.parse(p.getProperty('GES_WEEKLY_PROBE_JSON')||'null');
  if(saved?.estado==='FINALIZADA')return verificarInformesSemanalesMonGes();
  if(saved?.estado==='PREPARADA'){
    const result=gesInstallWeeklyProbe_({sendFirst:true});console.log(JSON.stringify(result));return result;
  }
  if(saved)throw new Error('EXISTING_PROBE_REQUIRES_REVIEW');
  if(ScriptApp.getProjectTriggers().some(t=>['ejecutarInformeSemanal_','recuperarInformes_','mantenimientoGes_','probarAutonomiaSemanal_'].includes(t.getHandlerFunction())))throw new Error('EXISTING_TRIGGER_REQUIRES_REVIEW');
  gesPrepareWeeklyPilot_();
  if(MailApp.getRemainingDailyQuota()<1)throw new Error('EMAIL_QUOTA');
  const platform=gesInit_(),report=platform.db.collection('informes').doc(platform.digest(['semanal-piloto',gesWeek_().week,'REAL','piloto-semanal-monges'])).get().data();
  if(report&&report.estado!=='ACEPTADO_PROVEEDOR')throw new Error('WEEKLY_TEST_ALREADY_ATTEMPTED');
  if(!gesPilotReportRows_(platform.db,gesWeek_().date).length)throw new Error('PILOT_HAS_NO_PENDING_GUARANTEES');
  p.setProperties({GES_MAIL_MODE:'REAL',GES_AUTOMATION_ENABLED:'true',GES_EMAIL_AUTHORIZED:'true',GES_WEEKLY_PROBE_AUTHORIZED:'true',GES_WEEKLY_AUTONOMOUS_TEST_AUTHORIZED:'true'});
  try{const result=gesInstallWeeklyProbe_({sendFirst:!report});console.log(JSON.stringify({...result,destinatario:'pruebassmpt@gmail.com',soloGarantiasFicticias:true}));return result;}
  catch(e){p.setProperties({GES_MAIL_MODE:'SIMULACION',GES_AUTOMATION_ENABLED:'false',GES_EMAIL_AUTHORIZED:'false'});p.deleteProperty('GES_WEEKLY_PROBE_AUTHORIZED');p.deleteProperty('GES_WEEKLY_AUTONOMOUS_TEST_AUTHORIZED');throw e;}
}
// The owner executes this only after actually receiving the one fictitious email.
function confirmarRecepcionEInstalarLunesMonGes(){
  const p=gesWeeklyPilotSettings_(),probe=JSON.parse(p.getProperty('GES_WEEKLY_PROBE_JSON')||'null');
  const platform=gesInit_(),report=platform.db.collection('informes').doc(platform.digest(['semanal-piloto',gesWeek_().week,'REAL','piloto-semanal-monges'])).get().data();
  const accepted=report?.estado==='ACEPTADO_PROVEEDOR'&&report.alcance==='PILOTO'&&report.destinatario==='pruebassmpt@gmail.com';
  const verifiedDelivery=probe?.modo==='ENVIO_UNICO_AUTONOMO'?probe.envio?.aceptadosProveedor===1:!probe?.modo&&probe?.semana===gesWeek_().week;
  if(probe?.estado!=='FINALIZADA'||!accepted||!verifiedDelivery||probe.resultado?.aceptadosProveedor!==0||probe.resultado?.fallidos!==0)throw new Error('AUTONOMOUS_PILOT_VALIDATION_REQUIRED');
  p.setProperty('GES_WEEKLY_TEST_RECEIPT_CONFIRMED','true');
  p.setProperty('GES_WEEKLY_INSTALL_AUTHORIZED','true');
  try{
    const result=instalarActivadores_(),repeated=instalarActivadores_();
    if(repeated.created!==false||repeated.id!==result.id)throw new Error('WEEKLY_INSTALL_IDEMPOTENCY_FAILED');
    const verification=verificarInformesSemanalesMonGes(),weekly=verification.activadores.filter(t=>t.funcion==='ejecutarInformeSemanal_');
    if(weekly.length!==1||weekly[0].id!==result.id||verification.activadores.some(t=>t.funcion==='probarAutonomiaSemanal_'))throw new Error('WEEKLY_TRIGGER_VERIFICATION_FAILED');
    console.log(JSON.stringify({...result,alcance:'PILOTO',destinatario:'pruebassmpt@gmail.com',habilitacionInstitucional:false,idempotenciaVerificada:true,verificacion:verification}));return result;
  }finally{p.deleteProperty('GES_WEEKLY_INSTALL_AUTHORIZED');}
}

// TEMPORARY EDITOR LAUNCHER. Never copied to generated/ or a public version.
// The publication synchronizer removes this file and checks the RPC allowlist.
function aplicarConfiguracionInicialMonGes(){
  gesAssertEditorOwner_();
  const raw=PropertiesService.getScriptProperties().getProperty('GES_CONFIG_JSON');
  const config=JSON.parse(raw||'{}');
  if(typeof config.GES_BOOTSTRAP_JSON!=='string'||!config.GES_BOOTSTRAP_JSON)throw new Error('INITIAL_CONFIG_REQUIRES_FICTITIOUS_BOOTSTRAP_JSON');
  configurarMonGes_();
  console.log('Configuracion validada y aplicada. No se crearon usuarios ni se activaron correos.');
  return verificarAltaInicialMonGes();
}
function ejecutarAltaInicialMonGes(){
  const executor=gesAssertEditorOwner_();
  const properties=PropertiesService.getScriptProperties();
  const expected={GES_PROJECT_ID:'monges-4fb7c',GES_MAIL_MODE:'SIMULACION',GES_AUTOMATION_ENABLED:'false',GES_EMAIL_AUTHORIZED:'false'};
  const invalid=Object.keys(expected).filter(key=>properties.getProperty(key)!==expected[key]);
  if(invalid.length)throw new Error('INITIAL_ADMIN_SAFE_SETTINGS_REQUIRED: '+invalid.join(', ')+'. Ejecuta verificarAltaInicialMonGes; no se intento crear ninguna cuenta.');
  console.log('Identidad Google verificada: '+executor+'. Alta inicial ficticia; sin correos ni activadores.');
  const result=crearPrimerAdministrador_();
  console.log('Alta inicial completada. No vuelva a ejecutar este lanzador.');
  return {estado:'COMPLETADO',id:result.id,ejecutor:executor};
}
// Read-only editor diagnostics. Never logs property values or credentials.
function verificarAltaInicialMonGes(){
  const executor=gesAssertEditorOwner_(),p=PropertiesService.getScriptProperties();
  const expected={GES_PROJECT_ID:'monges-4fb7c',GES_MAIL_MODE:'SIMULACION',GES_AUTOMATION_ENABLED:'false',GES_EMAIL_AUTHORIZED:'false'};
  const checks={};
  for(const key of Object.keys(expected)){const value=p.getProperty(key);checks[key]=value===null||value===undefined?'FALTA':value===expected[key]?'OK':'VALOR_INCORRECTO';}
  for(const key of ['GES_WEB_API_KEY','GES_SESSION_KEY']){const value=p.getProperty(key),pattern=key==='GES_WEB_API_KEY'?/^AIza[-_A-Za-z0-9]{20,}$/:/^[-_A-Za-z0-9]{43,128}$/;checks[key]=!value?'FALTA':pattern.test(value)?'FORMATO_OK':'FORMATO_INVALIDO';}
  const raw=p.getProperty('GES_BOOTSTRAP_JSON');
  checks.GES_BOOTSTRAP_JSON=!raw?'FALTA':'JSON_INVALIDO';
  if(raw){try{const admin=JSON.parse(raw);checks.GES_BOOTSTRAP_JSON=admin.email==='admin.ensayo@example.invalid'&&admin.confirmation==='CREAR_ADMIN_EN_monges-4fb7c'&&typeof admin.password==='string'&&admin.password.length>=8?'FICTICIO_PREPARADO':'CONTENIDO_INCOMPLETO_O_INCORRECTO';}catch{}}
  checks.GES_CONFIG_JSON=p.getProperty('GES_CONFIG_JSON')?'CONTENEDOR_PRESENTE_NO_SUSTITUYE_PROPIEDADES_INDIVIDUALES':'AUSENTE';
  const state=p.getProperty('GES_EDITOR_BOOTSTRAP_STATE');checks.GES_EDITOR_BOOTSTRAP_STATE=!state?'SIN_INTENTO_REGISTRADO':state==='COMPLETADO'?'COMPLETADO_NO_REPETIR':'BLOQUEADO_REQUIERE_REVISION';
  console.log(JSON.stringify({ejecutor:executor,soloLectura:true,propiedades:checks}));
  return checks;
}

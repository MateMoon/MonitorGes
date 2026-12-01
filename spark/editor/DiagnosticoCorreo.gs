// OWNER EDITOR ONLY. Never include this file in a published version.
// Read-only diagnostic: no email, trigger creation or property changes.
function verificarCorreoMonGes(){
  gesAssertEditorOwner_();
  const p=PropertiesService.getScriptProperties();
  const flag=key=>{const v=p.getProperty(key);return v===null?'FALTA':['true','false'].includes(v)?v:'VALOR_INVALIDO';};
  const mode=p.getProperty('GES_MAIL_MODE');
  const scope=p.getProperty('GES_WEEKLY_SCOPE');
  const result={soloLectura:true,ejecutor:Session.getEffectiveUser().getEmail(),proyectoCorrecto:p.getProperty('GES_PROJECT_ID')==='monges-4fb7c',propiedades:{GES_MAIL_MODE:['SIMULACION','REAL'].includes(mode)?mode:mode===null?'FALTA':'VALOR_INVALIDO',GES_AUTOMATION_ENABLED:flag('GES_AUTOMATION_ENABLED'),GES_EMAIL_AUTHORIZED:flag('GES_EMAIL_AUTHORIZED'),GES_INCLUDE_IDENTIFIERS:flag('GES_INCLUDE_IDENTIFIERS'),GES_TEST_MAIL_AUTHORIZED:flag('GES_TEST_MAIL_AUTHORIZED'),GES_WEEKLY_SCOPE:['PILOTO','OPERATIVO'].includes(scope)?scope:scope===null?'FALTA':'VALOR_INVALIDO',GES_OAUTH_PRODUCTION_CONFIRMED:flag('GES_OAUTH_PRODUCTION_CONFIRMED'),GES_WEEKLY_OPERATIONAL_AUTHORIZED:flag('GES_WEEKLY_OPERATIONAL_AUTHORIZED')},cuotaDestinatariosDisponible:MailApp.getRemainingDailyQuota(),autorizacion: String(ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL).getAuthorizationStatus()),activadores:ScriptApp.getProjectTriggers().map(t=>({id:t.getUniqueId(),funcion:t.getHandlerFunction(),tipo:String(t.getEventType())})),oauthTesting:'COMPROBAR_EN_GOOGLE_AUTH_PLATFORM_AUDIENCE',enviosRealizados:0};
  console.log(JSON.stringify(result));return result;
}

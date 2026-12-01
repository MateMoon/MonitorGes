// PRIVATE EDITOR TOOL. Never include this file in a numbered web deployment.
// Every entry point checks the active AND effective dedicated Google identity.
function verificarInformesSemanalesMonGes(){
  gesAssertEditorOwner_();const cfg=gesSettings_(),p=cfg.p;
  const flag=key=>{const value=p.getProperty(key);return value===null?'FALTA':['true','false'].includes(value)?value:'VALOR_INVALIDO';};
  const result={soloLectura:true,ejecutor:Session.getEffectiveUser().getEmail(),proyectoCorrecto:cfg.project==='monges-4fb7c',
    modo:p.getProperty('GES_MAIL_MODE')||'FALTA',alcance:p.getProperty('GES_WEEKLY_SCOPE')||'SIN_CONFIGURAR',
    propiedades:Object.fromEntries(['GES_AUTOMATION_ENABLED','GES_EMAIL_AUTHORIZED','GES_INCLUDE_IDENTIFIERS','GES_OAUTH_PRODUCTION_CONFIRMED','GES_WEEKLY_OPERATIONAL_AUTHORIZED','GES_WEEKLY_MANUAL_AUTHORIZED','GES_WEEKLY_INSTALL_AUTHORIZED','GES_WEEKLY_PROBE_AUTHORIZED'].map(key=>[key,flag(key)])),
    destinatarioPilotoCorrecto:p.getProperty('GES_WEEKLY_PILOT_RECIPIENT')==='pruebassmpt@gmail.com',
    cuotaDestinatariosDisponible:MailApp.getRemainingDailyQuota(),autorizacion:String(ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL).getAuthorizationStatus()),
    activadores:ScriptApp.getProjectTriggers().map(t=>({id:t.getUniqueId(),funcion:t.getHandlerFunction(),tipo:String(t.getEventType())})),
    oauthAudience:'VERIFICAR_MANUALMENTE_EN_GOOGLE_AUTH_PLATFORM',enviosRealizados:0};
  console.log(JSON.stringify(result));return result;
}
function prepararPilotoSemanalMonGes(){const result=gesPrepareWeeklyPilot_();console.log(JSON.stringify(result));return result;}
function simularInformeSemanalPilotoMonGes(){const result=gesSimulateWeeklyPilot_();console.log(JSON.stringify(result));return result;}
function enviarInformeSemanalPilotoMonGes(){const result=gesSendWeeklyPilot_();console.log(JSON.stringify(result));return result;}
function instalarPruebaAutonomaMonGes(){const result=gesInstallWeeklyProbe_();console.log(JSON.stringify(result));return result;}
function instalarLunesMonGes(){const result=instalarActivadores_();console.log(JSON.stringify(result));return result;}
function desactivarInformesSemanalesMonGes(){const result=gesDisableWeekly_();console.log(JSON.stringify(result));return result;}

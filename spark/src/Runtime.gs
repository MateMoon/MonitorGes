var GES_PLATFORM;
var gesStartedAt_;
function gesBudget_(){if(Date.now()-gesStartedAt_>270000)throw Object.assign(new Error('Reintenta la operación con el mismo identificador.'),{code:'EXECUTION_BUDGET',statusCode:503});}
function gesSha_(text){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,text,Utilities.Charset.UTF_8).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');}
function gesSettings_(){const p=PropertiesService.getScriptProperties(),project=p.getProperty('GES_PROJECT_ID'),key=p.getProperty('GES_WEB_API_KEY'),sessionKey=p.getProperty('GES_SESSION_KEY');if(!project||!key||!/^([a-z][a-z0-9-]{4,62})$/.test(project)||!/^[-_A-Za-z0-9]{43,128}$/.test(sessionKey||''))throw new Error('CONFIG_REQUIRED');return {p,project,key,sessionKey};}
function gesInit_(){
  gesStartedAt_=Date.now();if(GES_PLATFORM)return GES_PLATFORM;
  const cfg=gesSettings_(),auth=gesAuth_(cfg.project,cfg.key);
  const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
  const randomToken=()=>Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(Utilities.getUuid()+Utilities.getUuid()+Date.now(),cfg.sessionKey,Utilities.Charset.UTF_8)).replace(/=+$/,'');
  GES_PLATFORM={db:gesFirestore_(cfg.project),auth,environment:{projectId:cfg.project,demo:cfg.project.startsWith('demo-')},today:()=>Utilities.formatDate(new Date(),'America/Santiago','yyyy-MM-dd'),uuid:()=>Utilities.getUuid(),randomToken,sha:gesSha_,digest:x=>gesSha_(JSON.stringify(canonical(x))),signIn:(email,password)=>auth.signIn(email,password)};
  gesLoad_();return GES_PLATFORM;
}
// Only this authenticated dispatcher and doGet are public RPC functions.
// All owner-only tools end in '_' and cannot be called by google.script.run.
function gesRequest(json){
  try{gesInit_();if(typeof json!=='string'||json.length>2500000)throw new Error('INVALID_REQUEST');
    const request=JSON.parse(json);const result=GesServices.dispatch(request);
    if(JSON.stringify(result).length>3000000)throw new Error('RESPONSE_LIMIT');return result;
  }catch{return {status:503,body:{error:{code:'SERVICE_UNAVAILABLE',message:'Servicio no disponible o solicitud demasiado grande.',details:[]}}};}
}
function doGet(){return HtmlService.createHtmlOutputFromFile('Index').setTitle('Monitor de Garantías GES').addMetaTag('viewport','width=device-width, initial-scale=1');}
function crearPrimerAdministrador_(){
  gesInit_();const cfg=gesSettings_(),raw=cfg.p.getProperty('GES_BOOTSTRAP_JSON');
  cfg.p.deleteProperty('GES_BOOTSTRAP_JSON');
  const input=JSON.parse(raw||'{}');if(input.confirmation!=='CREAR_ADMIN_EN_'+cfg.project)throw new Error('BOOTSTRAP_CONFIRMATION_REQUIRED');
  delete input.confirmation;return GesServices.bootstrap(input);
}

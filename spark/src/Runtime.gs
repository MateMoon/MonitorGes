var GES_PLATFORM;
var gesStartedAt_;
var gesPerformance_;
var gesPerformancePilotUntil_=0;
function gesAssertExecutor_(){
  const expected='pruebassmpt@gmail.com',effective=Session.getEffectiveUser().getEmail().trim().toLowerCase();
  if(effective!==expected)throw new Error('UNEXPECTED_GOOGLE_EXECUTOR');
  return effective;
}
function gesAssertEditorOwner_(){
  const effective=gesAssertExecutor_(),active=Session.getActiveUser().getEmail().trim().toLowerCase();
  if(active!==effective)throw new Error('DEDICATED_EDITOR_ACCOUNT_REQUIRED');
  return effective;
}
function gesBudget_(){if(Date.now()-gesStartedAt_>270000)throw Object.assign(new Error('Reintenta la operación con el mismo identificador.'),{code:'EXECUTION_BUDGET',statusCode:503});}
function gesSha_(text){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,text,Utilities.Charset.UTF_8).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');}
function gesAssertAvailable_(transaction){
  const ref=GES_PLATFORM.db.collection('controlesRuntime').doc('recuperacion'),gate=(transaction?transaction.get(ref):ref.get()).data();
  if(gate?.blocked)throw Object.assign(new Error('Aplicación en mantenimiento por recuperación. Contacta al administrador.'),{code:'RECOVERY_MAINTENANCE',statusCode:503});
}
function* gesImportGroups_(ref,groups){
  // Patient groups are indivisible: all related rows are classified together.
  // Only yield BETWEEN committed transactions; never split a patient's rows.
  const done=new Set(ref.collection('grupos').get().docs.map(d=>d.id));
  let processed=0;
  const limit=GES_PLATFORM.importGroupLimit||12;
  for(const [key,rows]of groups){
    if(done.has(key))continue;
    if(processed>=limit||Date.now()-gesStartedAt_>120000){
      const confirmed=ref.collection('grupos').get().size,saved=ref.get().data();
      throw Object.assign(new Error('Continúa con el mismo archivo y solicitud.'),{code:'IMPORT_CONTINUE',progress:{id:ref.id,gruposConfirmados:confirmed,gruposTotales:groups.size,filasLeidas:saved.filasLeidas,registrosNuevos:saved.registrosNuevos,registrosActualizados:saved.registrosActualizados,registrosSinCambios:saved.registrosSinCambios,registrosPendientesRevision:saved.registrosPendientesRevision,completada:false}});
    }
    yield [key,rows];processed++;
  }
}
function gesSettings_(){const p=PropertiesService.getScriptProperties(),project=p.getProperty('GES_PROJECT_ID'),key=p.getProperty('GES_WEB_API_KEY'),sessionKey=p.getProperty('GES_SESSION_KEY');if(!project||!key||!/^([a-z][a-z0-9-]{4,62})$/.test(project)||!/^[-_A-Za-z0-9]{43,128}$/.test(sessionKey||''))throw new Error('CONFIG_REQUIRED');return {p,project,key,sessionKey};}
function gesInit_(){
  gesAssertExecutor_();
  gesStartedAt_=Date.now();if(GES_PLATFORM)return GES_PLATFORM;
  const cfg=gesSettings_(),auth=gesAuth_(cfg.project,cfg.key);
  const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
  const randomToken=()=>Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(Utilities.getUuid()+Utilities.getUuid()+Date.now(),cfg.sessionKey,Utilities.Charset.UTF_8)).replace(/=+$/,'');
  GES_PLATFORM={db:gesFirestore_(cfg.project),auth,environment:{projectId:cfg.project,demo:cfg.project.startsWith('demo-')},assertAvailable:gesAssertAvailable_,importGroups:gesImportGroups_,today:()=>Utilities.formatDate(new Date(),'America/Santiago','yyyy-MM-dd'),uuid:()=>Utilities.getUuid(),randomToken,sha:gesSha_,digest:x=>gesSha_(JSON.stringify(canonical(x))),signIn:(email,password)=>auth.signIn(email,password)};
  gesLoad_();return GES_PLATFORM;
}
// Only this authenticated dispatcher and doGet are public RPC functions.
// All owner-only tools end in '_' and cannot be called by google.script.run.
function gesRequest(json){
  const started=Date.now();gesPerformance_={calls:[],authorizationMs:0,handlerMs:0};
  try{gesInit_();if(typeof json!=='string'||json.length>2500000)throw new Error('INVALID_REQUEST');
    GES_PLATFORM.performance=gesPerformance_;
    const request=JSON.parse(json);const result=GesServices.dispatch(request);
    if(result.status<400&&(gesPerformance_.authorizedAdmin||result.body?.data?.user?.rol==='ADMIN')&&Date.now()<gesPerformancePilotUntil_){const {authorizedAdmin:omitted,...safe}=gesPerformance_;result.performance={...safe,serverMs:Date.now()-started};}
    if(JSON.stringify(result).length>3000000)throw new Error('RESPONSE_LIMIT');return result;
  }catch{return {status:503,body:{error:{code:'SERVICE_UNAVAILABLE',message:'Servicio no disponible o solicitud demasiado grande.',details:[]}}};}
}
function doGet(){return HtmlService.createHtmlOutputFromFile('Index').setTitle('Monitor de Garantías GES').addMetaTag('viewport','width=device-width, initial-scale=1');}
// Editor-only first setup: one private property, no secrets in source or HTML.
// Deliberately does not initialize the runtime, access Auth/Firestore or create
// accounts. The owner runs the separate private bootstrap after authorization.
function configurarMonGes_(){
  const p=PropertiesService.getScriptProperties(),raw=p.getProperty('GES_CONFIG_JSON');
  if(p.getProperty('GES_PROJECT_ID'))throw new Error('CONFIG_ALREADY_INITIALIZED');
  const config=JSON.parse(raw||'{}'),keys=['GES_PROJECT_ID','GES_WEB_API_KEY','GES_SESSION_KEY','GES_MAIL_MODE','GES_AUTOMATION_ENABLED','GES_EMAIL_AUTHORIZED','GES_INCLUDE_IDENTIFIERS','GES_TEST_MAIL_AUTHORIZED','GES_BOOTSTRAP_JSON'];
  if(Object.keys(config).some(k=>!keys.includes(k))||config.GES_PROJECT_ID!=='monges-4fb7c'||!/^AIza[-_A-Za-z0-9]{20,}$/.test(config.GES_WEB_API_KEY||'')||!/^[-_A-Za-z0-9]{43,128}$/.test(config.GES_SESSION_KEY||'')||config.GES_MAIL_MODE!=='SIMULACION'||['GES_AUTOMATION_ENABLED','GES_EMAIL_AUTHORIZED','GES_INCLUDE_IDENTIFIERS','GES_TEST_MAIL_AUTHORIZED'].some(k=>config[k]!=='false')||Object.values(config).some(v=>typeof v!=='string'))throw new Error('INVALID_PRIVATE_CONFIG');
  if(config.GES_BOOTSTRAP_JSON){const admin=JSON.parse(config.GES_BOOTSTRAP_JSON);if(admin.confirmation!=='CREAR_ADMIN_EN_monges-4fb7c'||!admin.email?.endsWith('@example.invalid'))throw new Error('ONLY_FICTITIOUS_BOOTSTRAP');}
  p.setProperties(config);
  p.deleteProperty('GES_CONFIG_JSON');
  return {configured:true,project:'monges-4fb7c',mailMode:'SIMULACION',bootstrapPending:!!config.GES_BOOTSTRAP_JSON};
}
function crearPrimerAdministrador_(){
  gesAssertEditorOwner_();gesInit_();
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw new Error('BOOTSTRAP_IN_PROGRESS');
  try{
    const cfg=gesSettings_(),raw=cfg.p.getProperty('GES_BOOTSTRAP_JSON');cfg.p.deleteProperty('GES_BOOTSTRAP_JSON');
    if(cfg.p.getProperty('GES_EDITOR_BOOTSTRAP_STATE'))throw new Error('BOOTSTRAP_ALREADY_ATTEMPTED');
    if(!GES_PLATFORM.environment.demo&&cfg.project!=='monges-4fb7c')throw new Error('WRONG_BOOTSTRAP_PROJECT');
    const control=GES_PLATFORM.db.collection('controles').doc('usuarios').get().data();
    const existing=GES_PLATFORM.db.collection('usuarios').where('rol','==','ADMIN').limit(1).get();
    if(control?.administradores>0||!existing.empty){cfg.p.setProperty('GES_EDITOR_BOOTSTRAP_STATE','YA_EXISTE');throw new Error('BOOTSTRAP_DISABLED_ADMIN_EXISTS');}
    const input=JSON.parse(raw||'{}');if(input.confirmation!=='CREAR_ADMIN_EN_'+cfg.project)throw new Error('BOOTSTRAP_CONFIRMATION_REQUIRED');
    if(!GES_PLATFORM.environment.demo&&input.email!=='admin.ensayo@example.invalid')throw new Error('ONLY_FICTITIOUS_BOOTSTRAP');
    const lookup=gesHttp_('https://identitytoolkit.googleapis.com/v1/projects/'+cfg.project+'/accounts:lookup','post',{email:[input.email]},true);
    if(lookup.status!==200)throw new Error('BOOTSTRAP_AUTH_CHECK_FAILED');
    if(lookup.data.users?.length){cfg.p.setProperty('GES_EDITOR_BOOTSTRAP_STATE','REVISION_NECESARIA');throw new Error('BOOTSTRAP_AUTH_ACCOUNT_EXISTS');}
    delete input.confirmation;cfg.p.setProperty('GES_EDITOR_BOOTSTRAP_STATE','EN_PROCESO');
    try{const result=GesServices.bootstrap(input);cfg.p.setProperty('GES_EDITOR_BOOTSTRAP_STATE','COMPLETADO');return result;}
    catch{cfg.p.setProperty('GES_EDITOR_BOOTSTRAP_STATE','REVISION_NECESARIA');throw new Error('BOOTSTRAP_REQUIRES_OWNER_REVIEW');}
  }finally{lock.releaseLock();}
}

/* Portable Apps Script REST adapter. No deployment/credentials are bundled.
 * In tests UrlFetchApp is redirected ONLY to demo loopback emulators. */
function settings_(){
  const p=PropertiesService.getScriptProperties();
  const project=p.getProperty('GES_PROJECT_ID'),key=p.getProperty('GES_WEB_API_KEY');
  if(!project||!key||p.getProperty('GES_MODE')!=='SIMULACION')throw new Error('CONFIG_REQUIRED');
  return {project,key,base:'https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/'};
}
function sha_(text){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,text,Utilities.Charset.UTF_8).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');}
globalThis.GES_SHA256=sha_;
function value_(x){if(x===null)return {nullValue:null};if(Array.isArray(x))return {arrayValue:{values:x.map(value_)}};if(typeof x==='object')return {mapValue:{fields:fields_(x)}};if(typeof x==='boolean')return {booleanValue:x};if(typeof x==='number')return Number.isInteger(x)?{integerValue:String(x)}:{doubleValue:x};return {stringValue:String(x)};}
function fields_(x){return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,value_(v)]));}
function decode_(x){if('nullValue'in x)return null;if('mapValue'in x)return decodeFields_(x.mapValue.fields||{});if('arrayValue'in x)return (x.arrayValue.values||[]).map(decode_);if('integerValue'in x)return Number(x.integerValue);if('doubleValue'in x)return x.doubleValue;if('booleanValue'in x)return x.booleanValue;return x.stringValue;}
function decodeFields_(fields){return Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,decode_(v)]));}
function rest_(url,method,body,admin){
  const response=UrlFetchApp.fetch(url,{method,contentType:'application/json',payload:body===undefined?undefined:JSON.stringify(body),headers:admin?{Authorization:'Bearer '+ScriptApp.getOAuthToken()}:undefined,muteHttpExceptions:true});
  const status=response.getResponseCode();let data;try{data=JSON.parse(response.getContentText());}catch{throw new Error('PROVIDER_UNAVAILABLE');}return {status,data};
}
function io_(){const cfg=settings_();
  const doc=d=>({path:d.name.split('/documents/')[1],data:decodeFields_(d.fields||{}),version:d.updateTime});
  const read=path=>{if(!/^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(path))throw new Error('INVALID_PATH');const r=rest_(cfg.base+path,'get',undefined,true);if(r.status===404)return null;if(r.status!==200)throw new Error('STORE_UNAVAILABLE');return doc(r.data);};
  const collection=name=>{const r=rest_(cfg.base+name+'?pageSize=250','get',undefined,true);if(r.status!==200||r.data.nextPageToken)throw new Error('PROTOTYPE_COLLECTION_LIMIT');return (r.data.documents||[]).map(doc);};
  return {
    hash:sha_,uuid:()=>Utilities.getUuid(),now:()=>new Date(),civil:date=>({date:Utilities.formatDate(date,'America/Santiago','yyyy-MM-dd'),time:Utilities.formatDate(date,'America/Santiago','HH:mm')}),read,
    profiles:()=>collection('prototypeProfiles'),reports:()=>collection('prototypeReports'),
    actor(token){
      if(typeof token!=='string'||token.length>16000)throw Object.assign(new Error('UNAUTHORIZED'),{status:401});
      let claims;try{claims=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(token.split('.')[1])).getDataAsString());}catch{throw Object.assign(new Error('UNAUTHORIZED'),{status:401});}
      if(claims.aud!==cfg.project||claims.iss!=='https://securetoken.google.com/'+cfg.project||claims.exp*1000<=Date.now()||!/^[A-Za-z0-9_-]{1,128}$/.test(claims.sub||''))throw Object.assign(new Error('UNAUTHORIZED'),{status:401});
      // The HTTPS Authentication endpoint validates the credential; decoding the
      // payload above alone NEVER authorizes a request.
      const r=rest_('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(cfg.key),'post',{idToken:token},false),account=r.data.users?.[0];
      if(r.status!==200||!account||account.localId!==claims.sub||account.disabled)throw Object.assign(new Error('UNAUTHORIZED'),{status:401});
      const profile=read('prototypeProfiles/'+claims.sub);if(!profile||profile.data.id!==claims.sub)throw Object.assign(new Error('UNAUTHORIZED'),{status:401});return profile;
    },
    authEnabled(uid){const r=rest_('https://identitytoolkit.googleapis.com/v1/projects/'+cfg.project+'/accounts:lookup','post',{localId:[uid]},true);return r.status===200&&r.data.users?.[0]?.localId===uid&&!r.data.users[0].disabled;},
    commit(changes,verify){
      const writes=changes.map(c=>({update:{name:cfg.base.replace('https://firestore.googleapis.com/v1/','')+c.path,fields:fields_(c.data)},currentDocument:c.version?{updateTime:c.version}:{exists:false}}));
      for(const v of verify)writes.push({verify:cfg.base.replace('https://firestore.googleapis.com/v1/','')+v.path,currentDocument:{updateTime:v.version}});
      const r=rest_(cfg.base.slice(0,-1)+':commit','post',{writes},true);
      if(r.status===200)return true;if(r.status===409||r.data.error?.status==='FAILED_PRECONDITION')return false;throw new Error('COMMIT_UNAVAILABLE');
    }
  };
}
function api(requestJson){
  try{if(typeof requestJson!=='string'||requestJson.length>650000)throw new Error('INVALID_REQUEST');return {ok:true,data:prototypeService_(io_()).api(JSON.parse(requestJson))};}
  catch(e){return {ok:false,error:{code:/^[A-Z_]+$/.test(e.code||e.message)?e.code||e.message:'REQUEST_FAILED',status:e.status||400}};}
}
// Private to google.script.run. An installable trigger may call this function;
// no trigger is installed by this prototype and no mail transport exists.
function weeklyPrototype_(){return prototypeService_(io_()).weekly();}

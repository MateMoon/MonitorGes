// Emergency recovery only: restore v14 with ADMIN-only access and real
// operational email paused. Avoid reopening any v14 authorization defects.
import fs from 'node:fs';import assert from 'node:assert/strict';import vm from 'node:vm';import {createHash} from 'node:crypto';
const folder=new URL('../.state/clinical-scope-release/',import.meta.url),before=JSON.parse(fs.readFileSync(new URL('before.json',folder)));
const needle='const request=JSON.parse(json);const result=GesServices.dispatch(request);';
const guard=`const request=JSON.parse(json);
    const denyNonAdmin=()=>({status:401,body:{error:{code:'ADMIN_ONLY_SCOPE_RECOVERY',message:'Acceso temporalmente limitado a ADMIN durante la recuperación segura.',details:[]}}});
    const check=GesServices.dispatch({method:'GET',path:'/api/auth/me',session:request.session});
    if(check.body?.data?.user?.rol&&check.body.data.user.rol!=='ADMIN')return denyNonAdmin();
    const result=GesServices.dispatch(request);
    if(result.body?.data?.user?.rol&&result.body.data.user.rol!=='ADMIN')return denyNonAdmin();`;
const files=before.content.files.map(({name,type,source})=>{
 if(name==='Automation'){
  const entry='function gesWeekly_(forceSimulation,options){';assert.equal(source.split(entry).length,2);
  return {name,type,source:source.replace(entry,entry+"\n  const recoverySettings=PropertiesService.getScriptProperties();if(!forceSimulation&&recoverySettings.getProperty('GES_MAIL_MODE')==='REAL'&&recoverySettings.getProperty('GES_WEEKLY_SCOPE')!=='PILOTO')throw new Error('OPERATIONAL_EMAIL_RECOVERY_PAUSED');")};
 }
 if(name!=='Runtime')return{name,type,source};
 assert.equal(source.split(needle).length,2,'V14_DISPATCH_SIGNATURE_CHANGED');return{name,type,source:source.replace(needle,guard)};
});
const runtime=files.find(f=>f.name==='Runtime').source;
for(const role of ['ADMIN','COORDINADOR_SOME','PROFESIONAL','LECTOR']){
 const calls=[],context=vm.createContext({Date,JSON,GesServices:{dispatch(req){calls.push(req.path);return req.path==='/api/auth/me'?{status:200,body:{data:{user:{rol:role}}}}:{status:200,body:{data:'FICTICIO'}};}}});
 vm.runInContext(runtime,context);context.gesInit_=()=>{};context.GES_PLATFORM={};
 const result=context.gesRequest(JSON.stringify({method:'GET',path:'/api/garantias',session:'FICTICIA'}));
 assert.equal(result.status,role==='ADMIN'?200:401);
 assert.equal(calls.includes('/api/garantias'),role==='ADMIN');
}
const automationContext=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:key=>key==='GES_MAIL_MODE'?'REAL':'OPERATIVO'})}});vm.runInContext(files.find(f=>f.name==='Automation').source,automationContext);assert.throws(()=>automationContext.gesWeekly_(false),/OPERATIONAL_EMAIL_RECOVERY_PAUSED/);
const text=JSON.stringify({files,allowedRole:'ADMIN',operationalRealEmailPaused:true,baselineVersion:14},null,2);
fs.writeFileSync(new URL('safe-v14.json',folder),text,{mode:0o600});
fs.writeFileSync(new URL('safe-v14.sha256',folder),createHash('sha256').update(text).digest('hex'),{mode:0o600});
console.log(JSON.stringify({localRollbackVerified:true,baselineVersion:14,adminOnlyRecovery:true,operationalRealEmailPaused:true,providerWrites:0}));

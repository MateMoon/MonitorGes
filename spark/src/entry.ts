import { z } from 'zod';
import type {} from '@fastify/multipart';
import { installAuth, requireActor, saveUser, assertClinicalActorCurrent } from '../../functions/src/auth.js';
import { installClinical } from '../../functions/src/clinical.js';
import { installImports } from '../../functions/src/imports.js';
import { installQuality } from '../../functions/src/quality.js';
import { installSupervision } from '../../functions/src/supervision.js';
import { installNotifications, cleanupTransient, reportRows } from '../../functions/src/reports.js';
import { createSchema } from '../../backend/src/modules/usuarios/schema.js';
import { recipientEligibility, configurationFingerprint } from '../../functions/src/report-access.js';
import { buildGuaranteeReport, formatGuaranteeReport } from '../../backend/src/modules/notificaciones/report-service.js';
import { formatGuaranteeReportHtml } from '../../functions/src/report-html.js';
import { db, auth, digest, fail } from './platform.js';
declare const GES_PLATFORM: any;
export { saveUser, reportRows, cleanupTransient, recipientEligibility, configurationFingerprint, buildGuaranteeReport, formatGuaranteeReportHtml, formatGuaranteeReport };

const routes: {method:string;path:string;handler:any}[]=[];
const app: any={};
for(const method of ['get','post','put','delete','patch']) app[method]=(path:string,handler:any)=>routes.push({method:method.toUpperCase(),path,handler});
installAuth(app);installClinical(app);installImports(app);installQuality(app);installSupervision(app);installNotifications(app);

export function bootstrap(raw:any){
  const input=createSchema.parse({...raw,rol:'ADMIN',activo:true,puedeCargarNominas:true,recibirInformeAutomatico:false});
  const id=GES_PLATFORM.uuid();let committed=false;
  auth.createUser({uid:id,email:input.email,password:input.password,disabled:true});
  try{saveUser(id,input);committed=true;auth.updateUser(id,{disabled:false});return {id};}
  catch(e){if(!committed)auth.deleteUser(id);throw e;}
}

export function dispatch(input:any){
  let status=200,body:any,session:string|undefined;
  const reply:any={code(n:number){status=n;return this;},header(k:string,v:string){if(k==='Set-Cookie')session=v.split(';')[0].slice('__session='.length);return this;},send(v:any){body=v;return this;}};
  try{
    GES_PLATFORM.assertAvailable();
    if(!input||Object.keys(input).some(k=>!['method','path','body','session','requestId','file'].includes(k)))fail('INVALID_REQUEST','Solicitud inválida.',400);
    const method=input.method||'GET';if(!['GET','POST','PUT','DELETE','PATCH'].includes(method)||typeof input.path!=='string'||input.path.length>4000||!input.path.startsWith('/api/'))fail('INVALID_REQUEST','Ruta inválida.',400);
    const [path,queryText='']=input.path.split('?');const query:any={};for(const part of queryText.split('&').filter(Boolean)){const [k,...v]=part.split('=');query[decodeURIComponent(k)]=decodeURIComponent(v.join('=').replace(/\+/g,' '));}
    let params:any={},route:any;
    for(const r of routes){if(r.method!==method)continue;const keys:string[]=[];const pattern=r.path.split('/').map(p=>p.startsWith(':')?(keys.push(p.slice(1)),'([^/]+)'):p).join('/');const match=path.match(new RegExp('^'+pattern+'$'));if(match){route=r;keys.forEach((k,i)=>params[k]=match[i+1]);break;}}
    if(!route)fail('NOT_FOUND','Ruta inexistente.',404);
    const request:any={method,url:input.path,query,params,body:input.body,ip:'apps-script',headers:{cookie:input.session?'__session='+input.session:undefined,'x-import-request-id':input.requestId},actor:null};
    // All five users share the server-side RPC limit. Never trust client IPs.
    const bucket=Math.floor(Date.now()/60000),rate=db.collection('limitesSolicitud').doc(digest(['spark',bucket]));
    db.runTransaction((tx:any)=>{const n=tx.get(rate).data()?.count||0;if(n>=120)fail('RATE_LIMITED','Demasiadas solicitudes. Espera un momento.',429);tx.set(rate,{count:n+1,expiraAt:(bucket+2)*60000});});
    // /me's original handler calls requireActor itself. All other protected
    // handlers receive an actor validated here; never trust a client actor.
    const authorizationStarted=Date.now();
    if(!['/api/auth/login','/api/auth/logout','/api/auth/me'].includes(path))requireActor(request);
    if(GES_PLATFORM.performance)GES_PLATFORM.performance.authorizationMs=Date.now()-authorizationStarted;
    request.file=()=>{
      const f=input.file;
      if(!f||typeof f.filename!=='string'||f.filename.length>254||!f.filename.toLowerCase().endsWith('.xlsx')||!Array.isArray(f.matrix)||f.matrix.length>2001||typeof f.date1904!=='boolean'||Object.keys(f).some(k=>!['filename','matrix','date1904','sheet'].includes(k)))fail('INVALID_FILE','Archivo no válido.',400);
      for(const row of f.matrix)if(!Array.isArray(row)||row.length>50||row.some((v:any)=>v!==null&&!['string','number'].includes(typeof v)||typeof v==='string'&&v.length>4000))fail('INVALID_FILE','Celdas inválidas.',400);
      const buffer:any={length:JSON.stringify(f.matrix).length*4+4,0:80,1:75,matrix:f.matrix,date1904:f.date1904,sheet:typeof f.sheet==='string'?f.sheet.slice(0,31):'Nómina'};
      return {fieldname:'archivo',filename:f.filename,toBuffer:()=>buffer};
    };
    const handlerStarted=Date.now();const result=route.handler(request,reply);if(body===undefined&&result!==reply)body=result;
    if(status<400&&request.actor&&(method==='GET'||['/api/garantias/buscar','/api/importaciones/validar','/api/importaciones/comparar'].includes(path))&&!path.startsWith('/api/auth/'))assertClinicalActorCurrent(request.actor);
    if(GES_PLATFORM.performance){GES_PLATFORM.performance.handlerMs=Date.now()-handlerStarted;GES_PLATFORM.performance.authorizedAdmin=request.actor?.rol==='ADMIN';}
  }catch(e:any){
    if(e.code==='IMPORT_CONTINUE'){status=202;body={data:e.progress};}
    else if(e instanceof z.ZodError){status=400;body={error:{code:'VALIDATION_ERROR',message:'Revisa los datos ingresados.',details:e.issues.map(({path,message}:any)=>({path,message}))}};}
    else{status=e.statusCode||e.status||500;body={error:{code:status<500?e.code||'REQUEST_ERROR':'SERVICE_UNAVAILABLE',message:status<500?e.message:'No fue posible completar la solicitud. Reintenta con el mismo identificador.',details:[]}};}
    if(status>=400&&GES_PLATFORM.environment.demo)GES_PLATFORM.diagnostics?.(e);
  }
  return {status,body:body??null,...(session!==undefined?{session}:{})};
}

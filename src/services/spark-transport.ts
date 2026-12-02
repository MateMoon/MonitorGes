
import { restoreSupervisionActivityNulls } from './supervision-wire';

type RpcResult = { status: number; body: unknown; session?: string; performance?: unknown };
export type SparkImportProgress = { id: string; gruposConfirmados: number; gruposTotales: number; registrosNuevos: number; registrosActualizados: number; registrosPendientesRevision: number; completada: false };
type Runner = { withSuccessHandler(handler: (result: RpcResult) => void): Runner; withFailureHandler(handler: () => void): Runner; gesRequest(json: string): void };
declare global { interface Window { google?: { script?: { run?: Runner } } } }

// The bearer is confined to this tab. No credentials in URLs, cross-origin
// cookies, privileged keys, or anonymous Firestore client writes.
const key='ges.spark.session';
let session: string | null = null;
let userId: string | null = null;
const parsedFiles=new WeakMap<File,Promise<Awaited<ReturnType<typeof readCells>>>>();
const readSession=()=>{try{return session??sessionStorage.getItem(key);}catch{return session;}};
function storeSession(value:string){session=value||null;try{if(value)sessionStorage.setItem(key,value);else sessionStorage.removeItem(key);}catch{ /* tab memory remains usable */ }}

async function readCells(file:File){
  if(!file.name.toLowerCase().endsWith('.xlsx')||file.size>10*1024*1024)throw new Error('Selecciona un archivo XLSX de hasta 10 MB.');
  const {default:ExcelJS}=await import('exceljs');
  const book=new ExcelJS.Workbook();await book.xlsx.load(await file.arrayBuffer());const sheet=book.worksheets[0];
  if(!sheet||sheet.rowCount>2001||sheet.columnCount>50)throw new Error('La versión Spark admite hasta 2.000 filas por archivo y 50 columnas. Divide la nómina conservando todas las filas de cada paciente juntas.');
  const matrix:unknown[][]=[];
  for(let r=1;r<=sheet.rowCount;r++){
    const values:unknown[]=[];
    for(let c=1;c<=sheet.columnCount;c++){
      let value:unknown=sheet.getRow(r).getCell(c).value;
      if(value instanceof Date)value=value.toISOString().slice(0,10);
      if(value&&typeof value==='object'){
        if('result'in value)value=value.result;
        else if('richText'in value)value=(value.richText as Array<{text:string}>).map(v=>v.text).join('');
        else if('text'in value)value=value.text;
        else value=null;
      }
      values.push(value??null);
    }matrix.push(values);
  }
  return {filename:file.name,sheet:sheet.name,matrix,date1904:Boolean(book.properties.date1904)};
}
function cells(file:File){let parsed=parsedFiles.get(file);if(!parsed){parsed=readCells(file);parsedFiles.set(file,parsed);}return parsed;}

async function checkpoint(file:unknown,proposed:string,explicitResume=false){
  if(!userId)throw new Error('Recarga la sesión antes de importar.');
  const bytes=new TextEncoder().encode(JSON.stringify([userId,file]));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
  const storageKey='ges.spark.import.'+hash;
  let id=proposed;
  try{const saved=localStorage.getItem(storageKey);if(!explicitResume&&saved&&/^[0-9a-f-]{36}$/i.test(saved))id=saved;localStorage.setItem(storageKey,id);}catch{ /* persistent progress also remains in the server import history */ }
  return {id,clear:()=>{try{localStorage.removeItem(storageKey);}catch{}}};
}

function rpc(request:Record<string,unknown>,signal?:AbortSignal|null):Promise<RpcResult>{
  const started=performance.now();
  const runner=window.google?.script?.run;if(!runner)return Promise.reject(new Error('Abre esta versión desde la aplicación web de Apps Script.'));
  if(signal?.aborted)return Promise.reject(new DOMException('Operación cancelada','AbortError'));
  const authRequest=typeof request.path==='string'&&request.path.startsWith('/api/auth/');
  return new Promise((resolve,reject)=>{
    let settled=false,timer:ReturnType<typeof setTimeout>|undefined;
    const finish=()=>{settled=true;signal?.removeEventListener('abort',abort);if(timer!==undefined)clearTimeout(timer);};
    const fail=()=>{if(settled)return;finish();reject(new Error(authRequest?'No se pudo completar el inicio de sesión. Vuelve a intentarlo.':'No se confirmó la respuesta del servidor. Vuelve a seleccionar el mismo archivo para reanudar.'));};
    const abort=()=>{if(settled)return;finish();reject(new DOMException('Operación cancelada. Un lote ya iniciado puede finalizar.','AbortError'));};
    signal?.addEventListener('abort',abort,{once:true});
    // Bound only authentication waits; imports keep their existing resumable
    // execution budget. Never accept a late callback after timeout/cancellation.
    if(authRequest)timer=setTimeout(()=>{if(settled)return;finish();reject(new Error('El servicio de acceso no respondió a tiempo. Vuelve a intentarlo.'));},90_000);
    try{runner.withSuccessHandler(result=>{
      if(settled)return;
      try{
        if(!result||typeof result!=='object'||!Number.isInteger(result.status)||result.status<200||result.status>599||(result.status!==204&&(!result.body||typeof result.body!=='object'))||(result.session!==undefined&&typeof result.session!=='string'))throw new Error('INVALID_RPC_RESPONSE');
        if(result.performance){const path=String(request.path);const route=path.startsWith('/api/auth/')?'auth':path.startsWith('/api/dashboard')?'dashboard':path.startsWith('/api/garantias')?'guarantees':path.startsWith('/api/supervision/')?'supervision':'other';window.dispatchEvent(new CustomEvent('ges:performance',{detail:{route,roundTripMs:performance.now()-started,server:result.performance}}));}
        if(result.session!==undefined)storeSession(result.session);if(result.status===401){storeSession('');userId=null;}
        const actor=(result.body as {data?:{user?:{id?:string}}})?.data?.user;if(result.status===200&&actor?.id)userId=actor.id;
        finish();resolve(result);
      }catch{finish();reject(new Error(authRequest?'No se pudo interpretar la respuesta del servicio de acceso. Vuelve a intentarlo.':'No se pudo interpretar la respuesta del servidor. Reintenta con el mismo identificador.'));}
    }).withFailureHandler(fail).gesRequest(JSON.stringify(request));}catch{fail();}
  });
}

export async function sparkRequest(path:string,init:RequestInit={}):Promise<Response>{
  const request:Record<string,unknown>={method:init.method||'GET',path,session:readSession()};
  if(init.signal?.aborted)throw new DOMException('Operación cancelada','AbortError');
  // Without a bearer this tab cannot restore an authenticated session. Render
  // login immediately; any stored bearer still goes through the live server.
  if(path==='/api/auth/me'&&request.method==='GET'&&!request.session){
    return new Response(JSON.stringify({error:{code:'UNAUTHENTICATED',message:'Inicia sesión para continuar.',details:[]}}),{status:401,headers:{'Content-Type':'application/json'}});
  }
  if(init.body instanceof FormData){const file=init.body.get('archivo');if(!(file instanceof File))throw new Error('Adjunta una nómina.');request.file=await cells(file);}
  else if(init.body!==undefined&&init.body!==null){if(typeof init.body!=='string')throw new Error('Formato de solicitud no válido.');request.body=JSON.parse(init.body);}
  const headers=new Headers(init.headers);const id=headers.get('X-Import-Request-Id');if(id)request.requestId=id;
  if(init.signal?.aborted)throw new DOMException('Operación cancelada','AbortError');
  const importing=path==='/api/importaciones'&&request.method==='POST'&&!!request.file;
  const saved=importing?await checkpoint(request.file,id||crypto.randomUUID(),headers.get('X-Import-Resume')==='true'):null;if(saved)request.requestId=saved.id;
  let result:RpcResult,retries=0,iterations=0;
  for(;;){
    try{result=await rpc(request,init.signal);}catch(error){if(!importing||init.signal?.aborted||retries++>=2)throw error;await new Promise(r=>setTimeout(r,1000*retries));continue;}
    if(importing&&result.status>=500&&retries++<2){await new Promise(r=>setTimeout(r,1000*retries));continue;}
    if(importing&&result.status===202){
      const progress=(result.body as {data:SparkImportProgress}).data;
      if(progress.id!==saved!.id||!Number.isInteger(progress.gruposConfirmados)||progress.gruposConfirmados<0||progress.gruposConfirmados>progress.gruposTotales||++iterations>200)throw new Error('Progreso inesperado; consulta el historial antes de reintentar.');
      window.dispatchEvent(new CustomEvent<SparkImportProgress>('ges:import-progress',{detail:progress}));retries=0;await new Promise(r=>setTimeout(r,150));continue;
    }
    break;
  }
  if(importing&&result.status===201)saved?.clear();
  if(path==='/api/auth/logout'&&result.status===204)userId=null;
  if(result.status===200 && request.method==='GET' && path.split('?')[0]==='/api/supervision/eventos' && result.body && typeof result.body==='object' && 'data' in result.body){
    result={...result,body:{...result.body,data:restoreSupervisionActivityNulls(result.body.data)}};
  }
  return new Response(result.status===204?null:JSON.stringify(result.body),{status:result.status,headers:{'Content-Type':'application/json'}});
}

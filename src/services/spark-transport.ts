import ExcelJS from 'exceljs';

type RpcResult = { status: number; body: unknown; session?: string };
type Runner = { withSuccessHandler(handler: (result: RpcResult) => void): Runner; withFailureHandler(handler: () => void): Runner; gesRequest(json: string): void };
declare global { interface Window { google?: { script?: { run?: Runner } } } }

// The bearer is confined to this tab. No credentials in URLs, cross-origin
// cookies, privileged keys, or anonymous Firestore client writes.
const key='ges.spark.session';
let session: string | null = null;
const readSession=()=>{try{return session??sessionStorage.getItem(key);}catch{return session;}};
function storeSession(value:string){session=value||null;try{if(value)sessionStorage.setItem(key,value);else sessionStorage.removeItem(key);}catch{ /* tab memory remains usable */ }}

async function cells(file:File){
  if(!file.name.toLowerCase().endsWith('.xlsx')||file.size>10*1024*1024)throw new Error('Selecciona un archivo XLSX de hasta 10 MB.');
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

export async function sparkRequest(path:string,init:RequestInit={}):Promise<Response>{
  const runner=window.google?.script?.run;if(!runner)throw new Error('Abre esta versión desde la aplicación web de Apps Script.');
  const request:Record<string,unknown>={method:init.method||'GET',path,session:readSession()};
  if(init.body instanceof FormData){const file=init.body.get('archivo');if(!(file instanceof File))throw new Error('Adjunta una nómina.');request.file=await cells(file);}
  else if(init.body!==undefined&&init.body!==null){if(typeof init.body!=='string')throw new Error('Formato de solicitud no válido.');request.body=JSON.parse(init.body);}
  const headers=new Headers(init.headers);const id=headers.get('X-Import-Request-Id');if(id)request.requestId=id;
  if(init.signal?.aborted)throw new DOMException('Operación cancelada','AbortError');
  return new Promise((resolve,reject)=>{
    let settled=false;const abort=()=>{settled=true;reject(new DOMException('Operación cancelada; una escritura iniciada puede haber finalizado. Reutiliza el mismo identificador.','AbortError'));};
    init.signal?.addEventListener('abort',abort,{once:true});
    const finish=()=>init.signal?.removeEventListener('abort',abort);
    runner.withSuccessHandler(result=>{finish();if(settled)return;settled=true;if(result.session!==undefined)storeSession(result.session);if(result.status===401)storeSession('');resolve(new Response(result.status===204?null:JSON.stringify(result.body),{status:result.status,headers:{'Content-Type':'application/json'}}));})
      .withFailureHandler(()=>{finish();if(!settled){settled=true;reject(new Error('No se confirmó la respuesta del servidor. Reintenta con el mismo identificador.'));}}).gesRequest(JSON.stringify(request));
  });
}

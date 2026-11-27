/* Isolated demonstration, not a replacement for the 18 production features.
 * No MailApp/Gmail sender is implemented: every delivery is SIMULADO. */
function prototypeService_(io) {
  const copy=x=>JSON.parse(JSON.stringify(x));
  const fail=(code,status=400)=>{const e=new Error(code);e.code=code;e.status=status;throw e;};
  const hash=x=>io.hash(JSON.stringify(x));
  const profile=p=>p&&p.activo&&['ADMIN','COORDINADOR_SOME','PROFESIONAL','LECTOR'].includes(p.rol);
  function actor(token){const a=io.actor(token);if(!profile(a.data))fail('UNAUTHORIZED',401);return a;}
  function validateInput(p){
    if(!p||typeof p.filename!=='string'||!p.filename.toLowerCase().endsWith('.xlsx')||typeof p.requestId!=='string'||!/^[0-9a-f-]{36}$/.test(p.requestId)||!Array.isArray(p.matrix)||p.matrix.length>230||JSON.stringify(p).length>600000)fail('INVALID_IMPORT');
    if(Object.keys(p).some(k=>!['filename','requestId','matrix','date1904'].includes(k)))fail('UNKNOWN_IMPORT_FIELD');
    for(const row of p.matrix){if(!Array.isArray(row)||row.length>50||row.some(v=>v!==null&&!['number','string'].includes(typeof v)))fail('INVALID_MATRIX');if(row.some(v=>typeof v==='string'&&v.length>4000))fail('INVALID_CELL');}
    return GESRules.parseMatrix(p.matrix,p.filename,Boolean(p.date1904));
  }
  function importRows(token,p){
    const a=actor(token);if(a.data.rol==='LECTOR')fail('FORBIDDEN',403);const parsed=validateInput(p);const requestHash=hash([a.data.id,p.filename,p.matrix,Boolean(p.date1904)]);
    for(let attempt=0;attempt<4;attempt++){
      const saved=io.read('prototype/catalog'),catalog=saved?copy(saved.data):{garantias:[],pendientes:[],importaciones:[],revision:0};
      const previous=catalog.importaciones.find(i=>i.id===p.requestId);if(previous){if(previous.hash!==requestHash)fail('IDEMPOTENCY_CONFLICT',409);return previous.result;}
      if(catalog.importaciones.length>=20)fail('PROTOTYPE_LIMIT',413);
      const plan=GESRules.evaluateRetentionPolicy(parsed,catalog.garantias);
      const byRow=new Map(parsed.registrosValidos.map(r=>[r.numeroFila,r]));
      const result={normales:0,nuevas:0,actualizadas:0,pendientes:0,repetidas:0,invalidas:parsed.validation.filasConErrores};
      for(const d of plan.filas){
        const row=byRow.get(d.numeroFila);if(d.clasificacion==='ERROR_VALIDACION')continue;
        if(d.clasificacion==='OMITIR_REPETIDA'){result.repetidas++;continue;}
        if(d.clasificacion==='PENDIENTE_REVISION'){catalog.pendientes.push({id:io.uuid(),fila:row,motivos:d.motivos,candidatas:d.candidatoIds,importacion:p.requestId});result.pendientes++;continue;}
        result.normales++;
        if(d.garantiaId){const g=catalog.garantias.find(g=>g.id===d.garantiaId);if(g.fechaLimite!==row.fechaLimite||g.responsable!==row.responsable){g.fechaLimite=row.fechaLimite;g.responsable=row.responsable;g.version++;result.actualizadas++;}}
        else{catalog.garantias.push({...row,id:io.uuid(),version:1,estadoGestion:'SIN_GESTION'});result.nuevas++;}
      }
      if(catalog.garantias.length>200||catalog.pendientes.length>200)fail('PROTOTYPE_LIMIT',413);
      catalog.revision++;catalog.importaciones.push({id:p.requestId,hash:requestHash,result,autor:a.data.id,at:io.now().toISOString()});
      if(io.commit([{path:'prototype/catalog',data:catalog,version:saved?.version||null}],[a]))return result;
    }fail('CONCURRENT_CHANGE',409);
  }
  function list(token){const a=actor(token),catalog=io.read('prototype/catalog');const rows=catalog?.data.garantias||[];return {garantias:a.data.rol==='LECTOR'?rows.filter(g=>GESRules.matchesAssignmentRules(g,a.data.reglasAsignacion||[])):rows,pendientes:['ADMIN','COORDINADOR_SOME'].includes(a.data.rol)?catalog?.data.pendientes||[]:[]};}
  function weekly(){
    const local=io.civil(io.now()),day=new Date(local.date+'T00:00:00Z'),offset=(day.getUTCDay()+6)%7;day.setUTCDate(day.getUTCDate()-offset);const week=day.toISOString().slice(0,10);
    if(offset===0&&local.time<'08:00')return {mode:'SIMULACION',week,simulated:0,reason:'NOT_DUE'};
    const catalog=io.read('prototype/catalog');const users=io.profiles();let simulated=0;
    for(const user of users){
      const p=user.data;if(!profile(p)||GESRules.recipientEligibility({...p,tipos:[]}))continue;
      if(!io.authEnabled(p.id))continue;
      const id=hash([week,p.id]),name='prototypeReports/'+id,saved=io.read(name);if(saved)continue;
      const rows=(catalog?.data.garantias||[]).filter(g=>g.estadoGestion!=='CUMPLIDA'&&(p.rol==='COORDINADOR_SOME'||GESRules.matchesAssignmentRules(g,p.reglasAsignacion||[]))).map(g=>({...g,rut:g.rut+'-'+g.dv,nombrePaciente:g.nombre}));
      const report=GESRules.buildGuaranteeReport(rows,local.date);
      const html=GESRules.formatGuaranteeReportHtml(report,local.date);
      if(html.length>180000)fail('PROTOTYPE_REPORT_LIMIT',413);
      const record={id,week,usuarioId:p.id,fechaInforme:local.date,resultado:report.length?'SIMULADO':'OMITIDO',html,garantias:report.length,at:io.now().toISOString(),mode:'SIMULACION'};
      // Conditional create + profile/catalog verification commit together.
      if(io.commit([{path:name,data:record,version:null}],[user,...(catalog?[catalog]:[])])){if(report.length)simulated++;}
    }
    return {mode:'SIMULACION',week,simulated};
  }
  return {api(request){
    if(!request||Object.keys(request).some(k=>!['method','idToken','payload'].includes(k)))fail('INVALID_REQUEST');
    if(request.method==='IMPORT')return importRows(request.idToken,request.payload);
    if(request.method==='LIST')return list(request.idToken);
    if(request.method==='WEEKLY'){const a=actor(request.idToken);if(!['ADMIN','COORDINADOR_SOME'].includes(a.data.rol))fail('FORBIDDEN',403);return weekly();}
    if(request.method==='REPORTS'){const a=actor(request.idToken);return io.reports().map(d=>d.data).filter(r=>['ADMIN','COORDINADOR_SOME'].includes(a.data.rol)||r.usuarioId===a.data.id);}
    fail('UNKNOWN_METHOD');
  },weekly};
}

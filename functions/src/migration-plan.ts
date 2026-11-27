import { createHash } from 'node:crypto';
import { normalizeIdentityRut, normalizeIdentityText, normalizeIdentityDate } from '../../backend/src/modules/importaciones/identity-normalization.js';
import { legacyAssignmentRules } from '../../backend/src/modules/garantias/assignment-rules.js';

type Row = Record<string, any>;
export const models = ['Paciente','Garantia','EventoGarantia','Usuario','EnvioInformeIndividual','IntentoInformeIndividual','NombreGarantiaAsignable','UsuarioTipoGarantia','Establecimiento','ProblemaSalud','TipoGarantia','CombinacionProblemaGarantia','AreaResponsabilidad','SesionUsuario','Importacion','ErrorImportacion','EnvioInformeCorreo','IntentoEnvioCorreo','ConfiguracionNotificaciones','CasoCalidad','EvidenciaCalidad','EventoCalidad','ControlRetencionImportacion','FilaImportacion','CandidatoFilaImportacion','ResolucionFilaImportacion'] as const;
export interface ExportSnapshot { version: 1; snapshotAt: string; source: { database: string; excludedSessions?: number }; tables: Record<string, Row[]> }
export function canonicalHash(value: unknown): string {
  const sort = (v: any): any => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(key => [key, sort(v[key])])) : v;
  return createHash('sha256').update(JSON.stringify(sort(value))).digest('hex');
}
export function planMigration(snapshot: ExportSnapshot) {
  if (snapshot.version !== 1 || !snapshot.snapshotAt || !snapshot.source?.database || !snapshot.tables) throw new Error('Formato de exportación no reconocido');
  for (const key of Object.keys(snapshot.tables)) if (!(models as readonly string[]).includes(key)) throw new Error(`Entidad desconocida: ${key}`);
  const rows = (model: string) => snapshot.tables[model] || [];
  const clean = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([key]) => !['passwordHash','tokenHash'].includes(key)));
  const docs = new Map<string, Row>();
  const emit = (path: string, value: Row) => { const data = JSON.parse(JSON.stringify(value)); if (docs.has(path) && canonicalHash(docs.get(path)) !== canonicalHash(data)) throw new Error(`Identidad duplicada en ${path.split('/')[0]}`); docs.set(path, data); };
  const required = (map: Map<string, any>, key: string, concept: string) => { const value = map.get(key); if (!value) throw new Error(`Referencia inexistente: ${concept}`); return value; };
  const stamp = snapshot.snapshotAt;
  for (const model of models) if (model !== 'SesionUsuario') for (const raw of rows(model)) {
    const record = clean(raw), identity = record.id || canonicalHash(record);
    emit(`legadoPostgres/${model}/registros/${identity}`, record);
  }
  const users = new Map(rows('Usuario').map(u => [u.id, u]));
  for (const u of users.values()) {
    if (!['ADMIN','COORDINADOR_SOME','PROFESIONAL','LECTOR'].includes(u.rol)) throw new Error('Rol de origen no reconocido');
    const legacyTypes = rows('UsuarioTipoGarantia').filter(t => t.usuarioId === u.id).map(t => t.claveNormalizada || t.nombreGarantiaClave || t.clave || '');
    const rules = u.reglasAsignacion ?? legacyAssignmentRules(legacyTypes);
    const profile = { id:u.id, username:u.username, nombre:u.nombre, nombres:u.nombres??null, apellido:u.apellido??null, email:u.email.toLowerCase(), rol:u.rol, activo:false, activoOrigen:u.activo, migracionPendiente:true, puedeCargarNominas:u.rol!=='LECTOR', recibirInformeAutomatico:!!u.recibirInformeAutomatico,
      reglasAsignacion:rules.map((r:Row)=>({problemaSalud:normalizeIdentityText(r.problemaSalud||''),establecimiento:normalizeIdentityText(r.establecimiento||''),tipoGarantia:normalizeIdentityText(r.tipoGarantia||'')})),tiposGarantia:[],revision:1,authEpoch:0,createdAt:u.createdAt||stamp,ultimoAccesoAt:null };
    emit(`usuarios/${u.id}`,profile);
    for(const identifier of [u.username.toLowerCase(),profile.email]) emit(`identidadesUsuario/${canonicalHash(identifier)}`,{usuarioId:u.id});
  }
  // New document keys preserve identity through an explicit old-ID mapping.
  // Every reference is transformed consistently; guarantee/event IDs stay UUIDs.
  const patientMap = new Map<string,string>();
  for (const p of rows('Paciente')) {
    const identity=normalizeIdentityRut(p.rutNumero,p.dv), id=canonicalHash(identity);
    if(!/^\d{1,8}$/.test(identity.rutNumero)||!identity.rutNumero.match(/[1-9]/)||typeof p.nombre!=='string'||!p.nombre.trim())throw new Error('Paciente inválido');
    let sum=0,factor=2;for(let i=identity.rutNumero.length-1;i>=0;i--){sum+=Number(identity.rutNumero[i])*factor;factor=factor===7?2:factor+1;}const result=11-sum%11;const dv=result===11?'0':result===10?'K':String(result);if(identity.dv!==dv)throw new Error('DV inválido en el origen');
    patientMap.set(p.id,id); emit(`pacientes/${id}`,{id,...identity,nombre:p.nombre,version:1,legacyId:p.id});
    emit(`mapeoIdentidadesPaciente/${p.id}`,{pacienteId:id});
    const tokens=(text:string)=>{const set=new Set<string>();for(let i=0;i<text.length;i++)for(let n=1;n<=3&&i+n<=text.length;n++)set.add(text.slice(i,i+n));return [...set];};
    const name=p.nombre.toLocaleLowerCase('es-CL');emit(`busquedaPacientes/${id}`,{pacienteId:id,texto:name,tokens:tokens(name)});emit(`busquedaRut/${id}`,{pacienteId:id,texto:identity.rutNumero,tokens:tokens(identity.rutNumero)});
  }
  const guarantees=new Map<string,Row>(), stats=new Map<string,Row>();
  for(const g of rows('Garantia')) {
    const start=normalizeIdentityDate(g.fechaInicio.slice(0,10)),limit=normalizeIdentityDate(g.fechaLimite.slice(0,10));if(start>limit||!['SIN_GESTION','EN_GESTION','PENDIENTE_RESOLUCION','CUMPLIDA'].includes(g.estadoGestion||'SIN_GESTION'))throw new Error('Garantía inválida');
    const p=required(patientMap,g.pacienteId,'paciente'), manager=g.gestionadaPorUsuarioId?required(users,g.gestionadaPorUsuarioId,'gestor'):null;
    const category=canonicalHash([g.problemaSalud.trim(),g.responsable.trim(),g.nombreGarantia.trim()]);
    const data={id:g.id,pacienteId:p,problemaSalud:g.problemaSalud,nombreGarantia:g.nombreGarantia,responsable:g.responsable,fechaInicio:g.fechaInicio.slice(0,10),fechaLimite:g.fechaLimite.slice(0,10),createdAt:g.createdAt||stamp,updatedAt:g.updatedAt||stamp,categoriaId:category,estadoGestion:g.estadoGestion||'SIN_GESTION',revisionGestion:g.revisionGestion||0,version:g.version||1,gestionadaAt:g.gestionadaAt||null,gestionadaPor:manager?{id:manager.id,nombre:manager.nombre}:null};
    guarantees.set(g.id,data);emit(`garantias/${g.id}`,data);emit(`categorias/${category}`,{id:category,problemaSalud:g.problemaSalud,responsable:g.responsable,nombreGarantia:g.nombreGarantia});
    const key=canonicalHash([category,data.fechaLimite,data.estadoGestion]);const bucket=stats.get(key)||{categoriaId:category,fechaLimite:data.fechaLimite,estadoGestion:data.estadoGestion,cantidad:0};bucket.cantidad++;stats.set(key,bucket);
  }
  for(const [key,value] of stats)emit(`estadisticas/${key}`,value);
  let sequence=0;
  for(const e of rows('EventoGarantia')) {required(guarantees,e.garantiaId,'garantía del evento');if(e.usuarioId)required(users,e.usuarioId,'autor de actuación');emit(`eventos/${e.id}`,clean(e));sequence=Math.max(sequence,e.secuencia||0);}
  emit('controles/eventos',{ultimaSecuencia:sequence});emit('controles/catalogo',{version:1});emit('controles/usuarios',{administradores:0,version:1,authOperation:null});
  const imports=new Map(rows('Importacion').map(i=>[i.id,i]));
  for(const i of imports.values()) {
    const control=rows('ControlRetencionImportacion').find(c=>c.importacionId===i.id);
    if(control&&!control.completada)throw new Error('No se migra una importación en curso');
    const user=i.usuarioId?required(users,i.usuarioId,'autor de importación'):null;
    const hash=control&&user?canonicalHash([control.huellaArchivo,i.nombreArchivo,user.id,control.versionPolitica]):null;
    emit(`importaciones/${i.id}`,{...clean(i),filasLeidas:i.registrosLeidos,usuario:user?{nombre:user.nombre,username:user.username}:null,completada:true,huellaSolicitud:hash,huellaArchivo:control?.huellaArchivo||null,versionPolitica:control?.versionPolitica||'legado',hoja:'Legado',registrosPendientesRevision:control?.registrosPendientesRevision||0,registrosRepetidosOmitidos:control?.registrosRepetidosOmitidos||0,registrosInvalidos:control?.registrosInvalidos??i.registrosConError});
    if(control)emit(`solicitudesImportacion/${control.solicitudId}`,{importacionId:i.id});
  }
  for(const e of rows('ErrorImportacion')) {required(imports,e.importacionId,'importación del error');emit(`importaciones/${e.importacionId}/errores/${e.id}`,{numeroFila:e.numeroFila,codigo:e.codigo,mensaje:e.mensaje});}
  const retained=new Map(rows('FilaImportacion').map(f=>[f.id,f]));
  const resolutions=new Map(rows('ResolucionFilaImportacion').map(r=>[r.filaId,r]));
  for(const f of retained.values()) {
    required(imports,f.importacionId,'importación de fila');
    const evidence=rows('CandidatoFilaImportacion').filter(c=>c.filaId===f.id);
    for(const c of evidence)required(guarantees,c.garantiaId,'candidata');
    const resolution=resolutions.get(f.id);if((f.estado==='RESUELTA')!==!!resolution)throw new Error('Estado de fila incompatible con la auditoría');if(resolution&&f.garantiaResultadoId!==resolution.garantiaResultadoId)throw new Error('Resultado de fila incompatible con su resolución');
    emit(`filasImportacion/${f.id}`,{...clean(f),huellaDatos:canonicalHash(f.datosValidados),huellaDatosOrigen:f.huellaDatos,evidenciasOriginales:[],evidenciasLegadas:evidence,cantidadCandidatasOriginales:evidence.length,pacienteOriginal:null,garantiaResultadoId:f.garantiaResultadoId||null,resolucionId:resolution?.id||null});
  }
  for(const r of resolutions.values()) {
    const f=required(retained,r.filaId,'fila resuelta');required(guarantees,r.garantiaResultadoId,'resultado de revisión');required(users,r.usuarioId,'supervisor');
    emit(`resolucionesImportacion/${r.id}`,{id:r.id,filaId:r.filaId,decision:r.decision,...(r.antecedentesRevisados?.accion==='ACTUALIZAR_DATOS'?{actualizarDatos:true}:{}),usuario:{id:r.usuarioId,nombre:r.autorNombre},justificacion:r.justificacion,garantiaResultadoId:r.garantiaResultadoId,createdAt:r.createdAt,origen:{importacionId:f.importacionId,hoja:f.hoja,numeroFila:f.numeroFila},antecedentesRevisados:r.antecedentesRevisados||null,huellaSolicitudOrigen:r.huellaSolicitud,solicitudIdOrigen:r.solicitudId});
  }
  const reports=new Map<string,string>();
  for(const report of rows('EnvioInformeIndividual')) {
    required(users,report.usuarioId,'destinatario');const date=report.fechaInforme.slice(0,10),id=canonicalHash([report.usuarioId,date,'diario']);
    if(reports.has(report.id))throw new Error('Informe repetido');reports.set(report.id,id);
    const state=['RESERVADO','EN_PROCESO'].includes(report.estado)?'INCIERTO':report.estado;
    const data={...clean(report),id,fechaInforme:date,estado:state,reintentable:false,legacyId:report.id};
    if(docs.has(`informes/${id}`)) {const previous=docs.get(`informes/${id}`)!; if(previous.estado==='ACEPTADO_SMTP'||previous.estado==='INCIERTO')continue;docs.delete(`informes/${id}`);}
    emit(`informes/${id}`,data);
  }
  for(const attempt of rows('IntentoInformeIndividual')) {const id=required(reports,attempt.envioId,'informe del intento');emit(`informes/${id}/intentos/${attempt.envioId}-${attempt.numero}`,clean(attempt));}
  const config=rows('ConfiguracionNotificaciones')[0];if(config)emit('configuracion/correo-global',{emails:config.emailDestinatarios?.length?config.emailDestinatarios:config.emailDestinatario?[config.emailDestinatario]:[],updatedAt:config.updatedAt||stamp});
  const documents=[...docs].map(([path,data])=>({path,data}));
  return {checksum:canonicalHash(snapshot),documents,summary:{sourceEntities:Object.fromEntries(models.map(m=>[m,rows(m).length])),documents:documents.length,excludedSessions:(snapshot.source.excludedSessions||0)+rows('SesionUsuario').length,authAccountsPending:users.size}};
}

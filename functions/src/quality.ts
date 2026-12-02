import ExcelJS from 'exceljs';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db, digest, fail } from './platform.js';
import { actorIn, allowed, type User } from './auth.js';
import { categoryId, createGuarantee, familyId, guaranteeRef, hydrate, indexPatient, now, patientKey, patientSources, projectGuarantee, touchPatient, type Guarantee, type Patient } from './clinical.js';
import { retainedRef, type RetainedRow } from './imports.js';
import { parseWorkbookForImport } from '../../backend/src/modules/importaciones/validation-service.js';
import { RETENTION_POLICY_VERSION } from '../../backend/src/modules/importaciones/retention-policy.js';
import { normalizeIdentityRut } from '../../backend/src/modules/importaciones/identity-normalization.js';
import { canReadClinical, restrictedClinicalAccess } from './clinical-access.js';
import { scopedRows, scopedPagination } from './scoped-query.js';

const decisionSchema = z.object({ version: z.number().int().positive(), solicitudId: z.uuid(), huellaRevision: z.string().regex(/^[a-f0-9]{64}$/), justificacion: z.string().trim().min(5).max(4000), decision: z.enum(['MISMA', 'DISTINTA']), garantiaExistenteId: z.uuid().optional(), actualizarDatos: z.literal(true).optional(), confirmaDistintaDeTodas: z.literal(true).optional() }).strict()
  .refine(v => v.decision === 'MISMA' ? !!v.garantiaExistenteId && !v.confirmaDistintaDeTodas : !!v.confirmaDistintaDeTodas && !v.garantiaExistenteId && !v.actualizarDatos);
export const resolutionRef = (id: string) => db.collection('resolucionesImportacion').doc(id);
const dataOf = (g: Guarantee, patient: Patient | undefined, incomingName: string) => ({ problemaSalud: g.problemaSalud, nombreGarantia: g.nombreGarantia, fechaInicio: g.fechaInicio, fechaLimite: g.fechaLimite, responsable: g.responsable, estadoGestion: g.estadoGestion, ...(patient && patient.nombre !== incomingName ? { nombreEnAplicacion: patient.nombre } : {}) });
const token = (row: RetainedRow, sources: Guarantee[], patient: Patient | undefined, guard: unknown) => digest([row.id, row.version, row.huellaDatos, sources, patient || null, guard]);
const sameFamily = (sources: Guarantee[], row: RetainedRow) => sources.filter(g => familyId(g) === familyId(row.datosValidados)).sort((a, b) => a.id.localeCompare(b.id));
async function revalidate(row: RetainedRow) {
  if (digest(row.datosValidados) !== row.huellaDatos || row.versionPolitica !== RETENTION_POLICY_VERSION) fail('INVALID_RETAINED_ROW', 'La evidencia retenida cambió.');
  const v = row.datosValidados, book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Revalidación');
  sheet.addRow(['Problema de salud', 'RUT', 'DV', 'Nombre', 'Fecha de Inicio', 'Fecha Limite', 'Dias que faltan para el Vencimiento de la Garantia', 'Nombre de la garantia', 'Responsable de la garantia']);
  sheet.addRow([v.problemaSalud, v.rut, v.dv, v.nombre, v.fechaInicio, v.fechaLimite, 0, v.nombreGarantia, v.responsable]);
  const checked = await parseWorkbookForImport(Buffer.from(await book.xlsx.writeBuffer()), 'revalidacion.xlsx');
  if (checked.validation.errores.length || checked.registrosValidos.length !== 1 || digest({ ...checked.registrosValidos[0], numeroFila: v.numeroFila }) !== row.huellaDatos) fail('INVALID_RETAINED_ROW', 'La evidencia no supera la validación del importador.');
  return v;
}
function supervisor(actor: User) { if (!allowed(actor, true)) fail('FORBIDDEN', 'Calidad de datos requiere ADMIN o COORDINADOR_SOME.', 403); }
const withinRowScope = (actor: User, row: RetainedRow) => canReadClinical(actor, row.datosValidados) && (row.evidenciasOriginales || []).every(g => canReadClinical(actor, g));
function requireRowScope(actor: User, row: RetainedRow, sources: Guarantee[] = []) {
  if (!withinRowScope(actor, row) || sources.some(g => !canReadClinical(actor, g))) fail('ROW_NOT_FOUND', 'Fila inexistente.', 404);
}
export async function review(id: string, actor: User) {
  supervisor(actor);
  return db.runTransaction(async tx => {
    const currentActor = await actorIn(tx, actor, 'supervisor');
    const row = (await tx.get(retainedRef(id))).data() as RetainedRow | undefined;
    if (!row) fail('ROW_NOT_FOUND', 'Fila inexistente.', 404);
    requireRowScope(currentActor, row);
    const current = await patientSources(tx, patientKey(row.datosValidados));
    const sources = sameFamily(current.sources, row);
    requireRowScope(currentActor, row, sources);
    const resolution = row.resolucionId ? (await tx.get(resolutionRef(row.resolucionId))).data() : null;
    return { id: row.id, importacionId: row.importacionId, hoja: row.hoja, numeroFila: row.numeroFila, estado: row.estado, version: row.version, datosNomina: row.datosValidados, motivos: row.motivos,
      candidatas: sources.map(g => {
        const datos = dataOf(g, current.patient, row.datosValidados.nombre);
        const fields = ['problemaSalud', 'nombreGarantia', 'nombre', 'fechaInicio', 'fechaLimite', 'responsable'] as const;
        const comparacion = fields.map(campo => ({ campo, existente: campo === 'nombre' ? current.patient?.nombre || '' : g[campo], nomina: row.datosValidados[campo], coincide: (campo === 'nombre' ? current.patient?.nombre : g[campo]) === row.datosValidados[campo] }));
        return { id: g.id, datos, estadoGestion: g.estadoGestion, actuacionesDisponibles: g.revisionGestion, comparacion, diferencias: comparacion.filter(c => !c.coincide).map(c => c.campo) };
      }), huellaRevision: token(row, sources, current.patient, current.guardSnapshot.data()?.version || 0),
      antecedentesCambiaron: digest([row.evidenciasOriginales, row.pacienteOriginal]) !== digest([sources, current.patient || null]), puedeResolver: row.estado === 'PENDIENTE', puedeActualizarDatos: true,
      significadoDistinta: 'Se creará una nueva garantía sin modificar las existentes.', resolucion: resolution };
  });
}
export async function resolve(id: string, actor: User, raw: unknown) {
  supervisor(actor);
  const input = decisionSchema.parse(raw), hash = digest([id, actor.id, input]);
  const initial = (await retainedRef(id).get()).data() as RetainedRow | undefined;
  if (!initial) fail('ROW_NOT_FOUND', 'Fila inexistente.', 404);
  requireRowScope(actor, initial);
  const validated = await revalidate(initial);
  return db.runTransaction(async tx => {
    const currentActor = await actorIn(tx, actor, 'supervisor');
    const prior = await tx.get(resolutionRef(input.solicitudId));
    if (prior.exists) { const previous = prior.data()!; if (previous.huellaSolicitud !== hash) fail('IDEMPOTENCY_CONFLICT', 'La solicitud corresponde a otra decisión.'); const guarantee = (await tx.get(guaranteeRef(previous.garantiaResultadoId))).data() as Guarantee | undefined; requireRowScope(currentActor, initial, previous.antecedentesRevisados?.candidatas || []); if (!guarantee || !canReadClinical(currentActor, guarantee)) fail('ROW_NOT_FOUND', 'Fila inexistente.', 404); const { huellaSolicitud, ...result } = previous; return { resolucion: result, repetida: true }; }
    const row = (await tx.get(retainedRef(id))).data() as RetainedRow;
    const key = patientKey(validated), current = await patientSources(tx, key);
    const sources = sameFamily(current.sources, row);
    requireRowScope(currentActor, row, sources);
    if (row.estado !== 'PENDIENTE' || row.version !== input.version) fail('STALE_ROW', 'La fila ya fue resuelta o cambió. Recarga sus antecedentes.');
    if (digest(row.datosValidados) !== row.huellaDatos || row.huellaDatos !== initial.huellaDatos) fail('INVALID_RETAINED_ROW', 'La fila retenida cambió.');
    if (token(row, sources, current.patient, current.guardSnapshot.data()?.version || 0) !== input.huellaRevision) fail('STALE_CANDIDATES', 'Las candidatas o sus gestiones cambiaron. Recarga la comparación.');
    let result: Guarantee;
    let before: Guarantee | undefined;
    if (input.decision === 'MISMA') {
      const selected = sources.find(g => g.id === input.garantiaExistenteId);
      if (!selected) fail('INVALID_CANDIDATE', 'Selecciona una candidata vigente.', 400);
      result = selected;
      if (input.actualizarDatos) {
        const values = { problemaSalud: validated.problemaSalud.trim(), nombreGarantia: validated.nombreGarantia.trim(), fechaInicio: validated.fechaInicio, fechaLimite: validated.fechaLimite, responsable: validated.responsable.trim() };
        if (Object.entries(values).every(([key, value]) => selected[key as keyof Guarantee] === value)) fail('NO_SOURCE_CHANGES', 'La nómina no contiene datos diferentes para actualizar.', 400);
        if (sources.some(g => g.id !== selected.id && g.fechaInicio === validated.fechaInicio)) fail('UPDATE_IDENTITY_CONFLICT', 'Otra garantía ya corresponde a esa fecha de inicio.', 400);
        before = selected; result = { ...selected, ...values, categoriaId: categoryId(validated), version: selected.version + 1, updatedAt: now() };
      }
    } else result = createGuarantee(validated, key);
    const stamp = now();
    const resolution = { id: input.solicitudId, filaId: id, decision: input.decision, ...(input.actualizarDatos ? { actualizarDatos: true } : {}), usuario: { id: currentActor.id, nombre: currentActor.nombre }, justificacion: input.justificacion, garantiaResultadoId: result.id, createdAt: stamp,
      origen: { importacionId: row.importacionId, hoja: row.hoja, numeroFila: row.numeroFila },
      antecedentesRevisados: { version: input.actualizarDatos ? 2 : 1, candidatas: sources, paciente: current.patient || null, huellaRevision: input.huellaRevision, ...(before ? { accion: 'ACTUALIZAR_DATOS', antes: before, despues: result } : {}) } };
    // No writes occur before every source, user and idempotency read above.
    if (input.decision === 'DISTINTA') {
      if (!current.patient) indexPatient(tx, { id: key, ...normalizeIdentity(validated), nombre: validated.nombre.trim(), version: 1 });
      projectGuarantee(tx, undefined, result);
    } else if (before) projectGuarantee(tx, before, result);
    touchPatient(tx, key);
    tx.update(retainedRef(id), { estado: 'RESUELTA', version: row.version + 1, garantiaResultadoId: result.id, resolucionId: input.solicitudId });
    tx.create(resolutionRef(input.solicitudId), { ...resolution, huellaSolicitud: hash });
    return { resolucion: resolution, repetida: false };
  });
}
function normalizeIdentity(row: { rut: string; dv: string }) { return normalizeIdentityRut(row.rut, row.dv); }
async function paged(collection: FirebaseFirestore.Query, page: number, limit: number) {
  let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined, result: FirebaseFirestore.QuerySnapshot | undefined;
  for (let current = 1; current <= page; current++) { result = await (cursor ? collection.startAfter(cursor) : collection).limit(limit).get(); if (result.empty) break; cursor = result.docs.at(-1); }
  const total = (await collection.count().get()).data().count;
  return { rows: result?.docs.map(d => d.data()) || [], pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}
export async function installQuality(app: FastifyInstance) {
  const page = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) });
  app.get('/api/calidad-datos/pendientes', async req => {
    supervisor(req.actor!); const p = page.parse(req.query);
    const query = db.collection('filasImportacion').where('estado', '==', 'PENDIENTE').orderBy('createdAt', 'desc').orderBy('id');
    const result = restrictedClinicalAccess(req.actor!) ? scopedPagination(await scopedRows(query, async rows => rows.map(row => withinRowScope(req.actor!, row as RetainedRow))), p.page, p.limit) : await paged(query, p.page, p.limit);
    return { data: result.rows.map(r => { const row = r as RetainedRow; return { id: row.id, importacionId: row.importacionId, hoja: row.hoja, numeroFila: row.numeroFila, motivos: row.motivos, version: row.version, createdAt: row.createdAt, nombre: row.datosValidados.nombre, problemaSalud: row.datosValidados.problemaSalud, nombreGarantia: row.datosValidados.nombreGarantia, candidatas: row.cantidadCandidatasOriginales ?? row.evidenciasOriginales.length }; }), pendientesTotales: result.pagination.total, pagination: result.pagination };
  });
  app.get<{ Params: { id: string } }>('/api/calidad-datos/pendientes/:id', async req => ({ data: await review(z.uuid().parse(req.params.id), req.actor!) }));
  app.post<{ Params: { id: string } }>('/api/calidad-datos/pendientes/:id/resolver', async req => ({ data: await resolve(z.uuid().parse(req.params.id), req.actor!, req.body) }));
  app.get('/api/calidad-datos/decisiones', async req => {
    supervisor(req.actor!); const p = page.parse(req.query);
    const query = db.collection('resolucionesImportacion').orderBy('createdAt', 'desc').orderBy('id');
    const result = restrictedClinicalAccess(req.actor!) ? scopedPagination(await scopedRows(query, async rows => {
      const ids = [...new Set(rows.map(r => r.garantiaResultadoId))];
      const sources = new Map((ids.length ? await db.getAll(...ids.map(guaranteeRef)) : []).map(d => [d.id, d.data() as Guarantee | undefined]));
      return rows.map(r => { const g = sources.get(r.garantiaResultadoId); return Boolean(g && canReadClinical(req.actor!, g) && (r.antecedentesRevisados?.candidatas || []).every((c: Guarantee) => canReadClinical(req.actor!, c))); });
    }), p.page, p.limit) : await paged(query, p.page, p.limit);
    const ids = [...new Set(result.rows.map(r => r.garantiaResultadoId))];
    const guarantees = ids.length ? (await db.getAll(...ids.map(guaranteeRef))).map(d => d.data() as Guarantee) : [];
    const views = new Map((await hydrate(guarantees)).map(g => [g.id, g]));
    const fileIds = [...new Set(result.rows.map(r => r.origen.importacionId))];
    const files = new Map((fileIds.length ? await db.getAll(...fileIds.map(id => db.collection('importaciones').doc(id))) : []).map(d => [d.id, d.data()]));
    const data = result.rows.map(r => {
      const hydrated = views.get(r.garantiaResultadoId)!;
      const guarantee = hydrated;
      const file = files.get(r.origen.importacionId);
      const { antecedentesRevisados, huellaSolicitud, ...view } = r;
      return { ...view, origen: { ...r.origen, archivo: file?.nombreArchivo || null }, garantia: { id: guarantee.id, paciente: { nombre: hydrated.paciente.nombre }, problemaSalud: guarantee.problemaSalud, nombreGarantia: guarantee.nombreGarantia, establecimiento: guarantee.responsable, estadoGestion: guarantee.estadoGestion, fechaInicio: guarantee.fechaInicio, fechaLimite: guarantee.fechaLimite } };
    });
    return { data, pagination: result.pagination };
  });
}

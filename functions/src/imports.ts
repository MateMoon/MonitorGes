import { randomUUID, createHash } from 'node:crypto';
import ExcelJS from 'exceljs';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { db, digest, fail } from './platform.js';
import { actorIn, allowed, type User } from './auth.js';
import { categoryId, createGuarantee, familyId, guaranteeRef, indexPatient, matchOf, now, patientKey, patientSources, projectGuarantee, touchPatient, type Guarantee, type Patient } from './clinical.js';
import { parseWorkbookForImport, type PreviewRow } from '../../backend/src/modules/importaciones/validation-service.js';
import { evaluateRetentionPolicy, RETENTION_POLICY_VERSION } from '../../backend/src/modules/importaciones/retention-policy.js';
import { previewWorkbookComparison } from '../../backend/src/modules/importaciones/comparison-preview-service.js';
import { normalizeIdentityRut } from '../../backend/src/modules/importaciones/identity-normalization.js';
import { canReadClinical, restrictedClinicalAccess } from './clinical-access.js';
import { scopedRows, scopedPagination } from './scoped-query.js';
function requireImportScope(actor: User, rows: readonly {problemaSalud: string; responsable: string; nombreGarantia: string}[]) {
  if (rows.some(row => !canReadClinical(actor, row))) fail('IMPORT_OUT_OF_SCOPE', 'La nómina incluye garantías fuera de tus responsabilidades. Solicita su importación a ADMIN.', 403);
}

export const stableId = (value: unknown) => { const hex = digest(value); return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`; };
export type RetainedRow = { id: string; importacionId: string; hoja: string; numeroFila: number; datosValidados: PreviewRow; motivos: string[]; versionPolitica: string; huellaDatos: string; estado: 'PENDIENTE' | 'RESUELTA'; version: number; createdAt: string; evidenciasOriginales: Guarantee[]; cantidadCandidatasOriginales?: number; pacienteOriginal: Patient | null; garantiaResultadoId: string | null; resolucionId: string | null };
export const importRef = (id: string) => db.collection('importaciones').doc(id);
export const retainedRef = (id: string) => db.collection('filasImportacion').doc(id);
export async function candidates(rows: readonly PreviewRow[]) {
  const result: ReturnType<typeof matchOf>[] = [];
  for (const key of new Set(rows.map(patientKey))) {
    const p = (await db.collection('pacientes').doc(key).get()).data() as Patient | undefined;
    if (p) result.push(...(await db.collection('garantias').where('pacienteId', '==', key).get()).docs.map(d => matchOf(d.data() as Guarantee, p)));
  }
  return result;
}
type Outcome = 'nuevo' | 'actualizado' | 'sinCambios' | 'pendiente' | 'repetida';
export async function importFile(buffer: Buffer, filename: string, actor: User, requestId: string) {
  z.uuid().parse(requestId);
  if (!allowed(actor)) fail('FORBIDDEN', 'No tienes permiso para importar.', 403);
  const context = await parseWorkbookForImport(buffer, filename);
  const { validation, registrosValidos } = context;
  // Whole-file contradictions are identified before ANY source mutation.
  requireImportScope(actor, registrosValidos);
  const existing = await candidates(registrosValidos); requireImportScope(actor, existing);
  evaluateRetentionPolicy(context, existing);
  const workbook = new ExcelJS.Workbook(); await workbook.xlsx.load(buffer as never);
  const hoja = workbook.worksheets[0].name;
  const fileHash = createHash('sha256').update(buffer).digest('hex');
  const requestHash = digest([fileHash, validation.nombreArchivo, actor.id, RETENTION_POLICY_VERSION]);
  const bridge = db.collection('solicitudesImportacion').doc(requestId);
  const linked = (await bridge.get()).data()?.importacionId || requestId;
  const ref = importRef(linked);
  const groups = new Map<string, PreviewRow[]>();
  for (const row of registrosValidos) { const key = patientKey(row); const group = groups.get(key) || []; group.push(row); groups.set(key, group); }
  const stamp = now();
  await db.runTransaction(async tx => {
    await actorIn(tx, actor);
    const alias = await tx.get(bridge);
    if (alias.exists && alias.data()!.importacionId !== linked) fail('IMPORT_IDEMPOTENCY_CONFLICT', 'Cambió el destino de esta solicitud. Reintenta.');
    const previous = await tx.get(ref);
    if (previous.exists) { if (previous.data()!.huellaSolicitud !== requestHash) fail('IMPORT_IDEMPOTENCY_CONFLICT', 'La solicitud corresponde a otro archivo o usuario.'); return; }
    if (!alias.exists) tx.create(bridge, { importacionId: linked });
    tx.create(ref, { id: linked, nombreArchivo: validation.nombreArchivo, fechaImportacion: stamp, usuarioId: actor.id, usuario: { nombre: actor.nombre, username: actor.username }, huellaSolicitud: requestHash, huellaArchivo: fileHash, hoja, versionPolitica: RETENTION_POLICY_VERSION,
      estado: 'FALLIDA', completada: false, registrosLeidos: validation.filasLeidas, filasLeidas: validation.filasLeidas, registrosNuevos: 0, registrosActualizados: 0, registrosSinCambios: 0, registrosConError: new Set(validation.errores.map(e => e.numeroFila)).size,
      registrosInvalidos: new Set(validation.errores.map(e => e.numeroFila)).size, registrosPendientesRevision: 0, registrosRepetidosOmitidos: 0 });
  });
  const completed = (await ref.get()).data()!;
  if (completed.completada) { const { huellaSolicitud, huellaArchivo, ...result } = completed; return { ...result, errores: validation.errores }; }
  // Stable IDs make interrupted validation-error persistence repeatable. These
  // records contain row numbers/codes/messages, never copies of source cells.
  for (let offset = 0; offset < validation.errores.length; offset += 300) {
    const batch = db.batch();
    validation.errores.slice(offset, offset + 300).forEach((error, index) => batch.set(ref.collection('errores').doc(String(offset + index)), { ...error }));
    await batch.commit();
  }
  for (const [key, rows] of groups) {
    const progress = ref.collection('grupos').doc(key);
    await db.runTransaction(async tx => {
      const currentActor = await actorIn(tx, actor);
      const [control, done] = await tx.getAll(ref, progress);
      if (control.data()!.huellaSolicitud !== requestHash) fail('IMPORT_IDEMPOTENCY_CONFLICT', 'La importación cambió.');
      if (done.exists || control.data()!.completada) return;
      const current = await patientSources(tx, key);
      requireImportScope(currentActor, rows); requireImportScope(currentActor, current.sources);
      const plan = evaluateRetentionPolicy({ registrosValidos: rows, validation: { errores: [] } }, current.patient ? current.sources.map(g => matchOf(g, current.patient!)) : []);
      const planned = new Map(plan.filas.map(d => [d.numeroFila, d]));
      const sources = new Map(current.sources.map(g => [g.id, g]));
      let patient = current.patient;
      const counts = { nuevo: 0, actualizado: 0, sinCambios: 0, pendiente: 0, repetida: 0 };
      const sourceWrites: { before: Guarantee | undefined; after: Guarantee }[] = [];
      const pending: RetainedRow[] = [];
      const outcomes: Record<string, Outcome> = {};
      for (const row of rows) {
        const decision = planned.get(row.numeroFila)!;
        if (decision.clasificacion === 'OMITIR_REPETIDA') { counts.repetida++; outcomes[row.numeroFila] = 'repetida'; continue; }
        if (decision.clasificacion === 'PENDIENTE_REVISION') { counts.pendiente++; outcomes[row.numeroFila] = 'pendiente'; continue; }
        if (decision.clasificacion !== 'PROCESAR_NORMAL') fail('IMPORT_POLICY_CHANGED', 'No fue posible clasificar una fila.');
        const identity = normalizeIdentityRut(row.rut, row.dv);
        const oldName = patient?.nombre;
        patient = patient ? { ...patient, nombre: row.nombre.trim(), version: patient.version + (patient.nombre !== row.nombre.trim() ? 1 : 0) } : { id: key, ...identity, nombre: row.nombre.trim(), version: 1 };
        let outcome: Outcome;
        if (decision.garantiaId) {
          const before = sources.get(decision.garantiaId)!;
          const changed = before.fechaLimite !== row.fechaLimite || before.responsable !== row.responsable.trim();
          const after = changed ? { ...before, fechaLimite: row.fechaLimite, responsable: row.responsable.trim(), categoriaId: categoryId(row), version: before.version + 1, updatedAt: stamp } : before;
          if (changed) { sourceWrites.push({ before, after }); sources.set(after.id, after); }
          outcome = changed || oldName !== row.nombre.trim() ? 'actualizado' : 'sinCambios';
        } else {
          const after = createGuarantee(row, key);
          sources.set(after.id, after); sourceWrites.push({ before: undefined, after }); outcome = 'nuevo';
        }
        counts[outcome]++; outcomes[row.numeroFila] = outcome;
      }
      // Evidence is captured against the final in-memory patient plan, before
      // writes, including permitted changes to other families of this patient.
      for (const row of rows) if (planned.get(row.numeroFila)!.clasificacion === 'PENDIENTE_REVISION') {
        const decision = planned.get(row.numeroFila)! as { motivos: string[] };
        const evidence = [...sources.values()].filter(g => familyId(g) === familyId(row)).sort((a, b) => a.id.localeCompare(b.id));
        pending.push({ id: stableId([linked, hoja, row.numeroFila]), importacionId: linked, hoja, numeroFila: row.numeroFila, datosValidados: row, motivos: decision.motivos, versionPolitica: RETENTION_POLICY_VERSION, huellaDatos: digest(row), estado: 'PENDIENTE', version: 1, createdAt: stamp, evidenciasOriginales: evidence, pacienteOriginal: patient || null, garantiaResultadoId: null, resolucionId: null });
      }
      // Firestore callbacks may run again. Only document operations follow this
      // point; every operation belongs to this single patient transaction.
      if (patient && (!current.patient || digest(patient) !== digest(current.patient))) indexPatient(tx, patient, current.patient);
      for (const { before, after } of sourceWrites) projectGuarantee(tx, before, after);
      for (const row of pending) tx.create(retainedRef(row.id), row);
      touchPatient(tx, key);
      tx.create(progress, { outcomes, versionPolitica: RETENTION_POLICY_VERSION });
      const previous = control.data()!;
      tx.update(ref, { registrosNuevos: previous.registrosNuevos + counts.nuevo, registrosActualizados: previous.registrosActualizados + counts.actualizado, registrosSinCambios: previous.registrosSinCambios + counts.sinCambios, registrosPendientesRevision: previous.registrosPendientesRevision + counts.pendiente, registrosRepetidosOmitidos: previous.registrosRepetidosOmitidos + counts.repetida });
    });
  }
  await db.runTransaction(async tx => {
    await actorIn(tx, actor);
    const saved = (await tx.get(ref)).data()!;
    const progress = await tx.get(ref.collection('grupos'));
    if (progress.size !== groups.size) fail('IMPORT_INCOMPLETE', 'Reintenta con el mismo archivo e identificador.', 503);
    const observations = saved.registrosConError + saved.registrosPendientesRevision;
    const successes = saved.registrosNuevos + saved.registrosActualizados + saved.registrosSinCambios;
    tx.update(ref, { completada: true, estado: !observations ? 'COMPLETADA' : successes + saved.registrosPendientesRevision > 0 ? 'COMPLETADA_CON_OBSERVACIONES' : 'FALLIDA' });
  });
  const saved = (await ref.get()).data()!;
  const { huellaSolicitud, huellaArchivo, ...result } = saved;
  return { ...result, errores: validation.errores };
}
export async function installImports(app: FastifyInstance) {
  async function uploaded(req: FastifyRequest) {
    if (!allowed(req.actor!)) fail('FORBIDDEN', 'No tienes permiso para importar.', 403);
    const file = await req.file(); if (!file || file.fieldname !== 'archivo') fail('FILE_REQUIRED', 'Adjunta el archivo en el campo archivo.', 400);
    return { buffer: await file.toBuffer(), filename: file.filename };
  }
  app.post('/api/importaciones/validar', async req => { const file = await uploaded(req); const context = await parseWorkbookForImport(file.buffer, file.filename); requireImportScope(req.actor!, context.registrosValidos); return { data: { ...context.validation, vistaPrevia: context.validation.vistaPrevia.map(({numeroFila}) => ({numeroFila})) } }; });
  app.post('/api/importaciones/comparar', async req => { const file = await uploaded(req); return { data: await previewWorkbookComparison(file.buffer, file.filename, async rows => { requireImportScope(req.actor!, rows); const values = await candidates(rows); requireImportScope(req.actor!, values); return values; }) }; });
  app.post('/api/importaciones', async (req, reply) => {
    const file = await uploaded(req), id = z.uuid().parse(req.headers['x-import-request-id'] || randomUUID());
    return reply.code(201).send({ data: await importFile(file.buffer, file.filename, req.actor!, id) });
  });
  app.get('/api/importaciones', async req => {
    const { page, limit } = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).parse(req.query);
    const base = db.collection('importaciones').orderBy('fechaImportacion', 'desc').orderBy('id');
    if (restrictedClinicalAccess(req.actor!)) {
      const result = scopedPagination(await scopedRows(base, async rows => rows.map(row => row.usuarioId === req.actor!.id)), page, limit);
      return { data: result.rows.map(({huellaSolicitud,huellaArchivo,...data}) => data), pagination: result.pagination };
    }
    let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined, result: FirebaseFirestore.QuerySnapshot | undefined;
    for (let current = 1; current <= page; current++) { result = await (cursor ? base.startAfter(cursor) : base).limit(limit).get(); if (result.empty) break; cursor = result.docs.at(-1); }
    const total = (await base.count().get()).data().count;
    return { data: (result?.docs || []).map(d => { const { huellaSolicitud, huellaArchivo, ...data } = d.data(); return data; }), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  });
}

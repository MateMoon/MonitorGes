import { randomUUID } from 'node:crypto';
import { FieldValue, FieldPath, type Transaction, type Query, type DocumentData } from 'firebase-admin/firestore';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { readMany, db, digest, fail } from './platform.js';
import { actorIn, type User } from './auth.js';
import { normalizeIdentityRut, normalizeIdentityText as normalize } from '../../backend/src/modules/importaciones/identity-normalization.js';
import { matchesAssignmentRules } from '../../backend/src/modules/garantias/assignment-rules.js';
import { decideManagement, actionSchema, stateChangeSchema, reopenSchema, type ManagementState, type ManagementCommand } from '../../backend/src/modules/garantias/management.js';
import { listQuerySchema } from '../../backend/src/modules/garantias/schema.js';
import { getDaysRemaining, getGuaranteeStatus } from '../../backend/src/modules/garantias/status.js';

export type Patient = { id: string; rutNumero: string; dv: string; nombre: string; version: number };
export type Guarantee = {
  id: string; pacienteId: string; problemaSalud: string; nombreGarantia: string; responsable: string;
  fechaInicio: string; fechaLimite: string; createdAt: string; updatedAt: string; categoriaId: string;
  estadoGestion: ManagementState; revisionGestion: number; version: number;
  gestionadaAt: string | null; gestionadaPor: { id: string; nombre: string } | null;
};
export const now = () => new Date().toISOString();
export function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
export const guaranteeRef = (id: string) => db.collection('garantias').doc(id);
export const patientRef = (id: string) => db.collection('pacientes').doc(id);
export const patientKey = (row: { rut: string; dv: string }) => digest(normalizeIdentityRut(row.rut, row.dv));
export const canRead = (actor: User, guarantee: Guarantee) => actor.rol !== 'LECTOR' || matchesAssignmentRules(guarantee, actor.reglasAsignacion);
export const categoryId = (row: Pick<Guarantee, 'problemaSalud' | 'responsable' | 'nombreGarantia'>) => digest([row.problemaSalud.trim(), row.responsable.trim(), row.nombreGarantia.trim()]);
export const familyId = (row: { problemaSalud: string; nombreGarantia: string }) => digest([normalize(row.problemaSalud), normalize(row.nombreGarantia)]);
export const matchOf = (g: Guarantee, p: Patient) => ({ id: g.id, rut: p.rutNumero, dv: p.dv, problemaSalud: g.problemaSalud, nombreGarantia: g.nombreGarantia, fechaInicio: g.fechaInicio, fechaLimite: g.fechaLimite, responsable: g.responsable });

export async function patientSources(tx: Transaction, id: string) {
  // Every source or management writer reads and increments this patient
  // version. Concurrent insertions into an empty family also conflict.
  const ref = patientRef(id);
  const patient = (await tx.get(ref)).data() as Patient | undefined;
  const sources = (await tx.get(db.collection('garantias').where('pacienteId', '==', id))).docs.map(d => d.data() as Guarantee);
  return { patient, sources, guard: db.collection('controlesPaciente').doc(id), guardSnapshot: await tx.get(db.collection('controlesPaciente').doc(id)) };
}
export function touchPatient(tx: Transaction, id: string) { tx.set(db.collection('controlesPaciente').doc(id), { version: FieldValue.increment(1) }, { merge: true }); }

/** Called only after ALL transaction reads; no source documents are duplicated
 * in these projections. Dates remain civil strings, avoiding timezone shifts. */
export function projectGuarantee(tx: Transaction, before: Guarantee | undefined, after: Guarantee) {
  const stat = (g: Guarantee) => db.collection('estadisticas').doc(digest([g.categoriaId, g.fechaLimite, g.estadoGestion]));
  const beforeRef = before ? stat(before) : undefined, afterRef = stat(after);
  if (beforeRef?.path !== afterRef.path) {
    if (before && beforeRef) tx.set(beforeRef, { cantidad: FieldValue.increment(-1) }, { merge: true });
    tx.set(afterRef, { categoriaId: after.categoriaId, fechaLimite: after.fechaLimite, estadoGestion: after.estadoGestion, cantidad: FieldValue.increment(1) }, { merge: true });
  }
  tx.set(db.collection('categorias').doc(after.categoriaId), { id: after.categoriaId, problemaSalud: after.problemaSalud, responsable: after.responsable, nombreGarantia: after.nombreGarantia });
  tx.set(guaranteeRef(after.id), after);
  tx.set(db.collection('controles').doc('catalogo'), { version: FieldValue.increment(1) }, { merge: true });
}
export function createGuarantee(row: { problemaSalud: string; nombreGarantia: string; responsable: string; fechaInicio: string; fechaLimite: string }, pacienteId: string, id = randomUUID()): Guarantee {
  const stamp = now();
  return { id, pacienteId, problemaSalud: row.problemaSalud.trim(), nombreGarantia: row.nombreGarantia.trim(), responsable: row.responsable.trim(), fechaInicio: row.fechaInicio, fechaLimite: row.fechaLimite,
    categoriaId: categoryId(row), version: 1, revisionGestion: 0, estadoGestion: 'SIN_GESTION', gestionadaAt: null, gestionadaPor: null, createdAt: stamp, updatedAt: stamp };
}
export function viewGuarantee(g: Guarantee, patient: Patient, day = today()) {
  return { ...g, paciente: { id: patient.id, rut: `${patient.rutNumero}-${patient.dv}`, nombre: patient.nombre }, diasRestantes: getDaysRemaining(g.fechaLimite, day), estado: getGuaranteeStatus(g.fechaLimite, day) };
}
export async function hydrate(rows: Guarantee[], day = today()) {
  const ids = [...new Set(rows.map(g => g.pacienteId))];
  if (!ids.length) return [];
  const patients = new Map((await db.getAll(...ids.map(patientRef))).map(d => [d.id, d.data() as Patient]));
  return rows.map(g => { const p = patients.get(g.pacienteId); if (!p) fail('REFERENCE_INTEGRITY', 'No fue posible reconstruir la garantía.', 500); return viewGuarantee(g, p, day); });
}
export async function categoriesFor(actor: User) {
  const rows = (await db.collection('categorias').get()).docs.map(d => d.data() as Pick<Guarantee, 'id' | 'problemaSalud' | 'nombreGarantia' | 'responsable'>);
  return rows.filter(row => actor.rol !== 'LECTOR' || matchesAssignmentRules(row, actor.reglasAsignacion));
}
export async function statistics(actor: User) {
  return db.runTransaction(async tx => {
    const current = await actorIn(tx, actor, 'authenticated');
    const categories = (await tx.get(db.collection('categorias'))).docs.map(d => d.data() as Pick<Guarantee, 'id' | 'problemaSalud' | 'nombreGarantia' | 'responsable'>).filter(c => current.rol !== 'LECTOR' || matchesAssignmentRules(c, current.reglasAsignacion));
    const allowed = new Set(categories.map(c => c.id));
    const groups = (await tx.get(db.collection('estadisticas'))).docs.map(d => d.data()).filter(d => allowed.has(d.categoriaId) && d.cantidad > 0);
    return { categories, groups };
  }, { readOnly: true });
}

// One private search document per patient and field. Small n-grams preselect
// candidates; the full substring is then verified on the server. This avoids
// writing one document per character while preserving substring semantics.
function searchTokens(text: string) {
  const tokens = new Set<string>();
  for (let i = 0; i < text.length; i++) for (let n = 1; n <= 3 && i + n <= text.length; n++) tokens.add(text.slice(i, i + n));
  return [...tokens];
}
export function indexPatient(tx: Transaction, patient: Patient, previous?: Patient) {
  if (!previous || previous.nombre !== patient.nombre) { const texto = patient.nombre.toLocaleLowerCase('es-CL'); tx.set(db.collection('busquedaPacientes').doc(patient.id), { pacienteId: patient.id, texto, tokens: searchTokens(texto) }); }
  if (!previous) tx.set(db.collection('busquedaRut').doc(patient.id), { pacienteId: patient.id, texto: patient.rutNumero, tokens: searchTokens(patient.rutNumero) });
  tx.set(patientRef(patient.id), patient);
  tx.set(db.collection('controles').doc('catalogo'), { version: FieldValue.increment(1) }, { merge: true });
}

export async function listGuarantees(actor: User, raw: unknown) {
  const input = listQuerySchema.parse(raw), day = today();
  let categories = await categoriesFor(actor);
  categories = categories.filter(c => (!input.responsable || c.responsable.toLowerCase() === input.responsable.toLowerCase()) && (!input.problemaSalud || c.problemaSalud.toLowerCase() === input.problemaSalud.toLowerCase()) && (!input.nombreGarantia || c.nombreGarantia.toLowerCase() === input.nombreGarantia.toLowerCase()));
  let patients: string[] | undefined;
  if (input.nombre) {
    const term = input.nombre.toLocaleLowerCase('es-CL');
    patients = [...new Set((await db.collection('busquedaPacientes').where('tokens', 'array-contains', term.slice(0,3)).get()).docs.filter(d => d.data().texto.includes(term)).map(d => d.data().pacienteId as string))];
  }
  if (input.rut) {
    const normalized = normalizeIdentityRut(input.rut, '').rutNumero;
    let ids = (await db.collection('busquedaRut').where('tokens', 'array-contains', normalized.slice(0,3)).get()).docs.filter(d => d.data().texto.includes(normalized)).map(d => d.data().pacienteId as string);
    if (input.rut.includes('-')) {
      const identity = normalizeIdentityRut(input.rut, '');
      const checked = ids.length ? await db.getAll(...[...new Set(ids)].map(patientRef)) : [];
      ids = checked.filter(p => p.data()?.rutNumero === identity.rutNumero && p.data()?.dv === identity.dv).map(p => p.id);
    }
    patients = patients ? patients.filter(id => ids.includes(id)) : [...new Set(ids)];
  }
  if (!categories.length || patients?.length === 0) return { data: [], pagination: { page: input.page, limit: input.limit, total: 0, totalPages: 0 } };
  const wantedStates = input.estado ? [...new Set((Array.isArray(input.estado) ? input.estado : input.estado.split(',')).map(v => v.trim().toLowerCase()))] : [];
  const shift = (days: number) => new Date(Date.parse(day + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  const bounds: Record<string, [string | undefined, string | undefined]> = { vencida: [undefined, shift(-1)], critica: [day, shift(7)], proxima: [shift(8), shift(15)], atencion: [shift(16), shift(30)], normal: [shift(31), undefined] };
  const rawRanges = (wantedStates.length ? wantedStates.map(state => bounds[state]) : [[undefined, undefined]]).map(([from, until]) => ({
    from: [from, input.fechaLimiteDesde].filter(Boolean).sort().at(-1), until: [until, input.fechaLimiteHasta].filter(Boolean).sort().at(0),
  })).filter(r => !r.from || !r.until || r.from <= r.until);
  // The status intervals are disjoint; adjacent selections are one continuous
  // interval after intersecting with the user's inclusive date filter.
  const ranges: typeof rawRanges = [];
  for (const range of rawRanges.sort((a, b) => (a.from || '').localeCompare(b.from || ''))) {
    const last = ranges.at(-1);
    const nextDay = last?.until ? new Date(Date.parse(last.until + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10) : undefined;
    if (last && (!last.until || !range.from || range.from <= nextDay!)) last.until = !last.until || !range.until ? undefined : [last.until, range.until].sort().at(-1);
    else ranges.push({ ...range });
  }
  const states = input.estadoGestion ? [input.estadoGestion] : input.soloPendientes ? ['SIN_GESTION', 'EN_GESTION', 'PENDIENTE_RESOLUCION'] : [undefined];
  if (input.soloPendientes && input.estadoGestion === 'CUMPLIDA') return { data: [], pagination: { page: input.page, limit: input.limit, total: 0, totalPages: 0 } };
  const plans: Query<DocumentData>[] = [];
  const partitions = patients ? Array.from({ length: Math.ceil(patients.length / 30) }, (_, i) => patients!.slice(i * 30, (i + 1) * 30)) : [undefined];
  for (const cat of categories) for (const group of partitions) for (const range of ranges) for (const state of states) {
    let q: Query<DocumentData> = db.collection('garantias').where('categoriaId', '==', cat.id);
    if (group) q = q.where('pacienteId', 'in', group);
    if (state) q = q.where('estadoGestion', '==', state);
    if (range.from) q = q.where('fechaLimite', '>=', range.from);
    if (range.until) q = q.where('fechaLimite', '<=', range.until);
    if ((range.from || range.until) && input.sort !== 'fechaLimite') q = q.where(input.sort, '>=', '');
    plans.push(q);
  }
  const catalogRef = db.collection('controles').doc('catalogo');
  const version = (await catalogRef.get()).data()?.version || 0;
  const total = (await readMany(plans.map(query => ({ query, count: true })))).reduce((sum, s) => sum + s.data().count, 0);
  const { page, ...criteria } = input;
  const cursorRef = (p: number) => db.collection('cursores').doc(digest([actor.id, actor.authEpoch, version, criteria, day, p]));
  let cursor: { value: string; fechaLimite: string; id: string } | undefined;
  if (page > 1) cursor = (await cursorRef(page - 1).get()).data()?.cursor;
  // Direct jumps traverse bounded pages with startAfter. No offset or download
  // of a complete matching clinical collection is used for pagination.
  let rows: Guarantee[] = [];
  const firstPage = cursor ? page : 1;
  for (let current = firstPage; current <= page; current++) {
    const chunks = await Promise.all(plans.map(async base => {
      let q = base.orderBy(input.sort, input.order);
      if (input.sort !== 'fechaLimite') q = q.orderBy('fechaLimite', input.order);
      q = q.orderBy(FieldPath.documentId(), input.order).limit(input.limit);
      if (cursor) q = input.sort === 'fechaLimite' ? q.startAfter(cursor.value, cursor.id) : q.startAfter(cursor.value, cursor.fechaLimite, cursor.id);
      return (await q.get()).docs.map(d => d.data() as Guarantee);
    }));
    rows = chunks.flat().sort((a, b) => (a[input.sort].localeCompare(b[input.sort]) || a.fechaLimite.localeCompare(b.fechaLimite) || a.id.localeCompare(b.id)) * (input.order === 'asc' ? 1 : -1)).slice(0, input.limit);
    const last = rows.at(-1);
    if (!last) break;
    cursor = { value: last[input.sort], fechaLimite: last.fechaLimite, id: last.id };
    await cursorRef(current).set({ cursor, expiraAt: Date.now() + 3600000 });
  }
  if (((await catalogRef.get()).data()?.version || 0) !== version) fail('STALE_QUERY', 'El catálogo cambió durante la consulta. Reintenta.');
  return { data: await hydrate(rows, day), pagination: { page: input.page, limit: input.limit, total, totalPages: Math.ceil(total / input.limit) } };
}

/** Authenticated categories from this request's statistics snapshot only.
 * One state and <=20 category IDs: <=20 disjunctions and <=100
 * DNF components (3 filters + 2 orders per branch); no counts/cursors. */
export async function urgentGuarantees(categories: { id: string }[], day: string, limit = 8) {
  const until = new Date(Date.parse(day + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10);
  const queries: any[] = [];
  for (let i = 0; i < categories.length; i += 20) {
    const ids = categories.slice(i, i + 20).map(c => c.id);
    for (const state of ['SIN_GESTION', 'EN_GESTION', 'PENDIENTE_RESOLUCION']) {
      const query = db.collection('garantias').where('categoriaId', 'in', ids).where('estadoGestion', '==', state)
        .where('fechaLimite', '<=', until).orderBy('fechaLimite').orderBy(FieldPath.documentId()).limit(limit);
      queries.push({query});
    }
  }
  const chunks = (await readMany(queries)).map((rows: any) => rows.docs.map((d: any) => d.data() as Guarantee));
  return hydrate(chunks.flat().sort((a, b) => a.fechaLimite.localeCompare(b.fechaLimite) || a.id.localeCompare(b.id)).slice(0, limit), day);
}

export async function manage(id: string, actor: User, command: ManagementCommand) {
  const eventId = randomUUID(), stamp = now();
  return db.runTransaction(async tx => {
    const currentActor = await actorIn(tx, actor);
    const before = (await tx.get(guaranteeRef(id))).data() as Guarantee | undefined;
    if (!before) fail('NOT_FOUND', 'Garantía inexistente.', 404);
    await patientSources(tx, before.pacienteId);
    const sequenceRef = db.collection('controles').doc('eventos');
    const sequence = ((await tx.get(sequenceRef)).data()?.ultimaSecuencia || 0) + 1;
    if (command.revisionGestion !== before.revisionGestion) fail('STALE_MANAGEMENT', 'La gestión cambió. Recarga el detalle.');
    const decision = decideManagement(before.estadoGestion, command);
    const after = { ...before, estadoGestion: decision.estado, revisionGestion: before.revisionGestion + 1, gestionadaAt: stamp, gestionadaPor: { id: currentActor.id, nombre: currentActor.nombre } };
    const event = { id: eventId, garantiaId: id, usuarioId: actor.id, autorNombre: currentActor.nombre, secuencia: sequence, tipo: decision.tipo, tipoActuacion: decision.tipoActuacion, comentario: decision.comentario, respaldo: decision.respaldo, estadoAnterior: before.estadoGestion, estadoNuevo: after.estadoGestion, createdAt: stamp };
    projectGuarantee(tx, before, after); touchPatient(tx, before.pacienteId);
    tx.create(db.collection('eventos').doc(eventId), event);
    tx.set(sequenceRef, { ultimaSecuencia: sequence });
    return { gestionadaAt: stamp, gestionadaPor: after.gestionadaPor, estadoGestion: after.estadoGestion, revisionGestion: after.revisionGestion, evento: event };
  });
}
export async function installClinical(app: FastifyInstance) {
  app.get('/api/garantias', async req => listGuarantees(req.actor!, req.query));
  app.post('/api/garantias/buscar', async req => listGuarantees(req.actor!, req.body));
  app.get('/api/garantias/opciones-filtros', async req => {
    const cats = await categoriesFor(req.actor!);
    const distinct = (field: 'responsable' | 'problemaSalud' | 'nombreGarantia') => [...new Set(cats.map(c => c[field]))].sort();
    return { data: { responsables: distinct('responsable'), problemasSalud: distinct('problemaSalud'), nombresGarantia: distinct('nombreGarantia') } };
  });
  app.get<{ Params: { id: string } }>('/api/garantias/:id', async req => {
    const id = z.string().min(1).max(100).regex(/^[\w-]+$/).parse(req.params.id);
    const g = (await guaranteeRef(id).get()).data() as Guarantee | undefined;
    if (!g || !canRead(req.actor!, g)) fail('NOT_FOUND', 'Garantía inexistente.', 404);
    const events = (await db.collection('eventos').where('garantiaId', '==', id).orderBy('createdAt', 'desc').orderBy('secuencia', 'desc').get()).docs.map(d => d.data());
    return { data: { ...(await hydrate([g]))[0], eventos: events } };
  });
  app.post<{ Params: { id: string } }>('/api/garantias/:id/gestion', async req => ({ data: await manage(z.uuid().parse(req.params.id), req.actor!, { operacion: 'actuacion', ...actionSchema.parse(req.body) }) }));
  app.post<{ Params: { id: string } }>('/api/garantias/:id/estado-gestion', async req => ({ data: await manage(z.uuid().parse(req.params.id), req.actor!, { operacion: 'estado', ...stateChangeSchema.parse(req.body) }) }));
  app.post<{ Params: { id: string } }>('/api/garantias/:id/reabrir', async req => ({ data: await manage(z.uuid().parse(req.params.id), req.actor!, { operacion: 'reabrir', ...reopenSchema.parse(req.body) }) }));
}

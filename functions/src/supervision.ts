import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { FieldValue, FieldPath } from 'firebase-admin/firestore';
import { readMany, db, digest, fail } from './platform.js';
import { actorIn, allowed, userRef, type User } from './auth.js';
import { categoriesFor, guaranteeRef, hydrate, urgentGuarantees, now, statistics, today, type Guarantee } from './clinical.js';
import { matchesAssignmentRules, readAssignmentRules } from '../../backend/src/modules/garantias/assignment-rules.js';
import { normalizeIdentityText } from '../../backend/src/modules/importaciones/identity-normalization.js';
import { assignmentRulesSchema } from '../../backend/src/modules/usuarios/schema.js';
import { getDaysRemaining, getGuaranteeStatus } from '../../backend/src/modules/garantias/status.js';
import { canReadClinical, restrictedClinicalAccess } from './clinical-access.js';
import { scopedRows } from './scoped-query.js';

function supervisor(actor: User) { if (!allowed(actor, true)) fail('FORBIDDEN', 'Supervisión SOME requiere ADMIN o COORDINADOR_SOME.', 403); }
const staff = (u: User) => ({ id: u.id, nombre: u.nombre, rol: u.rol, activo: u.activo, reglasAsignacion: u.reglasAsignacion, revision: digest([u.id, u.revision, u.reglasAsignacion]) });
async function snapshot<T>(read: () => Promise<T>) {
  const day = today();
  const refs = ['catalogo','usuarios'].map(id => db.collection('controles').doc(id));
  const before = (await db.getAll(...refs)).map(d => d.data()?.version || 0);
  const result = await read();
  const after = (await db.getAll(...refs)).map(d => d.data()?.version || 0);
  if (digest(before) !== digest(after) || today() !== day) fail('SNAPSHOT_CHANGED', 'Los datos cambiaron durante la consulta. Reintenta.');
  return result;
}
export async function assignmentOptions(actor: User) {
  const cats = await categoriesFor(actor);
  const options = (key: 'problemaSalud' | 'responsable' | 'nombreGarantia') => [...new Map(cats.map(c => [normalizeIdentityText(c[key]), { claveNormalizada: normalizeIdentityText(c[key]), nombre: c[key] }])).values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return { problemasSalud: options('problemaSalud'), establecimientos: options('responsable'), tiposGarantia: options('nombreGarantia') };
}
export async function dashboard(actor: User) {
  const day = today(), { groups, categories } = await statistics(actor);
  const conteosPorEstado = { vencida: 0, critica: 0, proxima: 0, atencion: 0, normal: 0 };
  const conteosPorGestion = { SIN_GESTION: 0, EN_GESTION: 0, PENDIENTE_RESOLUCION: 0, CUMPLIDA: 0 };
  let total = 0;
  for (const g of groups) { total += g.cantidad; conteosPorGestion[g.estadoGestion as keyof typeof conteosPorGestion] += g.cantidad; if (g.estadoGestion !== 'CUMPLIDA') conteosPorEstado[getGuaranteeStatus(g.fechaLimite, day)] += g.cantidad; }
  const urgent = await urgentGuarantees(categories, day);
  const latest = restrictedClinicalAccess(actor) ? (await scopedRows(db.collection('importaciones').orderBy('fechaImportacion', 'desc'), async rows => rows.map(row => row.usuarioId === actor.id), 1))[0] : (await db.collection('importaciones').orderBy('fechaImportacion', 'desc').limit(1).get()).docs[0]?.data();
  return { total, totalPendientes: total - conteosPorGestion.CUMPLIDA, conteosPorEstado, conteosPorGestion, garantiasUrgentes: urgent, ultimaImportacion: latest ? { id: latest.id, nombreArchivo: latest.nombreArchivo, fechaImportacion: latest.fechaImportacion, estado: latest.estado, registrosLeidos: latest.registrosLeidos, registrosConError: latest.registrosConError } : null };
}
export async function summary(actor: User) {
  supervisor(actor);
  const day = today(), { categories, groups } = await statistics(actor);
  const users = (await db.collection('usuarios').where('activo', '==', true).get()).docs.map(d => d.data() as User);
  const professionals = users.filter(u => u.reglasAsignacion.length > 0);
  if (professionals.some(u => readAssignmentRules(u.reglasAsignacion)?.length !== u.reglasAsignacion.length)) fail('INVALID_ASSIGNMENTS', 'Hay reglas de responsabilidad inválidas.', 503);
  const byCategory = new Map(categories.map(c => [c.id, c]));
  const matched = new Map(categories.map(c => [c.id, professionals.filter(u => matchesAssignmentRules(c, u.reglasAsignacion))]));
  const indicadores = { totalGarantias: 0, pendientesResolucion: 0, enGestion: 0, cumplidas: 0, vencidasNoCumplidas: 0, proximas15DiasNoCumplidas: 0 };
  const cobertura = { sinProfesional: 0, unProfesional: 0, variosProfesionales: 0, sinProfesionalNoCumplidas: 0 };
  const problems = new Map<string, number>(), establishments = new Map<string, number>(), staffCounts = new Map<string, number>();
  for (const g of groups) {
    const category = byCategory.get(g.categoriaId)!;
    const assigned = matched.get(g.categoriaId)!;
    const n = g.cantidad as number;
    indicadores.totalGarantias += n;
    if (g.estadoGestion === 'PENDIENTE_RESOLUCION') indicadores.pendientesResolucion += n;
    if (g.estadoGestion === 'EN_GESTION') indicadores.enGestion += n;
    if (g.estadoGestion === 'CUMPLIDA') indicadores.cumplidas += n;
    if (!assigned.length) cobertura.sinProfesional += n; else if (assigned.length === 1) cobertura.unProfesional += n; else cobertura.variosProfesionales += n;
    if (g.estadoGestion === 'CUMPLIDA') continue;
    const days = getDaysRemaining(g.fechaLimite, day);
    if (days < 0) indicadores.vencidasNoCumplidas += n;
    if (days >= 0 && days <= 15) indicadores.proximas15DiasNoCumplidas += n;
    if (!assigned.length) cobertura.sinProfesionalNoCumplidas += n;
    problems.set(category.problemaSalud, (problems.get(category.problemaSalud) || 0) + n);
    establishments.set(category.responsable, (establishments.get(category.responsable) || 0) + n);
    assigned.forEach(u => staffCounts.set(u.id, (staffCounts.get(u.id) || 0) + n));
  }
  const candidates: { g: Guarantee; priority: number }[] = [];
  for (const uncovered of [false, true]) for (let offset = 0; ; offset += 20) {
    // Each category supplies a bounded set for each disjoint priority bucket.
    const grouped = categories.filter(c => (matched.get(c.id)!.length === 0) === uncovered).slice(offset, offset + 20);
    if (!grouped.length) break;
    const isUncovered = uncovered;
    for (const state of ['SIN_GESTION', 'EN_GESTION', 'PENDIENTE_RESOLUCION']) {
      let query = db.collection('garantias').where('categoriaId', 'in', grouped.map(c => c.id)).where('estadoGestion', '==', state);
      if (!isUncovered) query = query.where('fechaLimite', '<=', new Date(Date.parse(day + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10));
      const rows = await query.orderBy('fechaLimite').orderBy(FieldPath.documentId()).limit(10).get();
      rows.docs.forEach(d => { const g = d.data() as Guarantee, days = getDaysRemaining(g.fechaLimite, day); const priority = days < 0 ? 1 : days <= 7 ? 2 : isUncovered ? 3 : 0; if (priority) candidates.push({ g, priority }); });
    }
  }
  const top = candidates.sort((a, b) => a.priority - b.priority || a.g.fechaLimite.localeCompare(b.g.fechaLimite) || a.g.id.localeCompare(b.g.id)).slice(0, 10);
  const hydrated = await hydrate(top.map(v => v.g), day);
  const prioritarios = hydrated.map((g, i) => {
    const assigned = matched.get(g.categoriaId)!;
    return { id: g.id, paciente: { nombre: g.paciente.nombre }, problemaSalud: g.problemaSalud, nombreGarantia: g.nombreGarantia, establecimiento: g.responsable, fechaLimite: g.fechaLimite, estadoGestion: g.estadoGestion, estadoVencimiento: g.estado, diasRestantes: g.diasRestantes,
      cantidadProfesionalesCoincidentes: assigned.length, profesionalesCoincidentes: assigned.map(u => ({ usuarioId: u.id, nombre: u.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.usuarioId.localeCompare(b.usuarioId)),
      motivosPrioridad: [...(g.diasRestantes < 0 ? ['VENCIDA'] : g.diasRestantes <= 7 ? ['CRITICA'] : []), ...(!assigned.length ? ['SIN_PROFESIONAL_ACTIVO'] : [])], prioridad: top[i].priority };
  });
  const sorted = (map: Map<string, number>) => [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
  return { fechaReferencia: day, zonaHoraria: 'America/Santiago', generadoAt: now(), alcance: restrictedClinicalAccess(actor) ? 'RESPONSABILIDADES' : 'GLOBAL', indicadores, cobertura,
    criteriosCobertura: { rol: 'TODOS', soloActivos: true, profesionalesActivos: users.length, profesionalesConReglasEfectivas: professionals.length },
    distribuciones: { soloNoCumplidas: true, permiteSuperposicionEntreProfesionales: true, porProblemaSalud: sorted(problems).map(([problemaSalud, cantidad]) => ({ problemaSalud, cantidad })), porEstablecimiento: sorted(establishments).map(([establecimiento, cantidad]) => ({ establecimiento, cantidad })), porProfesional: professionals.map(u => ({ usuarioId: u.id, nombre: u.nombre, cantidad: staffCounts.get(u.id) || 0 })).sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, 'es') || a.usuarioId.localeCompare(b.usuarioId)) }, prioritarios };
}
export async function activity(actor: User) {
  supervisor(actor);
  let events, reviews;
  if (restrictedClinicalAccess(actor)) {
    const filter = async (rows: FirebaseFirestore.DocumentData[], key: string) => {
      const ids = [...new Set(rows.map(r => r[key]))];
      const sources = new Map((ids.length ? await db.getAll(...ids.map(guaranteeRef)) : []).map(d => [d.id, d.data()]));
      return rows.map(r => { const g = sources.get(r[key]); return Boolean(g && canReadClinical(actor, g as Guarantee)); });
    };
    const e = await scopedRows(db.collection('eventos').orderBy('createdAt', 'desc'), rows => filter(rows, 'garantiaId'), 30);
    const r = await scopedRows(db.collection('resolucionesImportacion').orderBy('createdAt', 'desc'), rows => filter(rows, 'garantiaResultadoId'), 30);
    events = { docs: e.map(row => ({data:()=>row})) }; reviews = { docs: r.map(row => ({data:()=>row})) };
  } else [events, reviews] = await readMany([{query:db.collection('eventos').orderBy('createdAt', 'desc').limit(30)}, {query:db.collection('resolucionesImportacion').orderBy('createdAt', 'desc').limit(30)}]);
  const merged = [...events.docs.map((d: any) => ({ source: 'GESTION', data: d.data() })), ...reviews.docs.map((d: any) => ({ source: 'REVISION_IMPORTACION', data: d.data() }))].sort((a, b) => b.data.createdAt.localeCompare(a.data.createdAt) || a.source.localeCompare(b.source) || (b.data.secuencia || 0) - (a.data.secuencia || 0) || a.data.id.localeCompare(b.data.id)).slice(0, 30);
  const ids = [...new Set(merged.map(({ source, data }) => source === 'GESTION' ? data.garantiaId : data.garantiaResultadoId))];
  const guarantees = ids.length ? (await db.getAll(...ids.map(guaranteeRef))).map(d => d.data() as Guarantee) : [];
  const views = new Map((await hydrate(guarantees)).map(g => [g.id, g]));
  const fileIds = [...new Set(merged.filter(v => v.source !== 'GESTION').map(v => v.data.origen.importacionId))];
  const files = new Map((fileIds.length ? await db.getAll(...fileIds.map(id => db.collection('importaciones').doc(id))) : []).map(d => [d.id, d.data()]));
  const eventos = merged.map(({ source, data }) => {
    const view = views.get(source === 'GESTION' ? data.garantiaId : data.garantiaResultadoId)!;
    const g = view;
    const garantia = { id: g.id, paciente: { nombre: view.paciente.nombre }, problemaSalud: g.problemaSalud, nombreGarantia: g.nombreGarantia, establecimiento: g.responsable, estadoGestion: g.estadoGestion };
    if (source === 'GESTION') return { ...data, garantia };
    const file = files.get(data.origen.importacionId);
    return { id: `revision-importacion:${data.id}`, secuencia: null, tipo: 'REVISION_IMPORTACION', tipoActuacion: null, comentario: null, estadoAnterior: null, estadoNuevo: null, respaldo: null, usuarioId: data.usuario.id, autorNombre: data.usuario.nombre, createdAt: data.createdAt, garantia,
      revisionImportacion: { id: data.id, decision: data.decision, ...(data.actualizarDatos ? { actualizarDatos: true } : {}), descripcion: data.actualizarDatos ? 'Se actualizaron los datos conservando la gestión e historial' : data.decision === 'MISMA' ? 'Se conservó la garantía existente' : 'Se creó una garantía distinta', justificacion: data.justificacion, garantiaResultadoId: data.garantiaResultadoId, origen: { ...data.origen, archivo: file?.nombreArchivo || null } } };
  });
  return { generadoAt: now(), zonaHoraria: 'America/Santiago', alcance: restrictedClinicalAccess(actor) ? 'RESPONSABILIDADES' : 'GLOBAL', limite: 30, eventos };
}
export async function installSupervision(app: FastifyInstance) {
  app.get('/api/dashboard', async req => ({ data: await snapshot(() => dashboard(req.actor!)) }));
  app.get('/api/supervision/resumen', async req => ({ data: await snapshot(() => summary(req.actor!)) }));
  app.get('/api/supervision/eventos', async req => ({ data: await activity(req.actor!) }));
  app.get('/api/supervision/responsabilidades', async req => { supervisor(req.actor!); return { data: { funcionarios: (await db.collection('usuarios').where('rol', '!=', 'ADMIN').get()).docs.map(d => staff(d.data() as User)), opciones: await assignmentOptions(req.actor!) } }; });
  app.put<{ Params: { id: string } }>('/api/supervision/responsabilidades/:id', async req => {
    if (req.actor!.rol !== 'ADMIN') fail('FORBIDDEN', 'Solo ADMIN puede cambiar responsabilidades.', 403);
    const id = z.uuid().parse(req.params.id), input = z.object({ reglasAsignacion: assignmentRulesSchema, revision: z.string().regex(/^[a-f0-9]{64}$/) }).strict().parse(req.body);
    const user = await db.runTransaction(async tx => {
      await actorIn(tx, req.actor!, 'admin');
      const current = (await tx.get(userRef(id))).data() as User | undefined;
      if (!current || current.rol === 'ADMIN') fail('FORBIDDEN', 'No puedes modificar las responsabilidades de esa cuenta.', 403);
      if (current.envioEnCurso) fail('REPORT_IN_PROGRESS', 'Hay un informe en proceso. Reintenta al finalizar.');
      if (staff(current).revision !== input.revision) fail('STALE_ASSIGNMENTS', 'Las responsabilidades cambiaron. Recarga la sección.');
      const reglasAsignacion = input.reglasAsignacion.map(r => ({ problemaSalud: normalizeIdentityText(r.problemaSalud), establecimiento: normalizeIdentityText(r.establecimiento), tipoGarantia: normalizeIdentityText(r.tipoGarantia) }));
      const after = { ...current, reglasAsignacion, revision: current.revision + 1, authEpoch: current.authEpoch + 1 };
      tx.set(userRef(id), after); tx.set(db.collection('controles').doc('usuarios'), { version: FieldValue.increment(1) }, { merge: true }); return after;
    }); return { data: staff(user) };
  });
  app.get('/api/usuarios/opciones-asignacion', async req => { if (req.actor!.rol !== 'ADMIN') fail('FORBIDDEN', 'Solo ADMIN.', 403); return { data: await assignmentOptions(req.actor!) }; });
  app.get('/api/usuarios/tipos-garantia', async req => { if (req.actor!.rol !== 'ADMIN') fail('FORBIDDEN', 'Solo ADMIN.', 403); return { data: (await assignmentOptions(req.actor!)).tiposGarantia }; });
}

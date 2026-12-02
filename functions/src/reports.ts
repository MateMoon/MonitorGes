import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import type { FastifyInstance } from 'fastify';
import { db, auth, digest, environment, fail } from './platform.js';
import { actorIn, allowed, userRef, type User } from './auth.js';
import { categoriesFor, hydrate, now, type Guarantee } from './clinical.js';
import { recipientEligibility, configurationFingerprint } from './report-access.js';
import { buildGuaranteeReport, formatGuaranteeReport, type ReportMailer } from '../../backend/src/modules/notificaciones/report-service.js';
import { formatGuaranteeReportHtml } from './report-html.js';
import { isTransientEmailFailure } from '../../backend/src/modules/notificaciones/email-retry-policy.js';
import { updateEmailConfigSchema } from '../../backend/src/modules/notificaciones/email-config-schema.js';

const recipient = (u: User) => ({ ...u, tipos: u.tiposGarantia.map(t => t.claveNormalizada) });
export async function reportRows(user: User, date: string) {
  const version = (await db.collection('controles').doc('catalogo').get()).data()?.version || 0;
  const scope = user.rol === 'COORDINADOR_SOME' ? user : { ...user, rol: 'LECTOR' as const };
  const categories = await categoriesFor(scope);
  const until = new Date(Date.parse(date + 'T00:00:00Z') + 30 * 86400000).toISOString().slice(0, 10);
  const guarantees: Guarantee[] = [];
  for (const category of categories) for (const state of ['SIN_GESTION', 'EN_GESTION', 'PENDIENTE_RESOLUCION']) {
    const base = db.collection('garantias').where('categoriaId', '==', category.id).where('estadoGestion', '==', state).where('fechaLimite', '<=', until).orderBy('fechaLimite').orderBy('id');
    let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
    for (;;) { const page = await (cursor ? base.startAfter(cursor) : base).limit(100).get(); guarantees.push(...page.docs.map(d => d.data() as Guarantee)); if (page.size < 100) break; cursor = page.docs.at(-1); }
  }
  const views = await hydrate(guarantees, date);
  if (((await db.collection('controles').doc('catalogo').get()).data()?.version || 0) !== version) fail('REPORT_SNAPSHOT_CHANGED', 'Las garantías cambiaron mientras se preparaba el informe.', 503);
  return buildGuaranteeReport(views.map(g => ({ id: g.id, nombreGarantia: g.nombreGarantia, rut: g.paciente.rut, nombrePaciente: g.paciente.nombre, fechaLimite: g.fechaLimite, responsable: g.responsable })), date);
}
/** SMTP runs OUTSIDE Firestore callbacks. A persisted account reservation
 * blocks admin/rule changes while SMTP may be in flight. Abandoned reservations
 * become INCIERTO, never an automatic resend. */
export async function runReports(date: string, mailer: ReportMailer) {
  const users = (await db.collection('usuarios').get()).docs.map(d => d.data() as User);
  const result = { aceptadosSmtp: 0, fallidos: 0, omitidos: 0, aplazados: 0 };
  for (const initial of users) {
    let authEnabled = false;
    try { authEnabled = !(await auth.getUser(initial.id)).disabled; } catch { /* No delivery until Auth can be verified. */ }
    const ref = db.collection('informes').doc(digest([initial.id, date, 'diario']));
    const reservation = randomUUID();
    const claim = await db.runTransaction(async tx => {
      const [userSnap, saved] = await tx.getAll(userRef(initial.id), ref);
      const user = userSnap.data() as User, record = saved.data();
      if (user.authChangePending) return null;
      if (record && ['ACEPTADO_SMTP', 'OMITIDO', 'INCIERTO'].includes(record.estado)) return null;
      if (record?.estado === 'EN_PROCESO') {
        if (Date.now() - Date.parse(record.iniciadoAt) > 15 * 60000) { const terminal = { estado: 'INCIERTO', codigoResultado: 'INTENTO_ABANDONADO', finalizadoAt: now() }; tx.update(ref, terminal); tx.update(ref.collection('intentos').doc(String(record.intentos)), terminal); if (user.envioEnCurso === ref.id) tx.update(userRef(user.id), { envioEnCurso: null }); }
        return null;
      }
      if (user.envioEnCurso) return null;
      if (!authEnabled) return null;
      const reason = recipientEligibility(recipient(user));
      if (reason) { if (saved.exists) tx.update(ref, { estado: 'OMITIDO', codigoResultado: reason, finalizadoAt: now() }); return null; }
      const fingerprint = configurationFingerprint(recipient(user));
      if (record && record.huellaConfiguracion !== fingerprint) { tx.update(ref, { estado: 'OMITIDO', codigoResultado: 'CONFIGURACION_CAMBIADA', finalizadoAt: now() }); return null; }
      if (record && (!record.reintentable || record.intentos >= 5 || Date.now() - Date.parse(record.finalizadoAt) < 5 * 60000)) return null;
      const attempt = (record?.intentos || 0) + 1;
      const data = { id: ref.id, usuarioId: user.id, fechaInforme: date, estado: 'EN_PROCESO', destinatario: user.email, huellaConfiguracion: fingerprint, tokenReserva: reservation, intentos: attempt, iniciadoAt: now(), finalizadoAt: null, aceptadoSmtpAt: null, cantidadGarantias: 0, codigoResultado: null, reintentable: false };
      tx.set(ref, data); tx.create(ref.collection('intentos').doc(String(attempt)), { numero: attempt, estado: 'EN_PROCESO', iniciadoAt: data.iniciadoAt });
      tx.update(userRef(user.id), { envioEnCurso: ref.id });
      return { user, attempt, fingerprint };
    });
    if (!claim) { result.aplazados++; continue; }
    let outcome: Record<string, unknown>;
    let sendingStarted = false;
    try {
      const rows = await reportRows(claim.user, date);
      // Recheck authorization immediately before external delivery; all profile
      // mutation paths respect envioEnCurso until terminal state is persisted.
      const current = (await userRef(claim.user.id).get()).data() as User;
      if ((await auth.getUser(current.id)).disabled || recipientEligibility(recipient(current)) || configurationFingerprint(recipient(current)) !== claim.fingerprint) outcome = { estado: 'OMITIDO', cantidadGarantias: 0, codigoResultado: 'CONFIGURACION_CAMBIADA', reintentable: false };
      else if (!rows.length) outcome = { estado: 'OMITIDO', cantidadGarantias: 0, codigoResultado: 'SIN_GARANTIAS', reintentable: false };
      else {
        sendingStarted = true;
        const accepted = await mailer.send({ to: current.email, subject: `Informe individual de garantías GES — ${date}`, text: formatGuaranteeReport(rows, date), html: formatGuaranteeReportHtml(rows, date) });
        outcome = { estado: 'ACEPTADO_SMTP', cantidadGarantias: rows.length, codigoResultado: null, reintentable: false, messageId: accepted.messageId || null, aceptadoSmtpAt: now() };
      }
    } catch (error) {
      const e = error as { code?: string; responseCode?: number };
      // Only failures known to occur before SMTP acceptance are retryable.
      const transient = !sendingStarted || isTransientEmailFailure(e);
      const code = typeof e.code === 'string' && /^[A-Z_0-9:-]{1,80}$/.test(e.code) ? e.code : 'RESULTADO_NO_CONFIRMADO';
      outcome = { estado: transient ? 'FALLIDO' : 'INCIERTO', cantidadGarantias: 0, codigoResultado: code, reintentable: transient };
    }
    await db.runTransaction(async tx => {
      const [saved, user] = await tx.getAll(ref, userRef(claim.user.id));
      if (saved.data()?.tokenReserva !== reservation || saved.data()?.estado !== 'EN_PROCESO') return;
      const terminal = { ...outcome, finalizadoAt: now() };
      tx.update(ref, terminal); tx.update(ref.collection('intentos').doc(String(claim.attempt)), terminal);
      if (user.data()?.envioEnCurso === ref.id) tx.update(user.ref, { envioEnCurso: null });
    });
    if (outcome.estado === 'ACEPTADO_SMTP') result.aceptadosSmtp++; else if (outcome.estado === 'OMITIDO') result.omitidos++; else result.fallidos++;
  }
  return result;
}
export function smtpMailer(): ReportMailer {
  if (environment.demo) fail('SMTP_FORBIDDEN', 'Los emuladores solo admiten transporte simulado.', 503);
  const credentials = JSON.parse(process.env.SMTP_CREDENTIALS || '{}');
  if (!credentials.host || !credentials.user || !credentials.pass || !credentials.from) fail('SMTP_NOT_CONFIGURED', 'Falta configurar el secreto SMTP.', 503);
  const port = Number(credentials.port || 587);
  if (![465, 587].includes(port)) fail('SMTP_PORT', 'Utiliza SMTP cifrado en 465 o 587.', 503);
  const transport = nodemailer.createTransport({ host: credentials.host, port, secure: port === 465, requireTLS: port === 587, auth: { user: credentials.user, pass: credentials.pass }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000 });
  return { send: async message => ({ messageId: (await transport.sendMail({ ...message, from: credentials.from })).messageId }) };
}
export async function installNotifications(app: FastifyInstance) {
  const ref = db.collection('configuracion').doc('correo-global');
  app.get('/api/notificaciones/configuracion-correo', async req => { if (req.actor!.rol !== 'ADMIN') fail('FORBIDDEN', 'Solo ADMIN puede consultar la configuración global del correo.', 403); const data = (await ref.get()).data(); const emails = data?.emails || []; return { data: { emails, email: emails[0] || null, updatedAt: data?.updatedAt || null, automaticEnabled: process.env.AUTO_EMAIL_ENABLED === 'true', scheduledTime: process.env.AUTO_EMAIL_TIME || '08:00' } }; });
  app.put('/api/notificaciones/configuracion-correo', async req => {
    if (req.actor!.rol !== 'ADMIN') fail('FORBIDDEN', 'Solo ADMIN puede modificar la configuración global del correo.', 403);
    const { emails } = updateEmailConfigSchema.parse(req.body);
    await db.runTransaction(async tx => { await actorIn(tx, req.actor!, 'admin'); tx.set(ref, { emails, updatedAt: now() }); });
    return { data: { emails, email: emails[0] || null, updatedAt: now() } };
  });
  app.get('/api/notificaciones/ultimos-resultados-individuales', async req => {
    if (!allowed(req.actor!)) fail('FORBIDDEN', 'No tienes permiso.', 403);
    const users = req.actor!.rol === 'ADMIN' ? (await db.collection('usuarios').get()).docs : [{ id: req.actor!.id }];
    const data = (await Promise.all(users.map(async user => (await db.collection('informes').where('usuarioId', '==', user.id).orderBy('fechaInforme', 'desc').limit(1).get()).docs[0]?.data()))).filter(r => r && (req.actor!.rol !== 'COORDINADOR_SOME' || r.huellaConfiguracion === configurationFingerprint(recipient(req.actor!)))).map(r => ({ usuarioId: r!.usuarioId, fechaInforme: r!.fechaInforme, estado: r!.estado, aceptadoSmtpAt: r!.aceptadoSmtpAt || null, cantidadGarantias: r!.cantidadGarantias, codigoResultado: r!.codigoResultado || null }));
    return { disponible: true, automaticEnabled: process.env.AUTO_EMAIL_ENABLED === 'true', data };
  });
  app.get<{ Querystring: { fecha?: string } }>('/api/notificaciones/vista-previa-individual', async req => {
    if (!allowed(req.actor!)) fail('FORBIDDEN', 'No tienes permiso.', 403);
    const { today } = await import('./clinical.js'), date = req.query.fecha || today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) fail('INVALID_DATE', 'Fecha inválida.', 400);
    const profiles = req.actor!.rol === 'ADMIN' ? (await db.collection('usuarios').get()).docs.map(d => d.data() as User) : [req.actor!];
    const usuarios = await Promise.all(profiles.map(async (u, index) => { let motivo = recipientEligibility(recipient(u)); const garantias = motivo ? 0 : (await reportRows(u, date)).length; if (!motivo && !garantias) motivo = 'SIN_GARANTIAS_ELEGIBLES'; return { indice: index + 1, tiposAsignados: u.tiposGarantia.length, reglasAsignadas: u.reglasAsignacion.length, garantias, enviaria: !motivo, motivo }; }));
    return { data: { fechaInforme: date, usuarios, correosPrevistos: usuarios.filter(u => u.enviaria).length, garantiasEnInformes: usuarios.reduce((s,u) => s + u.garantias,0), simulacion: true, alcance: 'Elegibilidad y contenido; no simula reservas ni horario. No realiza envíos.' } };
  });
}
export async function cleanupTransient() {
  await (await import('./auth.js')).recoverAuthChange();
  for (const collection of ['sesiones', 'limitesSolicitud', 'cursores']) {
    for (let i = 0; i < 5; i++) {
      const expired = await db.collection(collection).where('expiraAt', '<=', Date.now()).limit(100).get();
      if (expired.empty) break;
      const batch = db.batch(); expired.docs.forEach(d => batch.delete(d.ref)); await batch.commit();
    }
  }
}

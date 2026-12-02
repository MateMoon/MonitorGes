import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { db, auth, digest, environment, fail } from './platform.js';
import { createSchema, updateSchema, passwordSchema } from '../../backend/src/modules/usuarios/schema.js';
import { normalizeIdentityText } from '../../backend/src/modules/importaciones/identity-normalization.js';
import type { Transaction } from 'firebase-admin/firestore';
import { PasswordProviderError, signInPassword } from './password-provider.js';
import { CLINICAL_SCOPE_POLICY } from './clinical-access.js';

export const roles = ['ADMIN', 'COORDINADOR_SOME', 'PROFESIONAL', 'LECTOR'] as const;
export type User = {
  id: string; username: string; email: string; nombre: string; nombres: string | null; apellido: string | null;
  rol: typeof roles[number]; activo: boolean; puedeCargarNominas: boolean; recibirInformeAutomatico: boolean;
  reglasAsignacion: { problemaSalud: string; establecimiento: string; tipoGarantia: string }[];
  tiposGarantia: { claveNormalizada: string; nombre: string }[]; revision: number; authEpoch: number;
  createdAt: string; ultimoAccesoAt: string | null;
  envioEnCurso?: string | null;
  authChangePending?: boolean;
};
declare module 'fastify' { interface FastifyRequest { actor: User | null; sessionExpiresAt?: number; } }
export const userRef = (id: string) => db.collection('usuarios').doc(id);
const identityRef = (value: string) => db.collection('identidadesUsuario').doc(digest(value.trim().toLowerCase()));
const cookie = (request: FastifyRequest) => request.headers.cookie?.split(';').map(v => v.trim()).find(v => v.startsWith('__session='))?.slice(10);
const sessionRef = (token: string) => db.collection('sesiones').doc(digest(token));
const clear = (reply: FastifyReply) => reply.header('Set-Cookie', '__session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' + (environment.demo ? '' : '; Secure'));
const safe = (user: User) => {
  const { id, username, email, nombre, rol, puedeCargarNominas } = user;
  return { id, username, email, nombre, rol, puedeCargarNominas, cacheScope: digest([CLINICAL_SCOPE_POLICY, id, rol, user.authEpoch, user.revision, user.reglasAsignacion]) };
};
export function allowed(actor: User, supervisors = false) {
  return actor.activo && roles.includes(actor.rol) && (supervisors ? ['ADMIN', 'COORDINADOR_SOME'].includes(actor.rol) : actor.rol !== 'LECTOR');
}
export async function actorIn(tx: Transaction, actor: User, required: 'authenticated' | 'operational' | 'supervisor' | 'admin' = 'operational') {
  const data = (await tx.get(userRef(actor.id))).data() as User | undefined;
  if (!data?.activo || data.id !== actor.id || !roles.includes(data.rol) || data.authChangePending || data.authEpoch !== actor.authEpoch || data.revision !== actor.revision || (required === 'admin' && data.rol !== 'ADMIN') || (required === 'operational' && !allowed(data)) || (required === 'supervisor' && !allowed(data, true))) fail('FORBIDDEN', 'No tienes permiso para esta operación.', 403);
  return data;
}
export async function assertClinicalActorCurrent(actor: User) {
  const current = (await userRef(actor.id).get()).data() as User | undefined;
  if (!current?.activo || current.authChangePending || current.rol !== actor.rol || current.revision !== actor.revision || current.authEpoch !== actor.authEpoch || digest(current.reglasAsignacion) !== digest(actor.reglasAsignacion)) fail('UNAUTHENTICATED', 'La autorización cambió durante la consulta. Inicia sesión nuevamente.', 401);
}
export async function requireActor(request: FastifyRequest) {
  const token = cookie(request);
  if (!token || token.length > 4096) return fail('UNAUTHENTICATED', 'Inicia sesión para continuar.', 401);
  const record = (await sessionRef(token).get()).data();
  if (!record || record.expiraAt <= Date.now()) return fail('UNAUTHENTICATED', 'La sesión expiró.', 401);
  const actor = (await userRef(record.usuarioId).get()).data() as User | undefined;
  if (!actor?.activo || actor.id !== record.usuarioId || !roles.includes(actor.rol) || actor.authChangePending || actor.authEpoch !== record.authEpoch) return fail('UNAUTHENTICATED', 'La sesión fue revocada.', 401);
  if (actor.rol === 'COORDINADOR_SOME' && record.clinicalScopePolicy !== CLINICAL_SCOPE_POLICY) return fail('UNAUTHENTICATED', 'Inicia sesión para aplicar el alcance actualizado de tus responsabilidades.', 401);
  // Firebase Auth remains the credential authority; role and revocation also
  // checked against the current profile on every endpoint.
  const account = await auth.getUser(actor.id);
  if (account.disabled || account.tokensValidAfterTime && record.authTime < Date.parse(account.tokensValidAfterTime)) return fail('UNAUTHENTICATED', 'La sesión fue revocada.', 401);
  request.actor = actor;
  request.sessionExpiresAt = record.expiraAt;
  return actor;
}
async function loginRate(ip: string, identifier: string) {
  const now = Date.now();
  const refs = [db.collection('limitesAcceso').doc(digest(['ip', ip])), db.collection('limitesAcceso').doc(digest(['pair', ip, identifier.toLowerCase()]))];
  await db.runTransaction(async tx => {
    const snaps = await tx.getAll(...refs);
    const states = snaps.map(s => s.data());
    states.forEach((s, i) => { if (s && s.hasta > now && s.intentos >= (i ? 5 : 30)) fail('RATE_LIMITED', 'Espera antes de volver a intentar.', 429); });
    refs.forEach((ref, i) => { const s = states[i]; tx.set(ref, { intentos: s && s.hasta > now ? s.intentos + 1 : 1, hasta: s && s.hasta > now ? s.hasta : now + 900000 }); });
  });
}
export async function installAuth(app: FastifyInstance) {
  app.post('/api/auth/login', async (req, reply) => {
    const input = z.object({ username: z.string().trim().min(1).max(254), password: z.string().min(1).max(1024) }).strict().parse(req.body);
    await loginRate(req.ip, input.username);
    const link = (await identityRef(input.username).get()).data();
    const actor = link ? (await userRef(link.usuarioId).get()).data() as User | undefined : undefined;
    let idToken: string;
    try { idToken = await signInPassword(actor?.email || 'missing-account@example.invalid', input.password, { demo: environment.demo, emulatorHost: process.env.FIREBASE_AUTH_EMULATOR_HOST, webApiKey: process.env.APP_WEB_API_KEY }); }
    catch (error) { if (error instanceof PasswordProviderError) fail(error.code, error.message, error.status); throw error; }
    if (!actor?.activo || actor.id !== link!.usuarioId || !roles.includes(actor.rol) || actor.authChangePending) fail('INVALID_CREDENTIALS', 'Credenciales incorrectas.', 401);
    const verified = await auth.verifyIdToken(idToken, true);
    if (verified.uid !== actor.id) fail('INVALID_CREDENTIALS', 'Credenciales incorrectas.', 401);
    const token = randomBytes(32).toString('base64url');
    const expiraAt = Date.now() + 8 * 3600000;
    await db.runTransaction(async tx => {
      const current = await actorIn(tx, actor, 'authenticated');
      const rateRefs = [db.collection('limitesAcceso').doc(digest(['ip', req.ip])), db.collection('limitesAcceso').doc(digest(['pair', req.ip, input.username.toLowerCase()]))];
      await tx.getAll(...rateRefs);
      tx.create(sessionRef(token), { usuarioId: actor.id, authEpoch: current.authEpoch, authTime: verified.auth_time * 1000, expiraAt, clinicalScopePolicy: CLINICAL_SCOPE_POLICY });
      tx.update(userRef(actor.id), { ultimoAccesoAt: new Date().toISOString() });
      rateRefs.forEach(ref => tx.set(ref, { intentos: 0, hasta: Date.now() + 900000 }));
    });
    reply.header('Set-Cookie', `__session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${environment.demo ? '' : '; Secure'}`);
    return { data: { user: safe(actor), expiresAt: new Date(expiraAt).toISOString() } };
  });
  app.get('/api/auth/me', async req => { const actor = await requireActor(req); return { data: { user: safe(actor), expiresAt: new Date(req.sessionExpiresAt!).toISOString() } }; });
  app.post('/api/auth/logout', async (req, reply) => {
    const token = cookie(req); if (token && token.length <= 4096) await sessionRef(token).delete();
    clear(reply); return reply.code(204).send();
  });
  app.get('/api/usuarios', async req => {
    const actor = req.actor!; if (actor.rol !== 'ADMIN') fail('FORBIDDEN', 'Solo ADMIN puede administrar usuarios.', 403);
    const data = (await db.collection('usuarios').orderBy('nombre').get()).docs.map(d => d.data() as User);
    return { data: data.map(({ authEpoch, ...user }) => user), resumen: { total: data.length, activos: data.filter(u => u.activo).length, informesHabilitados: data.filter(u => u.recibirInformeAutomatico).length } };
  });
  app.post('/api/usuarios', async (req, reply) => {
    if (req.actor!.rol !== 'ADMIN') fail('FORBIDDEN', 'Solo ADMIN puede crear usuarios.', 403);
    const input = createSchema.parse(req.body);
    const id = randomUUID();
    // Provision disabled; a failed Firestore commit never leaves an enabled
    // Firebase account without an authorized profile.
    await auth.createUser({ uid: id, email: input.email, password: input.password, disabled: true });
    let profileSaved = false;
    try {
      let result = await saveUser(id, { ...input, activo: false }, req.actor!); profileSaved = true;
      await auth.updateUser(id, { disabled: !result.activo });
      if (input.activo) { await auth.updateUser(id, { disabled: false }); result = await saveUser(id, input, req.actor!); }
      return reply.code(201).send({ data: result });
    } catch (error) { if (!profileSaved) { await auth.deleteUser(id); throw error; } fail('AUTH_PROVISIONING_PENDING', 'La cuenta quedó deshabilitada. Recarga la lista y reintenta su activación.', 409); }
  });
  app.put<{ Params: { id: string } }>('/api/usuarios/:id', async req => {
    const input = updateSchema.parse(req.body), id = z.uuid().parse(req.params.id);
    return { data: await changeUser(id, input, req.actor!) };
  });
  app.put<{ Params: { id: string } }>('/api/usuarios/:id/contrasena', async (req, reply) => {
    const id = z.uuid().parse(req.params.id), input = passwordSchema.parse(req.body);
    await db.runTransaction(async tx => { await actorIn(tx, req.actor!, 'admin'); const target = await tx.get(userRef(id)); if (!target.exists) fail('USER_NOT_FOUND', 'Usuario inexistente.', 404); if (target.data()!.envioEnCurso) fail('REPORT_IN_PROGRESS', 'Hay un informe en proceso. Reintenta al finalizar.'); tx.update(target.ref, { authEpoch: (target.data()!.authEpoch || 0) + 1 }); });
    await auth.updateUser(id, { password: input.password }); await auth.revokeRefreshTokens(id);
    return reply.code(204).send();
  });
}

export async function saveUser(id: string, input: z.infer<typeof createSchema> | z.infer<typeof updateSchema>, actor?: User, operationToken?: string) {
  return db.runTransaction(async tx => {
    if (actor) await actorIn(tx, actor, 'admin');
    const ref = userRef(id), guard = db.collection('controles').doc('usuarios');
    const [target, control] = await tx.getAll(ref, guard);
    const previous = target.data() as User | undefined;
    if (actor && previous?.rol === 'ADMIN' && (input.rol !== 'ADMIN' || (previous.activo && !input.activo))) fail('ADMIN_ACCESS_PROTECTED', 'No se puede quitar el perfil de administrador ni desactivar una cuenta administradora activa desde Gestión de usuarios.', 409);
    if (control.data()?.authOperation && control.data()!.authOperation.token !== operationToken) fail('AUTH_CHANGE_IN_PROGRESS', 'Hay una actualización de cuenta en proceso. Reintenta.');
    if (previous?.envioEnCurso) fail('REPORT_IN_PROGRESS', 'Hay un informe en proceso. Reintenta al finalizar.');
    if (!actor && (control.data()?.administradores || 0) > 0) fail('BOOTSTRAP_DISABLED', 'Ya existe un administrador.', 403);
    if (actor && !previous && !('username' in input)) fail('USER_NOT_FOUND', 'Usuario inexistente.', 404);
    const username = previous?.username ?? ('username' in input ? input.username : fail('INVALID_USER', 'Falta usuario.', 400));
    const email = input.email.toLowerCase();
    const links = [identityRef(username), identityRef(email)];
    const occupied = await tx.getAll(...links);
    if (occupied.some(d => d.exists && d.data()!.usuarioId !== id)) fail('DUPLICATE_USER', 'Usuario o correo ya registrado.', 409);
    const beforeAdmin = previous?.activo && previous.rol === 'ADMIN' ? 1 : 0;
    const afterAdmin = input.activo && input.rol === 'ADMIN' ? 1 : 0;
    const admins = (control.data()?.administradores || 0) - beforeAdmin + afterAdmin;
    if (admins < 1) fail('LAST_ADMIN', 'Debe permanecer un administrador activo.', 409);
    const reglas = input.reglasAsignacion ?? input.tiposGarantia?.map(tipoGarantia => ({ problemaSalud: '', establecimiento: '', tipoGarantia })) ?? previous?.reglasAsignacion ?? [];
    const reglasAsignacion = reglas.map(r => ({ problemaSalud: normalizeIdentityText(r.problemaSalud), establecimiento: normalizeIdentityText(r.establecimiento), tipoGarantia: normalizeIdentityText(r.tipoGarantia) }));
    const nombre = input.nombres && input.apellido ? `${input.nombres} ${input.apellido}` : input.nombre;
    const result: User = { id, username, email, nombre, nombres: input.nombres ?? previous?.nombres ?? null, apellido: input.apellido ?? previous?.apellido ?? null,
      rol: input.rol, activo: input.activo, puedeCargarNominas: input.rol !== 'LECTOR', recibirInformeAutomatico: input.recibirInformeAutomatico ?? previous?.recibirInformeAutomatico ?? false,
      reglasAsignacion, tiposGarantia: [], revision: (previous?.revision || 0) + 1, authEpoch: (previous?.authEpoch || 0) + (previous ? 1 : 0), createdAt: previous?.createdAt ?? new Date().toISOString(), ultimoAccesoAt: previous?.ultimoAccesoAt ?? null };
    tx.set(ref, result); tx.set(guard, { administradores: admins, version: (control.data()?.version || 0) + 1, authOperation: null });
    if (previous && previous.email !== email && identityRef(previous.email).path !== identityRef(username).path) tx.delete(identityRef(previous.email));
    links.forEach(link => tx.set(link, { usuarioId: id }));
    return result;
  });
}

/** Reserve profile administration before calling the external Auth service.
 * Counts and identity links only change after Auth succeeds. A failed saga
 * restores Auth; a crash leaves a recoverable reservation, never a second
 * administrator transition racing against the same last-admin check. */
async function changeUser(id: string, input: z.infer<typeof updateSchema>, actor: User) {
  const guard = db.collection('controles').doc('usuarios'), token = randomUUID();
  const before = await db.runTransaction(async tx => {
    await actorIn(tx, actor, 'admin');
    const [target, control, emailLink] = await tx.getAll(userRef(id), guard, identityRef(input.email));
    const previous = target.data() as User | undefined;
    if (!previous) fail('USER_NOT_FOUND', 'Usuario inexistente.', 404);
    if (previous.envioEnCurso) fail('REPORT_IN_PROGRESS', 'Hay un informe en proceso. Reintenta al finalizar.');
    if (control.data()?.authOperation) fail('AUTH_CHANGE_IN_PROGRESS', 'Hay una actualización de cuenta en proceso. Reintenta.');
    if (emailLink.exists && emailLink.data()!.usuarioId !== id) fail('DUPLICATE_USER', 'Ese correo ya está registrado.');
    if (previous.rol === 'ADMIN' && (input.rol !== 'ADMIN' || (previous.activo && !input.activo))) fail('ADMIN_ACCESS_PROTECTED', 'No se puede quitar el perfil de administrador ni desactivar una cuenta administradora activa desde Gestión de usuarios.', 409);
    tx.update(userRef(id), { authChangePending: true, authEpoch: previous.authEpoch + 1 });
    tx.update(guard, { authOperation: { token, usuarioId: id, emailAnterior: previous.email, activoAnterior: previous.activo, iniciadoAt: Date.now() } });
    return previous;
  });
  try {
    await auth.updateUser(id, { email: input.email, disabled: !input.activo });
    await auth.revokeRefreshTokens(id);
    const acting = actor.id === id ? { ...actor, authEpoch: before.authEpoch + 1 } : actor;
    return await saveUser(id, input, acting, token);
  } catch {
    try { await recoverAuthChange(token); } catch { /* Reservation intentionally remains denied for maintenance recovery. */ }
    fail('AUTH_CHANGE_FAILED', 'No se confirmó el cambio de cuenta. Recarga la lista; una actualización pendiente permanece protegida.', 409);
  }
}
export async function recoverAuthChange(expectedToken?: string) {
  const guard = db.collection('controles').doc('usuarios'), operation = (await guard.get()).data()?.authOperation;
  if (!operation || expectedToken && operation.token !== expectedToken || !expectedToken && Date.now() - operation.iniciadoAt < 15 * 60000) return;
  await auth.updateUser(operation.usuarioId, { email: operation.emailAnterior, disabled: !operation.activoAnterior });
  await auth.revokeRefreshTokens(operation.usuarioId);
  await db.runTransaction(async tx => {
    const [control, user] = await tx.getAll(guard, userRef(operation.usuarioId));
    if (control.data()?.authOperation?.token !== operation.token) return;
    tx.update(user.ref, { authChangePending: false, authEpoch: (user.data()!.authEpoch || 0) + 1 });
    tx.update(guard, { authOperation: null });
  });
}

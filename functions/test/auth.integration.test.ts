import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { assertEnvironment } from '../src/environment.js';

let app: FastifyInstance;
let adminId: string;
let adminCookie = '';
let readerCookie = '';
let createdId = '';
let createdCookie = '';
const origin = 'http://127.0.0.1:5000';
const password = 'Ficticia-Integracion-2026!';
beforeAll(async () => {
  assertEnvironment();
  if (!process.env.GCLOUD_PROJECT?.startsWith('demo-')) throw new Error('Integración solo con proyecto demo');
  process.env.APP_ORIGINS = origin;
  const { db, auth } = await import('../src/platform.js');
  // Reset ONLY the explicitly validated local emulator databases.
  const fsReset = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const authReset = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/accounts`, { method: 'DELETE' });
  if (!fsReset.ok || !authReset.ok) throw new Error('No fue posible preparar los emuladores');
  const { saveUser } = await import('../src/auth.js');
  adminId = randomUUID();
  await auth.createUser({ uid: adminId, email: 'administrador@example.invalid', password });
  const admin = await saveUser(adminId, { nombre: 'Administrador ficticio', apellido: 'Prueba', username: 'administrador.prueba', email: 'administrador@example.invalid', password, rol: 'ADMIN', activo: true, puedeCargarNominas: true, recibirInformeAutomatico: false });
  const readerId = randomUUID();
  await auth.createUser({ uid: readerId, email: 'lector@example.invalid', password });
  await saveUser(readerId, { nombre: 'Lector ficticio', apellido: 'Prueba', username: 'lector.prueba', email: 'lector@example.invalid', password, rol: 'LECTOR', activo: true, puedeCargarNominas: false, recibirInformeAutomatico: false }, admin);
  app = await (await import('../src/app.js')).buildFirebaseApp();
});
afterAll(async () => { await app?.close(); });
describe('Firebase Auth + perfiles Firestore + endpoints reales', () => {
  it('rechaza endpoints protegidos sin sesión', async () => {
    expect((await app.inject('/api/usuarios')).statusCode).toBe(401);
  });
  it('rechaza login de un origen no autorizado', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'administrador.prueba', password }, headers: { origin: 'https://otro.example.invalid' } })).statusCode).toBe(403);
  });
  it('inicia sesión usando Firebase Authentication y cookie compatible con Hosting', async () => {
    const result = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'administrador.prueba', password }, headers: { origin } });
    expect(result.statusCode).toBe(200);
    adminCookie = String(result.headers['set-cookie']).split(';')[0];
    expect(adminCookie).toMatch(/^__session=/);
    expect(result.json().data.user.rol).toBe('ADMIN');
  });
  it('reconstruye la sesión y devuelve un perfil sin secretos', async () => {
    const result = await app.inject({ url: '/api/auth/me', headers: { cookie: adminCookie } });
    expect(result.statusCode).toBe(200);
    expect(result.json().data.user.id).toBe(adminId);
    expect(result.body).not.toContain('password');
  });
  it('conserva el último administrador activo', async () => {
    const result = await app.inject({ method: 'PUT', url: `/api/usuarios/${adminId}`, headers: { cookie: adminCookie, origin }, payload: { nombre: 'Administrador ficticio', email: 'administrador@example.invalid', rol: 'ADMIN', activo: false } });
    expect(result.statusCode).toBe(409);
    expect(result.json().error.code).toBe('ADMIN_ACCESS_PROTECTED');
  });
  it('crea una cuenta mediante la API sin habilitar perfiles antes que Auth', async () => {
    const result = await app.inject({ method: 'POST', url: '/api/usuarios', headers: { cookie: adminCookie, origin }, payload: { username: 'nueva.prueba', nombre: 'Cuenta ficticia', apellido: 'Nueva', email: 'nueva@example.invalid', password, rol: 'PROFESIONAL', activo: true } });
    expect(result.statusCode).toBe(201); createdId = result.json().data.id; expect(result.json().data.activo).toBe(true);
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin }, payload: { username: 'nueva.prueba', password } }); expect(login.statusCode).toBe(200);
  });
  it('cambia el correo en Auth y Firestore, preservando el identificador', async () => {
    const result = await app.inject({ method: 'PUT', url: `/api/usuarios/${createdId}`, headers: { cookie: adminCookie, origin }, payload: { nombre: 'Cuenta ficticia', email: 'nueva.actualizada@example.invalid', rol: 'PROFESIONAL', activo: true } });
    expect(result.statusCode).toBe(200); expect(result.json().data.id).toBe(createdId);
    const { auth, db } = await import('../src/platform.js'); expect((await auth.getUser(createdId)).email).toBe('nueva.actualizada@example.invalid'); expect((await db.collection('usuarios').doc(createdId).get()).data()!.email).toBe('nueva.actualizada@example.invalid');
  });
  it('recupera un fallo externo de Auth sin alterar roles ni contador de administradores', async () => {
    const { auth, db } = await import('../src/platform.js');
    const spy = vi.spyOn(auth, 'updateUser').mockRejectedValueOnce(new Error('Fallo de proveedor simulado'));
    try {
      const result = await app.inject({ method: 'PUT', url: `/api/usuarios/${createdId}`, headers: { cookie: adminCookie, origin }, payload: { nombre: 'Cuenta ficticia', email: 'fallo@example.invalid', rol: 'ADMIN', activo: true } }); expect(result.statusCode).toBe(409);
    } finally { spy.mockRestore(); }
    const profile = (await db.collection('usuarios').doc(createdId).get()).data()!; expect(profile.email).toBe('nueva.actualizada@example.invalid'); expect(profile.rol).toBe('PROFESIONAL'); expect(profile.authChangePending).toBe(false); expect((await db.collection('controles').doc('usuarios').get()).data()!.administradores).toBe(1);
  });
  it('restablece contraseñas sin copiar hashes y revoca sesiones anteriores', async () => {
    const newPassword='Contraseña-Ficticia-Nueva-2026!';
    expect((await app.inject({ method: 'PUT', url: `/api/usuarios/${createdId}/contrasena`, headers: { cookie: adminCookie, origin }, payload: { password: newPassword } })).statusCode).toBe(204);
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin }, payload: { username: 'nueva.prueba', password } })).statusCode).toBe(401);
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin }, payload: { username: 'nueva.prueba', password: newPassword } }); expect(login.statusCode).toBe(200); createdCookie = String(login.headers['set-cookie']).split(';')[0];
  });
  it('rechaza perfiles con rol desconocido o identidad interna inconsistente', async () => {
    const { db } = await import('../src/platform.js'), ref = db.collection('usuarios').doc(createdId);
    try {
      await ref.update({ rol: 'DESCONOCIDO' }); expect((await app.inject({ url: '/api/garantias', headers: { cookie: createdCookie } })).statusCode).toBe(401);
      await ref.update({ rol: 'PROFESIONAL', id: adminId }); expect((await app.inject({ url: '/api/garantias', headers: { cookie: createdCookie } })).statusCode).toBe(401);
    } finally { await ref.update({ id: createdId, rol: 'PROFESIONAL' }); }
  });
  it('permite login de LECTOR pero deniega administración', async () => {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'lector.prueba', password }, headers: { origin } });
    expect(login.statusCode).toBe(200);
    readerCookie = String(login.headers['set-cookie']).split(';')[0];
    expect((await app.inject({ url: '/api/usuarios', headers: { cookie: readerCookie } })).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/garantias', headers: { cookie: readerCookie } })).json().data).toEqual([]);
  });
  it('protege las cuentas ADMIN aunque exista otro administrador activo', async () => {
    const result = await app.inject({ method:'POST',url:'/api/usuarios',headers:{cookie:adminCookie,origin},payload:{username:'segundo.admin',nombre:'Segundo administrador ficticio',apellido:'Prueba',email:'segundo.admin@example.invalid',password,rol:'ADMIN',activo:true} });
    expect(result.statusCode).toBe(201);
    const second = result.json().data.id;
    for(const [id,rol,activo,email] of [[adminId,'ADMIN',false,'administrador@example.invalid'],[second,'PROFESIONAL',true,'segundo.admin@example.invalid']] as const) {
      const change = await app.inject({method:'PUT',url:`/api/usuarios/${id}`,headers:{cookie:adminCookie,origin},payload:{nombre:'Administrador ficticio',email,rol,activo}});
      expect(change.statusCode).toBe(409);expect(change.json().error.code).toBe('ADMIN_ACCESS_PROTECTED');
    }
    const {auth,db}=await import('../src/platform.js');
    expect((await auth.getUser(adminId)).disabled).toBe(false);
    expect((await db.collection('usuarios').doc(second).get()).data()!.rol).toBe('ADMIN');
    expect((await db.collection('controles').doc('usuarios').get()).data()!.administradores).toBe(2);
  });
  it('revoca una sesión cerrada sin cerrar la del otro usuario', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: readerCookie, origin } })).statusCode).toBe(204);
    expect((await app.inject({ url: '/api/auth/me', headers: { cookie: readerCookie } })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/auth/me', headers: { cookie: adminCookie } })).statusCode).toBe(200);
  });
});

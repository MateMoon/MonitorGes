import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import { z } from 'zod';
import { ApiError, db, digest } from './platform.js';
import { installAuth, requireActor, assertClinicalActorCurrent } from './auth.js';
import { installClinical } from './clinical.js';
import { installImports } from './imports.js';
import { installQuality } from './quality.js';
import { installSupervision } from './supervision.js';
import { installNotifications } from './reports.js';

export async function buildFirebaseApp() {
  // URLs, headers, payloads and Firebase errors may contain personal data or
  // credentials. No automatic request logging or raw exception serialization.
  const app = Fastify({ logger: false, bodyLimit: 12 * 1024 * 1024 });
  app.decorateRequest('actor', null);
  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024, files: 1, parts: 1 } });
  const origins = (process.env.APP_ORIGINS || '').split(',').map(v => v.trim()).filter(Boolean);
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && (!request.headers.origin || !origins.includes(request.headers.origin))) {
      return reply.code(403).send({ error: { code: 'ORIGIN_FORBIDDEN', message: 'Origen no autorizado.', details: [] } });
    }
    // Persisted limits apply across instances. Raw IP addresses are never kept.
    const bucket = Math.floor(Date.now() / 60000);
    const ref = db.collection('limitesSolicitud').doc(digest([request.ip, bucket]));
    const accepted = await db.runTransaction(async tx => {
      const count = (await tx.get(ref)).data()?.count || 0;
      if (count >= 120) return false;
      tx.set(ref, { count: count + 1, expiraAt: (bucket + 2) * 60000 }); return true;
    });
    if (!accepted) return reply.code(429).send({ error: { code: 'RATE_LIMITED', message: 'Demasiadas solicitudes. Espera un momento.', details: [] } });
  });
  app.addHook('preHandler', async request => {
    if (!['/api/auth/login', '/api/auth/logout', '/api/health'].includes(request.url.split('?')[0])) await requireActor(request);
  });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof z.ZodError) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Revisa los datos ingresados.', details: error.issues.map(({ path, message }) => ({ path, message })) } });
    const known = error as { statusCode?: number; code?: string; message?: string };
    const status = error instanceof ApiError || known.statusCode && known.statusCode >= 400 && known.statusCode < 500 ? known.statusCode || 500 : 500;
    return reply.code(status).send({ error: { code: status < 500 ? known.code || 'REQUEST_ERROR' : 'INTERNAL_ERROR', message: status < 500 ? known.message : 'No fue posible completar la solicitud.', details: [] } });
  });
  app.addHook('preSerialization', async (request, reply, payload) => {
    const path=request.url.split('?')[0],read=['GET','HEAD'].includes(request.method)||['/api/garantias/buscar','/api/importaciones/validar','/api/importaciones/comparar'].includes(path);
    if (reply.statusCode < 400 && request.actor && read && !path.startsWith('/api/auth/')) await assertClinicalActorCurrent(request.actor);
    return payload;
  });
  app.get('/api/health', async () => ({ status: 'ok' }));
  await installAuth(app);
  await installClinical(app);
  await installImports(app);
  await installQuality(app);
  await installSupervision(app);
  await installNotifications(app);
  await app.ready();
  return app;
}

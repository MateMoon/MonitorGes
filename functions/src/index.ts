import { onRequest } from 'firebase-functions/v2/https';
import { defineString } from 'firebase-functions/params';
import { defineSecret } from 'firebase-functions/params';
import { onSchedule } from 'firebase-functions/v2/scheduler';

const origins = defineString('APP_ORIGINS', { description: 'Orígenes HTTPS autorizados, separados por coma. Sin barra final.', default: 'http://127.0.0.1:5000,http://localhost:5000,http://127.0.0.1:8443,http://localhost:8443' });
const apiKey = defineString('APP_WEB_API_KEY', { description: 'Clave pública Web de Firebase Authentication.', default: '' });
const smtpCredentials = defineSecret('SMTP_CREDENTIALS');
const autoEmail = defineString('AUTO_EMAIL_ENABLED', { default: 'false' });
const emailTime = defineString('AUTO_EMAIL_TIME', { default: '08:00' });
const apiAccount = defineString('APP_SERVICE_ACCOUNT', { default: 'monitor-ges-api@demo-monitor-ges.iam.gserviceaccount.com' });
const reportAccount = defineString('REPORT_SERVICE_ACCOUNT', { default: 'monitor-ges-reports@demo-monitor-ges.iam.gserviceaccount.com' });
let runtime: Promise<Awaited<ReturnType<typeof import('./app.js')['buildFirebaseApp']>>> | undefined;
export const api = onRequest({ serviceAccount: apiAccount, region: 'southamerica-west1', memory: '512MiB', cpu: 1, minInstances: 0, maxInstances: 2, concurrency: 5, timeoutSeconds: 120, invoker: 'public', cors: false }, async (request, response) => {
  process.env.APP_ORIGINS = origins.value(); process.env.APP_WEB_API_KEY = apiKey.value();
  // Lazy loading avoids using credentials or opening connections during CLI
  // discovery. Runtime initialization enforces demo/emulator isolation.
  runtime ??= import('./app.js').then(module => module.buildFirebaseApp()).catch(error => { runtime = undefined; throw error; });
  try {
    const app = await runtime;
    const result = await app.inject({ method: request.method as 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'OPTIONS', url: request.originalUrl, headers: request.headers, payload: request.rawBody, remoteAddress: request.ip });
    response.status(result.statusCode);
    for (const [name, value] of Object.entries(result.headers)) if (value !== undefined && !['connection', 'transfer-encoding', 'content-length'].includes(name)) response.setHeader(name, value);
    response.send(result.rawPayload);
  } catch { response.status(503).set('Cache-Control', 'no-store').json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Servicio temporalmente no disponible.', details: [] } }); }
});
export const informesProgramados = onSchedule({ serviceAccount: reportAccount, schedule: 'every 5 minutes', timeZone: 'America/Santiago', region: 'southamerica-west1', memory: '512MiB', minInstances: 0, maxInstances: 1, timeoutSeconds: 300, secrets: [smtpCredentials] }, async () => {
  if (autoEmail.value() !== 'true') return;
  const { timeInSantiago } = await import('../../backend/src/modules/notificaciones/automation-config.js');
  const instant = timeInSantiago(new Date()), configured = emailTime.value();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(configured)) throw new Error('AUTO_EMAIL_TIME inválido');
  if (instant.time < configured) return;
  const reports = await import('./reports.js');
  await reports.runReports(instant.date, reports.smtpMailer());
});
export const mantenimiento = onSchedule({ serviceAccount: apiAccount, schedule: '0 2 * * *', timeZone: 'America/Santiago', region: 'southamerica-west1', memory: '256MiB', minInstances: 0, maxInstances: 1, timeoutSeconds: 120 }, async () => {
  await (await import('./reports.js')).cleanupTransient();
});

import { randomUUID } from 'node:crypto';
import { createSchema } from '../../backend/src/modules/usuarios/schema.js';
import { z } from 'zod';

const chunks: Buffer[] = [];
for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
const raw = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
if (!project) throw new Error('Selecciona explícitamente el proyecto');
if (!project.startsWith('demo-')) {
  if (raw.confirmation !== `CREAR_ADMIN_EN_${project}`) throw new Error('Falta confirmación explícita del proyecto real');
  // An explicitly invoked administrative tool uses ADC. This is not a public
  // HTTP bootstrap endpoint and is never called by the application.
  process.env.K_SERVICE = 'manual-admin-provisioning';
}
const input = createSchema.parse({ username: raw.username, nombre: raw.nombre, apellido: raw.apellido, email: raw.email, password: raw.password, rol: 'ADMIN', activo: true, puedeCargarNominas: true, recibirInformeAutomatico: false });
const { auth, db } = await import('./platform.js');
if ((await db.collection('migraciones').doc('destino').get()).data()?.completed === false) { await db.terminate(); throw new Error('Completa el traslado antes de habilitar al administrador.'); }
const { saveUser } = await import('./auth.js');
const id = raw.id ? z.uuid().parse(raw.id) : randomUUID();
let profileSaved = false;
let authCreated = false;
try {
  await auth.createUser({ uid: id, email: input.email, password: input.password, disabled: true }); authCreated = true;
  await saveUser(id, input); profileSaved = true;
  await auth.updateUser(id, { disabled: false });
  process.stdout.write('Administrador inicial creado. No se imprimen credenciales.\n');
} catch (error) {
  if (authCreated && !profileSaved) await auth.deleteUser(id);
  // A committed admin with an Auth failure remains disabled, recoverable via
  // the project's authorized Firebase Authentication console.
  throw new Error(profileSaved ? 'Perfil creado; revisa y habilita la cuenta en Authentication antes de reintentar.' : 'No se creó el administrador. Comprueba unicidad y si ya existe otro administrador.');
} finally { await db.terminate(); }

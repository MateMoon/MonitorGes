import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertEnvironment } from '../src/environment.ts';

describe('Guardas contra acceso accidental a Firebase real', () => {
  const valid = { GCLOUD_PROJECT: 'demo-monitor-ges', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' };
  it('acepta un proyecto demo con ambos emuladores en loopback', () => assert.equal(assertEnvironment(valid).demo, true));
  for (const [name, env] of [
    ['sin proyecto', {}], ['proyecto real en pruebas', { ...valid, GCLOUD_PROJECT: 'real-project' }],
    ['falta Firestore', { ...valid, FIRESTORE_EMULATOR_HOST: undefined }],
    ['falta Auth', { ...valid, FIREBASE_AUTH_EMULATOR_HOST: undefined }],
    ['emulador remoto', { ...valid, FIREBASE_AUTH_EMULATOR_HOST: 'remote.example:9099' }],
    ['correo habilitado', { ...valid, AUTO_EMAIL_ENABLED: 'true' }],
    ['credenciales reales en ejecución local', { GCLOUD_PROJECT: 'real-project' }],
  ]) it(`rechaza ${name}`, () => assert.throws(() => assertEnvironment(env)));
});

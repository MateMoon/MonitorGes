import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localEnvironment} from './environment.mjs';
test('el arranque descarta proyecto, destinos y credenciales heredadas y fija solo emuladores',()=>{
 const input={GCLOUD_PROJECT:'proyecto-real',GOOGLE_CLOUD_PROJECT:'otro-real',FIRESTORE_EMULATOR_HOST:'remoto.invalid:443',FIREBASE_AUTH_EMULATOR_HOST:'remoto.invalid:443',AUTO_EMAIL_ENABLED:'true',K_SERVICE:'produccion',FIREBASE_CONFIG:'NO_LEER',GOOGLE_APPLICATION_CREDENTIALS:'NO_LEER',SMTP_CREDENTIALS:'NO_LEER',APP_WEB_API_KEY:'NO_LEER',DATABASE_URL:'NO_LEER',PGPASSWORD:'NO_LEER',FIREBASE_TOKEN:'NO_LEER',FIREBASE_EMULATOR_HUB:'remoto.invalid:443'};
 const env=localEnvironment(input);assert.equal(env.GCLOUD_PROJECT,'demo-ges-local');assert.equal(env.GOOGLE_CLOUD_PROJECT,'demo-ges-local');assert.equal(env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8280');assert.equal(env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9299');assert.equal(env.AUTO_EMAIL_ENABLED,'false');assert.ok(!JSON.stringify(env).includes('NO_LEER'));assert.equal(env.FIREBASE_EMULATOR_HUB,undefined);assert.equal(env.K_SERVICE,undefined);assert.equal(input.AUTO_EMAIL_ENABLED,'true');
});

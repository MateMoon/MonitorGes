// Resume only the last checks on the SAME fictitious trial, without reimporting.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { googleBrowser } from './google-browser.mjs';

if (!process.argv.includes('--authorized-fictitious-trial')) throw Error('EXPLICIT_FICTITIOUS_TRIAL_REQUIRED');
const output = new URL('../.state/performance-release/post-publication-trial.json', import.meta.url);
const result = JSON.parse(fs.readFileSync(output, 'utf8'));
const record = JSON.parse(fs.readFileSync(new URL('../.state/google-deployment.json', import.meta.url), 'utf8'));
const admin = JSON.parse(fs.readFileSync(new URL('../.state/FirstAdmin.fictitious.json', import.meta.url), 'utf8'));
assert.equal(admin.email, 'admin.ensayo@example.invalid');
assert.equal(record.versionNumber, result.version);
assert.equal(result.completed, false);
assert.equal(result.createdUsersDisabled, true);
assert.equal(result.checks.length, 13);
assert.match(result.run, /^[a-f0-9]{8}$/);
assert.deepEqual(result.createdUserIds.map(u => u.rol), ['COORDINADOR_SOME', 'PROFESIONAL', 'LECTOR']);
const save = () => fs.writeFileSync(output, JSON.stringify(result, null, 2), { mode: 0o600 });
const checked = name => { result.checks.push(name); save(); console.log('OK ' + name); };
function ok(response, status = 200) { assert.equal(response.status, status, 'RPC_STATUS_' + response.status); return response.body; }
const adminPage = await googleBrowser();
let readerPage, reader, activated = false;
async function login(page, email, password) {
  await page.navigate(record.url);
  await page.find(120000);
  await page.until('!!document.querySelector("input[type=password]")');
  await page.evaluate(`(()=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [sel,value]of [['input[autocomplete=username]',${JSON.stringify(email)}],['input[type=password]',${JSON.stringify(password)}]]){const el=document.querySelector(sel);setter.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
  await page.evaluate('document.querySelector("button[type=submit]").click()');
  await page.until('!!document.querySelector("main")&&!document.querySelector("input[type=password]")', 180000);
}
const rpc = (path, body, method = body ? 'POST' : 'GET') => adminPage.rpc({ method, path, ...(body ? { body } : {}) });
function userBody(user, activo) { return { nombre: user.nombre, email: user.email, rol: user.rol, activo, recibirInformeAutomatico: false, reglasAsignacion: user.reglasAsignacion }; }
try {
  await login(adminPage, admin.email, admin.password);
  assert.equal(ok(await rpc('/api/auth/me')).data.user.rol, 'ADMIN');
  const users = ok(await rpc('/api/usuarios')).data;
  result.createdUserIds.forEach(({ id, rol }, i) => {
    const user = users.find(u => u.id === id);
    assert.ok(user && user.rol === rol && user.email === `rend.${result.run}.${i}@example.invalid` && user.activo === false, 'UNEXPECTED_TRIAL_ACCOUNT');
  });
  reader = users.find(u => u.id === result.createdUserIds[2].id);
  const password = 'Ensayo!' + randomBytes(24).toString('base64url');
  ok(await rpc('/api/usuarios/' + reader.id + '/contrasena', { password }, 'PUT'), 204);
  // Mark before the request so an uncertain response still triggers cleanup.
  activated = true;
  ok(await rpc('/api/usuarios/' + reader.id, userBody(reader, true), 'PUT'));
  result.createdUsersDisabled = false; save();
  readerPage = await googleBrowser();
  await login(readerPage, reader.email, password);
  assert.equal(ok(await readerPage.rpc({ method: 'GET', path: '/api/auth/me' })).data.user.rol, 'LECTOR');
  ok(await rpc('/api/usuarios/' + reader.id + '/contrasena', { password: 'Revocado!' + randomBytes(24).toString('base64url') }, 'PUT'), 204);
  // The reader has NOT logged out: this specifically tests password revocation.
  ok(await readerPage.rpc({ method: 'GET', path: '/api/auth/me' }), 401);
  checked('Sesión ficticia activa revocada por cambio de contraseña (dos navegadores)');
  await adminPage.evaluate(`document.querySelector('button[title="Cerrar sesión"]').click()`);
  await adminPage.until('!!document.querySelector("input[type=password]")', 120000);
  await login(adminPage, admin.email, admin.password);
  const detail = ok(await rpc('/api/garantias/' + result.guaranteeIds[0])).data;
  assert.equal(detail.estadoGestion, 'EN_GESTION');
  assert.equal(detail.eventos.length, 1);
  const history = ok(await rpc('/api/calidad-datos/decisiones')).data;
  assert.ok(history.some(e => result.guaranteeIds.includes(e.garantia.id)));
  checked('Persistencia después de cerrar sesión');
  result.initialAttempt = { failure: result.failure, cause: 'TEST_EXPECTED_200_FOR_VALID_204_PASSWORD_RESPONSE' };
  delete result.failure;
  result.completed = true; result.finishedAt = new Date().toISOString(); save();
} catch (error) {
  result.resumeFailure = /^[A-Z_0-9]+$/.test(error.message) ? error.message : 'FINAL_TRIAL_CHECK_FAILED';
  save(); throw Error(result.resumeFailure);
} finally {
  if (activated) {
    try {
      ok(await rpc('/api/usuarios/' + reader.id, userBody(reader, false), 'PUT'));
      const users = ok(await rpc('/api/usuarios')).data;
      assert.ok(result.createdUserIds.every(({ id }) => users.find(u => u.id === id)?.activo === false));
      result.createdUsersDisabled = true; delete result.cleanupPending; save();
    } catch { result.cleanupPending = true; save(); }
  }
  await readerPage?.close();
  await adminPage.close();
}

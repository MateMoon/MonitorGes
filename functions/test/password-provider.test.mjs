import { it } from 'node:test';
import assert from 'node:assert/strict';
import { PasswordProviderError, signInPassword } from '../src/password-provider.ts';

const email = 'cuenta.ficticia@example.invalid', password = 'Solo-Ficticia-2026!';
const real = { demo:false, webApiKey:'clave-web-ficticia-sin-conexion' };
const response = (status, body) => async () => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const rejects = (work,code,status) => assert.rejects(work, e => e instanceof PasswordProviderError && e.code === code && e.status === status);

it('el contrato real utiliza signInWithPassword con correo y contraseña, sin conexiones externas en esta prueba', async () => {
  const token = await signInPassword(email,password,real,async (url,init) => {
    assert.equal(url,'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=clave-web-ficticia-sin-conexion');
    assert.equal(init.method,'POST');assert.equal(init.headers['Content-Type'],'application/json');
    assert.deepEqual(JSON.parse(init.body),{email,password,returnSecureToken:true});
    return new Response(JSON.stringify({idToken:'token-ficticio'}));
  });
  assert.equal(token,'token-ficticio');
});
it('el contrato demo utiliza exclusivamente el emulador de Authentication', async () => {
  await signInPassword(email,password,{demo:true,emulatorHost:'127.0.0.1:9099'},async url => {
    assert.equal(url,'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key');
    return new Response(JSON.stringify({idToken:'token-ficticio'}));
  });
});
it('rechaza clave web ausente y emulador remoto antes de hacer solicitudes',async () => {
  const forbidden=async()=>{assert.fail('No debe conectarse');};
  await rejects(()=>signInPassword(email,password,{demo:false},forbidden),'AUTH_NOT_CONFIGURED',503);
  await rejects(()=>signInPassword(email,password,{demo:true,emulatorHost:'externo.invalid:9099'},forbidden),'AUTH_NOT_CONFIGURED',503);
});
for(const code of ['OPERATION_NOT_ALLOWED','CONFIGURATION_NOT_FOUND','API_KEY_INVALID']) it(`distingue configuración del proveedor (${code}) de credenciales incorrectas`,()=>rejects(()=>signInPassword(email,password,real,response(400,{error:{message:code}})),'AUTH_NOT_CONFIGURED',503));
for(const code of ['INVALID_LOGIN_CREDENTIALS','EMAIL_NOT_FOUND','INVALID_PASSWORD','USER_DISABLED']) it(`rechaza ${code} sin revelar si existe la cuenta`,()=>rejects(()=>signInPassword(email,password,real,response(400,{error:{message:code}})),'INVALID_CREDENTIALS',401));
it('trata fallos de red y respuestas incompletas como indisponibilidad sin publicar errores crudos',async()=>{
  await rejects(()=>signInPassword(email,password,real,async()=>{throw new Error('No publicar claves ni detalles de red');}),'AUTHENTICATION_UNAVAILABLE',503);
  await rejects(()=>signInPassword(email,password,real,response(200,{})),'AUTHENTICATION_UNAVAILABLE',503);
  await rejects(()=>signInPassword(email,password,real,response(503,{})),'AUTHENTICATION_UNAVAILABLE',503);
});
it('mantiene el límite de intentos del proveedor',()=>rejects(()=>signInPassword(email,password,real,response(429,{})),'RATE_LIMITED',429));

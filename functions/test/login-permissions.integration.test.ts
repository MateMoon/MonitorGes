import { beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { assertEnvironment } from '../src/environment.js';
import { signInPassword } from '../src/password-provider.js';

const origin = 'http://127.0.0.1:5000';
const password = 'Acceso-Solo-Ficticio-2026!';
const admin = { username:'acceso.admin',email:'acceso.admin@example.invalid',id:'',cookie:'' };
type Role = 'ADMIN' | 'COORDINADOR_SOME' | 'PROFESIONAL' | 'LECTOR';
const people = new Map<Role,{id:string;username:string;email:string;cookie:string;password:string}>();
let state: typeof import('../src/platform.js');
let guaranteeId = '';
function api(path:string, cookie = admin.cookie, method='GET', body?:unknown, extra:Record<string,string>={}) {
  return fetch(origin+path,{method,headers:{origin,...(cookie?{cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...extra},...(body!==undefined?{body:JSON.stringify(body)}:{})});
}
async function login(identifier:string, secret=password) {
  const response=await api('/api/auth/login','','POST',{username:identifier,password:secret});
  return {response,cookie:response.headers.get('set-cookie')?.split(';')[0]||''};
}
async function bootstrap() {
  await new Promise<void>((resolve,reject)=>{
    const child=spawn(process.execPath,['lib/bootstrap.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:process.env,windowsHide:true,stdio:['pipe','ignore','pipe']});
    let errors='';child.stderr.on('data',chunk=>{errors+=chunk});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(new Error(`Bootstrap ficticio falló: ${errors}`)));
    child.stdin.end(JSON.stringify({...admin,nombre:'Administrador ficticio',apellido:'Prueba',password}));
  });
}
beforeAll(async()=>{
  if(!assertEnvironment().demo)throw new Error('Solo se admiten emuladores demo con usuarios ficticios');
  state=await import('../src/platform.js');
  for(const url of [`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/databases/(default)/documents`,`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/accounts`])if(!(await fetch(url,{method:'DELETE'})).ok)throw new Error('Preparación local fallida');
  await bootstrap();
  const session=await login(admin.email);expect(session.response.status).toBe(200);admin.cookie=session.cookie;admin.id=(await session.response.json()).data.user.id;
},60000);

describe('Inicio de sesión, Gestión de usuarios y permisos mediante Hosting → Cloud Functions',()=>{
  it('Authentication confirma el proveedor password y Functions crea una sesión ligada al mismo UID',async()=>{
    const token=await signInPassword(admin.email,password,{demo:true,emulatorHost:process.env.FIREBASE_AUTH_EMULATOR_HOST});
    const verified=await state.auth.verifyIdToken(token,true);
    expect(verified.firebase.sign_in_provider).toBe('password');expect(verified.uid).toBe(admin.id);
    expect((await state.auth.getUser(admin.id)).providerData.some(p=>p.providerId==='password')).toBe(true);
    const me=await api('/api/auth/me');expect(me.status).toBe(200);expect((await me.json()).data.user.id).toBe(verified.uid);
  });
  it('admite usuario y correo con mayúsculas/espacios como alias de la misma cuenta',async()=>{
    for(const identifier of [`  ${admin.username.toUpperCase()}  `,`  ${admin.email.toUpperCase()}  `]) {
      const session=await login(identifier);expect(session.response.status).toBe(200);expect((await session.response.json()).data.user.id).toBe(admin.id);
      expect(session.cookie).toMatch(/^__session=/);
    }
  });
  it('rechaza contraseñas incorrectas y cuentas desconocidas sin crear sesiones',async()=>{
    const before=(await state.db.collection('sesiones').count().get()).data().count;
    for(const identifier of [admin.username,admin.email,'desconocido@example.invalid']) {
      const result=await login(identifier,'Contraseña-Ficticia-Incorrecta');expect(result.response.status).toBe(401);expect(result.cookie).toBe('');
      expect((await result.response.json()).error.code).toBe('INVALID_CREDENTIALS');
    }
    expect((await state.db.collection('sesiones').count().get()).data().count).toBe(before);
  });
  it('una cuenta Auth sin perfil autorizado no entra ni se convierte automáticamente en usuario',async()=>{
    const orphan=await state.auth.createUser({email:'sin.perfil@example.invalid',password});
    const result=await login('sin.perfil@example.invalid');expect(result.response.status).toBe(401);
    expect((await state.db.collection('usuarios').doc(orphan.uid).get()).exists).toBe(false);
  });
  it('Gestión de usuarios crea los otros tres roles en Auth y Firestore',async()=>{
    for(const role of ['COORDINADOR_SOME','PROFESIONAL','LECTOR'] as const) {
      const username=`acceso.${role.toLowerCase()}`,email=`${username}@example.invalid`;
      const result=await api('/api/usuarios',admin.cookie,'POST',{username,email,password,nombre:`${role} ficticio`,apellido:'Prueba',rol:role,activo:true,reglasAsignacion:role==='LECTOR'?[{problemaSalud:'Problema permitido',establecimiento:'',tipoGarantia:''}]:[]});
      expect(result.status).toBe(201);const profile=(await result.json()).data;
      const session=await login(email);expect(session.response.status).toBe(200);expect((await session.response.json()).data.user.rol).toBe(role);
      const account=await state.auth.getUser(profile.id);expect(account.disabled).toBe(false);expect(account.providerData.some(p=>p.providerId==='password')).toBe(true);
      people.set(role,{id:profile.id,username,email,cookie:session.cookie,password});
    }
    const list=await api('/api/usuarios');expect(list.status).toBe(200);const data=await list.json();expect(data.resumen.total).toBe(4);expect(JSON.stringify(data)).not.toContain('password');
  });
  it('importa una nómina ficticia para comprobar lectura y gestión por rol',async()=>{
    const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Permisos ficticios');
    sheet.addRow(['Problema de salud','RUT','DV','Nombre','Fecha de Inicio','Fecha Limite','Dias que faltan para el Vencimiento de la Garantia','Nombre de la garantia','Responsable de la garantia']);
    for(const problem of ['Problema permitido','Problema restringido'])sheet.addRow([problem,'10000000','8','Paciente ficticio','2026-11-01','2026-12-01',0,'Garantía ficticia','Centro ficticio']);
    const bytes=Buffer.from(await book.xlsx.writeBuffer());
    const form=new FormData();form.append('archivo',new Blob([Uint8Array.from(bytes)]),'permisos-ficticios.xlsx');
    const result=await fetch(origin+'/api/importaciones',{method:'POST',headers:{origin,cookie:admin.cookie,'x-import-request-id':randomUUID()},body:form});expect(result.status).toBe(201);expect((await result.json()).data.registrosNuevos).toBe(2);
    const list=await api('/api/garantias');guaranteeId=(await list.json()).data[0].id;
  });
  for(const role of ['ADMIN','COORDINADOR_SOME','PROFESIONAL','LECTOR'] as const) it(`mantiene la matriz de permisos del rol ${role} en el servidor`,async()=>{
    const cookie=role==='ADMIN'?admin.cookie:people.get(role)!.cookie;
    const supervisor=role==='ADMIN'||role==='COORDINADOR_SOME';
    expect((await api('/api/usuarios',cookie)).status).toBe(role==='ADMIN'?200:403);
    for(const path of ['/api/supervision/resumen','/api/supervision/responsabilidades','/api/supervision/eventos','/api/calidad-datos/pendientes','/api/calidad-datos/decisiones'])expect((await api(path,cookie)).status,path).toBe(supervisor?200:403);
    const list=await api('/api/garantias',cookie);expect(list.status).toBe(200);expect((await list.json()).pagination.total).toBe(role==='LECTOR'?1:2);
    expect((await api('/api/dashboard',cookie)).status).toBe(200);
    // No file: an authorized importer reaches validation; LECTOR is denied first.
    const upload=await fetch(origin+'/api/importaciones/validar',{method:'POST',headers:{origin,cookie},body:new FormData()});expect(upload.status).toBe(role==='LECTOR'?403:400);
    if(role==='LECTOR')expect((await api(`/api/garantias/${guaranteeId}/gestion`,cookie,'POST',{tipoActuacion:'CITACION',revisionGestion:0})).status).toBe(403);
  });
  it('solo ADMIN crea administradores; los otros roles no crean usuarios ni cambian perfiles o contraseñas',async()=>{
    const payload={username:'otro.admin',email:'otro.admin@example.invalid',password,nombre:'Administrador ficticio adicional',apellido:'Prueba',rol:'ADMIN',activo:true};
    for(const person of people.values()) {
      expect((await api('/api/usuarios',person.cookie,'POST',payload)).status).toBe(403);
      expect((await api(`/api/usuarios/${person.id}`,person.cookie,'PUT',{nombre:'Cambio ficticio',email:person.email,rol:'ADMIN',activo:true})).status).toBe(403);
      expect((await api(`/api/usuarios/${admin.id}/contrasena`,person.cookie,'PUT',{password:'Cambio-No-Autorizado-2026!'})).status).toBe(403);
    }
    const result=await api('/api/usuarios',admin.cookie,'POST',payload);expect(result.status).toBe(201);
    const second=(await result.json()).data;expect(second.rol).toBe('ADMIN');expect((await state.auth.getUser(second.id)).disabled).toBe(false);
    expect((await login(payload.email)).response.status).toBe(200);
    for(const id of [admin.id,second.id])expect((await api(`/api/usuarios/${id}`,admin.cookie,'PUT',{nombre:'Administrador ficticio',email:id===admin.id?admin.email:payload.email,rol:'ADMIN',activo:false})).status).toBe(409);
  });
  it('no acepta permisos enviados por el cliente ni cookies inventadas',async()=>{
    expect((await api('/api/usuarios',people.get('LECTOR')!.cookie,'GET',undefined,{'x-user-role':'ADMIN',authorization:'Bearer token-inventado'})).status).toBe(403);
    expect((await api('/api/auth/me','__session=inventada')).status).toBe(401);
    expect((await api('/api/auth/login','','POST',{username:admin.email,password,rol:'ADMIN'})).status).toBe(400);
  });
  it('cambiar correo actualiza Auth y ambos alias sin cambiar el UID, y revoca la sesión anterior',async()=>{
    const person=people.get('PROFESIONAL')!,oldEmail=person.email,oldCookie=person.cookie;
    person.email='profesional.actualizado@example.invalid';
    const result=await api(`/api/usuarios/${person.id}`,admin.cookie,'PUT',{nombre:'Profesional ficticio',email:person.email,rol:'PROFESIONAL',activo:true});expect(result.status).toBe(200);
    expect((await state.auth.getUser(person.id)).email).toBe(person.email);expect((await api('/api/auth/me',oldCookie)).status).toBe(401);
    expect((await login(oldEmail)).response.status).toBe(401);
    for(const identifier of [person.username,person.email]){const session=await login(identifier);expect(session.response.status).toBe(200);expect((await session.response.json()).data.user.id).toBe(person.id);person.cookie=session.cookie;}
  });
  it('el cambio de contraseña invalida la anterior y las sesiones existentes',async()=>{
    const person=people.get('PROFESIONAL')!,oldCookie=person.cookie;
    person.password='Nueva-Contraseña-Ficticia-2026!';
    const result=await api(`/api/usuarios/${person.id}/contrasena`,admin.cookie,'PUT',{password:person.password});expect(result.status).toBe(204);
    expect((await api('/api/auth/me',oldCookie)).status).toBe(401);expect((await login(person.email,password)).response.status).toBe(401);
    for(const identifier of [person.username,person.email]){const session=await login(identifier,person.password);expect(session.response.status).toBe(200);person.cookie=session.cookie;}
  });
  it('desactivar bloquea ambos alias y sesiones, y reactivar no recupera cookies revocadas',async()=>{
    const person=people.get('PROFESIONAL')!,oldCookie=person.cookie;
    const input={nombre:'Profesional ficticio',email:person.email,rol:'PROFESIONAL',activo:false};
    expect((await api(`/api/usuarios/${person.id}`,admin.cookie,'PUT',input)).status).toBe(200);expect((await state.auth.getUser(person.id)).disabled).toBe(true);
    for(const identifier of [person.username,person.email])expect((await login(identifier,person.password)).response.status).toBe(401);
    expect((await api('/api/auth/me',oldCookie)).status).toBe(401);
    expect((await api(`/api/usuarios/${person.id}`,admin.cookie,'PUT',{...input,activo:true})).status).toBe(200);expect((await state.auth.getUser(person.id)).disabled).toBe(false);
    expect((await api('/api/auth/me',oldCookie)).status).toBe(401);
    const session=await login(person.email,person.password);expect(session.response.status).toBe(200);person.cookie=session.cookie;
  });
  it('también bloquea una cuenta deshabilitada directamente en Authentication',async()=>{
    const person=people.get('LECTOR')!;await state.auth.updateUser(person.id,{disabled:true});
    try { expect((await api('/api/auth/me',person.cookie)).status).toBe(401);expect((await login(person.email)).response.status).toBe(401); }
    finally { await state.auth.updateUser(person.id,{disabled:false}); }
  });
  it('cerrar sesión invalida la cookie en el servidor sin cerrar otras sesiones',async()=>{
    const person=people.get('PROFESIONAL')!;
    const result=await api('/api/auth/logout',person.cookie,'POST');expect(result.status).toBe(204);expect(result.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await api('/api/auth/me',person.cookie)).status).toBe(401);expect((await api('/api/auth/me')).status).toBe(200);
  });
});

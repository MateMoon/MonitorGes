import { beforeAll, describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertEnvironment } from '../src/environment.js';

const origin = 'http://127.0.0.1:5000';
let cookie = '';
const password = 'Hosting-Ficticio-2026!';
beforeAll(async () => {
  if (!assertEnvironment().demo) throw new Error('Las integraciones solo admiten proyecto demo');
  const { db, auth } = await import('../src/platform.js');
  for (const url of [`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/databases/(default)/documents`, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/accounts`]) { if (!(await fetch(url, { method: 'DELETE' })).ok) throw new Error('Preparación fallida'); }
  await new Promise<void>((resolve, reject) => {
    const child=spawn(process.execPath,['lib/bootstrap.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:process.env,windowsHide:true,stdio:['pipe','ignore','pipe']});
    let errors='';child.stderr.on('data',chunk=>{errors+=chunk});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(new Error(`Bootstrap ficticio falló: ${errors}`)));
    child.stdin.end(JSON.stringify({username:'hosting.prueba',nombre:'Usuario ficticio',apellido:'Hosting',email:'hosting@example.invalid',password}));
  });
});
describe('Hosting → rewrite /api → Functions v2 → Auth/Firestore', () => {
  it('sirve el frontend React compilado y las rutas SPA', async () => { for (const path of ['/', '/calidad-de-datos']) { const r = await fetch(origin + path); expect(r.status).toBe(200); expect(await r.text()).toContain('id="root"'); } });
  it('la API está protegida a través del proxy real', async () => { expect((await fetch(origin + '/api/garantias')).status).toBe(401); });
  it('inicia sesión y conserva la cookie __session a través de Hosting', async () => {
    const r = await fetch(origin + '/api/auth/login', { method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'hosting.prueba', password }) });
    expect(r.status).toBe(200); cookie = r.headers.get('set-cookie')!.split(';')[0]; expect(cookie).toMatch(/^__session=/);
    expect((await fetch(origin + '/api/auth/me', { headers: { cookie } })).status).toBe(200);
  });
  it('procesa un Excel multipart real a través de Functions', async () => {
    const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Datos ficticios');
    sheet.addRow(['Problema de salud', 'RUT', 'DV', 'Nombre', 'Fecha de Inicio', 'Fecha Limite', 'Dias que faltan para el Vencimiento de la Garantia', 'Nombre de la garantia', 'Responsable de la garantia']);
    sheet.addRow(['Problema ficticio', '10000000', '8', 'Paciente ficticio', '2026-11-01', '2026-12-01', 0, 'Garantía ficticia', 'Centro ficticio']);
    const bytes = Buffer.from(await book.xlsx.writeBuffer());
    const form = new FormData(); form.append('archivo', new Blob([Uint8Array.from(bytes)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'hosting-ficticio.xlsx');
    const result = await fetch(origin + '/api/importaciones', { method: 'POST', headers: { origin, cookie, 'x-import-request-id': randomUUID() }, body: form });
    expect(result.status).toBe(201); expect((await result.json()).data.registrosNuevos).toBe(1);
    const list = await fetch(origin + '/api/garantias', { headers: { cookie } }); expect((await list.json()).pagination.total).toBe(1);
    const search = await fetch(origin + '/api/garantias/buscar', { method:'POST', headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify({rut:'10000000-8',nombre:'Paciente ficticio'}) });
    expect(search.status).toBe(200);expect((await search.json()).pagination.total).toBe(1);
  });
  it('impide acceso directo sin autorización a documentos Firestore', async () => {
    const result = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${process.env.GCLOUD_PROJECT}/databases/(default)/documents/garantias`);
    expect(result.status).toBe(403);
  });
  it('React permite iniciar sesión y resolver en el modal aprobado', async () => {
    const { db } = await import('../src/platform.js'), { importFile } = await import('../src/imports.js');
    const actor = (await db.collection('usuarios').where('username','==','hosting.prueba').get()).docs[0].data() as import('../src/auth.js').User;
    const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Datos ficticios');
    sheet.addRow(['Problema de salud', 'RUT', 'DV', 'Nombre', 'Fecha de Inicio', 'Fecha Limite', 'Dias que faltan para el Vencimiento de la Garantia', 'Nombre de la garantia', 'Responsable de la garantia']);
    sheet.addRow(['Problema ficticio', '10000000', '8', 'Paciente ficticio', '2026-11-02', '2026-12-02', 0, 'Garantía ficticia', 'Centro ficticio']);
    await importFile(Buffer.from(await book.xlsx.writeBuffer()), 'modal-ficticio.xlsx', actor, randomUUID());
    const page = await (await import('./browser-helper.js')).browser();
    try {
      await page.call('Page.navigate', { url: origin });
      await page.until(`!!document.querySelector('input[autocomplete="username"]')`);
      await page.evaluate(`(() => { const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; for(const [selector,value] of [['input[autocomplete="username"]','hosting@example.invalid'],['input[type="password"]','${password}']]) { const el=document.querySelector(selector); set.call(el,value); el.dispatchEvent(new Event('input',{bubbles:true})); } })()`);
      await page.evaluate(`document.querySelector('button[type="submit"]').click()`);
      await page.until(`document.body.innerText.includes('Dashboard') && !document.querySelector('input[type="password"]')`);
      await page.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Calidad de datos'||b.title==='Calidad de datos').click()`);
      await page.until(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Revisar')`);
      await page.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Revisar').click()`);
      await page.until(`!!document.querySelector('dialog[open] input[value="MISMA"]')`);
      expect(await page.evaluate(`document.querySelectorAll('dialog input[type="radio"]:checked').length`)).toBe(0);
      expect(await page.evaluate(`document.querySelector('dialog').innerText.includes('Garantía existente') && document.querySelector('dialog').innerText.includes('Nueva nómina')`)).toBe(true);
      await page.evaluate(`document.querySelector('dialog input[value="MISMA"]').click(); const el=document.querySelector('dialog textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Revisión ficticia desde el navegador'); el.dispatchEvent(new Event('input',{bubbles:true}));`);
      await page.evaluate(`Array.from(document.querySelectorAll('dialog button')).find(b=>b.textContent.includes('Confirmar decisión')).click()`);
      await page.until(`!document.querySelector('dialog[open]') || document.querySelector('dialog').innerText.includes('Decisión registrada')`);
      const result = await fetch(origin + '/api/calidad-datos/pendientes', { headers: { cookie } }); expect((await result.json()).pendientesTotales).toBe(0);
      await page.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      expect(await page.evaluate(`document.documentElement.scrollWidth <= 390`)).toBe(true);
    } finally { await page.close(); }
  }, 60000);
});

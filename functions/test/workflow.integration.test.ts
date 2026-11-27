import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import type { FastifyInstance } from 'fastify';
import { assertEnvironment } from '../src/environment.js';

let app: FastifyInstance;
let actor: import('../src/auth.js').User;
let cookie = '';
let guaranteeId = '';
let firstPending = '';
let firstDecision: Record<string, unknown>;
let state: typeof import('../src/platform.js');
const origin = 'http://127.0.0.1:5000';
const headers = () => ({ origin, cookie });
const row = (start = '2026-11-01', deadline = '2026-11-30', center = 'Establecimiento ficticio') => ['Problema ficticio', '10000000', '8', 'Paciente ficticio', start, deadline, 0, 'Garantía ficticia', center];
async function workbook(rows: unknown[][]) {
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Nómina ficticia');
  sheet.addRow(['Problema de salud', 'RUT', 'DV', 'Nombre', 'Fecha de Inicio', 'Fecha Limite', 'Dias que faltan para el Vencimiento de la Garantia', 'Nombre de la garantia', 'Responsable de la garantia']);
  rows.forEach(r => sheet.addRow(r)); return Buffer.from(await book.xlsx.writeBuffer());
}
const files = new Map<string, { rows: string; buffer: Buffer }>();
async function upload(rows: unknown[][], id = randomUUID()) {
  const saved = files.get(id), key = JSON.stringify(rows);
  const boundary = 'testBoundary', buffer = saved?.rows === key ? saved.buffer : await workbook(rows);
  files.set(id, { rows: key, buffer });
  const payload = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="archivo"; filename="nomina-ficticia.xlsx"\r\nContent-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n\r\n`), buffer, Buffer.from(`\r\n--${boundary}--\r\n`)]);
  return app.inject({ method: 'POST', url: '/api/importaciones', headers: { ...headers(), 'content-type': `multipart/form-data; boundary=${boundary}`, 'x-import-request-id': id }, payload });
}
const api = (url: string) => app.inject({ url, headers: headers() });
beforeAll(async () => {
  if (!assertEnvironment().demo) throw new Error('Las integraciones solo admiten proyecto demo'); process.env.APP_ORIGINS = origin;
  state = await import('../src/platform.js');
  for (const url of [`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/databases/(default)/documents`, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/accounts`]) {
    const result = await fetch(url, { method: 'DELETE' }); if (!result.ok) throw new Error('Preparación del emulador fallida');
  }
  const id = randomUUID(), password = 'Solo-Ficticio-2026!';
  await state.auth.createUser({ uid: id, email: 'supervisor@example.invalid', password });
  actor = await (await import('../src/auth.js')).saveUser(id, { username: 'supervisor.prueba', nombre: 'Supervisor ficticio', apellido: 'Prueba', email: 'supervisor@example.invalid', password, rol: 'ADMIN', activo: true, puedeCargarNominas: true, recibirInformeAutomatico: false });
  app = await (await import('../src/app.js')).buildFirebaseApp();
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin }, payload: { username: actor.username, password } });
  expect(login.statusCode).toBe(200); cookie = String(login.headers['set-cookie']).split(';')[0];
});
  afterAll(async () => {
    await app?.close();
    // Capture the complete clinical flow before another isolated suite resets it.
    // The PowerShell runner restarts Auth/Firestore from this export afterwards.
    await new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/persistence-probe.mjs', 'export'], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: process.env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      let errors = ''; child.stderr.on('data', chunk => { errors += chunk; });
      child.on('error', reject); child.on('exit', code => code === 0 ? resolve() : reject(new Error(`Exportación sintética falló: ${errors}`)));
    });
  }, 60000);
describe('Importador, gestión, calidad y supervisión con Firestore real emulado', () => {
  it('importa la nómina base y conserva el contrato de respuesta', async () => {
    const result = await upload([row()]); expect(result.statusCode).toBe(201); expect(result.json().data.registrosNuevos).toBe(1);
    const list = await api('/api/garantias'); expect(list.statusCode).toBe(200); expect(list.json().data).toHaveLength(1); guaranteeId = list.json().data[0].id;
  });
  it('el dashboard usa los agregados reales y el estado de gestión', async () => { const result = await api('/api/dashboard'); expect(result.statusCode).toBe(200); expect(result.json().data.total).toBe(1); expect(result.json().data.conteosPorGestion.SIN_GESTION).toBe(1); });
  it('conserva búsquedas, filtros de fecha y ordenamientos', async () => {
    for (const query of ['nombre=Paciente', 'rut=10000000-8', 'fechaLimiteDesde=2026-11-01&sort=responsable', 'fechaLimiteHasta=2026-12-31&sort=fechaInicio&order=desc']) { const r = await api('/api/garantias?' + query); expect(r.statusCode).toBe(200); expect(r.json().pagination.total).toBe(1); }
    expect((await api('/api/garantias?rut=10000000-9')).json().pagination.total).toBe(0);
  });
  it('registra una actuación y rechaza revisiones obsoletas', async () => {
    const options = { method: 'POST' as const, url: `/api/garantias/${guaranteeId}/gestion`, headers: headers(), payload: { tipoActuacion: 'CITACION', comentario: 'Gestión completamente ficticia', revisionGestion: 0 } };
    const saved = await app.inject(options); expect(saved.statusCode).toBe(200); expect(saved.json().data.estadoGestion).toBe('EN_GESTION'); expect((await app.inject(options)).statusCode).toBe(409);
  });
  it('reimporta una coincidencia exacta cambiando límite y responsable sin perder gestión', async () => {
    const result = await upload([row('2026-11-01', '2026-12-01', 'Centro ficticio actualizado')]); expect(result.json().data.registrosActualizados).toBe(1);
    const detail = (await api(`/api/garantias/${guaranteeId}`)).json().data; expect(detail.estadoGestion).toBe('EN_GESTION'); expect(detail.eventos).toHaveLength(1); expect(detail.revisionGestion).toBe(1);
  });
  it('omite repeticiones equivalentes sin crear más garantías', async () => { const r = row('2026-11-01', '2026-12-01', 'Centro ficticio actualizado'); const result = await upload([r, r]); expect(result.statusCode).toBe(201); expect(result.json().data.registrosRepetidosOmitidos).toBe(1); expect((await api('/api/garantias')).json().pagination.total).toBe(1); });
  it('retiene una fecha de inicio distinta', async () => { const result = await upload([row('2026-11-02', '2026-12-02')]); expect(result.statusCode).toBe(201); expect(result.json().data.registrosPendientesRevision).toBe(1); const pending = (await api('/api/calidad-datos/pendientes')).json(); expect(pending.pendientesTotales).toBe(1); firstPending = pending.data[0].id; });
  it('compara candidatas y exige justificación', async () => {
    const detail = (await api(`/api/calidad-datos/pendientes/${firstPending}`)).json().data;
    expect(detail.candidatas[0].id).toBe(guaranteeId); expect(detail.candidatas[0].diferencias).toContain('fechaInicio');
    const result = await app.inject({ method: 'POST', url: `/api/calidad-datos/pendientes/${firstPending}/resolver`, headers: headers(), payload: { version: detail.version, solicitudId: randomUUID(), huellaRevision: detail.huellaRevision, decision: 'MISMA', garantiaExistenteId: guaranteeId, justificacion: '' } }); expect(result.statusCode).toBe(400);
    firstDecision = { version: detail.version, solicitudId: randomUUID(), huellaRevision: detail.huellaRevision, decision: 'MISMA', garantiaExistenteId: guaranteeId, justificacion: 'Corresponde a la misma garantía ficticia' };
  });
  it('resuelve MISMA sin cambiar fuentes, gestión ni número de garantías', async () => { const result = await app.inject({ method: 'POST', url: `/api/calidad-datos/pendientes/${firstPending}/resolver`, headers: headers(), payload: firstDecision }); expect(result.statusCode).toBe(200); expect(result.json().data.repetida).toBe(false); expect((await api('/api/garantias')).json().pagination.total).toBe(1); });
  it('reintenta MISMA sin duplicar auditoría', async () => { const result = await app.inject({ method: 'POST', url: `/api/calidad-datos/pendientes/${firstPending}/resolver`, headers: headers(), payload: firstDecision }); expect(result.statusCode).toBe(200); expect(result.json().data.repetida).toBe(true); expect((await api('/api/calidad-datos/decisiones')).json().pagination.total).toBe(1); });
  it('resuelve DISTINTA creando exactamente una nueva garantía', async () => {
    await upload([row('2026-11-03', '2026-12-03')]); const pending = (await api('/api/calidad-datos/pendientes')).json().data[0]; const detail = (await api(`/api/calidad-datos/pendientes/${pending.id}`)).json().data;
    const body = { version: detail.version, solicitudId: randomUUID(), huellaRevision: detail.huellaRevision, decision: 'DISTINTA', confirmaDistintaDeTodas: true, justificacion: 'Es otro episodio ficticio verificado' };
    const request = { method: 'POST' as const, url: `/api/calidad-datos/pendientes/${pending.id}/resolver`, headers: headers(), payload: body };
    expect((await app.inject(request)).statusCode).toBe(200); expect((await app.inject(request)).json().data.repetida).toBe(true); expect((await api('/api/garantias')).json().pagination.total).toBe(2);
  });
  it('ACTUALIZAR cambia solo fuentes y conserva gestión e historial', async () => {
    await upload([row('2026-11-04', '2026-12-04', 'Centro nuevo ficticio')]); const pending = (await api('/api/calidad-datos/pendientes')).json().data[0]; const detail = (await api(`/api/calidad-datos/pendientes/${pending.id}`)).json().data;
    const response = await app.inject({ method: 'POST', url: `/api/calidad-datos/pendientes/${pending.id}/resolver`, headers: headers(), payload: { version: detail.version, solicitudId: randomUUID(), huellaRevision: detail.huellaRevision, decision: 'MISMA', actualizarDatos: true, garantiaExistenteId: guaranteeId, justificacion: 'Actualización ficticia justificada' } });
    expect(response.statusCode).toBe(200); expect(response.json().data.resolucion.actualizarDatos).toBe(true);
    const saved = (await api(`/api/garantias/${guaranteeId}`)).json().data; expect(saved.fechaInicio).toBe('2026-11-04'); expect(saved.estadoGestion).toBe('EN_GESTION'); expect(saved.revisionGestion).toBe(1); expect(saved.eventos).toHaveLength(1);
  });
  it('registra las tres decisiones en Gestiones y cambios', async () => { const result = await api('/api/supervision/eventos'); expect(result.statusCode).toBe(200); expect(result.json().data.eventos.filter((e: { tipo: string }) => e.tipo === 'REVISION_IMPORTACION')).toHaveLength(3); });
  it('pagina con cursores conservando el contrato de números de página', async () => { const a = await api('/api/garantias?limit=1&page=1'), b = await api('/api/garantias?limit=1&page=2'); expect(a.statusCode).toBe(200); expect(b.statusCode).toBe(200); expect(a.json().data[0].id).not.toBe(b.json().data[0].id); });
  it('mantiene resumen, coberturas y distribuciones SOME reales', async () => { const result = await api('/api/supervision/resumen'); expect(result.statusCode).toBe(200); expect(result.json().data.indicadores.totalGarantias).toBe(2); expect(result.json().data.cobertura.sinProfesional).toBe(2); });
  it('rechaza cumplimiento sin respaldo y permite cumplir/reabrir con revisión', async () => {
    const url = `/api/garantias/${guaranteeId}/estado-gestion`;
    expect((await app.inject({ method: 'POST', url, headers: headers(), payload: { estadoGestion: 'CUMPLIDA', revisionGestion: 1 } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url, headers: headers(), payload: { estadoGestion: 'CUMPLIDA', revisionGestion: 1, respaldo: 'Respaldo ficticio' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: `/api/garantias/${guaranteeId}/reabrir`, headers: headers(), payload: { motivo: 'Reapertura ficticia justificada', revisionGestion: 2 } })).statusCode).toBe(200);
  });
  it('la misma solicitud de importación se aplica una sola vez', async () => { const id = randomUUID(), r = row('2026-11-04', '2026-12-04', 'Centro nuevo ficticio'); expect((await upload([r], id)).statusCode).toBe(201); expect((await upload([r], id)).statusCode).toBe(201); expect((await api('/api/garantias')).json().pagination.total).toBe(2); });
  it('identifica contradicciones antes de modificar la garantía', async () => { const result = await upload([row('2026-11-04', '2026-12-10'), row('2026-11-04', '2026-12-11')]); expect(result.statusCode).toBe(201); expect(result.json().data.registrosPendientesRevision).toBe(2); expect((await api(`/api/garantias/${guaranteeId}`)).json().data.fechaLimite).toBe('2026-12-04'); });
  it('dos resoluciones simultáneas producen un solo ganador', async () => {
    const pending = (await api('/api/calidad-datos/pendientes')).json().data[0], detail = (await api(`/api/calidad-datos/pendientes/${pending.id}`)).json().data;
    const base = { version: detail.version, huellaRevision: detail.huellaRevision, justificacion: 'Revisión simultánea ficticia' };
    const [a, b] = await Promise.all([{ ...base, solicitudId: randomUUID(), decision: 'MISMA', garantiaExistenteId: guaranteeId }, { ...base, solicitudId: randomUUID(), decision: 'DISTINTA', confirmaDistintaDeTodas: true }].map(payload => app.inject({ method: 'POST', url: `/api/calidad-datos/pendientes/${pending.id}/resolver`, headers: headers(), payload })));
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
  });
  it('una gestión posterior invalida la comparación abierta', async () => {
    const pending = (await api('/api/calidad-datos/pendientes')).json().data[0], detail = (await api(`/api/calidad-datos/pendientes/${pending.id}`)).json().data;
    const current = (await api(`/api/garantias/${guaranteeId}`)).json().data;
    await app.inject({ method: 'POST', url: `/api/garantias/${guaranteeId}/gestion`, headers: headers(), payload: { tipoActuacion: 'OTRA_GESTION', revisionGestion: current.revisionGestion } });
    const stale = await app.inject({ method: 'POST', url: `/api/calidad-datos/pendientes/${pending.id}/resolver`, headers: headers(), payload: { version: detail.version, huellaRevision: detail.huellaRevision, justificacion: 'Decisión ficticia obsoleta', solicitudId: randomUUID(), decision: 'MISMA', garantiaExistenteId: guaranteeId } }); expect(stale.statusCode).toBe(409); expect(stale.json().error.code).toBe('STALE_CANDIDATES');
  });
  it('LECTOR solo ve sus responsabilidades y PROFESIONAL no accede a Calidad/SOME', async () => {
    const { saveUser } = await import('../src/auth.js');
    for (const role of ['LECTOR', 'PROFESIONAL'] as const) {
      const id = randomUUID(), password = 'Usuario-Ficticio-2026!', username = `prueba.${role.toLowerCase()}`;
      await state.auth.createUser({ uid: id, email: `${username}@example.invalid`, password });
      const user = await saveUser(id, { username, nombre: `${role} ficticio`, apellido: 'Prueba', email: `${username}@example.invalid`, password, rol: role, activo: true, puedeCargarNominas: false, recibirInformeAutomatico: false }, actor);
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin }, payload: { username, password } });
      const session = String(login.headers['set-cookie']).split(';')[0];
      for (const path of ['/api/calidad-datos/pendientes', '/api/calidad-datos/decisiones', '/api/supervision/resumen']) expect((await app.inject({ url: path, headers: { cookie: session } })).statusCode).toBe(403);
      if (role === 'LECTOR') {
        expect((await app.inject({ url: '/api/garantias', headers: { cookie: session } })).json().pagination.total).toBe(0);
        expect((await app.inject({ url: `/api/garantias/${guaranteeId}`, headers: { cookie: session } })).statusCode).toBe(404);
        const target = (await api('/api/supervision/responsabilidades')).json().data.funcionarios.find((u: { id: string }) => u.id === id);
        const saved = await app.inject({ method: 'PUT', url: `/api/supervision/responsabilidades/${id}`, headers: headers(), payload: { revision: target.revision, reglasAsignacion: [{ problemaSalud: 'Problema ficticio', establecimiento: '', tipoGarantia: '' }] } }); expect(saved.statusCode).toBe(200);
        expect((await app.inject({ url: '/api/garantias', headers: { cookie: session } })).json().pagination.total).toBeGreaterThan(0);
        expect((await app.inject({ method: 'POST', url: `/api/garantias/${guaranteeId}/gestion`, headers: { origin, cookie: session }, payload: { tipoActuacion: 'CITACION', revisionGestion: 4 } })).statusCode).toBe(403);
      }
    }
  });
  it('envía informes ficticios sin duplicados y bloquea cambios de destinatario durante SMTP', async () => {
    const { saveUser } = await import('../src/auth.js'), { runReports } = await import('../src/reports.js');
    const id = randomUUID(), password = 'Coordinacion-Ficticia-2026!';
    await state.auth.createUser({ uid: id, email: 'coordinacion@example.invalid', password });
    await saveUser(id, { username: 'coordinacion.prueba', nombre: 'Coordinación ficticia', apellido: 'Prueba', email: 'coordinacion@example.invalid', password, rol: 'COORDINADOR_SOME', activo: true, puedeCargarNominas: true, recibirInformeAutomatico: false }, actor);
    let sent = 0, entered!: () => void, release!: () => void;
    const sending = new Promise<void>(r => { entered = r; }), gate = new Promise<void>(r => { release = r; });
    const mailer = { send: async (message: { to: string | string[]; text: string }) => { sent++; expect(message.to).toBe('coordinacion@example.invalid'); expect(message.text).toContain('Paciente ficticio'); entered(); await gate; return { messageId: 'ficticio@example.invalid' }; } };
    const execution = runReports('2026-11-27', mailer); await sending;
    const competing = await runReports('2026-11-27', mailer); expect(competing.aceptadosSmtp).toBe(0);
    const edit = await app.inject({ method: 'PUT', url: `/api/usuarios/${id}`, headers: headers(), payload: { nombre: 'Coordinación ficticia', email: 'otro@example.invalid', rol: 'COORDINADOR_SOME', activo: true } }); expect(edit.statusCode).toBe(409); expect(edit.json().error.code).toBe('REPORT_IN_PROGRESS');
    release(); expect((await execution).aceptadosSmtp).toBe(1); expect(sent).toBe(1);
    await runReports('2026-11-27', mailer); expect(sent).toBe(1);
    const latest = await api('/api/notificaciones/ultimos-resultados-individuales'); expect(latest.statusCode).toBe(200); expect(latest.json().data.some((r: { estado: string }) => r.estado === 'ACEPTADO_SMTP')).toBe(true);
  });
  it('el historial persiste al cerrar y reconstruir la API', async () => {
    const before = (await api('/api/calidad-datos/decisiones')).json().pagination.total;
    await app.close(); app = await (await import('../src/app.js')).buildFirebaseApp();
    expect((await api('/api/calidad-datos/decisiones')).json().pagination.total).toBe(before);
    expect((await api('/api/auth/me')).statusCode).toBe(200);
  });
  it('reintenta fallos SMTP transitorios con un nuevo intento persistente', async () => {
    const { runReports } = await import('../src/reports.js');
    const coordinator = (await state.db.collection('usuarios').where('rol','==','COORDINADOR_SOME').get()).docs[0];
    let calls = 0;
    const mailer = { send: async () => { calls++; if (calls === 1) throw Object.assign(new Error('Fallo ficticio'), { code: 'ECONNREFUSED' }); return { messageId: 'reintento@example.invalid' }; } };
    await runReports('2026-11-28', mailer);
    const ref = state.db.collection('informes').doc(state.digest([coordinator.id,'2026-11-28','diario']));
    expect((await ref.get()).data()!.estado).toBe('FALLIDO');
    await ref.update({ finalizadoAt: '2026-01-01T00:00:00.000Z' });
    await runReports('2026-11-28', mailer);
    expect(calls).toBe(2); expect((await ref.get()).data()!.estado).toBe('ACEPTADO_SMTP'); expect((await ref.collection('intentos').get()).size).toBe(2);
  });
  it('un intento abandonado queda INCIERTO y nunca se reenvía automáticamente', async () => {
    const { runReports } = await import('../src/reports.js');
    const coordinator = (await state.db.collection('usuarios').where('rol','==','COORDINADOR_SOME').get()).docs[0];
    const ref = state.db.collection('informes').doc(state.digest([coordinator.id,'2026-11-29','diario']));
    await ref.set({ estado: 'EN_PROCESO', iniciadoAt: '2026-01-01T00:00:00.000Z', intentos: 1 });
    await ref.collection('intentos').doc('1').set({ estado: 'EN_PROCESO' });
    await coordinator.ref.update({ envioEnCurso: ref.id });
    let calls = 0; const mailer = { send: async () => { calls++; return {}; } };
    await runReports('2026-11-29', mailer); await runReports('2026-11-29', mailer);
    expect(calls).toBe(0); expect((await ref.get()).data()!.estado).toBe('INCIERTO'); expect((await ref.collection('intentos').doc('1').get()).data()!.estado).toBe('INCIERTO'); expect((await coordinator.ref.get()).data()!.envioEnCurso).toBeNull();
  });
    it('no entrega informes a una cuenta deshabilitada directamente en Authentication', async () => {
      const { runReports } = await import('../src/reports.js');
      const coordinator = (await state.db.collection('usuarios').where('rol','==','COORDINADOR_SOME').get()).docs[0];
      await state.auth.updateUser(coordinator.id, { disabled: true });
      let calls = 0;
      try {
        await runReports('2026-11-30', { send: async () => { calls++; return {}; } });
        expect(calls).toBe(0);
        expect((await state.db.collection('informes').doc(state.digest([coordinator.id,'2026-11-30','diario'])).get()).exists).toBe(false);
      } finally { await state.auth.updateUser(coordinator.id, { disabled: false }); }
    });
    it('limpia datos técnicos vencidos conservando garantías y auditoría', async () => {
    const { cleanupTransient } = await import('../src/reports.js');
    const guarantees = (await state.db.collection('garantias').count().get()).data().count, resolutions = (await state.db.collection('resolucionesImportacion').count().get()).data().count;
    const expired = state.db.collection('sesiones').doc('sesion-ficticia-vencida'); await expired.set({ expiraAt: 0 });
    await cleanupTransient(); expect((await expired.get()).exists).toBe(false);
    expect((await state.db.collection('garantias').count().get()).data().count).toBe(guarantees); expect((await state.db.collection('resolucionesImportacion').count().get()).data().count).toBe(resolutions);
  });
  it('retoma una importación interrumpida sin repetir grupos confirmados', async () => {
    const { stableId } = await import('../src/imports.js');
    const dv = (value: string) => { let sum=0, factor=2; for (let i=value.length-1;i>=0;i--) { sum+=Number(value[i])*factor; factor=factor===7?2:factor+1; } const result=11-sum%11; return result===11?'0':result===10?'K':String(result); };
    const create = (number: string) => { const r=row(); r[1]=number; r[2]=dv(number); return r; };
    const rows=[create('80000000'),row('2026-11-06','2026-12-06'),create('80000001')];
    const id=randomUUID(), collision=state.db.collection('filasImportacion').doc(stableId([id,'Nómina ficticia',3]));
    const before=(await state.db.collection('garantias').count().get()).data().count;
    await collision.set({ pruebaColision: true });
    expect((await upload(rows,id)).statusCode).toBe(500);
    expect((await state.db.collection('garantias').count().get()).data().count).toBe(before+1);
    await collision.delete();
    const resumed=await upload(rows,id); expect(resumed.statusCode).toBe(201); expect(resumed.json().data.registrosNuevos).toBe(2); expect(resumed.json().data.registrosPendientesRevision).toBe(1);
    expect((await state.db.collection('garantias').count().get()).data().count).toBe(before+2);
  });
  it('conserva una secuencia global única de actuaciones entre garantías', async () => {
    const other = (await api('/api/garantias')).json().data.find((g: { id: string }) => g.id !== guaranteeId);
    const first = (await state.db.collection('eventos').get()).docs.map(d => d.data().secuencia as number);
    const response = await app.inject({ method: 'POST', url: `/api/garantias/${other.id}/gestion`, headers: headers(), payload: { tipoActuacion: 'OTRA_GESTION', revisionGestion: other.revisionGestion } });
    expect(response.statusCode).toBe(200); expect(first).not.toContain(response.json().data.evento.secuencia);
    expect(response.json().data.evento.secuencia).toBeGreaterThan(Math.max(...first));
  });
  it('procesa y reimporta una nómina de 150 filas ficticias', async () => {
    const rows=Array.from({length:150},(_,i)=>{ const r=row(), number=String(20000000+i); let sum=0,factor=2; for(let j=number.length-1;j>=0;j--){sum+=Number(number[j])*factor;factor=factor===7?2:factor+1;} const result=11-sum%11; r[1]=number;r[2]=result===11?'0':result===10?'K':String(result);r[3]=`Paciente ficticio ${i+1}`;return r; });
    const start=performance.now(), first=await upload(rows); expect(first.statusCode).toBe(201); expect(first.json().data.registrosNuevos).toBe(150);
    const middle=performance.now(), second=await upload(rows); expect(second.statusCode).toBe(201); expect(second.json().data.registrosSinCambios).toBe(150); expect(second.json().data.registrosNuevos).toBe(0);
    console.info(JSON.stringify({syntheticRows:150,firstImportMs:Math.round(middle-start),reimportMs:Math.round(performance.now()-middle)}));
  },120000);
});

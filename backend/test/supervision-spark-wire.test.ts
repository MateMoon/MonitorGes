// @vitest-environment jsdom
import { createElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { restoreSupervisionActivityNulls } from '../../src/services/supervision-wire';
import { getSupervisionActivity } from '../../src/services/supervision';
import Panel from '../../src/pages/SupervisionActivity';
import { sparkRequest } from '../../src/services/spark-transport';

const management = { id: 'gestion-ficticia', secuencia: 1, tipo: 'ACTUACION', tipoActuacion: 'CITACION', comentario: 'Gestión ficticia', estadoAnterior: 'SIN_GESTION', estadoNuevo: 'EN_GESTION', createdAt: '2026-12-02T12:00:00Z', autorNombre: 'Autor ficticio', usuarioId: 'usuario-ficticio',
  garantia: { id: 'garantia-ficticia', paciente: { nombre: 'Paciente ficticio' }, problemaSalud: 'Problema ficticio', nombreGarantia: 'Garantía ficticia', establecimiento: 'Centro ficticio', estadoGestion: 'EN_GESTION' } };
const review = { id: 'revision-importacion:revision-ficticia', tipo: 'REVISION_IMPORTACION', createdAt: '2026-12-02T13:00:00Z', autorNombre: 'Supervisor ficticio', usuarioId: 'supervisor-ficticio', garantia: management.garantia,
  revisionImportacion: { id: 'revision-ficticia', decision: 'MISMA', descripcion: 'Se conservó la garantía existente', justificacion: 'Justificación ficticia', garantiaResultadoId: management.garantia.id, origen: { importacionId: 'importacion-ficticia' } } };
const compact = () => ({ generadoAt: '2026-12-02T14:00:00Z', zonaHoraria: 'America/Santiago', alcance: 'GLOBAL', limite: 30, eventos: [review, management] });
const respond = (data: unknown) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete window.google; });

it.each([['/api/supervision/eventos', 200, true], ['/api/supervision/eventos', 403, false], ['/api/calidad-datos/decisiones', 200, false]] as const)('adapta exclusivamente el RPC autorizado del historial: %s / %i', async (path, status, adapt) => {
  let success: (value: any) => void = () => {};
  const run = { withSuccessHandler(fn: typeof success) { success = fn; return run; }, withFailureHandler() { return run; }, gesRequest: vi.fn(() => success({ status, body: { data: compact() } })) };
  window.google = { script: { run } };
  const response = await sparkRequest(path);
  expect(response.status).toBe(status);
  const body = await response.json();
  expect(body.data).toEqual(adapt ? restoreSupervisionActivityNulls(compact()) : compact());
  expect(run.gesRequest).toHaveBeenCalledTimes(1);
});

it('reproduce el rechazo del historial RPC sin los campos nulos', async () => {
  respond(compact());
  await expect(getSupervisionActivity()).rejects.toMatchObject({ code: 'INVALID_SUPERVISION_ACTIVITY_RESPONSE' });
});
it('restaura solo los campos nulos y muestra revisiones y gestiones sin cambiar el orden', async () => {
  const input = compact(), normalized = restoreSupervisionActivityNulls(input);
  respond(normalized);
  const result = await getSupervisionActivity();
  expect(result.eventos.map(e => e.id)).toEqual([review.id, management.id]);
  expect(result.eventos[0]).toMatchObject({ secuencia: null, respaldo: null, tipoActuacion: null, revisionImportacion: { origen: { archivo: null, hoja: null, numeroFila: null } } });
  expect(result.eventos[1]).toMatchObject({ secuencia: 1, tipoActuacion: 'CITACION', respaldo: null });
  expect('respaldo' in input.eventos[1]).toBe(false);
  render(createElement(Panel, { isAdmin: true, nav: vi.fn(), onSessionExpired: vi.fn() }));
  const list = await screen.findByRole('list', { name: 'Eventos de gestión' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  expect(within(list).getByText('Revisión de importación')).toBeTruthy();
  expect(within(list).getByText('Actuación registrada')).toBeTruthy();
});
it.each(['author', 'id', 'date', 'sequence', 'action', 'state', 'review-sequence', 'decision'])('conserva el rechazo de datos inválidos: %s', async kind => {
  const input: any = structuredClone(compact());
  if (kind === 'author') delete input.eventos[0].autorNombre;
  if (kind === 'id') delete input.eventos[0].garantia.id;
  if (kind === 'date') input.eventos[0].createdAt = 'fecha-invalida';
  if (kind === 'sequence') delete input.eventos[1].secuencia;
  if (kind === 'action') input.eventos[1].tipoActuacion = 'ACCION_INVALIDA';
  if (kind === 'state') input.eventos[1].estadoNuevo = 'ESTADO_INVALIDO';
  if (kind === 'review-sequence') input.eventos[0].secuencia = 42;
  if (kind === 'decision') input.eventos[0].revisionImportacion.decision = 'DECISION_INVALIDA';
  respond(restoreSupervisionActivityNulls(input));
  await expect(getSupervisionActivity()).rejects.toMatchObject({ code: 'INVALID_SUPERVISION_ACTIVITY_RESPONSE' });
});
it('es idempotente y no transforma respuestas que no sean historiales', () => {
  const input = restoreSupervisionActivityNulls(compact());
  expect(restoreSupervisionActivityNulls(input)).toEqual(input);
  for (const value of [null, [], { error: 'No autorizado' }, { eventos: null }]) expect(restoreSupervisionActivityNulls(value)).toBe(value);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { JSDOM } from 'jsdom';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { build } = require('esbuild');
fs.mkdirSync('local/.state', { recursive: true });
await build({ entryPoints: ['src/components/CachedScreen.tsx'], outfile: 'local/.state/cache-component.mjs', bundle: true, format: 'esm', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'] });
const dom = new JSDOM('<html><body></body></html>', { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, Event: dom.window.Event, document: dom.window.document, HTMLElement: dom.window.HTMLElement, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true });
window.scrollTo = () => {};
const React = await import('react');
const { render, act, cleanup, fireEvent } = await import('@testing-library/react');
const { default: CachedScreen, useScreenRevision } = await import(pathToFileURL(path.resolve('local/.state/cache-component.mjs')));
const { santiagoDay, isMutation, advanceSession, sessionGeneration } = await import('../src/services/session-data.ts');

test('retiene filtros sin consultar al volver; invalida solo al activar y caduca', async () => {
  let queries = 0;
  function Probe() { const revision = useScreenRevision(); const [q, setQ] = React.useState(''); React.useEffect(() => { queries++ }, [revision]); return React.createElement('input', { value: q, onChange: e => setQ(e.target.value) }) }
  const tree = active => React.createElement(CachedScreen, { name: 'test', active }, React.createElement(Probe));
  const ui = render(tree(true)); assert.equal(queries, 1);
  fireEvent.change(ui.container.querySelector('input'), { target: { value: 'filtro ficticio' } });
  ui.rerender(tree(false)); ui.rerender(tree(true));
  assert.equal(queries, 1); assert.equal(ui.container.querySelector('input').value, 'filtro ficticio');
  ui.rerender(tree(false)); act(() => window.dispatchEvent(new window.Event('ges:data-invalidated')));
  assert.equal(queries, 1); ui.rerender(tree(true)); assert.equal(queries, 2);
  act(() => window.dispatchEvent(new window.Event('ges:data-invalidated'))); assert.equal(queries, 3);
  ui.rerender(tree(false)); const clock = Date.now; Date.now = () => clock() + 301000;
  try { ui.rerender(tree(true)); assert.equal(queries, 4) } finally { Date.now = clock }
  cleanup(); render(tree(true)); assert.equal(queries, 5); cleanup();
});
test('medianoche Santiago e invalidación de todas las escrituras clínicas', () => {
  assert.notEqual(santiagoDay(new Date('2026-12-02T02:59:59Z')), santiagoDay(new Date('2026-12-02T03:00:00Z')));
  for (const p of ['/api/importaciones', '/api/garantias/id/gestion', '/api/garantias/id/cumplir', '/api/garantias/id/reabrir', '/api/calidad-datos/pendientes/id/resolver', '/api/usuarios/id', '/api/supervision/responsabilidades/id']) assert.equal(isMutation(p, 'POST'), true);
  assert.equal(isMutation('/api/garantias/buscar', 'POST'), false);
  assert.equal(isMutation('/api/dashboard'), false);
  const previous = sessionGeneration(); advanceSession(); assert.notEqual(sessionGeneration(), previous);
});

import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

export async function browser() {
  const server = createServer(); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port; await new Promise<void>(resolve => server.close(() => resolve()));
  const profile = await mkdtemp(join(tmpdir(), 'ges-firebase-browser-'));
  const child = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let target: { webSocketDebuggerUrl: string } | undefined;
  for (let i = 0; i < 40; i++) { try { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json() as { type: string; webSocketDebuggerUrl: string }[]; target = pages.find(p => p.type === 'page'); if (target) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
  if (!target) { child.kill(); throw new Error('Chrome de prueba no inició'); }
  const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise<void>((resolve, reject) => { socket.onopen = () => resolve(); socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  socket.onmessage = event => { const message = JSON.parse(String(event.data)); if (!message.id) return; const request = pending.get(message.id); pending.delete(message.id); if (message.error) request?.reject(new Error(message.error.message)); else request?.resolve(message.result); };
  const call = (method: string, params: object = {}) => new Promise<any>((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 10000); timer.unref(); });
  await call('Page.enable'); await call('Network.enable'); await call('Network.setBlockedURLs', { urls: ['https://*'] });
  const evaluate = async (expression: string) => { const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error('Error en el navegador de prueba'); return result.result.value; };
  const until = async (expression: string) => { for (let i = 0; i < 60; i++) { if (await evaluate(expression)) return; await new Promise(r => setTimeout(r, 150)); } throw new Error(`La interfaz no alcanzó el estado esperado: ${expression}`); };
  return { call, evaluate, until, close: async () => { await call('Browser.close').catch(() => undefined); socket.close(); child.kill(); } };
}

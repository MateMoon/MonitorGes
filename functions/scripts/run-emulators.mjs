import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The hub exports via a temporary directory in cwd. Keep it outside functions/
// so its watcher cannot lock the export files on Windows during rename.
const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = fileURLToPath(new URL('../node_modules/firebase-tools/lib/bin/firebase.js', import.meta.url));
const testing = process.argv.includes('--test');
const args = testing
  ? ['emulators:exec', '--config', 'firebase.json', '--project', 'demo-monitor-ges', '--only', 'auth,firestore,functions,hosting', 'npm --prefix functions run test:integration']
  : ['emulators:start', '--config', 'firebase.json', '--project', 'demo-monitor-ges'];
const child = spawn(process.execPath, [cli, ...args], { cwd: root, env: { ...process.env, GCLOUD_PROJECT: 'demo-monitor-ges', AUTO_EMAIL_ENABLED: 'false' }, windowsHide: true, stdio: 'inherit' });
child.on('error', () => { console.error('No se pudo iniciar Firebase Emulator Suite.'); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });

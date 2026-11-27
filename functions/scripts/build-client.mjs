import { spawnSync } from 'node:child_process';
const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run','build'], { cwd: new URL('../../', import.meta.url), env: { ...process.env, VITE_API_URL: '', FIGMA_PUBLIC_URL: '' }, stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);

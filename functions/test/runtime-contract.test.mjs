import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
it('Firestore deniega el acceso del cliente a todos los documentos', () => {
  const rules = readFileSync(new URL('firestore.rules', root), 'utf8');
  assert.match(rules, /allow read, write: if false/);
  assert.doesNotMatch(rules, /allow\s+\w[^;]*if\s+true/);
});
it('el runtime Functions no depende de PostgreSQL', () => {
  const pkg = JSON.parse(readFileSync(new URL('functions/package.json', root), 'utf8'));
  assert.equal(pkg.dependencies.prisma, undefined);
  assert.equal(pkg.dependencies['@prisma/client'], undefined);
  assert.equal(pkg.dependencies.pg, undefined);
  assert.equal(pkg.engines.node, '22');
  assert.equal(pkg.scripts['gcp-build'], '');
});
it('un despliegue sin autorización explícita se rechaza', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/check-readiness.mjs', import.meta.url))], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Falta autorización explícita/);
});

// Read-only publication checks. Stores technical metadata only; never clinical data.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { appsScriptProject, assertPublishable } from './apps-script-project.mjs';
import { googleSession } from './google-session.mjs';

const folder = fileURLToPath(new URL('../.state/performance-release/', import.meta.url));
const before = JSON.parse(fs.readFileSync(path.join(folder, 'before.json'), 'utf8'));
const state = JSON.parse(fs.readFileSync(path.join(folder, 'state.json'), 'utf8'));
const record = JSON.parse(fs.readFileSync(new URL('../.state/google-deployment.json', import.meta.url), 'utf8'));
assert.equal(before.projectId, 'monges-4fb7c');
assert.equal(state.phase, 'metrics-off');
assert.equal(state.until, 0);
const project = await appsScriptProject();
const deployments = await project.deployments();
const active = deployments.deployments.find(d => d.deploymentId === before.record.deploymentId);
assert.equal(active.deploymentConfig.versionNumber, record.versionNumber);
const content = await project.content(record.versionNumber);
const publication = assertPublishable(content);
const protectedFiles = ['Auth', 'Automation', 'Firestore', 'Runtime', 'appsscript'];
for (const name of protectedFiles) {
  assert.equal(content.files.find(f => f.name === name).source, before.content.files.find(f => f.name === name).source, 'PROTECTED_FILE_CHANGED_' + name);
}
for (const [name, local] of [['Services', '../generated/Services.gs'], ['Index', '../generated/split/Index.html']]) {
  assert.equal(content.files.find(f => f.name === name).source, fs.readFileSync(new URL(local, import.meta.url), 'utf8'));
}
const { accessToken } = await googleSession();
async function get(url) {
  const response = await fetch(url, { headers: { Authorization: 'Bearer ' + accessToken }, signal: AbortSignal.timeout(30000) });
  assert.equal(response.status, 200, 'PROVIDER_READ_FAILED');
  return response.json();
}
const [billing, rules, indexes, releases] = await Promise.all([
  get('https://cloudbilling.googleapis.com/v1/projects/monges-4fb7c/billingInfo'),
  get('https://firebaserules.googleapis.com/v1/projects/monges-4fb7c/releases/cloud.firestore'),
  get('https://firestore.googleapis.com/v1/projects/monges-4fb7c/databases/(default)/collectionGroups/-/indexes'),
  get('https://firebasehosting.googleapis.com/v1beta1/sites/monges-4fb7c/releases?pageSize=1'),
]);
assert.equal(billing.billingEnabled, false);
assert.equal(rules.rulesetName, before.ruleRelease.rulesetName);
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
assert.deepEqual(canonical(indexes), canonical(before.indexes));
const privacy = await fetch('https://monges-4fb7c.web.app/privacidad', { redirect: 'manual' });
assert.equal(privacy.status, 404);
await privacy.body?.cancel();
const files = await get('https://firebasehosting.googleapis.com/v1beta1/' + releases.releases[0].version.name + '/files?pageSize=1000');
assert.equal(files.nextPageToken, undefined);
const hash = value => createHash('sha256').update(value).digest('hex');
const publicFiles = files.files.filter(file => !file.path.startsWith('/__/'));
for (let i = 0; i < publicFiles.length; i += 6) {
  await Promise.all(publicFiles.slice(i, i + 6).map(async file => {
    const local = path.join(folder, 'hosting-candidate', file.path.slice(1));
    assert.ok(fs.existsSync(local), 'UNEXPECTED_PUBLIC_FILE');
    const response = await fetch('https://monges-4fb7c.web.app' + file.path, { signal: AbortSignal.timeout(30000) });
    assert.equal(response.status, 200);
    assert.equal(hash(Buffer.from(await response.arrayBuffer())), hash(fs.readFileSync(local)), 'PUBLIC_ASSET_HASH_MISMATCH');
  }));
}
for (const file of before.manifest) {
  assert.ok(publicFiles.some(current => current.path === file.path), 'ROLLBACK_ASSET_REMOVED');
  assert.equal(hash(fs.readFileSync(path.join(folder, 'hosting-v5', file.path.slice(1)))), file.sha256);
}
const report = {
  checkedAt: new Date().toISOString(), version: record.versionNumber, protectedFilesUnchanged: protectedFiles,
  publicFunctions: publication.publicFunctions, publicFileCount: publicFiles.length,
  rollbackFilesVerified: before.manifest.length, publicAssetHashesVerified: true,
  metricsDisabled: true, privacyStatus: privacy.status, rulesUnchanged: true, indexesUnchanged: true,
  billingEnabled: false, providerWrites: 0,
};
fs.writeFileSync(path.join(folder, 'final-verification.json'), JSON.stringify(report, null, 2), { mode: 0o600 });
console.log(JSON.stringify(report));

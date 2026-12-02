// Authorized, scoped release: preserve v14 and every protected runtime file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { googleSession } from './google-session.mjs';
import { appsScriptProject, assertPublishable } from './apps-script-project.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url)), folder = path.join(root, 'spark/.state/clinical-scope-release');
fs.mkdirSync(folder, { recursive: true });
const read = name => JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
const save = (name, value) => fs.writeFileSync(path.join(folder, name), JSON.stringify(value, null, 2), { mode: 0o600 });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function assertAutomationScopeOnly(source, previous) {
  const added="reglasAsignacion:[{problemaSalud:'ensayo google ficticio 1efe5b04',establecimiento:'',tipoGarantia:''}],";
  assert.equal(source.replaceAll('\r\n','\n').replace(added,''),previous.replaceAll('\r\n','\n'),'UNRELATED_AUTOMATION_CHANGE');
}
const phase = process.argv[2]; assert.ok(['prepare', 'deploy', 'rollback', 'check'].includes(phase));
const session = await googleSession(), project = await appsScriptProject();
async function get(url) { const r = await fetch(url, { headers: { Authorization: 'Bearer ' + session.accessToken }, signal: AbortSignal.timeout(30000) }); assert.equal(r.status, 200, 'PROVIDER_READ_FAILED'); return r.json() }
async function protectedState() {
  const [billing, rules, indexes] = await Promise.all([
    get('https://cloudbilling.googleapis.com/v1/projects/monges-4fb7c/billingInfo'),
    get('https://firebaserules.googleapis.com/v1/projects/monges-4fb7c/releases/cloud.firestore'),
    get('https://firestore.googleapis.com/v1/projects/monges-4fb7c/databases/(default)/collectionGroups/-/indexes')]);
  assert.equal(billing.billingEnabled, false); return { rules: rules.rulesetName, indexes };
}
const record = JSON.parse(fs.readFileSync(path.join(root, 'spark/.state/google-deployment.json')));
const active = (await project.deployments()).deployments.find(d => d.deploymentId === record.deploymentId);
assert.equal(active.deploymentConfig.versionNumber, record.versionNumber);
if (phase === 'prepare') {
  assert.equal(record.versionNumber, 14); assert.equal(fs.existsSync(path.join(folder, 'before.json')), false, 'SNAPSHOT_ALREADY_EXISTS');
  const [content, head, protection, releases] = await Promise.all([project.content(14), project.content(), protectedState(), get('https://firebasehosting.googleapis.com/v1beta1/sites/monges-4fb7c/releases?pageSize=1')]);
  assertPublishable(content); const version = releases.releases[0].version.name;
  const [hosting, files] = await Promise.all([get('https://firebasehosting.googleapis.com/v1beta1/' + version), get('https://firebasehosting.googleapis.com/v1beta1/' + version + '/files?pageSize=1000')]);
  assert.equal(files.nextPageToken, undefined); const manifest = [];
  for (const file of files.files.filter(f => !f.path.startsWith('/__/'))) {
    assert.ok(file.path.startsWith('/') && !file.path.split('/').includes('..'));
    const r = await fetch('https://monges-4fb7c.web.app' + file.path); assert.equal(r.status, 200);
    const bytes = Buffer.from(await r.arrayBuffer()), destination = path.join(folder, 'hosting-v14', file.path.slice(1));
    fs.mkdirSync(path.dirname(destination), { recursive: true }); fs.writeFileSync(destination, bytes); manifest.push({ path: file.path, sha256: hash(bytes) });
  }
  assert.ok(Object.keys(hosting.config).every(k => ['headers','rewrites'].includes(k)));
  const config = { hosting: { site: 'monges-4fb7c', public: path.join(folder, 'hosting-v14'), ignore: [], headers: (hosting.config.headers || []).map(h => ({ ...(h.glob ? { source: h.glob } : { regex: h.regex }), headers: Object.entries(h.headers).map(([key, value]) => ({ key, value })) })) } };
  config.hosting.rewrites=(hosting.config.rewrites||[]).map(r=>({...r.glob?{source:r.glob}:{regex:r.regex},destination:r.path}));
  save('rollback.firebase.json', config); save('before.json', { record, content, head, protection, manifest, hostingVersion: version });
  console.log(JSON.stringify({ snapshotVersion: 14, hostingFiles: manifest.length, providerWrites: 0 }));
} else {
  const before = read('before.json');
  for (const file of before.manifest) assert.equal(hash(fs.readFileSync(path.join(folder, 'hosting-v14', file.path.slice(1)))), file.sha256);
  assert.deepEqual(await protectedState(), before.protection);
  if (phase === 'check') {
    const current = await project.content(record.versionNumber); assertPublishable(current);
    const recovery=current.files.find(f=>f.name==='Runtime').source.includes('ADMIN_ONLY_SCOPE_RECOVERY');
    if(recovery){for(const file of read('safe-v14.json').files)assert.equal(current.files.find(f=>f.name===file.name).source,file.source);}
    else{assertAutomationScopeOnly(current.files.find(f=>f.name==='Automation').source,before.content.files.find(f=>f.name==='Automation').source);for (const name of ['Auth', 'Runtime', 'Firestore', 'appsscript']) assert.equal(current.files.find(f => f.name === name).source, before.content.files.find(f => f.name === name).source);}
    const privacy = await fetch('https://monges-4fb7c.web.app/privacidad');
    assert.equal(privacy.status, 200); await privacy.body?.cancel();
    console.log(JSON.stringify({ version: record.versionNumber, protectedFilesUnchanged: !recovery, verifiedEmergencyRecovery:recovery, rulesAndIndexesUnchanged: true, spark: true, privacyPreserved: true }));
  } else {
    assert.ok(process.argv.includes('--authorized-clinical-scope-publication'));
    const deployHosting = config => execFileSync(process.execPath, [path.join(root, 'functions/node_modules/firebase-tools/lib/bin/firebase.js'), 'deploy', '--account', 'pruebassmpt@gmail.com', '--project', 'monges-4fb7c', '--config', path.join(folder, config), '--only', 'hosting'], { cwd: root, env: { ...process.env, DEBUG: '' }, stdio: 'inherit', windowsHide: true });
    if (phase === 'rollback') {
      const recoveryBytes=fs.readFileSync(path.join(folder,'safe-v14.json'));
      assert.equal(hash(recoveryBytes),fs.readFileSync(path.join(folder,'safe-v14.sha256'),'utf8'));
      const {files}=JSON.parse(recoveryBytes);
      await project.upload(files);assertPublishable(await project.content());
      const rollback=await project.deployVersion(undefined,'Recuperacion v14 temporal solo ADMIN y correos operativos pausados');
      deployHosting('rollback.firebase.json');
      await project.upload(before.head.files.map(({name,type,source})=>({name,type,source:['Services','Automation','Index','Runtime'].includes(name)?files.find(f=>f.name===name).source:source})));
      console.log(JSON.stringify({rollbackVersion:rollback.versionNumber,baselineRestoredTo:14,adminOnlyRecovery:true,operationalRealEmailPaused:true}));
    }
    else {
      assert.equal(record.versionNumber, 14);
      assert.ok(fs.existsSync(path.join(folder,'safe-v14.sha256')),'VERIFIED_RECOVERY_REQUIRED');
      assert.equal(execFileSync('git', ['remote', 'get-url', 'firebase'], { cwd: root, encoding: 'utf8' }).trim(), 'https://github.com/MateMoon/MonGes_Firebase.git');
      const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
      assert.ok(execFileSync('git', ['ls-remote', 'firebase', 'refs/heads/main'], { cwd: root, encoding: 'utf8' }).startsWith(commit + '\t'), 'BACKUP_NOT_PUSHED');
      assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/).filter(l=>l&&l!=='?? spark/DIAGNOSTICO_RENDIMIENTO_PARA_CLAUDE.md').join(''), '');
      const dir = path.join(folder, 'hosting-candidate'); fs.cpSync(path.join(folder, 'hosting-v14'), dir, { recursive: true });
      function copy(from, to) { fs.mkdirSync(to, { recursive: true }); for (const item of fs.readdirSync(from, { withFileTypes: true })) { if (item.name.startsWith('.')) continue; const a = path.join(from, item.name), b = path.join(to, item.name); if (item.isDirectory()) copy(a, b); else { const bytes = fs.readFileSync(a); if (fs.existsSync(b)) assert.equal(hash(fs.readFileSync(b)), hash(bytes), 'ASSET_COLLISION'); fs.writeFileSync(b, bytes) } } }
      copy(path.join(root, 'spark/generated/split/hosting/app'), path.join(dir, 'app'));
      assert.equal(fs.existsSync(path.join(dir, 'privacidad.html')), true);
      const config = read('rollback.firebase.json'); config.hosting.public = dir; save('candidate.firebase.json', config);
      const files = before.content.files.map(({ name, type, source }) => ({ name, type, source: ['Services','Automation'].includes(name)?fs.readFileSync(path.join(root,'spark/generated',name+'.gs'),'utf8'):name==='Index'?fs.readFileSync(path.join(root,'spark/generated/split/Index.html'),'utf8'):source }));
      assertAutomationScopeOnly(files.find(f=>f.name==='Automation').source,before.content.files.find(f=>f.name==='Automation').source);
      const head = await project.content();
      const signature = content => hash(JSON.stringify(content.files.map(f => [f.name, f.type, f.source]).sort((a,b) => a[0].localeCompare(b[0]))));
      assert.equal(signature(head), signature(before.head), 'CONCURRENT_EDITOR_SOURCE_CHANGE');
      deployHosting('candidate.firebase.json');
      let published;
      try { await project.upload(files); assertPublishable(await project.content()); published = await project.deployVersion(undefined, 'Restringir alcance clinico del coordinador y cerrar autoasignacion') }
      finally {
        const live = (await project.deployments()).deployments.find(d => d.deploymentId === record.deploymentId);
        const content = await project.content(live.deploymentConfig.versionNumber);
        await project.upload(before.head.files.map(({ name, type, source }) => ({ name, type, source: ['Services', 'Index', 'Automation'].includes(name) ? content.files.find(f => f.name === name).source : source })));
      }
      save('published.json', { version: published.versionNumber, commit, publishedAt: new Date().toISOString(), metricsEnabled: false });
      console.log(JSON.stringify({ version: published.versionNumber, commit, mailSent: 0 }));
    }
  }
}

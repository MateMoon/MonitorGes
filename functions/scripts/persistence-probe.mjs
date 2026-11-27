// Local-only round trip: verify actual emulator shutdown/export/import persistence.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const project = process.env.GCLOUD_PROJECT;
if (!project?.startsWith('demo-') || !/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '') || !/^127\.0\.0\.1:\d+$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST || '') || process.env.AUTO_EMAIL_ENABLED === 'true') throw new Error('La prueba de persistencia exige emuladores locales y proyecto demo.');
initializeApp({ projectId: project });
const db = getFirestore(), auth = getAuth();
const marker = new URL('../.tmp-persistence-path.json', import.meta.url);
const root = fileURLToPath(new URL('../../', import.meta.url));
const fields = ['usuarios','pacientes','garantias','eventos','importaciones','filasImportacion','resolucionesImportacion','informes','sesiones'];
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => [k,canonical(v)])) : value;
const hash = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
async function snapshot() {
  const collections = {};
  for (const name of fields) {
    const docs = (await db.collection(name).get()).docs.map(d => ({ id:d.id, data:d.data() })).sort((a,b) => a.id.localeCompare(b.id));
    collections[name] = { count:docs.length, hash:hash(docs) };
  }
  const users = []; let token;
  do { const page = await auth.listUsers(1000,token); users.push(...page.users.map(u => ({ uid:u.uid, email:u.email, disabled:u.disabled }))); token = page.pageToken; } while(token);
  return { collections, auth: { count:users.length, hash:hash(users.sort((a,b) => a.uid.localeCompare(b.uid))) } };
}
try {
  const current = await snapshot();
  if (process.argv[2] === 'export') {
    if (!current.collections.garantias.count || !current.collections.resolucionesImportacion.count || !current.auth.count) throw new Error('Faltan datos ficticios para comprobar persistencia.');
    const directory = mkdtempSync(fileURLToPath(new URL('../../.tmp-firebase-persistence-', import.meta.url)));
    const exportPath = join(directory,'export');
    writeFileSync(join(directory,'expected.json'),JSON.stringify(current));
    const cli = fileURLToPath(new URL('../node_modules/firebase-tools/lib/bin/firebase.js',import.meta.url));
    const previous = new Set(readdirSync(root).filter(name => name.startsWith('firebase-export-')));
    const result = spawnSync(process.execPath,[cli,'emulators:export',exportPath,'--project',project],{ env:process.env, windowsHide:true, stdio:'inherit' });
    let copiedWindowsExport = false;
    if(result.status !== 0) {
      // On Windows an open watcher/file handle can prevent the CLI's final
      // directory rename even after both exports and their manifest completed.
      // Copy only the unique, newly created, complete synthetic snapshot. The
      // subsequent cold restart must still prove it matches every fingerprint.
      const candidates = readdirSync(root,{withFileTypes:true}).filter(entry => entry.isDirectory() && entry.name.startsWith('firebase-export-') && !previous.has(entry.name));
      if(process.platform !== 'win32' || candidates.length !== 1 || existsSync(exportPath)) throw new Error('Falló la exportación local de emuladores.');
      const staged = join(root,candidates[0].name);
      const metadata = JSON.parse(readFileSync(join(staged,'firebase-export-metadata.json'),'utf8'));
      if(metadata.firestore?.path !== 'firestore_export' || metadata.auth?.path !== 'auth_export' || !existsSync(join(staged,'firestore_export','firestore_export.overall_export_metadata')) || !existsSync(join(staged,'auth_export','accounts.json'))) throw new Error('Exportación incompleta; no se utiliza para restauración.');
      cpSync(staged,exportPath,{recursive:true,force:false,errorOnExist:true});
      copiedWindowsExport = true;
    }
    writeFileSync(marker,JSON.stringify({ directory, exportPath, copiedWindowsExport }));
  } else if (process.argv[2] === 'verify') {
    const { directory, copiedWindowsExport } = JSON.parse(readFileSync(marker,'utf8'));
    const expected = JSON.parse(readFileSync(join(directory,'expected.json'),'utf8'));
    if(hash(current) !== hash(expected)) throw new Error('La restauración del emulador no conserva los datos esperados.');
    console.log('Persistencia tras apagar y reiniciar Auth/Firestore: APROBADA (colecciones clínicas, auditoría y cuentas ficticias).');
    if(copiedWindowsExport) console.log('La instantánea completa se copió tras el bloqueo de rename del CLI en Windows y se verificó mediante restauración.');
  } else throw new Error('Selecciona export o verify.');
} finally { await db.terminate(); }

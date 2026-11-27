import { beforeAll, describe, it, expect } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertEnvironment } from '../src/environment.js';
import { planMigration, canonicalHash } from '../src/migration-plan.js';
import { syntheticSnapshot, ids } from './migration-fixture.js';
let sourceFile='';
const command=(args:string[])=>new Promise<{code:number|null;out:string}>((resolve,reject)=>{const child=spawn(process.execPath,['lib/migration-cli.js',...args],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:process.env,windowsHide:true,stdio:['ignore','pipe','pipe']});let out='';child.stdout.on('data',chunk=>{out+=chunk});child.stderr.on('data',chunk=>{out+=chunk});child.on('error',reject);child.on('exit',code=>resolve({code,out}));});
beforeAll(async()=>{
  if(!assertEnvironment().demo)throw new Error('Solo emuladores');
  const reset=await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/databases/(default)/documents`,{method:'DELETE'});if(!reset.ok)throw new Error('No se pudo preparar el emulador');
  sourceFile=join(await mkdtemp(join(tmpdir(),'ges-migration-synthetic-')),'ficticio.json');await writeFile(sourceFile,JSON.stringify(syntheticSnapshot()),{mode:0o600});
});
describe('Traslado futuro ensayado solo con datos sintéticos',()=>{
  it('planifica las 26 entidades sin contraseñas ni sesiones',()=>{const plan=planMigration(syntheticSnapshot());expect(Object.keys(plan.summary.sourceEntities)).toHaveLength(26);expect(plan.summary.excludedSessions).toBe(1);expect(JSON.stringify(plan.documents)).not.toContain('NO_TRANSFERIR');});
  it('preserva relaciones, eventos, decisiones y evidencias históricas disponibles',()=>{const snapshot=syntheticSnapshot(),plan=planMigration(snapshot),docs=new Map(plan.documents.map(d=>[d.path,d.data]));const guarantee=docs.get(`garantias/${ids.guarantee}`)!;expect(docs.get(`pacientes/${guarantee.pacienteId}`)!.legacyId).toBe(ids.patient);expect(docs.get(`eventos/${ids.event}`)!.secuencia).toBe(7);expect(docs.get(`resolucionesImportacion/${ids.resolution}`)!.justificacion).toBe(snapshot.tables.ResolucionFilaImportacion[0].justificacion);expect(docs.get(`filasImportacion/${ids.row}`)!.evidenciasLegadas).toEqual(snapshot.tables.CandidatoFilaImportacion);});
  it('rechaza relaciones rotas antes de cualquier escritura',()=>{const bad=syntheticSnapshot();bad.tables.Garantia[0].pacienteId='ausente';expect(()=>planMigration(bad)).toThrow();});
  it('los hashes no dependen del orden de campos JSON',()=>{expect(canonicalHash({a:1,b:{c:2,d:3}})).toBe(canonicalHash({b:{d:3,c:2},a:1}));});
  it('aplica y repite el mismo traslado sin duplicar ni sobrescribir',async()=>{const first=await command(['--input',sourceFile,'--apply']);expect(first.code,first.out).toBe(0);expect(JSON.parse(first.out).created).toBeGreaterThan(0);const again=await command(['--input',sourceFile,'--apply']);expect(again.code,again.out).toBe(0);expect(JSON.parse(again.out).created).toBe(0);});
  it('prepara cuentas Auth deshabilitadas sin transferir contraseñas',async()=>{const result=await command(['--input',sourceFile,'--prepare-auth']);expect(result.code,result.out).toBe(0);const {auth,db}=await import('../src/platform.js');expect((await auth.getUser(ids.user)).disabled).toBe(true);expect((await db.collection('usuarios').doc(ids.user).get()).data()!.activo).toBe(false);});
  it('rechaza aplicar sobre datos que cambiaron después del traslado',async()=>{const {db}=await import('../src/platform.js');await db.collection('garantias').doc(ids.guarantee).update({responsable:'Cambio ficticio posterior'});const result=await command(['--input',sourceFile,'--apply']);expect(result.code).not.toBe(0);expect((await db.collection('garantias').doc(ids.guarantee).get()).data()!.responsable).toBe('Cambio ficticio posterior');});
});

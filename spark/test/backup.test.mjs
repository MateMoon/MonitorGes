import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {collectSnapshot,encryptSnapshot,decryptSnapshot,restoreToEmulator,restoreToRealEmptyDatabase} from '../scripts/firestore-backup.mjs';
import {project} from './harness.mjs';
const secret='Ficticio-respaldo-aislado-2026!';
test('respaldo lógico consistente, cifrado y restauración íntegra, incluidos ancestros ausentes',async()=>{
 const root=`http://127.0.0.1:8180/v1/projects/${project}/databases/(default)/documents`,name=`projects/${project}/databases/(default)/documents/`;
 const result=await fetch(root+':commit',{method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({writes:[{update:{name:name+'legadoPrueba/ancestro/registros/ficticio',fields:{numero:{integerValue:'9223372036854775807'},bytes:{bytesValue:'AQID'},referencia:{referenceValue:name+'controles/catalogo'},fecha:{timestampValue:'2026-11-27T00:00:00Z'},ubicacion:{geoPointValue:{latitude:-33.4,longitude:-70.6}},array:{arrayValue:{values:[{nullValue:null},{booleanValue:true}]}}}}}]})});assert.equal(result.status,200);
 const snapshot=await collectSnapshot({projectId:project,origin:'http://127.0.0.1:8180',accessToken:'owner'});
 assert.ok(snapshot.documents.some(d=>d.path==='legadoPrueba/ancestro/registros/ficticio'));assert.ok(snapshot.documents.every(d=>!d.path.startsWith('sesiones/')));
 if(snapshot.documents.some(d=>d.path.startsWith('garantias/'))){for(const collection of ['pacientes','importaciones','filasImportacion','resolucionesImportacion','eventos'])assert.ok(snapshot.documents.some(d=>d.path.startsWith(collection+'/')),'Debe conservar '+collection);}
 const bytes=encryptSnapshot(snapshot,secret),folder=fs.mkdtempSync(path.join(os.tmpdir(),'ges-encrypted-backup-')),file=path.join(folder,'ficticio.gesbackup');fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600});const decoded=decryptSnapshot(fs.readFileSync(file),secret);assert.equal(decoded.sha256,snapshot.sha256);assert.ok(!bytes.includes(Buffer.from('Paciente ficticio')));
 const target='demo-ges-restore-'+randomUUID().slice(0,8),restored=await restoreToEmulator(decoded,{projectId:target});assert.equal(restored.verified,true);assert.equal(restored.applicationLocked,true);assert.equal(restored.restoredDocuments,snapshot.documents.length);
 await assert.rejects(restoreToEmulator(decoded,{projectId:target}),/NOT_EMPTY/);
 assert.throws(()=>decryptSnapshot(bytes,'Otra-clave-ficticia-invalida'),/INTEGRITY/);
 const envelope=JSON.parse(bytes);envelope.tag=Buffer.alloc(16).toString('base64');assert.throws(()=>decryptSnapshot(Buffer.from(JSON.stringify(envelope)),secret),/INTEGRITY/);
});
test('la recuperación no puede escribir en un proyecto real sin autorización independiente',async()=>{
 await assert.rejects(restoreToEmulator({},{projectId:'monges-4fb7c'}));
 await assert.rejects(restoreToRealEmptyDatabase({projectId:'monges-4fb7c'},{projectId:'monges-4fb7c',accessToken:'NO_SE_USA'}),/AUTHORIZATION/);
});

import { readFileSync } from 'node:fs';
import { planMigration, canonicalHash, type ExportSnapshot } from './migration-plan.js';

async function main() {
const args=process.argv.slice(2), value=(flag:string)=>args[args.indexOf(flag)+1];
if(!args.includes('--input'))throw new Error('Indica --input con una exportación previamente autorizada');
const snapshot=JSON.parse(readFileSync(value('--input'),'utf8')) as ExportSnapshot;
const plan=planMigration(snapshot);
if(!args.includes('--apply')&&!args.includes('--prepare-auth')) {
  console.log(JSON.stringify({checksum:plan.checksum,...plan.summary}));
} else {
  const project=process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT;
  if(!project)throw new Error('Falta proyecto explícito');
  if(!project.startsWith('demo-')) {
    if(value('--confirm-project')!==project)throw new Error('Falta confirmar el proyecto real de destino');
    process.env.K_SERVICE='manual-authorized-migration';
  }
  const { db,auth }=await import('./platform.js');
  try {
    if(args.includes('--prepare-auth')) {
      if(!(await db.collection('migraciones').doc(plan.checksum).get()).data()?.completed)throw new Error('Completa el traslado documental antes de preparar las cuentas');
      let prepared=0;
      for(const source of snapshot.tables.Usuario||[]) {
        const profile=(await db.collection('usuarios').doc(source.id).get()).data();
        if(!profile||profile.email!==source.email.toLowerCase())throw new Error('El perfil debe estar trasladado y coincidir antes de preparar Auth');
        try { const account=await auth.getUser(source.id);if(account.email!==profile.email)throw new Error('Identidad Auth incompatible'); }
        catch(error) { if((error as {code?:string}).code!=='auth/user-not-found')throw error;await auth.createUser({uid:source.id,email:profile.email,disabled:true});prepared++; }
      }
      console.log(JSON.stringify({authAccountsPrepared:prepared,credentials:'Restablecer por un canal institucional autorizado; no se transfieren contraseñas'}));
    } else {
      const control=db.collection('migraciones').doc(plan.checksum);
      const destination=db.collection('migraciones').doc('destino');
      await db.runTransaction(async tx=>{
        const prior=await tx.get(destination);
        if(prior.exists) {if(prior.data()!.checksum!==plan.checksum)throw new Error('El destino pertenece a otro traslado');return;}
        for(const collection of ['usuarios','pacientes','garantias','importaciones','filasImportacion','resolucionesImportacion','eventos','informes'])if(!(await tx.get(db.collection(collection).limit(1))).empty)throw new Error('El destino debe estar vacío antes de un traslado inicial');
        tx.create(destination,{checksum:plan.checksum,completed:false});
        tx.create(control,{checksum:plan.checksum,completed:false,documents:plan.documents.length});
      });
      const wasCompleted=(await control.get()).data()?.completed===true;
      let created=0;
      for(let offset=0;offset<plan.documents.length;offset+=150) {
        const chunk=plan.documents.slice(offset,offset+150);
        created+=await db.runTransaction(async tx=>{
          const existing=await tx.getAll(...chunk.map(d=>db.doc(d.path)));
          let added=0;
          for(let i=0;i<chunk.length;i++) {
            if(existing[i].exists) { if(canonicalHash(existing[i].data())!==canonicalHash(chunk[i].data))throw new Error('Conflicto con documentos existentes; no se sobrescriben cambios'); }
            else {if(wasCompleted)throw new Error('Falta un documento previamente trasladado; no se restaura automáticamente');tx.create(existing[i].ref,chunk[i].data);added++;}
          }
          if(!wasCompleted)tx.set(control,{checksum:plan.checksum,completed:false,documents:plan.documents.length});
          return added;
        });
      }
      if(!wasCompleted){const finished=db.batch();finished.set(control,{checksum:plan.checksum,completed:true,documents:plan.documents.length});finished.set(destination,{checksum:plan.checksum,completed:true});await finished.commit();}
      console.log(JSON.stringify({created,documents:plan.documents.length,checksum:plan.checksum}));
    }
  } finally { await db.terminate(); }
}

}
main().catch(() => { console.error('La operación de traslado no se completó. Revisa formato, permisos y destino sin publicar datos del archivo.'); process.exitCode=1; });

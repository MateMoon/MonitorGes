import {createServer} from 'node:http';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {buildFirebaseApp} from '../../functions/src/app.js';
import {auth,db,digest} from '../../functions/src/platform.js';
import {requireActor,saveUser} from '../../functions/src/auth.js';
import {reportRows} from '../../functions/src/reports.js';
import {formatGuaranteeReportHtml} from '../../backend/src/modules/notificaciones/report-service.js';
if(process.env.GCLOUD_PROJECT!=='demo-ges-local'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8280'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9299'||process.env.AUTO_EMAIL_ENABLED!=='false'||process.env.LOCAL_GES_DEV!=='1')throw new Error('LOCAL_EMULATORS_REQUIRED');
const email='admin.local@example.invalid',password='MonGesLocal!2026';
const admins=await db.collection('usuarios').where('rol','==','ADMIN').get();
if(admins.empty){
 const accounts=await auth.listUsers(1);if(accounts.users.length)throw new Error('LOCAL_AUTH_PROFILE_INCONSISTENT');
 const id=randomUUID();await auth.createUser({uid:id,email,password,disabled:true});
 try{await saveUser(id,{username:'admin.local',nombre:'Administrador local ficticio',apellido:'Local',email,rol:'ADMIN',activo:true,password,recibirInformeAutomatico:false} as any);await auth.updateUser(id,{disabled:false});}catch(error){throw new Error('LOCAL_BOOTSTRAP_REQUIRES_REVIEW');}
}else{
 // Existing snapshots may legitimately use another administrator. Validate
 // the stored identity without resetting passwords or creating duplicates.
 let verified=false;
 for(const profile of admins.docs){if(!profile.data().activo)continue;try{const account=await auth.getUser(profile.id);if(!account.disabled&&account.email===profile.data().email)verified=true;}catch{}}
 if(!verified)throw new Error('LOCAL_ADMIN_REQUIRES_REVIEW');
}
const app=await buildFirebaseApp();
const server=createServer(async(req,res)=>{
 if(req.method==='GET'&&req.url==='/api/local/environment'){res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify({project:process.env.GCLOUD_PROJECT,authEmulator:process.env.FIREBASE_AUTH_EMULATOR_HOST,firestoreEmulator:process.env.FIRESTORE_EMULATOR_HOST,realMailEnabled:false}));return;}
 if(req.url==='/__local/drain'){
  if(req.method!=='POST'||req.headers.origin||!process.env.LOCAL_CONTROL_TOKEN||req.headers.authorization!=='Bearer '+process.env.LOCAL_CONTROL_TOKEN){res.writeHead(403);res.end();return;}
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify({pid:process.pid}));void close();return;
 }
 if(req.url?.split('?')[0]!=='/api/local/informes/simular'){app.routing(req,res);return;}
 res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
 try{
  if(req.method!=='POST'||!['http://localhost:8443','http://127.0.0.1:8443'].includes(req.headers.origin||'')){res.statusCode=403;res.end(JSON.stringify({error:{message:'Origen no autorizado.'}}));return;}
  const request:any={headers:req.headers};const actor=await requireActor(request);if(actor.rol!=='ADMIN'){res.statusCode=403;res.end(JSON.stringify({error:{message:'Solo ADMIN puede simular informes.'}}));return;}
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());let generated=0;
  for(const doc of (await db.collection('usuarios').get()).docs){const user=doc.data() as any;if(!user.activo||!user.recibirInformeAutomatico||(await auth.getUser(doc.id)).disabled)continue;
   const rows=await reportRows(user,date);if(!rows.length)continue;const ref=db.collection('informes').doc(digest(['local-simulation',date,user.id]));
   const added=await db.runTransaction(async tx=>{const [profile,prior]=await tx.getAll(db.collection('usuarios').doc(actor.id),ref);if(profile.data()?.rol!=='ADMIN'||!profile.data()?.activo||profile.data()?.authEpoch!==actor.authEpoch)throw new Error('FORBIDDEN');if(prior.exists)return false;
    tx.create(ref,{id:ref.id,usuarioId:user.id,fechaInforme:date,modo:'SIMULACION',estado:'SIMULADO',cantidadGarantias:rows.length,codigoResultado:'NO_ENVIADO_ENTORNO_LOCAL',htmlSimulado:formatGuaranteeReportHtml(rows,date),createdAt:new Date().toISOString()});return true;});if(added)generated++;
  }
  res.end(JSON.stringify({data:{simulados:generated,enviados:0,fecha:date}}));
 }catch(error:any){res.statusCode=error.statusCode===401?401:500;res.end(JSON.stringify({error:{message:'No se pudo completar la simulación local.'}}));}
});
server.listen(5301,'127.0.0.1',()=>console.log('LOCAL_API_READY demo-ges-local 127.0.0.1:5301'));
async function close(){await new Promise<void>(r=>server.close(()=>r()));await app.close();await db.terminate();if(process.env.LOCAL_CONTROL_TOKEN)fs.writeFileSync('local/.state/api-drained.json',JSON.stringify({token:process.env.LOCAL_CONTROL_TOKEN,pid:process.pid}));process.exit(0);}
process.on('SIGINT',()=>void close());process.on('SIGTERM',()=>void close());

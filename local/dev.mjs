import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire,isBuiltin} from 'node:module';
import {localEnvironment} from './environment.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));process.chdir(root);
const state=path.join(root,'local','.state');fs.mkdirSync(state,{recursive:true});
for(const file of ['firestore.rules','firestore.indexes.json'])fs.copyFileSync(path.join(root,file),path.join(state,file));
const backendControl=randomBytes(24).toString('hex');
const env={...localEnvironment(),LOCAL_CONTROL_TOKEN:backendControl};
const jdkRoot=path.join(root,'.cache','firebase-java');if(fs.existsSync(jdkRoot)){const jdk=fs.readdirSync(jdkRoot).map(n=>path.join(jdkRoot,n)).find(p=>fs.existsSync(path.join(p,'bin','java.exe')));if(jdk){env.JAVA_HOME=jdk;const key=Object.keys(env).find(k=>k.toLowerCase()==='path')||'Path';env[key]=path.join(jdk,'bin')+path.delimiter+env[key];}}
const cli=path.join(root,'functions','node_modules','firebase-tools','lib','bin','firebase.js');
const children=[];let vite,context,control,stopping=false,saving=false,timer;
const spawnNode=(args,log)=>{const fd=fs.openSync(path.join(state,log),'a');const child=spawn(process.execPath,args,{cwd:root,env,windowsHide:true,detached:process.platform==='win32',stdio:['ignore',fd,fd]});fs.closeSync(fd);children.push(child);return child;};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function ready(url,timeout=90000){const start=Date.now();while(Date.now()-start<timeout){if(stopping)throw new Error('LOCAL_START_CANCELLED');try{const r=await fetch(url,{signal:AbortSignal.timeout(1500)});if(r.ok)return;}catch{}await wait(300);}throw new Error('No respondió '+url+'; revisar local/.state/*.log');}
async function free(port){return new Promise(resolve=>{const socket=net.connect({port,host:'127.0.0.1'});socket.once('connect',()=>{socket.destroy();resolve(false);});socket.once('error',()=>resolve(true));});}
async function snapshot(){
 if(saving)return;saving=true;
 try{
  const destination=path.join(state,'snapshots',randomUUID());fs.mkdirSync(path.dirname(destination),{recursive:true});
  const before=new Set(fs.readdirSync(root).filter(n=>n.startsWith('firebase-export-')));
  const child=spawnNode([cli,'emulators:export',destination,'--project','demo-ges-local','--config','local/firebase.json','--force'],'export.log');const code=await new Promise(r=>child.once('exit',r));
  if(code!==0){const fresh=fs.readdirSync(root).filter(n=>n.startsWith('firebase-export-')&&!before.has(n));if(fresh.length!==1||fs.existsSync(destination))throw new Error('EXPORT_FAILED');const source=path.resolve(root,fresh[0]);if(!source.startsWith(root)||!fs.existsSync(path.join(source,'firebase-export-metadata.json')))throw new Error('INVALID_EXPORT');fs.cpSync(source,destination,{recursive:true,errorOnExist:true,force:false});}
  const metadata=JSON.parse(fs.readFileSync(path.join(destination,'firebase-export-metadata.json'),'utf8'));if(!metadata.auth||!metadata.firestore)throw new Error('INCOMPLETE_EXPORT');
  fs.writeFileSync(path.join(state,'snapshot.json'),JSON.stringify({project:'demo-ges-local',path:destination,at:new Date().toISOString()}));console.log('Datos ficticios locales guardados (Auth + Firestore).');
 }finally{saving=false;}
}
async function stop(){
 if(stopping)return;stopping=true;clearInterval(timer);console.log('Guardando entorno local antes de cerrar…');
 await vite?.close();await context?.dispose();
 try{
  if(await free(5301)===false){
   const response=await fetch('http://127.0.0.1:5301/__local/drain',{method:'POST',headers:{Authorization:'Bearer '+backendControl},signal:AbortSignal.timeout(5000)});if(!response.ok)throw new Error('API_DRAIN_FAILED');
   const draining=await response.json(),deadline=Date.now()+45000;let drained=false;while(Date.now()<deadline){try{const marker=JSON.parse(fs.readFileSync(path.join(state,'api-drained.json'),'utf8'));drained=marker.token===backendControl&&marker.pid===draining.pid;}catch{}if(drained)break;await wait(100);}if(!drained)throw new Error('API_DRAIN_TIMEOUT');
  }
  while(saving)await wait(100);await snapshot();
 }catch{console.error('ERROR: cierre o respaldo local falló; revisar local/.state/*.log');process.exitCode=1;}
 control?.close();
 for(const child of children)if(child.exitCode===null){if(process.platform==='win32')await new Promise(r=>{const killer=spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});killer.on('exit',r);killer.on('error',r);});else child.kill();}
 setTimeout(()=>process.exit(process.exitCode||0),500);
}
process.on('SIGINT',()=>void stop());process.on('SIGTERM',()=>void stop());
try{
 for(const port of [8443,5301,5302,8280,9299,4420,4520,9250])if(!await free(port))throw new Error('Puerto '+port+' ocupado. Cierra la instancia anterior; no se detienen procesos ajenos.');
 const args=[cli,'emulators:start','--project','demo-ges-local','--config','local/firebase.json','--only','auth,firestore'];
 if(fs.existsSync(path.join(state,'snapshot.json'))){const saved=JSON.parse(fs.readFileSync(path.join(state,'snapshot.json'),'utf8'));const resolved=path.resolve(saved.path);if(saved.project!=='demo-ges-local'||!resolved.startsWith(path.join(state,'snapshots')+path.sep))throw new Error('UNSAFE_LOCAL_SNAPSHOT');args.push('--import',resolved);}
 const emulator=spawnNode(args,'emulators.log');emulator.on('exit',()=>{if(!stopping){console.error('Emuladores detenidos inesperadamente.');void stop();}});
 await ready('http://127.0.0.1:4420/emulators');
 const require=createRequire(path.join(root,'functions','package.json'));const {context:buildContext}=require('esbuild');
 const bundle=path.join(state,'local-dev.mjs');
 context=await buildContext({entryPoints:['local/src/server.ts'],outfile:bundle,bundle:true,platform:'node',target:'node22',format:'esm',nodePaths:[path.join(root,'functions','node_modules')],metafile:true,plugins:[{name:'local-dependencies-no-postgresql',setup(b){b.onResolve({filter:/^[^./]/},args=>{if(/prisma/i.test(args.path))throw new Error('POSTGRESQL_FORBIDDEN');if(isBuiltin(args.path))return {path:args.path,external:true};return {path:pathToFileURL(require.resolve(args.path)).href,external:true};});b.onEnd(result=>{if(Object.keys(result.metafile?.inputs||{}).some(p=>/prisma|\/db\//i.test(p)))throw new Error('POSTGRESQL_FORBIDDEN');});}}]});await context.rebuild();await context.watch();
 const api=spawnNode(['--watch-path='+bundle,bundle],'api.log');api.on('exit',()=>{if(!stopping)void stop();});await ready('http://127.0.0.1:5301/api/health');
 const {createServer}=await import('vite');vite=await createServer({define:{'import.meta.env.VITE_RUNTIME':JSON.stringify('local-emulators'),'import.meta.env.VITE_API_URL':JSON.stringify('')},server:{host:'127.0.0.1',port:8443,strictPort:true,fs:{strict:true,deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.state/**','**/.cache/**','**/.firebase/**','**/.tmp-*','**/firebase-export-*/**','**/*-debug.log','**/.firebaserc']},proxy:{'/api':{target:'http://127.0.0.1:5301',changeOrigin:true}}}});await vite.listen();
 const token=randomBytes(24).toString('hex');control=http.createServer((req,res)=>{if(req.headers.origin||req.headers.authorization!=='Bearer '+token){res.writeHead(403);res.end();return;}if(req.method==='POST'&&req.url==='/stop'){res.end('stopping');void stop();}else if(req.method==='POST'&&req.url==='/snapshot'){snapshot().then(()=>res.end('saved')).catch(()=>{res.statusCode=500;res.end('failed');});}else{res.end(JSON.stringify({project:'demo-ges-local',ready:true}));}});control.listen(5302,'127.0.0.1');
 fs.writeFileSync(path.join(state,'control.json'),JSON.stringify({port:5302,token,pid:process.pid}),{mode:0o600});
 await snapshot();timer=setInterval(()=>{void snapshot().catch(()=>console.error('No se pudo guardar la copia periódica local.'));},10*60000);
 console.log('\nMonGES LOCAL listo: http://localhost:8443\nCorreo: admin.local@example.invalid\nContraseña ficticia local: MonGesLocal!2026\nProyecto aislado: demo-ges-local. Sin correos ni acceso a producción.\nCtrl+C guarda Auth/Firestore y cierra los procesos.');
}catch(error){console.error(error.message);if(children.length)await stop();else process.exitCode=1;}

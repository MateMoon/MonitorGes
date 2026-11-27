import fs from 'node:fs';
import path from 'node:path';
import { state } from './runtime.mjs';
import { seed } from './fixtures.mjs';
import { runWeekly } from './weekly.mjs';
const {buildApp}=await import('../../../backend/dist/src/app.js');
const {requireRoles}=await import('../../../backend/dist/src/modules/auth/routes.js');

export async function startServer(port=18443) {
  await seed();
  if(port!==0&&(!Number.isInteger(port)||port<1024||port===3001||port===8443))throw new Error('Puerto de prototipo inválido');
  const origin=`http://127.0.0.1:${port}`;process.env.CORS_ORIGINS=origin;
  const app=buildApp();app.log.level='silent';
  // Adapt the migrated client's private POST search to the original SQL route.
  // Authentication/roles still run in the original GET handler.
  app.post('/api/garantias/buscar',async(req,reply)=>{
    const params=new URLSearchParams();
    for(const [key,value]of Object.entries(req.body||{})){if(typeof value!=='string'||value.length>500)return reply.code(400).send({error:{message:'Filtro inválido'}});params.set(key,value);}
    const result=await app.inject({method:'GET',url:'/api/garantias?'+params,headers:{cookie:req.headers.cookie||''}});reply.code(result.statusCode).type('application/json').send(result.payload);
  });
  const adminOnly=requireRoles('ADMIN');
  app.get('/prototype',{preHandler:adminOnly},async(_req,reply)=>reply.type('text/html').send(`<!doctype html><html lang="es"><meta charset="utf-8"><title>Prototipo semanal GES</title><body><main style="max-width:760px;margin:3rem auto;font-family:system-ui"><h1>Informes semanales: simulación aislada</h1><p>Solo datos ficticios. No hay transporte SMTP ni correos enviados.</p><button id="run">Simular informe semanal</button> <button id="results">Consultar resultados</button> <a href="/">Abrir Monitor GES</a><pre id="output" style="white-space:pre-wrap"></pre></main><script>const output=document.getElementById('output');for(const [id,url,method]of [['run','/prototype/weekly','POST'],['results','/prototype/results','GET']])document.getElementById(id).onclick=async()=>{try{const r=await fetch(url,{method});output.textContent=JSON.stringify(await r.json(),null,2);}catch{output.textContent='No fue posible completar la simulación.';}};</script></body></html>`));
  app.post('/prototype/weekly',{preHandler:adminOnly},async()=>runWeekly());
  app.get('/prototype/results',{preHandler:adminOnly},async()=>{
    const {prisma}=await import('./runtime.mjs');return {mode:'SIMULACION',data:await prisma.$queryRawUnsafe('SELECT id,semana,destinatario,resultado,archivo FROM "PrototipoSimulacion" ORDER BY "createdAt"')};
  });
  app.get('/prototype/reports/:id',{preHandler:adminOnly},async(req,reply)=>{
    if(!/^[0-9a-f-]{36}\.html$/.test(req.params.id))return reply.code(404).send();
    const file=path.join(state,'reports',req.params.id);if(!fs.existsSync(file))return reply.code(404).send();return reply.type('text/html').send(fs.readFileSync(file));
  });
  // Reuses React source through a separate build with same-origin /api forced.
  app.get('/*',async(req,reply)=>{
    if(req.url.startsWith('/api/'))return reply.code(404).send();
    const url=new URL(req.url,'http://localhost');const relative=decodeURIComponent(url.pathname).replace(/^\//,'');
    const dist=path.resolve(state,'frontend'),candidate=path.resolve(dist,relative||'index.html');
    if(candidate!==dist&&!candidate.startsWith(dist+path.sep))return reply.code(404).send();
    const file=fs.existsSync(candidate)&&fs.statSync(candidate).isFile()?candidate:path.join(dist,'index.html');
    if(!fs.existsSync(file))return reply.code(503).send('Ejecuta run.ps1 -Demo para compilar la interfaz aislada.');
    const ext=path.extname(file);reply.type(({'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml'})[ext]||'application/octet-stream');
    if(ext==='.html')return reply.send(fs.readFileSync(file,'utf8').replace('<body>','<body><div style="position:fixed;z-index:99999;bottom:0;left:0;right:0;background:#fff3cd;color:#332701;padding:4px;text-align:center">PROTOTIPO AISLADO · SOLO DATOS FICTICIOS · CORREOS SIMULADOS</div>'));
    return reply.send(fs.readFileSync(file));
  });
  await app.listen({host:'127.0.0.1',port});
  const actual=app.server.address().port;
  // Port 0 is only for isolated integration tests. Keep CSRF origin in sync.
  return {app,origin:`http://127.0.0.1:${actual}`};
}

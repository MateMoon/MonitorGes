// Administrative future-use tool. Never loads backend/.env automatically.
import { createRequire } from 'node:module';
import { readFileSync, openSync, closeSync, writeFileSync } from 'node:fs';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

async function main() {
const args=process.argv.slice(2), value=flag=>args[args.indexOf(flag)+1];
if(!args.includes('--allow-sensitive-export')||!args.includes('--output')||!args.includes('--confirm-database'))throw new Error('Requiere autorización explícita, --allow-sensitive-export, --confirm-database y --output protegido fuera del repositorio');
const url=new URL(process.env.DATABASE_URL||'');
const database=decodeURIComponent(url.pathname.slice(1));
if(database!==value('--confirm-database')||(url.searchParams.get('schema')||'public')!=='public')throw new Error('Base o esquema inesperado');
const root=fileURLToPath(new URL('../../',import.meta.url)), output=resolve(value('--output')), rel=relative(root,output);
if(!isAbsolute(rel)&&!rel.startsWith('..'+sep))throw new Error('La exportación debe quedar fuera del repositorio');
const source=readFileSync(new URL('../../backend/prisma/schema.prisma',import.meta.url),'utf8');
const models=[...source.matchAll(/^model (\w+)/gm)].map(match=>match[1]);
const require=createRequire(new URL('../../backend/package.json',import.meta.url));
const {PrismaClient}=require('@prisma/client'), db=new PrismaClient({log:[]});
try {
  await db.$transaction(async tx=>{
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
    const [identity]=await tx.$queryRawUnsafe('SELECT current_database() AS database, current_schema() AS schema');
    if(identity.database!==database||identity.schema!=='public')throw new Error('Identidad PostgreSQL inesperada');
    const fd=openSync(output,'wx',0o600);closeSync(fd);
    if(process.platform==='win32') {
      const who=spawnSync('whoami',['/user','/fo','csv','/nh'],{encoding:'utf8'});
      const sid=who.stdout.match(/S-1-5-21-[\d-]+/)?.[0];
      if(!sid)throw new Error('No se pudo identificar al custodio de la exportación');
      const acl=spawnSync('icacls',[output,'/inheritance:r','/grant:r',`*${sid}:F`,'*S-1-5-18:F','*S-1-5-32-544:F'],{encoding:'utf8'});
      if(acl.status!==0)throw new Error('No se pudo proteger el archivo; permanece vacío');
    }
    const tables={};let excludedSessions=0;
    for(const model of models) {
      const delegate=tx[model[0].toLowerCase()+model.slice(1)];
      if(model==='SesionUsuario') {excludedSessions=await delegate.count();tables[model]=[];continue;}
      tables[model]=(await delegate.findMany()).map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>!['passwordHash','tokenHash'].includes(key))));
    }
    writeFileSync(output,JSON.stringify({version:1,snapshotAt:new Date().toISOString(),source:{database,excludedSessions},tables}),{encoding:'utf8'});
    console.log(JSON.stringify({entities:models.length,excludedSessions,exported:true}));
  },{isolationLevel:'RepeatableRead',timeout:180000});
} catch(error) { console.error('Exportación no completada. No se modificó el origen. Revisa permisos, destino y consistencia sin publicar contenido clínico.');process.exitCode=1; }
finally {await db.$disconnect();}

}
main().catch(() => { console.error('No se inició la exportación. Revisa autorización, conexión explícita y ruta protegida; no publiques credenciales.'); process.exitCode=1; });

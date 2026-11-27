import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { prisma,state,snapshot } from './runtime.mjs';
import { seed } from './fixtures.mjs';
import { runWeekly } from './weekly.mjs';

const command=process.argv[2];
try {
  if(command==='serve') {
    const {startServer}=await import('./server.mjs');const {app,origin}=await startServer();
    console.log(`Prototipo local: ${origin}. Cuenta ficticia en .state/demo/access.json. Sin SMTP ni servicios externos.`);
    await new Promise(resolve=>{for(const signal of ['SIGINT','SIGTERM'])process.once(signal,resolve);});await app.close();
  } else if(command==='weekly') {
    const index=process.argv.indexOf('--at'),date=index>=0?new Date(process.argv[index+1]):new Date();
    if(!Number.isFinite(date.getTime()))throw new Error('Fecha de simulación inválida');
    await seed();const result=await runWeekly(date);console.log(JSON.stringify(result));
    // A scheduler may retry a transient/incomplete run. The persisted recipient
    // reservations suppress duplicates. Uncertain outcomes require review.
    if(result.failed||result.errors||result.deferred)process.exitCode=2;
  } else if(command==='verify-restart') {
    const expected=JSON.parse(fs.readFileSync(path.join(state,'test-expectations.json'),'utf8'));
    assert.deepEqual(await snapshot(),expected);
    const [last]=await prisma.$queryRawUnsafe('SELECT max(semana) AS week FROM "PrototipoSemana"');
    const instant=new Date(last.week);instant.setUTCDate(instant.getUTCDate()+2);instant.setUTCHours(12);
    assert.equal((await runWeekly(instant)).simulated,0);assert.deepEqual(await snapshot(),expected);
    console.log('PERSISTENCIA Y DEDUPLICACIÓN TRAS REINICIAR POSTGRESQL: APROBADAS');
  } else throw new Error('Comando esperado: serve, weekly o verify-restart');
} finally {await prisma.$disconnect();}

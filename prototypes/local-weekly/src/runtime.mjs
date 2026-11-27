import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
export const prototypeRoot = fileURLToPath(new URL('../', import.meta.url));
export const state = path.resolve(process.env.GES_FREE_PROTOTYPE_STATE || '');
const allowed = path.join(prototypeRoot,'.state') + path.sep;
if (!state.startsWith(allowed) || !process.env.GES_FREE_PROTOTYPE_DATABASE_URL) throw new Error('Falta un entorno de prototipo aislado explícito. Ejecuta run.ps1.');
const target = new URL(process.env.GES_FREE_PROTOTYPE_DATABASE_URL);
if (target.protocol !== 'postgresql:' || target.hostname !== '127.0.0.1' || Number(target.port) < 55000 || Number(target.port) > 59999 || target.pathname !== '/ges_free_prototype' || target.username !== 'ges_free_proto' || target.searchParams.get('schema') !== 'public') throw new Error('Destino rechazado: solo se permite el PostgreSQL dedicado del prototipo.');
if (process.env.AUTO_EMAIL_ENABLED !== 'false' || process.env.EMAIL_DEDUP_ENABLED !== 'true') throw new Error('El prototipo exige automatización real deshabilitada y deduplicación activa.');
// Set BEFORE importing any original module. Never import server.js or dotenv.
process.env.DATABASE_URL = target.toString();
process.env.DATA_QUALITY_ENABLED = 'true';
process.env.IMPORT_RETENTION_ENABLED = 'true';
process.env.NODE_ENV = 'test';
const require = createRequire(new URL('../../../backend/package.json', import.meta.url));
export const ExcelJS = require('exceljs');
export const { prisma } = await import('../../../backend/dist/src/db/prisma.js');
const [identity] = await prisma.$queryRawUnsafe("SELECT current_database() AS database, current_setting('cluster_name') AS cluster, inet_server_port() AS port");
if (identity.database !== 'ges_free_prototype' || identity.cluster !== 'ges_free_prototype' || identity.port !== Number(target.port)) {
  await prisma.$disconnect(); throw new Error('El clúster no pertenece al prototipo: operación detenida.');
}
fs.mkdirSync(path.join(state,'reports'),{recursive:true});
await prisma.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "PrototipoSemana" (semana date PRIMARY KEY, "fechaInforme" date NOT NULL, "creadoAt" timestamptz NOT NULL DEFAULT now())');
await prisma.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "PrototipoSimulacion" (id uuid PRIMARY KEY, semana date NOT NULL, destinatario text NOT NULL, resultado text NOT NULL, archivo text, "createdAt" timestamptz NOT NULL DEFAULT now())');
export async function snapshot() {
  return {
    garantias:await prisma.garantia.count(),pacientes:await prisma.paciente.count(),importaciones:await prisma.importacion.count(),
    retenidas:await prisma.filaImportacion.count(),decisiones:await prisma.resolucionFilaImportacion.count(),gestiones:await prisma.eventoGarantia.count(),
    informes:await prisma.envioInformeIndividual.count(),intentos:await prisma.intentoInformeIndividual.count(),
    semanas:Number((await prisma.$queryRawUnsafe('SELECT count(*) AS n FROM "PrototipoSemana"'))[0].n),
    simulaciones:Number((await prisma.$queryRawUnsafe('SELECT count(*) AS n FROM "PrototipoSimulacion"'))[0].n),
  };
}

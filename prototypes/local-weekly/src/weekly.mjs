import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { prisma,state } from './runtime.mjs';
const {timeInSantiago}=await import('../../../backend/dist/src/modules/notificaciones/automation-config.js');
const {createIndividualReportStore}=await import('../../../backend/dist/src/modules/notificaciones/individual-report-repository.js');
const {deliverIndividualReports}=await import('../../../backend/dist/src/modules/notificaciones/individual-report-service.js');

export function weeklyPeriod(instant) {
  const {date,time}=timeInSantiago(instant),day=new Date(date+'T00:00:00Z');
  const offset=(day.getUTCDay()+6)%7;day.setUTCDate(day.getUTCDate()-offset);
  return {week:day.toISOString().slice(0,10),date,time,due:offset>0||time>='08:00'};
}
/** Weekly gate freezes the original store's report date on the first due run.
 * Its existing recipient/day reservation then survives retries across days.
 * Only the synthetic mailer below is supplied; no SMTP transport is created. */
export async function runWeekly(instant=new Date(),{failure,failRecipient,afterSimulation}={}) {
  const period=weeklyPeriod(instant);
  if(!period.due)return {mode:'SIMULACION',week:period.week,reason:'ANTES_DEL_LUNES_08_00',simulated:0};
  // Bind civil dates as text: casting a UTC instant to date would otherwise
  // shift the day when the local PostgreSQL session uses America/Santiago.
  await prisma.$executeRaw`INSERT INTO "PrototipoSemana" (semana,"fechaInforme") VALUES (${period.week}::date,${period.date}::date) ON CONFLICT (semana) DO NOTHING`;
  const [saved]=await prisma.$queryRaw`SELECT "fechaInforme" FROM "PrototipoSemana" WHERE semana=${period.week}::date`;
  const reportDate=saved.fechaInforme.toISOString().slice(0,10);
  const mailer={async send(message) {
    if(typeof message.to!=='string'||!message.to.endsWith('@example.invalid'))throw new Error('SOLO_DESTINATARIOS_FICTICIOS');
    if(failure==='transient'&&message.to===failRecipient)throw Object.assign(new Error('Fallo simulado previo a SMTP'),{code:'ECONNREFUSED',command:'CONN'});
    const id=randomUUID(),filename=`${id}.html`;
    const html='<aside style="padding:16px;background:#fff3cd;font-weight:bold">SIMULACIÓN LOCAL: NO SE HA ENVIADO NINGÚN CORREO.</aside>'+message.html;
    fs.writeFileSync(path.join(state,'reports',filename),html,{mode:0o600,flag:'wx'});
    const outcome=failure==='uncertain'&&message.to===failRecipient?'INCIERTO_SIMULADO':'SIMULADO';
    await prisma.$executeRaw`INSERT INTO "PrototipoSimulacion" (id,semana,destinatario,resultado,archivo) VALUES (${id}::uuid,${period.week}::date,${message.to},${outcome},${filename})`;
    afterSimulation?.({to:message.to,html:message.html,text:message.text,id});
    if(outcome==='INCIERTO_SIMULADO')throw Object.assign(new Error('Resultado simulado no confirmado'),{code:'ETIMEDOUT'});
    return {messageId:`SIMULADO-${id}`};
  }};
  const result=await deliverIndividualReports({fechaInforme:reportDate,store:createIndividualReportStore({claveEjecucion:'diario',dedupEnabled:true}),mailer});
  return {mode:'SIMULACION',week:period.week,reportDate,simulated:result.aceptadosSmtp,failed:result.fallidos,uncertain:result.inciertos,omitted:result.omitidos,deferred:result.aplazados,errors:result.errores};
}

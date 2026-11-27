import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { ExcelJS, prisma, state } from './runtime.mjs';
const {hashPassword}=await import('../../../backend/dist/src/modules/auth/auth-service.js');
const headers=['Problema de salud','RUT','DV','Nombre','Fecha de Inicio','Fecha Limite','Dias que faltan para el Vencimiento de la Garantia','Nombre de la garantia','Responsable de la garantia'];
export const fakeRow=(start='2026-11-01',limit='2026-11-30',center='Centro ficticio A',problem='Problema ficticio A')=>[problem,'10000000','8','Paciente ficticio uno',start,limit,0,'Consulta ficticia',center];
export async function workbook(rows) {
  const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Nómina ficticia');sheet.addRow(headers);rows.forEach(row=>sheet.addRow(row));return Buffer.from(await book.xlsx.writeBuffer());
}
export async function seed() {
  const credentialsPath=path.join(state,'access.json');
  if(fs.existsSync(credentialsPath))return JSON.parse(fs.readFileSync(credentialsPath,'utf8'));
  const password=randomBytes(18).toString('base64url'),passwordHash=await hashPassword(password);
  const users=[
    {username:'admin.prototipo',nombre:'Administrador ficticio',rol:'ADMIN',recibirInformeAutomatico:false,reglasAsignacion:[]},
    {username:'coordinador.prototipo',nombre:'Coordinador ficticio',rol:'COORDINADOR_SOME',recibirInformeAutomatico:true,reglasAsignacion:[]},
    {username:'profesional.prototipo',nombre:'Profesional ficticio',rol:'PROFESIONAL',recibirInformeAutomatico:true,reglasAsignacion:[{problemaSalud:'problema ficticio a',establecimiento:'',tipoGarantia:''}]},
    {username:'lector.prototipo',nombre:'Lector ficticio',rol:'LECTOR',recibirInformeAutomatico:false,reglasAsignacion:[{problemaSalud:'problema ficticio a',establecimiento:'',tipoGarantia:''}]},
  ];
  for(const user of users)await prisma.usuario.upsert({where:{username:user.username},create:{...user,email:`${user.username}@example.invalid`,passwordHash,activo:true},update:{}});
  const credentials={username:'admin.prototipo',password,syntheticOnly:true};
  fs.writeFileSync(credentialsPath,JSON.stringify(credentials,null,2),{mode:0o600,flag:'wx'});
  const examples={
    'base-ficticia.xlsx':[fakeRow(),fakeRow('2026-11-02','2026-11-25','Centro ficticio B','Problema ficticio B'),fakeRow('2026-11-03','2027-03-01','Centro ficticio C','Problema ficticio C')],
    'actualizacion-ficticia.xlsx':[fakeRow('2026-11-01','2026-12-02','Centro ficticio actualizado')],
    'revision-ficticia.xlsx':[fakeRow('2026-11-04','2026-12-04')],
    'contradiccion-ficticia.xlsx':[fakeRow('2026-11-01','2026-12-05'),fakeRow('2026-11-01','2026-12-06')],
  };
  for(const [name,rows]of Object.entries(examples))fs.writeFileSync(path.join(state,name),await workbook(rows));
  return credentials;
}

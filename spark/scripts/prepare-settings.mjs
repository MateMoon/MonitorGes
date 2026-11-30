import fs from 'node:fs';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const project='monges-4fb7c',root=new URL('../../',import.meta.url);
const linked=JSON.parse(fs.readFileSync(new URL('.firebaserc',root),'utf8'));
if(linked.projects?.default!==project)throw new Error('El proyecto vinculado no coincide con MonGes.');
const text=fs.readFileSync(new URL('functions/.env.'+project,root),'utf8');
const key=text.match(/^APP_WEB_API_KEY\s*=\s*(.*?)\s*$/m)?.[1]?.replace(/^['"]|['"]$/g,'');
if(!/^AIza[A-Za-z0-9_-]{20,}$/.test(key||''))throw new Error('Falta una clave web válida en la configuración Firebase local existente.');
const folder=new URL('../.state/',import.meta.url);fs.mkdirSync(folder,{recursive:true});
const target=new URL('ScriptProperties.monges.json',folder);if(!fs.existsSync(target))fs.writeFileSync(target,'{}');
if(process.platform==='win32'){
 const sid=execFileSync('powershell',['-NoProfile','-NonInteractive','-Command','[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'],{windowsHide:true,encoding:'utf8'}).trim();
 if(!/^S-1-5-\d+(?:-\d+)+$/.test(sid))throw new Error('No se pudo identificar el custodio local.');
 for(const [name,inherit]of [[fileURLToPath(folder),'(OI)(CI)'],[fileURLToPath(target),'']]){
  execFileSync('icacls',[name,'/inheritance:r','/grant:r',`*${sid}:${inherit}F`,`*S-1-5-18:${inherit}F`,`*S-1-5-32-544:${inherit}F`],{windowsHide:true,stdio:'pipe'});
 }
}else fs.chmodSync(target,0o600);
const previous=JSON.parse(fs.readFileSync(target,'utf8')),sessionKey=/^[-_A-Za-z0-9]{43,128}$/.test(previous.GES_SESSION_KEY||'')?previous.GES_SESSION_KEY:randomBytes(32).toString('base64url');
const properties={GES_PROJECT_ID:project,GES_WEB_API_KEY:key,GES_SESSION_KEY:sessionKey,GES_MAIL_MODE:'SIMULACION',GES_AUTOMATION_ENABLED:'false',GES_EMAIL_AUTHORIZED:'false',GES_INCLUDE_IDENTIFIERS:'false',GES_TEST_MAIL_AUTHORIZED:'false'};
fs.writeFileSync(target,JSON.stringify(properties,null,2));
console.log('Propiedades locales de MonGes preparadas en spark/.state/ScriptProperties.monges.json; sin mostrar claves, activar correo ni conectar con Google.');

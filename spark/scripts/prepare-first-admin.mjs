// Local-only, fictitious bootstrap. Never sends credentials or touches Google.
import fs from 'node:fs';
import {randomBytes} from 'node:crypto';
const folder=new URL('../.state/',import.meta.url),settingsFile=new URL('ScriptProperties.monges.json',folder),credentialsFile=new URL('FirstAdmin.fictitious.json',folder);
const settings=JSON.parse(fs.readFileSync(settingsFile,'utf8'));
if(settings.GES_PROJECT_ID!=='monges-4fb7c'||settings.GES_MAIL_MODE!=='SIMULACION'||settings.GES_EMAIL_AUTHORIZED!=='false'||settings.GES_AUTOMATION_ENABLED!=='false')throw new Error('UNSAFE_BOOTSTRAP_SETTINGS');
let admin;
if(fs.existsSync(credentialsFile))admin=JSON.parse(fs.readFileSync(credentialsFile,'utf8'));
else{
 admin={username:'admin.ensayo',nombre:'Administrador ficticio',apellido:'Ensayo',email:'admin.ensayo@example.invalid',password:'Ensayo!'+randomBytes(24).toString('base64url')};
 fs.writeFileSync(credentialsFile,JSON.stringify(admin,null,2),{flag:'wx',mode:0o600});
}
if(admin.email!=='admin.ensayo@example.invalid'||typeof admin.password!=='string'||admin.password.length<16)throw new Error('ONLY_FICTITIOUS_BOOTSTRAP');
settings.GES_BOOTSTRAP_JSON=JSON.stringify({...admin,confirmation:'CREAR_ADMIN_EN_monges-4fb7c'});
const text=JSON.stringify(settings,null,2);if(Buffer.byteLength(text)>8000)throw new Error('PRIVATE_CONFIGURATION_TOO_LARGE');
fs.writeFileSync(settingsFile,text,{mode:0o600});
console.log('Configuracion privada preparada en spark/.state/ScriptProperties.monges.json; pegar su JSON en GES_CONFIG_JSON y ejecutar configurarMonGes_ desde el editor. Credenciales ficticias en spark/.state/FirstAdmin.fictitious.json. No se muestran claves ni se crean cuentas en Google.');

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {collectSnapshot,encryptSnapshot,decryptSnapshot,restoreToEmulator,restoreToRealEmptyDatabase} from './firestore-backup.mjs';
import {googleSession,targetProject} from './google-session.mjs';
process.env.DEBUG='';
try{
 let text='';for await(const chunk of process.stdin){text+=chunk;if(text.length>16000)throw new Error('INVALID_INPUT');}
 const options=JSON.parse(text),command=process.argv[2],workspace=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
 if(typeof options.passphrase!=='string'||options.passphrase.length<16)throw new Error('BACKUP_PASSPHRASE_MIN_16');
 if(command==='export'){
  if(options.authorization!=='RESPALDAR_monges-4fb7c')throw new Error('REAL_BACKUP_AUTHORIZATION_REQUIRED');
  const folder=path.resolve(options.directory||path.join(os.homedir(),'Documents','MonitorGES-Backups'));
  const outside=directory=>{const relative=path.relative(fs.realpathSync(workspace),directory);return !!relative&&(relative.startsWith('..'+path.sep)||relative==='..'||path.isAbsolute(relative));};
  if(!outside(folder))throw new Error('BACKUP_MUST_BE_OUTSIDE_REPOSITORY');
  fs.mkdirSync(folder,{recursive:true});if(fs.lstatSync(folder).isSymbolicLink())throw new Error('BACKUP_DIRECTORY_LINK_REJECTED');
  if(!outside(fs.realpathSync(folder)))throw new Error('BACKUP_MUST_BE_OUTSIDE_REPOSITORY');
  if(process.platform==='win32'){
   const sid=execFileSync('powershell',['-NoProfile','-NonInteractive','-Command','[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'],{windowsHide:true,encoding:'utf8'}).trim();if(!/^S-1-5-\d+(?:-\d+)+$/.test(sid))throw new Error('LOCAL_CUSTODIAN_UNKNOWN');
   execFileSync('icacls',[folder,'/inheritance:r','/grant:r',`*${sid}:(OI)(CI)F`,'*S-1-5-18:(OI)(CI)F','*S-1-5-32-544:(OI)(CI)F'],{windowsHide:true,stdio:'pipe'});
   // Refuse a pre-existing directory that retains additional explicit grants.
   const escapedFolder=folder.replaceAll("'","''"),audit=`$backupAcl=Get-Acl -LiteralPath '${escapedFolder}';$backupAllowed=@('${sid}','S-1-5-18','S-1-5-32-544');foreach($backupRule in $backupAcl.Access){if($backupRule.AccessControlType-eq'Allow'-and$backupRule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value-notin$backupAllowed){exit 3}}`;
   execFileSync('powershell',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(audit,'utf16le').toString('base64')],{windowsHide:true,stdio:'pipe'});
  }else fs.chmodSync(folder,0o700);
  const session=await googleSession(),snapshot=await collectSnapshot({projectId:targetProject,accessToken:session.accessToken,authorizeReal:true}),bytes=encryptSnapshot(snapshot,options.passphrase);
  const file=path.join(folder,'MonGes-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID()+'.gesbackup');fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600});
  const verified=decryptSnapshot(fs.readFileSync(file),options.passphrase);if(verified.sha256!==snapshot.sha256)throw new Error('LOCAL_BACKUP_VERIFICATION_FAILED');
  console.log(JSON.stringify({file,documents:snapshot.documents.length,readTime:snapshot.readTime,encrypted:true,verified:true,authCredentialsIncluded:false}));
 }else if(command==='verify'||command==='restore-demo'||command==='restore-real-empty'){
  const snapshot=decryptSnapshot(fs.readFileSync(path.resolve(options.file)),options.passphrase);
  if(command==='verify')console.log(JSON.stringify({verified:true,documents:snapshot.documents.length,project:snapshot.projectId,readTime:snapshot.readTime}));
  else if(command==='restore-demo')console.log(JSON.stringify(await restoreToEmulator(snapshot,{projectId:options.projectId})));
  else{const session=await googleSession();console.log(JSON.stringify(await restoreToRealEmptyDatabase(snapshot,{projectId:targetProject,accessToken:session.accessToken,confirmation:options.authorization,applicationStopped:options.applicationStopped===true})));}
 }else throw new Error('UNKNOWN_BACKUP_COMMAND');
}catch(error){console.error(JSON.stringify({error:/^[A-Z_0-9]+$/.test(error.message)?error.message:'BACKUP_OPERATION_FAILED',success:false}));process.exitCode=1;}

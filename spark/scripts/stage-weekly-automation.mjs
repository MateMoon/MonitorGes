// Prepare private editor HEAD only; no version, mail, settings, data or triggers.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {appsScriptProject,assertPublishable} from './apps-script-project.mjs';
if(!process.argv.includes('--authorized-private-weekly-preparation'))throw Error('EXPLICIT_PRIVATE_HEAD_APPROVAL_REQUIRED');
const project=await appsScriptProject(),content=await project.content(),deployments=await project.deployments();
const helper={name:'AutomatizacionSemanal',type:'SERVER_JS',source:fs.readFileSync(new URL('../editor/AutomatizacionSemanal.gs',import.meta.url),'utf8')};
const editorTools=new Set([helper.name,'DiagnosticoCorreo']);
const original=content.files.filter(f=>!editorTools.has(f.name));assertPublishable({files:original});
assert.equal(content.files.length,original.length+content.files.filter(f=>editorTools.has(f.name)).length);
const replacements=new Map(['Automation','Services'].map(name=>[name,fs.readFileSync(new URL('../generated/'+name+'.gs',import.meta.url),'utf8')]));
const files=[...original.map(({name,type,source})=>({name,type,source:replacements.get(name)??source})),helper];
fs.writeFileSync(new URL('../.state/head-before-weekly-automation.json',import.meta.url),JSON.stringify(content),{mode:0o600});
if(files.some(f=>!content.files.some(s=>s.name===f.name&&s.source.replaceAll('\r\n','\n')===f.source.replaceAll('\r\n','\n'))))await project.upload(files);
const saved=await project.content();assert.equal(saved.files.length,8);
assert.ok(files.every(f=>saved.files.some(s=>s.name===f.name&&s.source.replaceAll('\r\n','\n')===f.source.replaceAll('\r\n','\n'))));
const published=x=>(x.deployments||[]).filter(d=>d.deploymentConfig?.versionNumber).map(d=>({id:d.deploymentId,config:d.deploymentConfig,entryPoints:d.entryPoints})).sort((a,b)=>a.id.localeCompare(b.id));
assert.deepEqual(published(await project.deployments()),published(deployments));
console.log(JSON.stringify({privateHeadUpdated:true,owner:project.account,files:8,publicVersionUnchanged:true,emailsSent:0,triggersCreated:0,propertiesChanged:false,editorFunction:'verificarInformesSemanalesMonGes',publicationBlockedWhileEditorToolPresent:true}));

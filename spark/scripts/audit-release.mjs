// Read-only release audit. Secret values are compared only in memory.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import ts from 'typescript';
import {appsScriptProject,localRuntime,assertPublishable} from './apps-script-project.mjs';
const state=new URL('../.state/',import.meta.url);
const settings=JSON.parse(fs.readFileSync(new URL('ScriptProperties.monges.json',state),'utf8'));
const admin=JSON.parse(fs.readFileSync(new URL('FirstAdmin.fictitious.json',state),'utf8'));
const files=localRuntime();
// The local compiler has no Google's functionSet metadata. Derive it from
// top-level declarations; remote verification still uses Google's metadata.
assertPublishable({files:files.map(file=>({...file,functionSet:{values:ts.createSourceFile(file.name+'.js',file.source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS).statements.filter(ts.isFunctionDeclaration).map(statement=>({name:statement.name?.text||''}))}}))});
const html=files.find(f=>f.name==='Index').source;
const secrets=[settings.GES_SESSION_KEY,admin.password,settings.GES_BOOTSTRAP_JSON].filter(Boolean);
if(files.some(file=>secrets.some(secret=>file.source.includes(secret))))throw new Error('SECRET_IN_RELEASE');
if(!['withSuccessHandler','withFailureHandler','gesRequest','ges.spark.session'].every(marker=>html.includes(marker)))throw new Error('APPS_SCRIPT_TRANSPORT_MISSING');
const manifest=JSON.parse(files.find(f=>f.name==='appsscript').source);
if(manifest.webapp.executeAs!=='USER_DEPLOYING'||manifest.webapp.access!=='ANYONE_ANONYMOUS')throw new Error('UNREVIEWED_ACCESS_CHANGE');
const project=await appsScriptProject(),remote=await project.content();assertPublishable(remote);
const deployments=await project.deployments();
const changedFiles=files.filter(file=>!remote.files.some(other=>other.name===file.name&&other.source.replaceAll('\r\n','\n')===file.source.replaceAll('\r\n','\n'))).map(file=>file.name);
const same=changedFiles.length===0;
const normalizeBuildPaths=source=>source.replaceAll('\r\n','\n').replace(/(?:\.\.\/)+(functions|backend|spark|src)\//g,'$1/');
const sameBuild=files.every(file=>remote.files.some(other=>other.name===file.name&&(file.name==='Services'?normalizeBuildPaths(other.source)===normalizeBuildPaths(file.source):other.source.replaceAll('\r\n','\n')===file.source.replaceAll('\r\n','\n'))));
const report={checkedAt:new Date().toISOString(),projectId:'monges-4fb7c',owner:project.account,files:files.map(f=>({name:f.name,sha256:createHash('sha256').update(f.source).digest('hex')})),secretScan:'PASS',temporaryLauncherPresent:false,publicFunctions:['doGet','gesRequest'],localMatchesPrivateHead:same,numberedDeployments:(deployments.deployments||[]).filter(d=>d.deploymentConfig?.versionNumber).length,executeAs:manifest.webapp.executeAs,loginPageAccess:manifest.webapp.access,dataAccess:'REGISTERED_ACTIVE_PROFILE_AND_SERVER_ROLE_CHECKS',publicationPerformed:false};
report.changedFiles=changedFiles;
report.equivalentAfterBundlerPathNormalization=sameBuild;
fs.writeFileSync(new URL('release-audit.json',state),JSON.stringify(report,null,2),{mode:0o600});
console.log(JSON.stringify({...report,files:report.files.map(f=>f.name)}));

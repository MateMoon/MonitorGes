// Read-only provider snapshot and protected local artifacts. Never deploys.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';
import {googleSession} from './google-session.mjs';import {appsScriptProject,assertPublishable} from './apps-script-project.mjs';
process.env.DEBUG='';const root=fileURLToPath(new URL('../.state/performance-release/',import.meta.url));fs.mkdirSync(root,{recursive:true});
if(fs.existsSync(path.join(root,'before.json')))throw Error('RELEASE_SNAPSHOT_EXISTS_REVIEW_BEFORE_REPEATING');
const {accessToken}=await googleSession();
async function get(url){const r=await fetch(url,{headers:{Authorization:'Bearer '+accessToken},signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('PROVIDER_READ_'+r.status);return r.json();}
const [billing,releases,ruleRelease,indexes]=await Promise.all([
 get('https://cloudbilling.googleapis.com/v1/projects/monges-4fb7c/billingInfo'),
 get('https://firebasehosting.googleapis.com/v1beta1/sites/monges-4fb7c/releases?pageSize=1'),
 get('https://firebaserules.googleapis.com/v1/projects/monges-4fb7c/releases/cloud.firestore'),
 get('https://firestore.googleapis.com/v1/projects/monges-4fb7c/databases/(default)/collectionGroups/-/indexes')]);
if(billing.billingEnabled!==false)throw Error('SPARK_NOT_VERIFIED');
const release=releases.releases?.[0];if(!release?.version?.name)throw Error('HOSTING_VERSION_MISSING');
const [hosting,files]=await Promise.all([get('https://firebasehosting.googleapis.com/v1beta1/'+release.version.name),get('https://firebasehosting.googleapis.com/v1beta1/'+release.version.name+'/files?pageSize=1000')]);
if(files.nextPageToken)throw Error('MORE_HOSTING_FILES_REQUIRE_REVIEW');
const project=await appsScriptProject(),record=JSON.parse(fs.readFileSync(new URL('../.state/google-deployment.json',import.meta.url),'utf8'));
const deployments=await project.deployments(),active=deployments.deployments.find(d=>d.deploymentId===record.deploymentId);
if(active?.deploymentConfig?.versionNumber!==5)throw Error('EXPECTED_PUBLIC_VERSION_5');
const [content,head]=await Promise.all([project.content(5),project.content()]);assertPublishable(content);
const manifest=[];
for(const file of files.files||[]){
 if(file.path.startsWith('/__/'))continue;
 if(!file.path.startsWith('/')||file.path.split('/').some(p=>p==='..'))throw Error('INVALID_ASSET_PATH');
 const response=await fetch('https://monges-4fb7c.web.app'+file.path);if(response.status!==200)throw Error('ASSET_BACKUP_FAILED');
 const bytes=Buffer.from(await response.arrayBuffer()),dest=path.join(root,'hosting-v5',file.path.slice(1));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,bytes);
 manifest.push({path:file.path,sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length});
}
const privacyStatus=(await fetch('https://monges-4fb7c.web.app/privacidad',{redirect:'manual'})).status;
if(privacyStatus!==404)throw Error('PRIVACY_PUBLICATION_STATE_CHANGED');
const before={createdAt:new Date().toISOString(),projectId:'monges-4fb7c',record,active,content,head,release,hosting,manifest,ruleRelease,indexes,privacyStatus,billingEnabled:false};
fs.writeFileSync(path.join(root,'before.json'),JSON.stringify(before,null,2),{mode:0o600});
const config={hosting:{site:'monges-4fb7c',public:path.join(root,'hosting-v5'),ignore:[],headers:(hosting.config.headers||[]).map(h=>({...(h.glob?{source:h.glob}:{regex:h.regex}),headers:Object.entries(h.headers).map(([key,value])=>({key,value}))}))}};
if(Object.keys(hosting.config).some(k=>k!=='headers'))throw Error('HOSTING_CONFIG_REQUIRES_REVIEW');
fs.writeFileSync(path.join(root,'rollback-hosting.firebase.json'),JSON.stringify(config,null,2));
console.log(JSON.stringify({snapshotPrepared:true,publicVersion:5,hostingVersion:hosting.name,assetsBackedUp:manifest.length,assetHashesSaved:true,privateHeadSaved:true,privacyStatus,spark:true,productionWrites:0}));

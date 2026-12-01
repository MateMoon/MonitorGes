import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../../',import.meta.url)),state=path.join(root,'spark/.state/perf-baseline');
if(!fs.existsSync(path.join(state,'Services.gs'))||!fs.existsSync(path.join(state,'split/Index.html')))throw Error('Se necesitan los artefactos baseline capturados antes de optimizar; consulta spark/performance/INFORME.txt.');
const env={...process.env,DEBUG:'',GCLOUD_PROJECT:'demo-ges-spark',AUTO_EMAIL_ENABLED:'false',NO_UPDATE_NOTIFIER:'1'};
if(!env.JAVA_HOME){const folder=path.join(root,'.cache/firebase-java'),jdk=fs.readdirSync(folder).find(n=>fs.existsSync(path.join(folder,n,'bin/java.exe')));if(!jdk)throw Error('JDK_REQUIRED');env.JAVA_HOME=path.join(folder,jdk);env.PATH=path.join(env.JAVA_HOME,'bin')+path.delimiter+env.PATH;}
for(const command of [['spark/scripts/build.mjs'],['spark/scripts/build-client.mjs','--split']]){const r=spawnSync(process.execPath,command,{cwd:root,env,stdio:'inherit',windowsHide:true});if(r.status!==0)process.exit(r.status??1);}
const cli=path.join(root,'functions/node_modules/firebase-tools/lib/bin/firebase.js');
const r=spawnSync(process.execPath,[cli,'emulators:exec','--project','demo-ges-spark','--config','spark/firebase.json','--only','auth,firestore','node spark/test/performance-comparison.mjs && node spark/test/browser-performance.mjs && node spark/test/sdk-pilot.mjs'],{cwd:root,env,stdio:'inherit',windowsHide:true});process.exitCode=r.status??1;

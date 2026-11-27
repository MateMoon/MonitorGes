import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
const root=fileURLToPath(new URL('../../',import.meta.url)),cli=fileURLToPath(new URL('../../functions/node_modules/firebase-tools/lib/bin/firebase.js',import.meta.url));
const env={...process.env,DEBUG:'',GCLOUD_PROJECT:'demo-ges-spark',AUTO_EMAIL_ENABLED:'false',NO_UPDATE_NOTIFIER:'1'};
const args=['emulators:exec','--project','demo-ges-spark','--config','spark/firebase.json','--only','auth,firestore'];
const smoke=process.argv.includes('--smoke');
const command=smoke
 ? 'node --experimental-strip-types --test --test-concurrency=1 --test-name-pattern="^(bootstrap privado|no hay endpoints|inicio de sesión|un segundo bootstrap|creación de los otros|validación, errores|importa garantías|dashboard,)" spark/test/flow.test.mjs'
 : 'node --experimental-strip-types --test --test-concurrency=1 spark/test/flow.test.mjs && node spark/test/persistence.mjs export';
const result=spawnSync(process.execPath,[cli,...args,command],{cwd:root,env,windowsHide:true,stdio:'inherit'});
if(result.status!==0)process.exitCode=result.status??1;
else if(!smoke){
 const snapshot=JSON.parse(fs.readFileSync(new URL('../.state/restart.json',import.meta.url),'utf8'));
 const restored=spawnSync(process.execPath,[cli,...args,'--import',snapshot.exportPath,'node spark/test/persistence.mjs verify'],{cwd:root,env,windowsHide:true,stdio:'inherit'});
 process.exitCode=restored.status??1;
}

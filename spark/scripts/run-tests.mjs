import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
const root=fileURLToPath(new URL('../../',import.meta.url)),cli=fileURLToPath(new URL('../../functions/node_modules/firebase-tools/lib/bin/firebase.js',import.meta.url));
const env={...process.env,DEBUG:'',GCLOUD_PROJECT:'demo-ges-spark',AUTO_EMAIL_ENABLED:'false',NO_UPDATE_NOTIFIER:'1'};
const configuration=spawnSync(process.execPath,['--test','spark/test/configuration.test.mjs','spark/test/editor-bootstrap.test.mjs','spark/test/google-browser.test.mjs','spark/test/session-startup.test.mjs'],{cwd:root,env,windowsHide:true,stdio:'inherit'});
if(configuration.status!==0)process.exit(configuration.status??1);
const args=['emulators:exec','--project','demo-ges-spark','--config','spark/firebase.json','--only','auth,firestore'];
const splitSmoke=process.argv.includes('--split-smoke');if(splitSmoke)env.SPARK_SPLIT_TEST='1';
const smoke=process.argv.includes('--smoke')||splitSmoke;
const backupOnly=process.argv.includes('--backup-only');
const command=backupOnly?'node --experimental-strip-types --test spark/test/backup.test.mjs':smoke
 ? 'node --experimental-strip-types --test --test-concurrency=1 --test-name-pattern="^(bootstrap privado|no hay endpoints|inicio de sesión|un segundo bootstrap|creación de los otros|validación, errores|importa garantías|dashboard,'+(splitSmoke?'|Chrome recorre':'')+')" spark/test/flow.test.mjs'
 : 'node --experimental-strip-types --test --test-concurrency=1 '+(process.argv.includes('--without-volume')?'--test-skip-pattern="nómina de 150" ':'')+'spark/test/flow.test.mjs && node --experimental-strip-types --test spark/test/weekly.test.mjs && node --experimental-strip-types --test spark/test/backup.test.mjs && node spark/test/persistence.mjs export';
const result=spawnSync(process.execPath,[cli,...args,command],{cwd:root,env,windowsHide:true,stdio:'inherit'});
if(result.status!==0)process.exitCode=result.status??1;
else if(!smoke&&!backupOnly){
 const snapshot=JSON.parse(fs.readFileSync(new URL('../.state/restart.json',import.meta.url),'utf8'));
 const restored=spawnSync(process.execPath,[cli,...args,'--import',snapshot.exportPath,'node spark/test/persistence.mjs verify'],{cwd:root,env,windowsHide:true,stdio:'inherit'});
 process.exitCode=restored.status??1;
}

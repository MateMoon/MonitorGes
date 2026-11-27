import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url)),cli=fileURLToPath(new URL('../../../functions/node_modules/firebase-tools/lib/bin/firebase.js',import.meta.url));
const env={...process.env,DEBUG:'',GCLOUD_PROJECT:'demo-ges-apps-script',AUTO_EMAIL_ENABLED:'false',NO_UPDATE_NOTIFIER:'1'};
const result=spawnSync(process.execPath,[cli,'emulators:exec','--project','demo-ges-apps-script','--config','prototypes/spark-apps-script/firebase.json','--only','auth,firestore','node --experimental-strip-types --test --test-concurrency=1 prototypes/spark-apps-script/test/flow.test.mjs && node prototypes/spark-apps-script/scripts/persistence.mjs export'],{cwd:root,env,windowsHide:true,stdio:'inherit'});
process.exitCode=result.status??1;

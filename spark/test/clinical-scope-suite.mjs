import {spawnSync} from 'node:child_process';
const runs=[['--experimental-strip-types','--test','spark/test/clinical-scope.test.mjs'],['spark/test/clinical-scope-browser.mjs'],['--experimental-strip-types','--test','--test-concurrency=1','--test-skip-pattern=150|Chrome','spark/test/flow.test.mjs'],['--experimental-strip-types','--test','spark/test/weekly.test.mjs']];
for(const args of runs){const r=spawnSync(process.execPath,args,{env:process.env,stdio:'inherit',windowsHide:true});if(r.status!==0)process.exit(r.status??1);}

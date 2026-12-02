import {spawnSync} from 'node:child_process';
const r=spawnSync(process.execPath,['--experimental-strip-types','--test','--test-concurrency=1','--test-skip-pattern=150|Chrome','spark/test/flow.test.mjs'],{env:process.env,stdio:'inherit',windowsHide:true});process.exit(r.status??1);

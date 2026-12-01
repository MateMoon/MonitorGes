import {spawnSync} from 'node:child_process';
const b=spawnSync(process.execPath,['spark/test/low-risk-benchmark.mjs','--after'],{stdio:'inherit',env:process.env,windowsHide:true});if(b.status)process.exit(b.status);
const t=spawnSync(process.execPath,['--experimental-strip-types','--test','--test-concurrency=1','--test-skip-pattern=Chrome|150','spark/test/flow.test.mjs'],{stdio:'inherit',env:process.env,windowsHide:true});process.exit(t.status||0);

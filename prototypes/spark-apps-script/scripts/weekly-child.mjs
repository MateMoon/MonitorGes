import {harness} from '../src/harness.mjs';
process.stdout.write(JSON.stringify(harness(process.argv[2]).weekly()));

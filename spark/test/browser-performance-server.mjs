import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {startServer} from './browser-server.mjs';
const before=process.argv.includes('--before');process.env.SPARK_SPLIT_TEST='1';
const options=before?{servicesSource:fs.readFileSync(new URL('../.state/perf-baseline/Services.gs',import.meta.url),'utf8'),clientRoot:fileURLToPath(new URL('../.state/perf-baseline/split/',import.meta.url))}:{};
const {server,origin}=await startServer(options);process.send({origin});
process.on('message',message=>{if(message==='stop')server.close(()=>process.exit(0));});

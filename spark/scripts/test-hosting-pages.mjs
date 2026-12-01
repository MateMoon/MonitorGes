// Hosting emulator only. No Auth, Firestore, Functions, deployment or real data.
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {prepareHosting} from './prepare-hosting.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const current=fs.readFileSync(new URL('../generated/hosting/index.html',import.meta.url),'utf8');
const url=current.match(/href="(https:\/\/script\.google\.com\/macros\/s\/[^\"]+\/exec)"/)?.[1];
prepareHosting({appsScriptUrl:url});
const cli=fileURLToPath(new URL('../../functions/node_modules/firebase-tools/lib/bin/firebase.js',import.meta.url));
const preview=process.argv.includes('--preview'),shim=fileURLToPath(new URL('./hosting-url-paths.cjs',import.meta.url));
const args=['--require',shim,cli,preview?'emulators:start':'emulators:exec','--project','demo-monges-public','--config','spark/firebase.json','--only','hosting'];
if(!preview)args.push('node --experimental-strip-types --test --test-concurrency=1 spark/test/hosting-pages.test.mjs');
const run=spawnSync(process.execPath,args,{cwd:root,env:{...process.env,GCLOUD_PROJECT:'demo-monges-public',DEBUG:'',NO_UPDATE_NOTIFIER:'1'},stdio:'inherit',windowsHide:true});
process.exitCode=run.status??1;

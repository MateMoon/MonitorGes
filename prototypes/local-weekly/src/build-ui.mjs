import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const prototypeRoot=fileURLToPath(new URL('../',import.meta.url));
const state=path.resolve(process.env.GES_FREE_PROTOTYPE_STATE||'');
if(!state.startsWith(path.join(prototypeRoot,'.state')+path.sep))throw new Error('Destino de compilación fuera del estado aislado');
const output=path.resolve(state,'frontend');
if(!output.startsWith(state+path.sep))throw new Error('Salida de compilación inválida');
// Vite may clean ONLY this generated frontend directory. Neither the main
// dist/ nor the private postgres/ directory is a build output.
const result=spawnSync(process.execPath,[path.join(root,'node_modules/vite/bin/vite.js'),'build','--outDir',output],{cwd:root,env:{...process.env,VITE_API_URL:'',FIGMA_PUBLIC_URL:''},windowsHide:true,stdio:'inherit'});
process.exitCode=result.status??1;

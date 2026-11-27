import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const base=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(path.join(root,'functions/package.json'));
const {build}=require('esbuild');fs.mkdirSync(path.join(base,'generated'),{recursive:true});
const excelShim=`export default {Workbook:class {properties={};worksheets=[];xlsx={load:b=>{this.properties.date1904=b.date1904;const m=b.matrix;this.worksheets=[{rowCount:m.length,columnCount:Math.max(0,...m.map(r=>r.length)),getRow:n=>({getCell:c=>({value:m[n-1]?.[c-1]??null})})}];}}}};`;
const cryptoShim=`export function createHash(){let value='';return {update:s=>{value+=s;return {digest:()=>globalThis.GES_SHA256(value)}}};}`;
const pathShim=`export default {basename:p=>p.split('/').pop(),extname:p=>{const b=p.split('/').pop();return b.includes('.')?'.'+b.split('.').pop():''}};`;
const result=await build({entryPoints:[path.join(base,'src/rules-entry.ts')],outfile:path.join(base,'generated/Rules.gs'),bundle:true,platform:'browser',format:'iife',globalName:'GESRules',target:'es2022',metafile:true,plugins:[{name:'apps-script-compatible-boundary',setup(b){
  b.onResolve({filter:/^(node:crypto|node:path|exceljs)$/},args=>({path:args.path,namespace:'portable'}));
  b.onLoad({filter:/.*/,namespace:'portable'},args=>({contents:args.path==='node:crypto'?cryptoShim:args.path==='node:path'?pathShim:excelShim,loader:'js'}));
  b.onLoad({filter:/validation-service\.ts$/},args=>{
    let text=fs.readFileSync(args.path,'utf8');if(!text.includes('await workbook.xlsx.load')||!text.includes('async function validateWorkbookInternal'))throw new Error('Cambió el validador: revisar la generación portable.');
    text=text.replace(/\basync function\b/g,'function').replace(/\bawait\s+/g,'');return {contents:text,loader:'ts',resolveDir:path.dirname(args.path)};
  });
}}]});
if(Object.keys(result.metafile.inputs).some(p=>/prisma|\/db\//.test(p)))throw new Error('El paquete Apps Script no debe incluir SQL ni Prisma');
const code=fs.readFileSync(path.join(base,'generated/Rules.gs'),'utf8');if(/require\(["']node:/.test(code))throw new Error('Dependencia Node no portable');
console.log('Reglas/validador/HTML originales empaquetados para V8 sin modificar backend ni Firebase.');

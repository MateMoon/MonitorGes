import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../../',import.meta.url)),base=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(path.join(root,'functions/package.json')),ts=require('typescript'),{build}=require('esbuild');
const baselineRef=process.argv.find(a=>a.startsWith('--baseline='))?.slice('--baseline='.length);
if(baselineRef&&!/^[a-f0-9]{7,40}$/.test(baselineRef))throw new Error('BASELINE_COMMIT_HASH_REQUIRED');
const serviceOutput=baselineRef?path.join(base,'.state/perf-baseline/Services.git.gs'):path.join(base,'generated/Services.gs');
fs.mkdirSync(path.dirname(serviceOutput),{recursive:true});
fs.mkdirSync(path.join(base,'generated'),{recursive:true});
// Apps Script APIs are synchronous. Transform only our audited application
// sources; never strip keywords from strings or third-party libraries.
function synchronous(context){const visit=node=>{
  if(ts.isFunctionDeclaration(node)&&node.name?.text==='actorIn'&&node.getSourceFile().fileName.endsWith('auth.ts'))return ts.factory.updateFunctionDeclaration(node,node.modifiers?.filter(m=>m.kind!==ts.SyntaxKind.AsyncKeyword),node.asteriskToken,node.name,node.typeParameters,node.parameters,node.type,ts.factory.createBlock([ts.factory.createExpressionStatement(ts.factory.createCallExpression(ts.factory.createPropertyAccessExpression(ts.factory.createIdentifier('GES_PLATFORM'),'assertAvailable'),undefined,[ts.factory.createIdentifier('tx')])),...node.body.statements.map(s=>ts.visitNode(s,visit))],true));
  if(ts.isFunctionDeclaration(node)&&node.name?.text==='today'&&node.getSourceFile().fileName.endsWith('clinical.ts'))return ts.factory.updateFunctionDeclaration(node,node.modifiers,node.asteriskToken,node.name,node.typeParameters,node.parameters,node.type,ts.factory.createBlock([ts.factory.createReturnStatement(ts.factory.createCallExpression(ts.factory.createPropertyAccessExpression(ts.factory.createIdentifier('GES_PLATFORM'),'today'),undefined,[]))],true));
  if(node.getSourceFile().fileName.endsWith('imports.ts')){
    if(ts.isExpressionStatement(node)&&ts.isCallExpression(node.expression)&&node.expression.expression.getText()==='evaluateRetentionPolicy')return ts.factory.updateExpressionStatement(node,ts.factory.updateCallExpression(node.expression,node.expression.expression,undefined,[node.expression.arguments[0],ts.factory.createArrayLiteralExpression([])]));
    if(ts.isForOfStatement(node)&&node.expression.getText()==='groups')return ts.factory.updateForOfStatement(node,undefined,node.initializer,ts.factory.createCallExpression(ts.factory.createPropertyAccessExpression(ts.factory.createIdentifier('GES_PLATFORM'),'importGroups'),undefined,[ts.factory.createIdentifier('ref'),node.expression]),ts.visitNode(node.statement,visit));
    if(ts.isObjectLiteralExpression(node)&&node.properties.some(p=>ts.isPropertyAssignment(p)&&p.name.getText()==='huellaArchivo'&&p.initializer.getText()==='fileHash'))return ts.factory.updateObjectLiteralExpression(node,[...node.properties.map(p=>ts.visitNode(p,visit)),ts.factory.createPropertyAssignment('formatoHuellaArchivo',ts.factory.createStringLiteral('CELDAS_CANONICAS_SPARK_V1')),ts.factory.createPropertyAssignment('estadoEjecucion',ts.factory.createStringLiteral('PENDIENTE_FINALIZACION')),ts.factory.createPropertyAssignment('gruposTotales',ts.factory.createPropertyAccessExpression(ts.factory.createIdentifier('groups'),'size'))]);
    if(ts.isObjectLiteralExpression(node)&&node.properties.some(p=>ts.isPropertyAssignment(p)&&p.name.getText()==='completada'&&p.initializer.kind===ts.SyntaxKind.TrueKeyword))return ts.factory.updateObjectLiteralExpression(node,[...node.properties.map(p=>ts.visitNode(p,visit)),ts.factory.createPropertyAssignment('estadoEjecucion',ts.factory.createStringLiteral('FINALIZADA'))]);
  }
  if(ts.isAwaitExpression(node))return ts.visitNode(node.expression,visit);
  if(ts.isModifier(node)&&node.kind===ts.SyntaxKind.AsyncKeyword)return undefined;
  if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword)return ts.factory.createCallExpression(ts.factory.createIdentifier('require'),undefined,node.arguments);
  if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.expression.getText()==='Promise'&&node.expression.name.text==='all')return ts.visitNode(node.arguments[0],visit);
  return ts.visitEachChild(node,visit,context);
};return source=>ts.visitNode(source,visit);}
const shims={
 'node:crypto':`export const randomUUID=()=>GES_PLATFORM.uuid();export const randomBytes=n=>({toString:()=>GES_PLATFORM.randomToken(n)});export function createHash(){let s='';return {update(v){s+=typeof v==='string'?v:JSON.stringify(v);return this;},digest(){return GES_PLATFORM.sha(s);}};}`,
 'node:path':`export default {basename:p=>p.split(/[\\\\/]/).pop(),extname:p=>{const b=p.split(/[\\\\/]/).pop();return b.includes('.')?'.'+b.split('.').pop():''}};`,
 'exceljs':`export default {Workbook:class {properties={};worksheets=[];xlsx={load:b=>{this.properties.date1904=b.date1904;const m=b.matrix;this.worksheets=[{name:b.sheet||'Nómina',rowCount:m.length,columnCount:Math.max(0,...m.map(r=>r.length)),getRow:n=>({getCell:c=>({value:m[n-1]?.[c-1]??null})})}];},writeBuffer:()=>({length:4,0:80,1:75,matrix:this.worksheets[0].matrix,date1904:false})};addWorksheet(){const sheet={matrix:[],addRow:r=>sheet.matrix.push(r)};this.worksheets.push(sheet);return sheet;}}};`,
 'firebase-admin/firestore':`export const FieldValue={increment:n=>({__gesIncrement:n})};export const FieldPath={documentId:()=> '__name__'};`,
 'nodemailer':`export default {createTransport(){throw new Error('SMTP_DISABLED_SPARK');}};`,
 'password-provider':`export class PasswordProviderError extends Error{};export const signInPassword=(email,password)=>GES_PLATFORM.signIn(email,password);`
};
const result=await build({entryPoints:[path.join(base,'src/entry.ts')],outfile:serviceOutput,bundle:true,platform:'browser',format:'iife',globalName:'GesServices',target:'es2019',nodePaths:[path.join(root,'functions/node_modules')],metafile:true,plugins:[{name:'portable-services',setup(b){
 b.onResolve({filter:/platform\.js$/},args=>args.importer.includes('functions')?{path:path.join(base,'src/platform.ts')}:undefined);
 b.onResolve({filter:/password-provider\.js$/},()=>({path:'password-provider',namespace:'shim'}));
 b.onResolve({filter:/^(node:crypto|node:path|exceljs|firebase-admin\/firestore|nodemailer)$/},a=>({path:a.path,namespace:'shim'}));
 b.onLoad({filter:/.*/,namespace:'shim'},a=>({contents:shims[a.path],loader:'js'}));
 b.onLoad({filter:/\.ts$/},a=>{
  if(!a.path.startsWith(path.join(root,'functions','src'))&&!a.path.startsWith(path.join(root,'backend','src'))&&!a.path.startsWith(path.join(base,'src')))return;
  let source=fs.readFileSync(a.path,'utf8');
  const relative=path.relative(root,a.path).split(path.sep).join('/');
  if(baselineRef&&['functions/src/clinical.ts','functions/src/supervision.ts','functions/src/quality.ts'].includes(relative))source=execFileSync('git',['show',baselineRef+':'+relative],{cwd:root,encoding:'utf8'});
  const transformed=ts.transpileModule(source,{fileName:a.path,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},transformers:{before:[synchronous]}}).outputText;
  return {contents:transformed,loader:'js',resolveDir:path.dirname(a.path)};
 });
}}]});
if(Object.keys(result.metafile.inputs).some(p=>/prisma|firebase-functions|fastify/.test(p)))throw new Error('Dependencia de servidor no portable');
const bundled=fs.readFileSync(serviceOutput,'utf8');
fs.writeFileSync(serviceOutput,`var GesServices;\nfunction gesLoad_(){if(GesServices)return;\nvar process={env:{AUTO_EMAIL_ENABLED:PropertiesService.getScriptProperties().getProperty('GES_AUTOMATION_ENABLED')||'false',AUTO_EMAIL_TIME:'08:00'}};\nvar Buffer={from:x=>x};\n${bundled.replace('var GesServices =','GesServices =')}\n}\n`);
if(baselineRef){console.log('Baseline aislada preparada desde Git '+baselineRef+'; runtime actual sin cambios.');process.exit(0);}
for(const f of ['Firestore.gs','Auth.gs','Runtime.gs','Automation.gs'])fs.copyFileSync(path.join(base,'src',f),path.join(base,'generated',f));
fs.copyFileSync(path.join(base,'appsscript.json'),path.join(base,'generated/appsscript.json'));
fs.copyFileSync(path.join(base,'.claspignore'),path.join(base,'generated/.claspignore'));
for(const file of ['firestore.rules','firestore.indexes.json'])fs.copyFileSync(path.join(root,file),path.join(base,'generated',file));
console.log('Servicios Firebase originales adaptados a Apps Script; sin modificar Functions/PostgreSQL.');

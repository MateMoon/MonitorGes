import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export function prepareHosting({appsScriptUrl,targetDirectory=fileURLToPath(new URL('../generated/hosting/',import.meta.url)),assetDirectory=fileURLToPath(new URL('../generated/split/hosting/app/',import.meta.url))}={}){
  if(!appsScriptUrl)throw new Error('Indica la URL /exec existente de Apps Script. Preparar Hosting no publica la aplicación.');
  const url=new URL(appsScriptUrl);
  if(url.origin!=='https://script.google.com'||!/^\/macros\/s\/[A-Za-z0-9_-]{30,200}\/exec$/.test(url.pathname)||/ID_DEL_|SCRIPT_ID|CONFIGURAR/.test(url.pathname)||url.search||url.hash||url.username||url.password)throw new Error('Se requiere una URL HTTPS real de despliegue Apps Script, sin parámetros, marcadores ni tokens.');
  const escape=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
  const source=fileURLToPath(new URL('../hosting/',import.meta.url));
  const writes=[['index.html',fs.readFileSync(path.join(source,'index.template.html'),'utf8').replace('{{APPS_SCRIPT_URL}}',escape(url.href))],['privacidad.html',fs.readFileSync(path.join(source,'privacidad.html'),'utf8')],['public/styles.css',fs.readFileSync(path.join(source,'styles.css'),'utf8')],['404.html',fs.readFileSync(path.join(source,'404.html'),'utf8')]];
  // Keep every existing hashed asset: a Hosting release replaces the file set,
  // while the numbered Apps Script version still references those exact URLs.
  // Never rebuild the React client or upload any Apps Script code here.
  let assets=0;
  if(!fs.existsSync(assetDirectory))throw new Error('Faltan los recursos de la versión separada. Recupera los artefactos publicados antes de preparar Hosting; no sustituyas sus hashes.');
  function collect(folder,relative=''){
    for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
      if(entry.name.startsWith('.'))continue;
      const name=path.join(relative,entry.name),from=path.join(folder,entry.name);
      if(entry.isSymbolicLink())throw new Error('No se publican enlaces simbólicos.');
      if(entry.isDirectory()){collect(from,name);continue;}
      if(!entry.isFile()||!(/\.(?:js|css|woff2?|svg|png|ico|webp)$/.test(name)||name==='robots.txt'))throw new Error('Archivo inesperado en los recursos públicos.');
      const to=path.join(targetDirectory,'app',name),bytes=fs.readFileSync(from);
      if(fs.existsSync(to)&&!fs.readFileSync(to).equals(bytes))throw new Error('Un recurso existente cambió sin cambiar su nombre; se detuvo la preparación.');
      writes.push([path.join('app',name),bytes]);assets++;
    }
  }
  collect(assetDirectory);
  if(!assets)throw new Error('No hay recursos de la aplicación para conservar.');
  const indexFile=path.join(assetDirectory,'../../Index.html');
  if(fs.existsSync(indexFile)){
    const index=fs.readFileSync(indexFile,'utf8');
    for(const match of index.matchAll(/(?:src|href)="https:\/\/monges-4fb7c\.web\.app\/app\/([^"?#]+)"/g))if(!writes.some(([name])=>name.split(path.sep).join('/')==='app/'+match[1])&&!fs.existsSync(path.join(targetDirectory,'app',match[1])))throw new Error('Falta un recurso referenciado por Index.html de Apps Script.');
  }
  for(const [name,content]of writes){const destination=path.join(targetDirectory,name);fs.mkdirSync(path.dirname(destination),{recursive:true});fs.writeFileSync(destination,content);}
  return {prepared:true,pages:['/','/privacidad'],assetsCopied:assets,targetDirectory,publicationPerformed:false};
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const result=prepareHosting({appsScriptUrl:process.argv[2]});console.log(JSON.stringify(result));
}

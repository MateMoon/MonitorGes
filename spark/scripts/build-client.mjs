import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url)),base=fileURLToPath(new URL('../',import.meta.url));
const {build}=await import(new URL('../../node_modules/vite/dist/node/index.js',import.meta.url));
if(process.argv.includes('--split')){
  const candidate=process.argv.find(a=>a.startsWith('--asset-origin='))?.slice('--asset-origin='.length)||'https://monges-4fb7c.web.app';
  const origin=new URL(candidate);if(origin.origin!==candidate||!(candidate==='https://monges-4fb7c.web.app'||origin.protocol==='http:'&&['127.0.0.1','localhost'].includes(origin.hostname)))throw Error('UNAPPROVED_ASSET_ORIGIN');
  const output=path.join(base,'generated/split/hosting/app');
  await build({root,mode:'production',base:candidate+'/app/',define:{'import.meta.env.VITE_RUNTIME':JSON.stringify('apps-script'),'import.meta.env.VITE_API_URL':JSON.stringify('')},build:{outDir:output,emptyOutDir:true,manifest:true,sourcemap:false,assetsInlineLimit:4096,rollupOptions:{output:{inlineDynamicImports:false}}}});
  let html=fs.readFileSync(path.join(output,'index.html'),'utf8').replace('<head>','<head><base target="_top">');
  fs.writeFileSync(path.join(base,'generated/split/Index.html'),html);
  fs.unlinkSync(path.join(output,'index.html'));
  console.log('Artefacto separado preparado; requiere publicar assets antes de cambiar Index.html. No se publicó.');
  process.exit(0);
}
await build({root,mode:'production',base:'./',define:{'import.meta.env.VITE_RUNTIME':JSON.stringify('apps-script'),'import.meta.env.VITE_API_URL':JSON.stringify('')},build:{outDir:path.join(base,'generated/client'),emptyOutDir:true,rollupOptions:{output:{inlineDynamicImports:true}},assetsInlineLimit:Infinity}});
const output=path.join(base,'generated/client');let html=fs.readFileSync(path.join(output,'index.html'),'utf8');
html=html.replace(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g,(_m,src)=>'<script type="module">'+fs.readFileSync(path.join(output,src),'utf8').replace(/<\/script/gi,'<\\/script')+'</script>');
html=html.replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,(_m,src)=>'<style>'+fs.readFileSync(path.join(output,src),'utf8').replace(/<\/style/gi,'<\\/style')+'</style>');
html=html.replace('<head>','<head><base target="_top">');
if(/(?:src|href)="\.\/assets\//.test(html))throw new Error('Recurso no integrado en HTML Service');
fs.writeFileSync(path.join(base,'generated/Index.html'),html);
console.log('React original preparado en Index.html para HTML Service.');

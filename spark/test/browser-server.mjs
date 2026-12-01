import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runtime} from './harness.mjs';
export async function startServer(options={}){
  const r=runtime(undefined,options);r.context.GES_PLATFORM.importGroupLimit=1;let origin,dropped=false;const imports=[];
  const bridge=`<script>(()=>{function runner(ok,bad){return {withSuccessHandler:fn=>runner(fn,bad),withFailureHandler:fn=>runner(ok,fn),gesRequest:json=>fetch('/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:json}).then(x=>x.json()).then(ok).catch(bad)}}window.google={script:{run:runner(()=>{},()=>{})}}})();</script>`;
  const split=process.env.SPARK_SPLIT_TEST==='1';
  const html=fs.readFileSync(options.clientRoot?path.join(options.clientRoot,'Index.html'):new URL(split?'../generated/split/Index.html':'../generated/Index.html',import.meta.url),'utf8').replace('<head>','<head>'+bridge);
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html.replaceAll('https://monges-4fb7c.web.app',origin));return;}
    if(split&&req.method==='GET'&&req.url?.startsWith('/app/assets/')){
      const root=options.clientRoot?path.join(options.clientRoot,'hosting/app/assets/') : fileURLToPath(new URL('../generated/split/hosting/app/assets/',import.meta.url)),file=path.resolve(root,req.url.slice('/app/assets/'.length));
      if(!file.startsWith(root)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
      res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file,'utf8').replaceAll('https://monges-4fb7c.web.app',origin));return;
    }
    if(req.method!=='POST'||req.url!=='/rpc'||req.headers.origin!==origin){res.writeHead(403);res.end();return;}
    try{let body='';for await(const c of req){body+=c;if(body.length>2500000)throw new Error();}const input=JSON.parse(body),result=r.request(input);
      if(input.path==='/api/importaciones'&&input.method==='POST'){imports.push({requestId:input.requestId,status:result.status});if(result.status===202&&!dropped){dropped=true;res.destroy();return;}}
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));}catch{res.writeHead(400);res.end();}
  });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
  return {server,origin,imports};
}

import fs from 'node:fs';
import http from 'node:http';
import {runtime} from './harness.mjs';
export async function startServer(){
  const r=runtime();let origin;
  const bridge=`<script>(()=>{function runner(ok,bad){return {withSuccessHandler:fn=>runner(fn,bad),withFailureHandler:fn=>runner(ok,fn),gesRequest:json=>fetch('/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:json}).then(x=>x.json()).then(ok).catch(bad)}}window.google={script:{run:runner(()=>{},()=>{})}}})();</script>`;
  const html=fs.readFileSync(new URL('../generated/Index.html',import.meta.url),'utf8').replace('<head>','<head>'+bridge);
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;}
    if(req.method!=='POST'||req.url!=='/rpc'||req.headers.origin!==origin){res.writeHead(403);res.end();return;}
    try{let body='';for await(const c of req){body+=c;if(body.length>2500000)throw new Error();}res.setHeader('Content-Type','application/json');res.end(JSON.stringify(r.request(JSON.parse(body))));}catch{res.writeHead(400);res.end();}
  });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
  return {server,origin};
}

import http from 'node:http';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {harness} from './harness.mjs';
const page=fileURLToPath(new URL('../web/index.html',import.meta.url));
const excel=fileURLToPath(new URL('../../../backend/node_modules/exceljs/dist/exceljs.min.js',import.meta.url));
export async function startServer(){
  const runtime=harness();let origin;
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync(page));return;}
    if(req.method==='GET'&&req.url==='/exceljs.min.js'){res.setHeader('Content-Type','application/javascript');res.end(fs.readFileSync(excel));return;}
    if(req.method!=='POST'||req.url!=='/api'){res.writeHead(404);res.end();return;}
    if(req.headers.origin!==origin){res.writeHead(403);res.end();return;}
    try{
      let body='';for await(const c of req){body+=c;if(body.length>650000)throw new Error('LIMIT');}
      const result=runtime.call(JSON.parse(body));res.writeHead(result.ok?200:result.error.status,{'Content-Type':'application/json'});res.end(JSON.stringify(result));
    }catch{res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:false,error:{code:'INVALID_REQUEST'}}));}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;
  return {server,origin};
}

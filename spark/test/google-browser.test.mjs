import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {googleBrowser} from '../scripts/google-browser.mjs';
test('Chrome selecciona el contexto del iframe, adjunta archivo y oculta la sesión del resultado RPC',async()=>{
 const frame=http.createServer((_req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<div id="root">Iframe ficticio<input type="file"></div><script>sessionStorage.setItem('ges.spark.session','sesion-solo-ficticia');function runner(ok){return {withSuccessHandler:fn=>runner(fn),withFailureHandler:()=>runner(ok),gesRequest:()=>ok({status:200,body:{data:{fake:true}},session:'no-exponer'})}}window.google={script:{run:runner(()=>{})}};</script>`);});
 await new Promise(r=>frame.listen(0,'127.0.0.1',r));const parent=http.createServer((_req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<iframe src="http://localhost:${frame.address().port}" width="900" height="600"></iframe>`);});await new Promise(r=>parent.listen(0,'127.0.0.1',r));let page;
 const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'ges-frame-fixture-')),'solo-ficticio.txt');fs.writeFileSync(file,'Solo ficticio');
 try{page=await googleBrowser();await page.navigate(`http://127.0.0.1:${parent.address().port}`);await page.find(15000,true);assert.equal(await page.evaluate('document.querySelector("#root").textContent'),'Iframe ficticio');await page.setFile(file);assert.equal(await page.evaluate('document.querySelector("input").files.length'),1);const response=await page.rpc({method:'GET',path:'/api/garantias'});assert.equal(response.status,200);assert.equal(response.body.data.fake,true);assert.equal('session'in response,false);}finally{if(page)await page.close();await new Promise(r=>parent.close(r));await new Promise(r=>frame.close(r));}
});

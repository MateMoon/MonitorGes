import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {prepareHosting} from '../scripts/prepare-hosting.mjs';
import {browser} from '../../functions/test/browser-helper.ts';

if(process.env.GCLOUD_PROJECT!=='demo-monges-public')throw Error('Solo se admite el proyecto demo de Hosting.');
const origin='http://127.0.0.1:5095';
const target=fileURLToPath(new URL('../generated/hosting/',import.meta.url));
const html=fs.readFileSync(path.join(target,'index.html'),'utf8');
const appUrl=html.match(/href="(https:\/\/script\.google\.com\/macros\/s\/[^\"]+\/exec)"/)?.[1];
assert.ok(appUrl,'Se conserva el enlace publicado de Apps Script.');
const get=url=>fetch(origin+url,{redirect:'manual'});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

test('portada pública devuelve 200 y mantiene el acceso existente a Apps Script',async()=>{
 const r=await get('/'),text=await r.text();assert.equal(r.status,200);assert.equal(r.headers.get('location'),null);assert.match(text,/Abrir Monitor GES/);assert.ok(text.includes(appUrl));assert.match(text,/href="\/privacidad"/);assert.doesNotMatch(text,/Funciones de MonGES|Antes de utilizar información personal|<(?:script|iframe|form)\b|http-equiv="refresh"/i);assert.match(r.headers.get('cache-control'),/no-cache/);
});
test('privacidad, barra final y archivo directo sirven el borrador sin login, SDK ni redirección',async()=>{
 for(const url of ['/privacidad','/privacidad/','/privacidad.html']){
  const r=await get(url),text=await r.text();assert.equal(r.status,200,url);assert.equal(r.headers.get('location'),null);assert.match(r.headers.get('content-type'),/text\/html/);assert.match(r.headers.get('cache-control'),/no-cache/);assert.match(text,/Propuesta de política de privacidad/);assert.match(text,/Por confirmar/);assert.match(text,/No es el texto definitivo/);assert.doesNotMatch(text,/<(?:script|iframe|form)\b|type="password"|Page Not Found|http-equiv="refresh"/i);assert.ok(!text.includes(appUrl));
 }
});
test('rutas desconocidas siguen siendo 404 y no cargan otra aplicación',async()=>{
 for(const url of ['/no-existe','/privacidad/no-existe','/api/auth/login','/spark/.state/FirstAdmin.fictitious.json']){
  const r=await get(url);assert.equal(r.status,404,url);assert.doesNotMatch(await r.text(),/type="password"|gesRequest|withSuccessHandler/);
 }
});
test('recursos publicados de React conservan bytes, CORS y caché inmutable',async()=>{
 const assets=fs.readdirSync(path.join(target,'app/assets'));assert.ok(assets.length>0);
 for(const name of assets){const r=await get('/app/assets/'+name);assert.equal(r.status,200,name);assert.equal(r.headers.get('access-control-allow-origin'),'*');assert.match(r.headers.get('cache-control'),/immutable/);assert.equal(hash(Buffer.from(await r.arrayBuffer())),hash(fs.readFileSync(path.join(target,'app/assets',name))),name);}
 const css=await get('/public/styles.css');assert.equal(css.status,200);assert.match(css.headers.get('content-type'),/text\/css/);assert.match(css.headers.get('cache-control'),/no-cache/);
});
test('preparar páginas de nuevo conserva los recursos existentes y el destino de acceso',()=>{
 const assets=path.join(target,'app/assets'),before=new Map(fs.readdirSync(assets).map(name=>[name,hash(fs.readFileSync(path.join(assets,name)))]));
 const result=prepareHosting({appsScriptUrl:appUrl});assert.equal(result.publicationPerformed,false);for(const [name,digest]of before)assert.equal(hash(fs.readFileSync(path.join(assets,name))),digest);assert.ok(fs.readFileSync(path.join(target,'index.html'),'utf8').includes(appUrl));
});
test('preparador rechaza enlaces /dev, parámetros, credenciales y destinos ajenos',()=>{
 for(const value of [appUrl.replace('/exec','/dev'),appUrl+'?token=NO_USAR',appUrl.replace('https://','https://usuario:clave@'),'https://example.invalid/exec'])assert.throws(()=>prepareHosting({appsScriptUrl:value}));
});
test('Chrome abre portada y privacidad sin sesión, solicitudes API ni SDK; enlaces funcionan',async()=>{
 const page=await browser();try{
  await page.call('Emulation.setDeviceMetricsOverride',{width:1280,height:960,deviceScaleFactor:1,mobile:false});await page.call('Page.navigate',{url:origin});await page.until('!!document.querySelector("h1")');
  assert.equal(await page.evaluate('document.querySelector("nav a").href'),appUrl);
  const home=await page.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(new URL('../.state/public-pages-home.png',import.meta.url),Buffer.from(home.data,'base64'));
  await page.evaluate(`document.querySelector('a[href="/privacidad"]').click()`);await page.until('document.querySelector("h1")?.textContent.includes("Propuesta de política")');
  assert.equal(await page.evaluate('location.pathname'),'/privacidad');assert.equal(await page.evaluate('document.querySelectorAll("input, form, iframe, script").length'),0);assert.equal(await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
  const resources=await page.evaluate('performance.getEntriesByType("resource").map(r=>r.name)');assert.ok(resources.every(url=>url.startsWith(origin+'/')));assert.ok(resources.every(url=>!url.includes('/api/')&&!url.includes('firebasejs')));
  assert.equal(await page.evaluate('document.styleSheets[0].cssRules.length>0'),true);
  const privacy=await page.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(new URL('../.state/public-pages-privacy.png',import.meta.url),Buffer.from(privacy.data,'base64'));
  await page.call('Page.reload');await page.until('document.querySelector("h1")?.textContent.includes("Propuesta de política")');assert.equal(await page.evaluate('location.pathname'),'/privacidad');
  await page.evaluate('document.querySelector(".back-link a").click()');await page.until('document.querySelector("h1")?.textContent==="MonGES"');
 }finally{await page.close();}
});
test('Chrome móvil muestra ambas páginas sin desbordamiento y conserva navegación',async()=>{
 const page=await browser();try{
  await page.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  for(const url of ['/','/privacidad']){await page.call('Page.navigate',{url:origin+url});await page.until('!!document.querySelector("h1")');assert.equal(await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),true,url);assert.equal(await page.evaluate('getComputedStyle(document.querySelector("nav")).display'), 'flex');if(url==='/'){const home=await page.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(new URL('../.state/public-entry-mobile.png',import.meta.url),Buffer.from(home.data,'base64'));}}
  const shot=await page.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(new URL('../.state/public-pages-mobile.png',import.meta.url),Buffer.from(shot.data,'base64'));
 }finally{await page.close();}
});

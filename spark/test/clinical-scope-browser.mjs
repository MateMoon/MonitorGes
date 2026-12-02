import assert from 'node:assert/strict';import {startServer} from './browser-server.mjs';import {googleBrowser} from '../scripts/google-browser.mjs';
process.env.SPARK_SPLIT_TEST='1';const {server,origin}=await startServer(),p=await googleBrowser();
try{
 await p.navigate(origin);await p.find(30000,true);await p.until('!!document.querySelector("input[type=password]")');
 await p.evaluate(`(()=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [sel,value]of [['input[autocomplete=username]','coorda@example.invalid'],['input[type=password]','Ficticio-Alcance!2026']]){const e=document.querySelector(sel);setter.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('button[type=submit]').click();})()`);
 await p.until('!!document.querySelector("main")&&!document.querySelector("input[type=password]")',60000);
 await p.until(`!document.querySelector('[data-screen=dashboard] .animate-pulse,[data-screen=dashboard] .animate-spin')`,60000);
 await p.evaluate(`Array.from(document.querySelectorAll('aside button')).find(b=>b.title==='Garant\u00edas').click()`);
 await p.until(`!!document.querySelector('[data-screen=garantias] tbody button')&&!document.querySelector('[data-screen=garantias] .animate-spin')`,60000);
 assert.equal(await p.evaluate(`Array.from(document.querySelectorAll('[data-screen=garantias] tbody tr')).every(tr=>tr.textContent.includes('Problema B ficticio'))`),true);
 await p.evaluate(`Array.from(document.querySelectorAll('aside button')).find(b=>b.title==='Dashboard').click()`);
 await p.evaluate(`Array.from(document.querySelectorAll('aside button')).find(b=>b.title==='Garant\u00edas').click()`);
 assert.equal(await p.evaluate(`!!document.querySelector('[data-screen=garantias] tbody button')&&!document.querySelector('[data-screen=garantias] .animate-spin')`),true);
 await p.evaluate(`Array.from(document.querySelectorAll('aside button')).find(b=>b.title==='Supervisi\u00f3n SOME').click()`);
 await p.until(`!!document.querySelector('[data-screen=supervision] [role=tab]')`,60000);
 await p.evaluate(`Array.from(document.querySelectorAll('[data-screen=supervision] [role=tab]')).find(b=>b.textContent==='Responsabilidades').click()`);
 await p.until(`!!document.querySelector('[data-screen=supervision] ul[aria-label="Funcionarios autorizados"]')`,60000);
 assert.equal(await p.evaluate(`Array.from(document.querySelectorAll('[data-screen=supervision] button')).some(b=>b.getAttribute('aria-label')?.startsWith('Editar reglas'))`),false);
 await p.evaluate(`Array.from(document.querySelectorAll('[data-screen=supervision] [role=tab]')).find(b=>b.textContent==='Gestiones y cambios').click()`);
 await p.until(`!!document.querySelector('[data-screen=supervision] [role=tabpanel]:not([hidden]) ol')`,60000);
 assert.equal(await p.evaluate(`Array.from(document.querySelectorAll('[data-screen=supervision] [role=tabpanel]:not([hidden]) ol>li')).every(e=>e.textContent.includes('Problema B ficticio'))`),true);
 console.log('PASS Chrome: coordinator scoped listing, warm navigation, SOME read-only responsibilities and scoped activity');
}finally{await p.close();await new Promise(resolve=>server.close(resolve));}

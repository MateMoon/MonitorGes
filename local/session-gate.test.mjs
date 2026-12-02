import test from 'node:test';import assert from 'node:assert/strict';import {JSDOM} from 'jsdom';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import path from 'node:path';
const require=createRequire(new URL('../functions/package.json',import.meta.url));
await require('esbuild').build({entryPoints:['src/services/use-session-gate.ts'],outfile:'local/.state/gate-unit.mjs',bundle:true,format:'esm',platform:'node',external:['react'],define:{'import.meta.env.VITE_RUNTIME':'"unit"','import.meta.env.VITE_API_URL':'""'}});
const dom=new JSDOM('<html><body></body></html>',{pretendToBeVisual:true});Object.assign(globalThis,{window:dom.window,document:dom.window.document,Event:dom.window.Event,IS_REACT_ACT_ENVIRONMENT:true});
const React=await import('react'),{render,act,cleanup}=await import('@testing-library/react'),{default:useGate}=await import(pathToFileURL(path.resolve('local/.state/gate-unit.mjs')));
test('focus revalidation keeps authorized content; 401 removes it; real expiry blocks',async()=>{
 let complete;globalThis.fetch=()=>new Promise(r=>{complete=r});
 const actor={id:'ficticio',rol:'LECTOR',expiresAt:new Date(Date.now()+60000).toISOString()};
 function Probe({initial}){const [user,setUser]=React.useState(initial);const gate=useGate(user,setUser);return React.createElement('div',{'data-blocked':String(gate.blocked),'data-user':user?.id||''},user?'authorized':'public');}
 const ui=render(React.createElement(Probe,{initial:actor}));
 await act(async()=>window.dispatchEvent(new Event('focus')));assert.equal(ui.container.firstChild.dataset.blocked,'false');
 await act(async()=>complete(new Response(JSON.stringify({data:{user:actor,expiresAt:actor.expiresAt}}),{status:200})));assert.equal(ui.container.firstChild.dataset.user,'ficticio');
 await act(async()=>window.dispatchEvent(new Event('ges:session-recheck')));assert.equal(ui.container.firstChild.dataset.blocked,'true');
 await act(async()=>complete(new Response(JSON.stringify({error:{code:'UNAUTHENTICATED'}}),{status:401})));assert.equal(ui.container.firstChild.dataset.user,'');cleanup();
 const expired=render(React.createElement(Probe,{initial:{...actor,expiresAt:new Date(Date.now()-1000).toISOString()}}));await act(async()=>new Promise(r=>setTimeout(r,1100)));assert.equal(expired.container.firstChild.dataset.blocked,'true');cleanup();
});

test('authorization cache cannot remain visible after TTL when revalidation fails',async()=>{
 const realNow=Date.now,initial=realNow();
 globalThis.fetch=async()=>{throw Error('Sin conexion');};
 const actor={id:'coordinador-ficticio',rol:'COORDINADOR_SOME',expiresAt:new Date(initial+8*3600000).toISOString()};
 function Probe(){const [user,setUser]=React.useState(actor);const gate=useGate(user,setUser);return React.createElement('div',{'data-blocked':String(gate.blocked)},gate.blocked?'blocked':'authorized');}
 const ui=render(React.createElement(Probe));
 try{Date.now=()=>initial+2*60000+1;await act(async()=>new Promise(r=>setTimeout(r,1100)));assert.equal(ui.container.firstChild.dataset.blocked,'true');}
 finally{Date.now=realNow;cleanup();}
});
test.after(()=>dom.window.close());

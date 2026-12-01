// Dedicated, temporary Chrome profile. Handles the real HTML Service iframe,
// without opening or reading the owner's Google profile/cookies.
import {spawn} from 'node:child_process';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
export async function googleBrowser({countPosts=false}={}){
 const listener=createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));
 const profile=await mkdtemp(join(tmpdir(),'ges-google-trial-')),child=spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--disable-extensions','--disable-background-networking',`--remote-debugging-port=${port}`,`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
 let endpoint;for(let i=0;i<40;i++){try{endpoint=(await(await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl;if(endpoint)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 if(!endpoint){child.kill();throw new Error('TRIAL_CHROME_NOT_STARTED');}
 const socket=new WebSocket(endpoint);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
 let posts=0;let sequence=0;const pending=new Map(),contexts=new Map(),sessions=new Set(),errors=[];
 const call=(method,params={},sessionId,timeout=15000)=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP_TIMEOUT_'+method.replaceAll('.','_')));},timeout);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
 const enable=async sessionId=>{if(sessions.has(sessionId))return;sessions.add(sessionId);await call('Runtime.enable',{},sessionId);await call('Page.enable',{},sessionId);if(countPosts)await call('Network.enable',{},sessionId);await call('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:false,flatten:true},sessionId);};
 socket.onmessage=event=>{
  const message=JSON.parse(String(event.data));if(message.id){const request=pending.get(message.id);if(!request)return;pending.delete(message.id);clearTimeout(request.timer);message.error?request.reject(new Error('CDP_'+message.error.code)):request.resolve(message.result);return;}
  if(message.method==='Network.requestWillBeSent'&&message.params.request.method==='POST')posts++;
  const sid=message.sessionId;
  if(message.method==='Target.attachedToTarget')void enable(message.params.sessionId).catch(()=>errors.push('CHILD_ATTACH_FAILED'));
  if(message.method==='Runtime.executionContextCreated'){const context=message.params.context;if(context.auxData?.isDefault)contexts.set(sid+':'+context.id,{sessionId:sid,id:context.id,origin:context.origin,frameId:context.auxData.frameId});}
  if(message.method==='Runtime.executionContextDestroyed')contexts.delete(sid+':'+message.params.executionContextId);
  if(message.method==='Runtime.executionContextsCleared')for(const [key,context]of contexts)if(context.sessionId===sid)contexts.delete(key);
  if(message.method==='Target.detachedFromTarget'){sessions.delete(message.params.sessionId);for(const [key,context]of contexts)if(context.sessionId===message.params.sessionId)contexts.delete(key);}
 };
 const targets=await call('Target.getTargets'),target=targets.targetInfos.find(t=>t.type==='page'),root=(await call('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;await enable(root);
 let selected;
 const evaluate=async(expression,context=selected,timeout=15000)=>{if(!context)throw new Error('APP_CONTEXT_NOT_SELECTED');const result=await call('Runtime.evaluate',{expression,contextId:context.id,returnByValue:true,awaitPromise:true},context.sessionId,timeout);if(result.exceptionDetails)throw new Error('APP_BROWSER_EVALUATION_FAILED');return result.result.value;};
 const until=async(expression,timeout=60000)=>{const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await new Promise(r=>setTimeout(r,250));}throw new Error('APP_EXPECTED_STATE_NOT_REACHED');};
 const find=async(timeout=60000,allowLocal=false,selector="#root")=>{const start=Date.now();while(Date.now()-start<timeout){for(const context of contexts.values()){let url;try{url=new URL(context.origin);}catch{continue;}const allowed=url.protocol==='https:'&&(url.hostname==='script.google.com'||url.hostname.endsWith('.googleusercontent.com'))||allowLocal&&url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname);if(!allowed)continue;try{if(await evaluate('!!document.querySelector('+JSON.stringify(selector)+')',context)){selected=context;return;}}catch{}}await new Promise(r=>setTimeout(r,250));}throw new Error('HTML_SERVICE_REACT_CONTEXT_NOT_FOUND');};
 const navigate=async url=>{selected=undefined;await call('Page.navigate',{url},root);};
 const setFile=async file=>{const result=await call('Runtime.evaluate',{expression:'document.querySelector("input[type=file]")',contextId:selected.id},selected.sessionId);if(!result.result.objectId)throw new Error('FILE_INPUT_NOT_FOUND');await call('DOM.setFileInputFiles',{objectId:result.result.objectId,files:[file]},selected.sessionId);};
 const rpc=async request=>evaluate(`new Promise((resolve,reject)=>{let session;try{session=sessionStorage.getItem('ges.spark.session');}catch{}if(!session){resolve({status:401,body:{error:{code:'TRIAL_SESSION_STORAGE_UNAVAILABLE'}}});return;}google.script.run.withSuccessHandler(result=>{const {session:omitted,...safe}=result;resolve(safe);}).withFailureHandler(()=>reject(new Error('TRIAL_RPC_FAILED'))).gesRequest(JSON.stringify({...${JSON.stringify(request)},session}));})`,selected,180000);
 return {networkPosts:()=>posts,navigate,find,evaluate,until,setFile,rpc,call,root,errors,screenshot:async()=>call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},root),close:async()=>{await call('Browser.close',{},undefined,3000).catch(()=>{});socket.close();child.kill();for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('TRIAL_BROWSER_CLOSED'));}pending.clear();}};
}

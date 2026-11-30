// Logical, encrypted backup. No managed export, storage bucket or billing API.
import {createCipheriv,createDecipheriv,createHash,randomBytes,scryptSync} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
export const technicalCollections=['sesiones','limitesSolicitud','limitesAcceso','cursores','controlesRuntime'];
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const contentHash=documents=>createHash('sha256').update(JSON.stringify(canonical([...documents].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)))).digest('hex');
const validProject=p=>typeof p==='string'&&/^[a-z][a-z0-9-]{4,62}$/.test(p);
const validPath=p=>typeof p==='string'&&p.length<6000&&p.split('/').length%2===0&&p.split('/').every(s=>s&&s!=='.'&&s!=='..');
function encodePath(path){return path.split('/').map(encodeURIComponent).join('/');}
function endpoint(project,origin){
 if(!validProject(project))throw new Error('INVALID_PROJECT');
 if(origin!=='https://firestore.googleapis.com'&&(!project.startsWith('demo-')||origin!=='http://127.0.0.1:8180'))throw new Error('INVALID_BACKUP_ENDPOINT');
 return `${origin}/v1/projects/${project}/databases/(default)/documents`;
}
async function request(url,method,body,token){
 const r=await fetch(url,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
 if(!r.ok){const detail=url.startsWith('http://127.0.0.1:8180/')?(await r.json()).error?.message:'';throw new Error('FIRESTORE_BACKUP_HTTP_'+r.status+(detail?' '+detail+' [readTime='+new URL(url).searchParams.get('readTime')+']':''));}
 return r.json();
}
export async function collectSnapshot({projectId,origin='https://firestore.googleapis.com',accessToken,authorizeReal=false,includeTechnical=false}){
 if(!projectId.startsWith('demo-')&&(!authorizeReal||projectId!=='monges-4fb7c'))throw new Error('REAL_BACKUP_AUTHORIZATION_REQUIRED');
 const base=endpoint(projectId,origin),parent=`projects/${projectId}/databases/(default)/documents`,started=Date.now();
 const anchor=await request(base+':batchGet','POST',{documents:[parent+'/controles/catalogo']},accessToken);let readTime=anchor[0]?.readTime;
 // The emulator returns epoch for missing documents. This local-only clock
 // fallback is never permitted against Google; real exports fail closed.
 if(origin==='http://127.0.0.1:8180'&&projectId.startsWith('demo-')&&Date.parse(readTime||'')===0)readTime=new Date().toISOString();
 if(!readTime||!Number.isFinite(Date.parse(readTime))||Date.parse(readTime)<=0)throw new Error('SNAPSHOT_TIME_UNAVAILABLE');
 const documents=[],visited=new Set();
 const budget=()=>{if(Date.now()-started>55*60000||documents.length>100000)throw new Error('BACKUP_BUDGET_EXCEEDED');};
 async function collections(path){
  let pageToken;
  do{budget();const data=await request(base+(path?'/'+encodePath(path):'')+':listCollectionIds','POST',{pageSize:100,readTime,...(pageToken?{pageToken}:{})},accessToken);
   for(const name of data.collectionIds||[]){if(!path&&!includeTechnical&&technicalCollections.includes(name))continue;await collection(path?path+'/'+name:name);}
   pageToken=data.nextPageToken;
  }while(pageToken);
 }
 async function collection(path){
  if(visited.has(path))throw new Error('DUPLICATE_COLLECTION');visited.add(path);
  let pageToken;
  // The emulator's GET transcoder does not support readTime correctly. This
  // exception is restricted to demo loopback, never used for a real backup.
  do{budget();const query=new URLSearchParams({pageSize:'100',showMissing:'true',...(origin==='https://firestore.googleapis.com'?{readTime}:{}),...(pageToken?{pageToken}:{})});
   const data=await request(base+'/'+encodePath(path)+'?'+query,'GET',undefined,accessToken);
   for(const doc of data.documents||[]){
    if(!doc.name?.startsWith(parent+'/'))throw new Error('FOREIGN_DOCUMENT');const relative=doc.name.slice(parent.length+1);if(!validPath(relative))throw new Error('INVALID_DOCUMENT_PATH');
    // showMissing includes ancestors with subcollections but no document.
    if(doc.createTime||doc.updateTime||doc.fields)documents.push({path:relative,fields:doc.fields||{}});
    await collections(relative);
   }pageToken=data.nextPageToken;
  }while(pageToken);
 }
 await collections('');
 return {version:1,projectId,database:'(default)',readTime,verificationEnvironment:origin==='https://firestore.googleapis.com'?'SERVER_SNAPSHOT':'EMULATOR_GET_READTIME_UNSUPPORTED',createdAt:new Date().toISOString(),excludedCollections:includeTechnical?[]:technicalCollections,documents,sha256:contentHash(documents)};
}
function validateSnapshot(snapshot){
 if(snapshot?.version!==1||!validProject(snapshot.projectId)||snapshot.database!=='(default)'||!Array.isArray(snapshot.documents)||snapshot.documents.length>100000||contentHash(snapshot.documents)!==snapshot.sha256)throw new Error('INVALID_BACKUP');
 const paths=new Set();for(const doc of snapshot.documents){if(!validPath(doc.path)||paths.has(doc.path)||!doc.fields||typeof doc.fields!=='object'||Array.isArray(doc.fields))throw new Error('INVALID_BACKUP_DOCUMENT');paths.add(doc.path);}
 return snapshot;
}
export function encryptSnapshot(snapshot,passphrase){
 validateSnapshot(snapshot);if(typeof passphrase!=='string'||passphrase.length<16||passphrase.length>1024)throw new Error('BACKUP_PASSPHRASE_MIN_16');
 const salt=randomBytes(16),iv=randomBytes(12),key=scryptSync(passphrase,salt,32,{N:32768,r:8,p:1,maxmem:128*1024*1024});
 try{const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from('MONITOR_GES_BACKUP_V1'));
  const compressed=gzipSync(Buffer.from(JSON.stringify(snapshot))),data=Buffer.concat([cipher.update(compressed),cipher.final()]);
  return Buffer.from(JSON.stringify({version:1,cipher:'AES-256-GCM',kdf:'SCRYPT-32768-8-1',salt:salt.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')}));
 }finally{key.fill(0);}
}
export function decryptSnapshot(bytes,passphrase){
 try{if(bytes.length>180*1024*1024)throw new Error();const e=JSON.parse(bytes.toString('utf8'));
  if(e.version!==1||e.cipher!=='AES-256-GCM'||e.kdf!=='SCRYPT-32768-8-1'||typeof passphrase!=='string'||passphrase.length<16||passphrase.length>1024)throw new Error();
  const salt=Buffer.from(e.salt,'base64'),iv=Buffer.from(e.iv,'base64'),tag=Buffer.from(e.tag,'base64');if(salt.length!==16||iv.length!==12||tag.length!==16)throw new Error();
  const key=scryptSync(passphrase,salt,32,{N:32768,r:8,p:1,maxmem:128*1024*1024});
  try{const decipher=createDecipheriv('aes-256-gcm',key,iv);decipher.setAAD(Buffer.from('MONITOR_GES_BACKUP_V1'));decipher.setAuthTag(tag);
   const plain=gunzipSync(Buffer.concat([decipher.update(Buffer.from(e.data,'base64')),decipher.final()]),{maxOutputLength:128*1024*1024});return validateSnapshot(JSON.parse(plain.toString('utf8')));
  }finally{key.fill(0);}
 }catch{throw new Error('BACKUP_DECRYPT_OR_INTEGRITY_FAILED');}
}
export async function restoreToEmulator(snapshot,{projectId,origin='http://127.0.0.1:8180'}){
 validateSnapshot(snapshot);if(!projectId.startsWith('demo-')||origin!=='http://127.0.0.1:8180'||projectId===snapshot.projectId)throw new Error('RESTORE_ONLY_NEW_DEMO_EMULATOR');
 return restoreSnapshot_(snapshot,{projectId,origin,accessToken:'owner',authorizeReal:false});
}
export async function restoreToRealEmptyDatabase(snapshot,{projectId,accessToken,confirmation,applicationStopped=false}){
 if(projectId!=='monges-4fb7c'||snapshot.projectId!==projectId||confirmation!=='RESTAURAR_BASE_VACIA_EN_monges-4fb7c'||!applicationStopped)throw new Error('REAL_RESTORE_AUTHORIZATION_REQUIRED');
 validateSnapshot(snapshot);
 const billing=await request('https://cloudbilling.googleapis.com/v1/projects/'+projectId+'/billingInfo','GET',undefined,accessToken);
 if(billing.billingEnabled!==false)throw new Error('REAL_RESTORE_REQUIRES_SPARK');
 return restoreSnapshot_(snapshot,{projectId,origin:'https://firestore.googleapis.com',accessToken,authorizeReal:true});
}
async function restoreSnapshot_(snapshot,{projectId,origin,accessToken,authorizeReal}){
 const options={projectId,origin,accessToken,authorizeReal},base=endpoint(projectId,origin),existing=await collectSnapshot({...options,includeTechnical:true});if(existing.documents.length)throw new Error('RESTORE_TARGET_NOT_EMPTY');
 const gateName=`projects/${projectId}/databases/(default)/documents/controlesRuntime/recuperacion`;
 await request(base+':commit','POST',{writes:[{update:{name:gateName,fields:{blocked:{booleanValue:true},backupHash:{stringValue:snapshot.sha256}}},currentDocument:{exists:false}}]},accessToken);
 const oldPrefix=`projects/${snapshot.projectId}/databases/(default)/documents/`,newPrefix=`projects/${projectId}/databases/(default)/documents/`;
 const rewrite=x=>Array.isArray(x)?x.map(rewrite):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>{if(k==='referenceValue'){if(typeof v!=='string'||!v.startsWith(oldPrefix))throw new Error('FOREIGN_REFERENCE');return [k,newPrefix+v.slice(oldPrefix.length)];}return [k,rewrite(v)];})):x;
 const expected=snapshot.documents.map(d=>({path:d.path,fields:rewrite(d.fields)}));
 let writes=[],size=0;
 async function flush(){if(writes.length){await request(base+':commit','POST',{writes},accessToken);writes=[];size=0;}}
 for(const doc of expected){const write={update:{name:newPrefix+doc.path,fields:doc.fields},currentDocument:{exists:false}},bytes=Buffer.byteLength(JSON.stringify(write));if(bytes>4*1024*1024)throw new Error('RESTORE_DOCUMENT_TOO_LARGE');if(writes.length>=50||size+bytes>4*1024*1024)await flush();writes.push(write);size+=bytes;}
 await flush();const restored=await collectSnapshot(options);
 if(restored.sha256!==contentHash(expected))throw new Error('RESTORE_VERIFICATION_FAILED');
 await request(base+':commit','POST',{writes:[{update:{name:gateName,fields:{blocked:{booleanValue:true},backupHash:{stringValue:snapshot.sha256},verified:{booleanValue:true},verifiedAt:{timestampValue:new Date().toISOString()}}},currentDocument:{exists:true}}]},accessToken);
 return {restoredDocuments:expected.length,verified:true,target:projectId,applicationLocked:true};
}

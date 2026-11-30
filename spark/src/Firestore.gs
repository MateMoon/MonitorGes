// Minimal synchronous Admin-compatible surface used by the existing services.
// Every transaction is a real Firestore REST transaction, not a client lock.
function gesValue_(x) {
  if(x===null)return {nullValue:null};
  if(x===undefined)throw new Error('UNDEFINED_FIELD');
  if(Array.isArray(x))return {arrayValue:{values:x.map(gesValue_)}};
  if(typeof x==='object')return {mapValue:{fields:gesFields_(x)}};
  if(typeof x==='boolean')return {booleanValue:x};
  if(typeof x==='number'){if(!Number.isFinite(x))throw new Error('INVALID_NUMBER');return Number.isInteger(x)?{integerValue:String(x)}:{doubleValue:x};}
  return {stringValue:String(x)};
}
function gesFields_(x){return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,gesValue_(v)]));}
function gesDecode_(x){
  if('nullValue'in x)return null;
  if('mapValue'in x)return Object.fromEntries(Object.entries(x.mapValue.fields||{}).map(([k,v])=>[k,gesDecode_(v)]));
  if('arrayValue'in x)return (x.arrayValue.values||[]).map(gesDecode_);
  if('integerValue'in x)return Number(x.integerValue);
  if('doubleValue'in x)return x.doubleValue;
  if('booleanValue'in x)return x.booleanValue;
  return x.stringValue??x.timestampValue??x.referenceValue;
}
function gesHttp_(url,method,body,privileged) {
  gesBudget_();
  const started=Date.now();
  const response=UrlFetchApp.fetch(url,{method,contentType:'application/json',...(body!==undefined?{payload:JSON.stringify(body)}:{}),headers:privileged?{Authorization:'Bearer '+ScriptApp.getOAuthToken()}:undefined,muteHttpExceptions:true});
  const status=response.getResponseCode();let data;
  if(typeof gesPerformance_!=='undefined'&&gesPerformance_){const provider=url.startsWith('https://firestore.googleapis.com/')?'firestore':'auth';const action=provider==='firestore'?(url.match(/:(batchGet|runQuery|runAggregationQuery|beginTransaction|commit|rollback)$/)?.[1]||'other'):(url.match(/:(signInWithPassword|lookup|update|delete)/)?.[1]||'other');gesPerformance_.calls.push({provider,action,ms:Date.now()-started,status});}
  try{data=JSON.parse(response.getContentText());}catch{throw Object.assign(new Error('Respuesta del proveedor no válida.'),{code:'PROVIDER_UNAVAILABLE',statusCode:503});}
  return {status,data};
}
function gesFirestore_(project) {
  const parent='projects/'+project+'/databases/(default)/documents',url='https://firestore.googleapis.com/v1/'+parent;
  function call(suffix,body){const r=gesHttp_(url+suffix,'post',body,true);if(r.status!==200)throw Object.assign(new Error('No se pudo completar la operación de datos.'),{code:r.data.error?.status||'FIRESTORE_ERROR',statusCode:r.status===409?409:503});return r.data;}
  class Ref {
    constructor(path){if(!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+$/.test(path)||path.split('/').length%2)throw new Error('INVALID_DOCUMENT_PATH');this.path=path;this.id=path.split('/').pop();}
    collection(name){return new Query(this.path+'/'+name);}
    get(){return reads([this])[0];}
    set(data,options){return batch().set(this,data,options).commit();}
    update(data){return batch().update(this,data).commit();}
    create(data){return batch().create(this,data).commit();}
    delete(){return batch().delete(this).commit();}
  }
  function snapshot(ref,doc){return {id:ref.id,ref,exists:!!doc,updateTime:doc?.updateTime,data:()=>doc?gesDecode_({mapValue:{fields:doc.fields||{}}}):undefined};}
  function reads(refs,transaction){
    if(!refs.length)return [];
    const rows=call(':batchGet',{documents:refs.map(r=>parent+'/'+r.path),...(transaction?{transaction}:{})});
    const map=new Map(rows.map(r=>[r.found?.name||r.missing,r.found]));return refs.map(ref=>snapshot(ref,map.get(parent+'/'+ref.path)));
  }
  class Query {
    constructor(path,filters=[],orders=[],max=undefined,cursor=undefined){this.path=path;this.filters=filters;this.orders=orders;this.max=max;this.cursor=cursor;}
    doc(id){return new Ref(this.path+'/'+(id||Utilities.getUuid()));}
    where(field,op,value){return new Query(this.path,[...this.filters,{field,op,value}],this.orders,this.max,this.cursor);}
    orderBy(field,direction='asc'){return new Query(this.path,this.filters,[...this.orders,{field,direction}],this.max,this.cursor);}
    limit(n){return new Query(this.path,this.filters,this.orders,n,this.cursor);}
    startAfter(...values){return new Query(this.path,this.filters,this.orders,this.max,values);}
    structured(){
      const parts=this.path.split('/'),collectionId=parts.pop(),ancestor=parts.length?'/'+parts.join('/'):'';
      const orders=[...this.orders];
      for(const field of [...new Set(this.filters.filter(f=>['!=','<','<=','>','>='].includes(f.op)).map(f=>f.field))].sort())if(!orders.some(o=>o.field===field))orders.push({field,direction:orders.at(-1)?.direction||'asc'});
      if(!orders.length)orders.push({field:'__name__',direction:'asc'});
      if(!orders.some(o=>o.field==='__name__'))orders.push({field:'__name__',direction:orders.at(-1).direction});
      const ops={'==':'EQUAL','!=':'NOT_EQUAL','<':'LESS_THAN','<=':'LESS_THAN_OR_EQUAL','>':'GREATER_THAN','>=':'GREATER_THAN_OR_EQUAL','array-contains':'ARRAY_CONTAINS','in':'IN'};
      const filters=this.filters.map(f=>{if(!ops[f.op])throw new Error('UNSUPPORTED_QUERY');return {fieldFilter:{field:{fieldPath:f.field},op:ops[f.op],value:gesValue_(f.value)}};});
      const q={from:[{collectionId}],orderBy:orders.map(o=>({field:{fieldPath:o.field},direction:o.direction==='desc'?'DESCENDING':'ASCENDING'})),...(filters.length?{where:filters.length===1?filters[0]:{compositeFilter:{op:'AND',filters}}}:{}),...(this.max!==undefined?{limit:this.max}:{})};
      if(this.cursor){let values=this.cursor;if(values[0]?.ref){const snap=values[0],d=snap.data();values=orders.map(o=>o.field==='__name__'?snap.ref.path:d[o.field]);}
        q.startAt={before:false,values:values.map((v,i)=>orders[i].field==='__name__'?{referenceValue:parent+'/'+(v.includes('/')?v:this.path+'/'+v)}:gesValue_(v))};}
      return {ancestor,q};
    }
    get(transaction){const {ancestor,q}=this.structured();const rows=call(ancestor+':runQuery',{structuredQuery:q,...(transaction?{transaction}:{})});
      const docs=rows.filter(r=>r.document).map(r=>{const d=r.document;return snapshot(new Ref(d.name.slice(parent.length+1)),d);});
      if(docs.length>5000)throw Object.assign(new Error('Reduce los criterios de consulta.'),{code:'QUERY_LIMIT',statusCode:413});return {docs,size:docs.length,empty:docs.length===0};}
    count(){return {get:()=>{const {ancestor,q}=this.structured();const rows=call(ancestor+':runAggregationQuery',{structuredAggregationQuery:{structuredQuery:q,aggregations:[{alias:'total',count:{}}]}});return {data:()=>({count:Number(rows[0]?.result?.aggregateFields?.total?.integerValue||0)})};}};}
  }
  function batch(transaction) {
    const writes=[];let beganWriting=false;
    const api={
      get(target){if(beganWriting)throw new Error('READ_AFTER_WRITE');return target instanceof Ref?reads([target],transaction)[0]:target.get(transaction);},
      getAll(...refs){if(beganWriting)throw new Error('READ_AFTER_WRITE');return reads(refs,transaction);},
      set(ref,data,options){return update(ref,data,options?.merge?{merge:true}:{});},
      update(ref,data){return update(ref,data,{merge:true,precondition:{exists:true}});},
      create(ref,data){return update(ref,data,{precondition:{exists:false}});},
      delete(ref){beganWriting=true;writes.push({delete:parent+'/'+ref.path});return api;},
      commit(){if(writes.length>450)throw Object.assign(new Error('El grupo excede el tamaño transaccional permitido.'),{code:'TRANSACTION_SIZE',statusCode:413});return call(':commit',{writes,...(transaction?{transaction}:{})});}
    };
    function update(ref,data,options){beganWriting=true;const fields={},transforms=[];for(const [key,value]of Object.entries(data)){if(value&&typeof value==='object'&&'__gesIncrement'in value)transforms.push({fieldPath:key,increment:gesValue_(value.__gesIncrement)});else fields[key]=gesValue_(value);}
      writes.push({update:{name:parent+'/'+ref.path,fields},...(options.merge?{updateMask:{fieldPaths:Object.keys(fields)}}:{}),...(options.precondition?{currentDocument:options.precondition}:{}),...(transforms.length?{updateTransforms:transforms}:{})});return api;}
    return api;
  }
  return {collection:path=>new Query(path),doc:path=>new Ref(path),getAll:(...refs)=>reads(refs),batch:()=>batch(),
    runTransaction(fn,options){let retryTransaction;for(let n=0;n<5;n++){const transaction=call(':beginTransaction',{options:options?.readOnly?{readOnly:{}}:{readWrite:retryTransaction?{retryTransaction}:{}}}).transaction;try{const tx=batch(transaction),result=fn(tx);if(result&&typeof result.then==='function')throw new Error('ASYNC_TRANSACTION_NOT_PORTABLE');if(options?.readOnly)call(':rollback',{transaction});else tx.commit();return result;}catch(e){try{call(':rollback',{transaction});}catch{}if(!['ABORTED','FAILED_PRECONDITION'].includes(e.code)||n===4)throw e;retryTransaction=transaction;Utilities.sleep(Math.min(2000,100*2**n)+Math.floor(Math.random()*150));}}}
  };
}

import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {runtime,project} from './harness.mjs';
const require=createRequire(new URL('../../functions/package.json',import.meta.url));
const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
const db=getFirestore(initializeApp({projectId:project},'performance-safety')),r=runtime();
const login=r.request({method:'POST',path:'/api/auth/login',body:{username:'perf-admin@example.invalid',password:'Ficticio-Rendimiento!2026'}});assert.equal(login.status,200);
const read=()=>r.request({method:'GET',path:'/api/dashboard',session:login.session});
const original=read();assert.equal(original.status,200);
const ids=Array.from({length:31},(_,i)=>'boundary-'+i),batch=db.batch();for(const id of ids)batch.set(db.doc('categorias/'+id),{id,problemaSalud:'Ficticio adicional',nombreGarantia:'Ficticia',responsable:'Ficticio'});await batch.commit();
const http=r.context.gesHttp_;let maxIN=0;
r.context.gesHttp_=function(url,method,body,privileged){const filters=body?.structuredQuery?.where?.compositeFilter?.filters||[];for(const f of filters)if(f.fieldFilter?.op==='IN')maxIN=Math.max(maxIN,f.fieldFilter.value.arrayValue.values.length);return http(url,method,body,privileged);};
try{const expanded=read();assert.equal(expanded.status,200);assert.deepEqual(expanded.body,original.body);assert.equal(maxIN,20);}finally{r.context.gesHttp_=http;const cleanup=db.batch();ids.forEach(id=>cleanup.delete(db.doc('categorias/'+id)));await cleanup.commit();}
let crossed=false;r.context.gesHttp_=function(url,method,body,privileged){const result=http(url,method,body,privileged);if(!crossed&&body?.structuredQuery?.from?.[0]?.collectionId==='garantias'){crossed=true;r.clock('2026-11-28T03:01:00Z');}return result;};
const midnight=read();assert.equal(midnight.status,409);assert.equal(midnight.body.error.code,'SNAPSHOT_CHANGED');r.context.gesHttp_=http;
const uid=login.body.data.user.id;await db.doc('usuarios/'+uid).update({authEpoch:1});assert.equal(read().status,401);
console.log(JSON.stringify({checks:['38_categories_DNF_max_20_components_max_100','same_top_8_with_empty_categories','midnight_snapshot_rejected','revoked_session_denied'],passed:true}));await db.terminate();

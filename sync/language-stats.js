"use strict";
/* Client-side encrypted language history. Retry clicks only update IndexedDB.
   Mastery moves all current pending card counters into an idempotent outbox.
   Random reviews enter that outbox only after the entire set is complete. */
window.StudyLanguageStats=(()=>{
 const K=window.StudySyncKeys, dbName="language-stats-v1", storeName="records";
 const cardRE=/^[1-9]\d{0,6}-(?:en|kanji|ja|es)-\d{1,5}$/, uuidRE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
 const user=()=>window.StudyAuth?.currentUser(), account=()=>user()?.id??null;
 const active=id=>!!id&&account()===id;
 const empty=(generation=0)=>({generation,pending:{},outbox:[]});
 const validGeneration=n=>Number.isSafeInteger(n)&&n>=0;
 const validCount=n=>Number.isSafeInteger(n)&&n>=0;
 let dbPromise=null;
 const sends=new Map(), initial=new Map();
 function db(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
   const r=indexedDB.open(dbName,1);
   r.onupgradeneeded=()=>r.result.createObjectStore(storeName);
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error("통계 저장소 오류"));
  }).catch(e=>{dbPromise=null;throw e;});
  return dbPromise;
 }
 async function transaction(name,edit){
  const database=await db();
  return new Promise((resolve,reject)=>{
   const tx=database.transaction(storeName,edit?"readwrite":"readonly"),os=tx.objectStore(storeName),r=os.get(name);let result;
   r.onsuccess=()=>{try{result=edit?edit(r.result):r.result;if(edit)os.put(result,name);}catch(e){reject(e);tx.abort();}};
   tx.oncomplete=()=>resolve(result);tx.onabort=tx.onerror=()=>reject(tx.error||Error("통계 저장소 오류"));
  });
 }
 const dataKey=id=>"pending:"+id, historyKey=id=>"history:"+id;
 const read=async id=>(await transaction(dataKey(id)))||empty();
 const mutate=(id,fn)=>transaction(dataKey(id),s=>fn(s||empty()));
 function demand(id){if(!active(id))throw Error("로그인이 필요합니다.");}
 async function api(id,method="GET",payload){
  demand(id);
  return user().role==="admin"?window.StudySync.adminRequest("/v2/admin/language-stats",method,payload):window.StudyMembers.api("/v2/language-stats",method,payload);
 }
 async function credentials(id){
  demand(id);
  const key=user().role==="admin"?await window.StudySync.draftCredentials():await window.StudyMembers.progressKey();
  demand(id);if(!key?.encryption)throw Error("학습 기록의 잠금을 해제해 주세요.");
  return key.encryption;
 }
 function aad(id,generation,eventId){return K.encoder.encode("study-language-stats-v1\n"+id+"\n"+generation+"\n"+eventId);}
 async function encrypt(id,generation,event,key){
  const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(id,generation,event.id)},key,K.encoder.encode(JSON.stringify(event.payload)));
  return {id:event.id,iv:K.b64(iv),data:K.b64(data)};
 }
 function validRow(row,review){
  return Array.isArray(row)&&cardRE.test(row[0]||"")&&validCount(row[1])&&validCount(row[2])&&row[2]<=row[1]&&(review?row.length===5&&typeof row[3]==="string"&&typeof row[4]==="string":row.length===3);
 }
 function validScope(scope,cards){
  if(!scope||!["all","mastered","custom"].includes(scope.mode)||!Number.isSafeInteger(scope.fromDay)||!Number.isSafeInteger(scope.toDay)||scope.fromDay<1||scope.toDay<scope.fromDay||scope.toDay>9999999||typeof scope.masteredOnly!=="boolean"||!Array.isArray(scope.types)||!scope.types.length||new Set(scope.types).size!==scope.types.length||!scope.types.every(t=>["en","ja","kanji","es"].includes(t)))return false;
  if(scope.mode!=="custom"&&(scope.types.length!==4||scope.fromDay!==1||scope.masteredOnly!==(scope.mode==="mastered")))return false;
  return cards.every(([cardId])=>{const [day,type]=cardId.split("-");return Number(day)>=scope.fromDay&&Number(day)<=scope.toDay&&scope.types.includes(type);});
 }
 function validPayload(p){
  return p&&["daily","review"].includes(p.kind)&&Array.isArray(p.cards)&&p.cards.length>0&&p.cards.length<=(p.kind==="review"?30:100)&&new Set(p.cards.map(r=>r?.[0])).size===p.cards.length&&p.cards.every(r=>validRow(r,p.kind==="review"))&&(p.kind!=="review"||Number.isSafeInteger(p.completedAt)&&p.completedAt>0&&(p.scope===undefined||validScope(p.scope,p.cards)));
 }
 async function decrypt(id,generation,row,key){
  if(!uuidRE.test(row.id||""))throw Error("잘못된 통계 기록");
  const raw=await crypto.subtle.decrypt({name:"AES-GCM",iv:K.unb64(row.iv),additionalData:aad(id,generation,row.id)},key,K.unb64(row.data));
  const payload=JSON.parse(new TextDecoder().decode(raw));if(!validPayload(payload))throw Error("잘못된 통계 기록");
  return {id:row.id,payload};
 }
 async function adopt(id,generation){
  if(!validGeneration(generation))throw Error("잘못된 통계 세대");
  const state=await mutate(id,s=>generation>s.generation?empty(generation):s);
  if(state.generation!==generation)throw Error("학습 기록이 변경되었습니다. 다시 시도해 주세요.");
  return state;
 }
 async function generation(id){
  const r=await api(id);demand(id);await adopt(id,r.generation);return r.generation;
 }
 // Serialized transactions preserve increments even when two tabs use the same account.
 async function recordDaily(cardId,mastered){
  const id=account();if(!id)return;
  if(!cardRE.test(cardId))throw Error("잘못된 카드 번호");
  await mutate(id,s=>{
   const row=s.pending[cardId]||[0,0];row[0]++;if(!mastered)row[1]++;s.pending[cardId]=row;
   if(mastered){
    const cards=Object.entries(s.pending).map(([card,[attempts,retries]])=>[card,attempts,retries]);
    for(let i=0;i<cards.length;i+=100)s.outbox.push({id:crypto.randomUUID(),payload:{kind:"daily",cards:cards.slice(i,i+100)}});
    s.pending={};
   }
   return s;
  });
  if(mastered)void flush(id).catch(()=>{});
 }
 async function recordReview(id,eventId,completedAt,cards,scope){
  demand(id);const payload={kind:"review",completedAt,cards,...(scope===undefined?{}:{scope})};
  if(!uuidRE.test(eventId)||!validPayload(payload))throw Error("잘못된 복습 기록");
  await mutate(id,s=>{
   if(!s.outbox.some(e=>e.id===eventId))s.outbox.push({id:eventId,payload});
   return s;
  });
  try{await flush(id);return {synced:true};}catch(e){if(!(await read(id)).outbox.some(x=>x.id===eventId))throw e;return {synced:false};}
 }
 // No request for failed attempts. Completed batches can be resent safely after a lost response.
 async function send(id){
  const key=await credentials(id);
  while(active(id)){
   const s=await read(id);if(!s.outbox.length)return;
   const count=Math.min(3,s.outbox.length),batch=s.outbox.slice(0,count);
   const events=await Promise.all(batch.map(e=>encrypt(id,s.generation,e,key)));
   let response;
   try{response=await api(id,"POST",{action:"append",generation:s.generation,events});}
   catch(e){if(e.status===409)await generation(id);throw e;}
   demand(id);
   if(response.generation!==s.generation||!Array.isArray(response.accepted)||batch.some(e=>!response.accepted.includes(e.id)))throw Error("통계 저장을 확인하지 못했습니다.");
   const sent=new Set(response.accepted);
   await mutate(id,state=>{if(state.generation===s.generation)state.outbox=state.outbox.filter(e=>!sent.has(e.id));return state;});
  }
  demand(id);
 }
 function flush(id=account()){
  if(!id)return Promise.resolve();
  const task=(sends.get(id)||Promise.resolve()).catch(()=>{}).then(()=>send(id));
  sends.set(id,task);
  task.finally(()=>{if(sends.get(id)===task)sends.delete(id);}).catch(()=>{});
  return task;
 }
 async function initialize(){
  const id=account();if(!id||!window.StudySync?.ready())return;
  if(initial.has(id))return initial.get(id);
  const task=(async()=>{await generation(id);if((await read(id)).outbox.length)await flush(id);})();
  initial.set(id,task);
  try{await task;}catch(e){initial.delete(id);throw e;}
 }
 async function load(){
  const id=account();demand(id);
  const key=await credentials(id),gen=await generation(id);
  // A finished local set may have been interrupted before the request completed.
  if((await read(id)).outbox.length)try{await flush(id);}catch{}
  demand(id);
  let cache=await transaction(historyKey(id));
  if(cache?.generation!==gen||!Array.isArray(cache.rows))cache={generation:gen,rows:[],cursor:0};
  const rows=[...cache.rows];let cursor=cache.cursor||0;
  while(true){
   const response=await api(id,"POST",{action:"list",generation:gen,cursor});
   if(response.generation!==gen||!Array.isArray(response.events))throw Error("잘못된 통계 기록");
   for(const row of response.events){if(!Number.isSafeInteger(row.seq)||row.seq<=cursor)throw Error("잘못된 통계 목록");rows.push(row);cursor=row.seq;}
   if(response.next===null)break;
   if(response.next!==cursor||!response.events.length)throw Error("잘못된 통계 목록");
  }
  demand(id);
  const result=await Promise.all(rows.map(row=>decrypt(id,gen,row,key)));
  await transaction(historyKey(id),old=>old?.generation>gen||(old?.generation===gen&&old.cursor>cursor)?old:{generation:gen,rows,cursor});
  const state=await read(id);if(state.generation!==gen)throw Error("학습 기록이 변경되었습니다. 다시 열어 주세요.");
  const events=new Map(result.map(e=>[e.id,e]));
  for(const e of state.outbox)if(!events.has(e.id)&&validPayload(e.payload))events.set(e.id,e);
  return {events:[...events.values()],pending:state.outbox.length>0};
 }
 async function reset(){
  const id=account();demand(id);
  const r=await api(id,"POST",{action:"reset"});
  demand(id);await adopt(id,r.generation);
  await transaction(historyKey(id),()=>({generation:r.generation,rows:[],cursor:0}));
  initial.delete(id);window.dispatchEvent(new CustomEvent("language-stats-reset"));
 }
 window.addEventListener("online",()=>{const id=account();if(id&&window.StudySync?.ready())void initialize().then(()=>flush(id)).catch(()=>{});});
 return Object.freeze({initialize,recordDaily,recordReview,load,reset});
})();

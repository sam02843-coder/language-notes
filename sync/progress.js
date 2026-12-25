"use strict";
window.StudySync=(()=>{
 const endpoint=window.STUDY_SYNC_ENDPOINT||"",enabled=/^https:\/\/[a-z0-9.-]+\.workers\.dev$/i.test(endpoint);
 const K=window.StudySyncKeys;
 const DB="study-sync-keys-v1", SESSION="study-sync-session-v1", CACHE="study-sync-cache:v1:";
 const deckRE=/^language-notes-v1:([1-9]\d{0,6}):(en|ja|es):(normal|reverse)$/;
 const stampRE=/^\d{13}:[0-9a-f-]{36}$/;
 // Reserve the upper half of the existing five-digit card-index range for
 // individual unmark stamps. Older clients preserve these entries in merges
 // even though they do not display or interpret them as actual cards.
 const UNMARK_OFFSET=50000;
 function unmarkId(id){
  const m=/^(\d+-(?:en|ja|kanji|es)-)(\d{1,5})$/.exec(id);
  if(!m||Number(m[2])>=UNMARK_OFFSET)throw Error("잘못된 카드 번호");
  return m[1]+(UNMARK_OFFSET+Number(m[2]));
 }
 const isUnmarkId=id=>Number(id.split("-").at(-1))>=UNMARK_OFFSET;
 const empty=()=>({reset:"",cards:{},attempts:{}});
 let keys=null,states=new Map(),remote=new Map(),lastStamp=0,status="잠금 해제 필요",timer=null,running=false,again=false,localError=false,initialized=false,epoch=0;
 const persistence=new Map();
 const member=()=>window.StudyMembers?.user();
 const cache=()=>CACHE+(member()?member().id+":":"");
 const owner=()=>enabled&&window.StudyAuth?.isLoggedIn();
 const ready=()=>owner()&&!!keys;
 const emit=()=>window.dispatchEvent(new CustomEvent("study-sync-status"));
 const changed=()=>window.dispatchEvent(new CustomEvent("study-sync-progress"));
 function setStatus(s){status=s;emit();}
 const validStamp=s=>typeof s==="string"&&(s===""||stampRE.test(s));
 function normalize(deck,s){
  const match=deckRE.exec(deck);if(!match||!s||!validStamp(s.reset)||!s.cards||typeof s.cards!=="object"||Array.isArray(s.cards))throw Error("잘못된 기록");
  const out={reset:s.reset,cards:{},attempts:{}};
  for(const id of Object.keys(s.cards).sort()){
   const m=/^([1-9]\d{0,6})-(en|ja|kanji|es)-(\d{1,5})$/.exec(id),stamp=s.cards[id];
   if(!m||m[1]!==match[1]||(match[2]==="ja"? !["ja","kanji"].includes(m[2]):m[2]!==match[2])||!validStamp(stamp)||stamp==="")throw Error("잘못된 카드 기록");
   if(stamp>out.reset)out.cards[id]=stamp;
  }
  // A newer unmark wins against a stale known stamp; unrelated cards survive.
  for(const id of Object.keys(out.cards)){
   if(isUnmarkId(id))continue;
   const removed=out.cards[unmarkId(id)];
   if(removed&&removed>=out.cards[id])delete out.cards[id];
  }
  // Each saved mastery contributes one timestamped batch of attempts.
  // The batch identifier is unique, so retries and concurrent devices cannot double-count it.
  const attempts=s.attempts===undefined?{}:s.attempts;
  if(!attempts||typeof attempts!=="object"||Array.isArray(attempts))throw Error("잘못된 시도 기록");
  for(const event of Object.keys(attempts).sort()){
   const n=attempts[event];
   if(!stampRE.test(event)||!Number.isSafeInteger(n)||n<1||n>1000000)throw Error("잘못된 시도 기록");
   if(event>out.reset)out.attempts[event]=n;
  }
  return out;
 }
 function merge(deck,a,b){
  const reset=a.reset>b.reset?a.reset:b.reset,cards={...a.cards},attempts={...(a.attempts||{})};
  for(const [id,stamp] of Object.entries(b.cards))if(!cards[id]||stamp>cards[id])cards[id]=stamp;
  for(const [event,n] of Object.entries(b.attempts||{}))attempts[event]=Math.max(attempts[event]||0,n);
  return normalize(deck,{reset,cards,attempts});
 }
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function observe(s){for(const t of [s.reset,...Object.values(s.cards),...Object.keys(s.attempts||{})])if(t)lastStamp=Math.max(lastStamp,Number(t.slice(0,13)));}
 function stamp(){
  lastStamp=Math.max(Date.now(),lastStamp+1);
  return String(lastStamp).padStart(13,"0")+":"+crypto.randomUUID();
 }
 async function dbOperation(mode,act){
  return new Promise((resolve,reject)=>{
   const open=indexedDB.open(DB,1);open.onupgradeneeded=()=>open.result.createObjectStore("keys");
   open.onerror=()=>reject(open.error||Error("키 저장소 오류"));
   open.onsuccess=()=>{
    const db=open.result,tx=db.transaction("keys",mode),request=act(tx.objectStore("keys"));let result;
    request.onsuccess=()=>{result=request.result;};
    tx.oncomplete=()=>{db.close();resolve(result);};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||Error("키 저장소 오류"));};
   };
  });
 }
 async function saveCredentials(raw,remember){
  const imported=await K.importKeys(raw);
  try{sessionStorage.removeItem(SESSION);}catch{}
  if(remember){
   try{await dbOperation("readwrite",s=>s.put(imported,"owner"));return imported;}catch{}
  }
  try{await dbOperation("readwrite",s=>s.delete("owner"));}catch{}
  try{sessionStorage.setItem(SESSION,JSON.stringify(raw));}catch{}
  return imported;
 }
 async function prepare(password,remember){
  if(!enabled)return;
  const raw=await K.derive(password);
  keys=await saveCredentials(raw,remember);
 }
 async function getCredentials(){
  try{const raw=sessionStorage.getItem(SESSION);if(raw)return await K.importKeys(JSON.parse(raw));}catch{}
  try{if(localStorage.getItem("geo-quiz-screen-lock:v1")==="unlocked")return await dbOperation("readonly",s=>s.get("owner"));}catch{}
  return null;
 }
 async function encrypt(deck,s,rev){
  const iv=crypto.getRandomValues(new Uint8Array(12)),aad=K.encoder.encode("study-progress-v1\n"+deck+"\n"+rev);
  const data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad},keys.encryption,K.encoder.encode(JSON.stringify(s)));
  return {iv:K.b64(iv),data:K.b64(data)};
 }
 async function decrypt(deck,row,rev){
  const aad=K.encoder.encode("study-progress-v1\n"+deck+"\n"+rev);
  const raw=await crypto.subtle.decrypt({name:"AES-GCM",iv:K.unb64(row.iv),additionalData:aad},keys.encryption,K.unb64(row.data));
  return normalize(deck,JSON.parse(new TextDecoder().decode(raw)));
 }
 function persist(deck,s){
  const generation=epoch;
  const task=(persistence.get(deck)||Promise.resolve()).catch(()=>{}).then(async()=>{
   if(!ready()||generation!==epoch)return;
   const value=await encrypt(deck,s,0);
   if(generation!==epoch||!ready())return;
   localStorage.setItem(cache()+deck,JSON.stringify(value));
  }).catch(()=>{localError=true;emit();});
  persistence.set(deck,task);
 }
 async function loadLocal(){
  const pairs=[];
  try{
   for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith(cache())){const deck=key.slice(cache().length);if(deckRE.test(deck))pairs.push([deck,localStorage.getItem(key)]);}}
  }catch{localError=true;}
  for(const [deck,value] of pairs)try{
   const s=await decrypt(deck,JSON.parse(value),0);observe(s);states.set(deck,merge(deck,states.get(deck)||empty(),s));
  }catch{localError=true;}
 }
 async function request(method,payload){
  if(member()){try{return await window.StudyMembers.api("/v2/progress",method,payload);}catch(e){if(e.status===409)return null;throw e;}}
  const path="/v1/progress",body=payload?JSON.stringify(payload):"",headers=await K.signedHeaders(keys.auth,method,path,body);
  const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),12000);
  try{
   const r=await fetch(endpoint+path,{method,headers,body:payload?body:undefined,cache:"no-store",credentials:"omit",signal:ctl.signal});
   if(r.status===409)return null;
   if(r.status===401)throw Error("서버 인증 실패");
   if(!r.ok)throw Error("서버 연결 실패");
   return await r.json();
  }finally{clearTimeout(timeout);}
 }
 async function pull(){
  const result=await request("GET"),newRemote=new Map(),received=new Map();
  if(!Array.isArray(result.records))throw Error("잘못된 서버 기록");
  for(const row of result.records){
   if(!deckRE.test(row.deck)||!Number.isSafeInteger(row.revision)||row.revision<1||received.has(row.deck))throw Error("잘못된 서버 기록");
   const s=await decrypt(row.deck,row,row.revision);received.set(row.deck,s);newRemote.set(row.deck,{revision:row.revision,state:s});
  }
  if(!ready())return;
  remote=newRemote;let modified=false;
  for(const [deck,s] of received){
   observe(s);const previous=states.get(deck)||empty(),next=merge(deck,previous,s);
   if(!same(previous,next)){states.set(deck,next);persist(deck,next);modified=true;}
  }
  if(modified)changed();
 }
 function pending(){
  return [...states].filter(([deck,s])=>!same(s,remote.get(deck)?.state||empty()));
 }
 async function syncNow(){
  if(!ready()||!initialized)return;
  if(running){again=true;return;}
  running=true;const generation=epoch;setStatus("동기화 중…");
  try{
   for(let attempt=0;attempt<6;attempt++){
    again=false;await pull();
    if(!ready()||generation!==epoch)return;
    let conflict=false;
    for(const [deck,s] of pending()){
     const expectedRevision=remote.get(deck)?.revision||0;
     const cipher=await encrypt(deck,s,expectedRevision+1);
     if(!ready()||generation!==epoch)return;
     const result=await request("PUT",{deck,expectedRevision,...cipher});
     if(!result){conflict=true;break;}
     if(result.revision!==expectedRevision+1)throw Error("잘못된 서버 응답");
     remote.set(deck,{revision:result.revision,state:s});
    }
    if(!conflict&&!again&&!pending().length){setStatus("동기화 완료");return;}
   }
   setStatus("다른 기기의 변경과 병합 중 · 잠시 후 재시도");
  }catch(e){if(ready()&&generation===epoch)setStatus(e?.message==="서버 인증 실패"?"서버 인증 실패 · 잠금 해제 확인":"연결 대기 · 기기 기록 유지");}
  finally{running=false;if(again&&ready())schedule(200);}
 }
 function schedule(delay=100){
  clearTimeout(timer);if(ready()&&initialized)timer=setTimeout(syncNow,delay);
 }
 async function initialize(){
  if(!owner()||initialized)return;
  initialized=true;keys=keys||(member()?await window.StudyMembers.progressKey():await getCredentials());
  if(!keys){setStatus("기록 잠금 해제 필요");return;}
  await loadLocal();await syncNow();
 }
 async function unlock(password){
  if(member()){keys=await window.StudyMembers.reauth(password);states=new Map();remote=new Map();initialized=false;await initialize();changed();return ready();}
  if(!owner()||!await window.GeoCrypto.verifyLoginPassword(password))throw Error("비밀번호가 올바르지 않습니다.");
  let remember=false;try{remember=localStorage.getItem("geo-quiz-screen-lock:v1")==="unlocked";}catch{}
  await prepare(password,remember);states=new Map();remote=new Map();initialized=false;await initialize();changed();return ready();
 }
 function known(deck){return new Set(Object.keys((states.get(deck)||empty()).cards).filter(id=>!isUnmarkId(id)));}
 function attempts(deck){return Object.values((states.get(deck)||empty()).attempts).reduce((n,count)=>n+count,0);}
 function resetStamp(deck){return (states.get(deck)||empty()).reset;}
 function mark(deck,id,attemptDelta=0){
  if(!ready())throw Error("동기화 기록을 잠금 해제하세요.");
  unmarkId(id); // Validate a real card index before writing.
  if(!Number.isSafeInteger(attemptDelta)||attemptDelta<0||attemptDelta>1000000)throw Error("잘못된 시도 횟수");
  const s=states.get(deck)||empty(),event=stamp();
  const batch={...(s.attempts||{})};if(attemptDelta)batch[event]=attemptDelta;
  const next=normalize(deck,{reset:s.reset,cards:{...s.cards,[id]:event},attempts:batch});
  states.set(deck,next);persist(deck,next);setStatus("저장 중…");schedule();
 }
 function unmark(deck,id){
  if(!ready())throw Error("동기화 기록을 잠금 해제하세요.");
  const s=states.get(deck)||empty(),marker=unmarkId(id);
  const next=normalize(deck,{reset:s.reset,cards:{...s.cards,[marker]:stamp()},attempts:s.attempts});
  states.set(deck,next);persist(deck,next);setStatus("저장 중…");schedule();
 }
 function reset(deck){
  if(!ready())throw Error("동기화 기록을 잠금 해제하세요.");
  const next={reset:stamp(),cards:{},attempts:{}};states.set(deck,next);persist(deck,next);setStatus("저장 중…");schedule();
 }
 // Clear every eligible deck using the existing timestamped reset protocol.
 // Pull before choosing reset stamps so older server/device records cannot resurrect.
 async function syncSettled(){
  clearTimeout(timer);
  const deadline=Date.now()+30000;
  while(running&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,100));
  if(running||!ready()||!initialized)throw Error("동기화가 준비되지 않았습니다.");
  clearTimeout(timer);await syncNow();
  if(status!=="동기화 완료"||pending().length)throw Error("서버 동기화가 완료되지 않았습니다.");
 }
 async function resetAll(deckKeys){
  if(!ready()||!initialized)throw Error("기록 잠금 해제가 필요합니다.");
  if(!Array.isArray(deckKeys)||deckKeys.some(deck=>!deckRE.test(deck)))throw Error("학습 목록을 확인할 수 없습니다.");
  await syncSettled();
  const decks=new Set([...states.keys(),...remote.keys(),...deckKeys]);
  // Include locally pending owner attempts even if no card was marked yet.
  const localPending="language-attempt-pending:v1:"+(member()?member().id+":":"owner:");
  for(let i=0;i<localStorage.length;i++){
   const name=localStorage.key(i);if(name?.startsWith(localPending)&&deckRE.test(name.slice(localPending.length)))decks.add(name.slice(localPending.length));
  }
  const resetAt=stamp();
  for(const deck of decks){const next={reset:resetAt,cards:{},attempts:{}};states.set(deck,next);persist(deck,next);}
  // Do not touch guest data or unrelated browser storage.
  for(const deck of decks)localStorage.removeItem(localPending+deck);
  changed();setStatus("저장 중…");
  await flushLocal();
  try{await syncSettled();}catch{schedule(0);throw Error("초기화 기록은 이 기기에 저장되었지만 서버 반영이 끝나지 않았습니다. 다시 동기화해 주세요.");}
  return decks.size;
 }
 function anonymousRecords(){
  const out=[];
  try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!deckRE.test(key||""))continue;const ids=JSON.parse(localStorage.getItem(key)||"[]");if(Array.isArray(ids)&&ids.length)out.push([key,ids]);}}catch{}
  return out;
 }
 function importLocal(){
  if(!ready())return;
  for(const [deck,ids] of anonymousRecords())for(const id of ids)if(!known(deck).has(id))try{mark(deck,id);}catch{}
  changed();schedule();
 }
 function lock(){
  epoch++;keys=null;initialized=false;states.clear();remote.clear();clearTimeout(timer);
  try{sessionStorage.removeItem(SESSION);}catch{}
 }
 window.addEventListener("online",()=>schedule(0));
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&ready())schedule(0);});
 window.addEventListener("pageshow",()=>{if(ready())schedule(0);});
 window.addEventListener("storage",async event=>{
  if(event.key==="geo-quiz-screen-lock:v1"||event.key===null){if(!owner())lock();return;}
  if(!ready()||!event.key?.startsWith(cache())||!event.newValue)return;
  const deck=event.key.slice(cache().length);if(!deckRE.test(deck))return;
  try{const incoming=await decrypt(deck,JSON.parse(event.newValue),0),old=states.get(deck)||empty(),next=merge(deck,old,incoming);observe(next);
   if(!same(old,next)){states.set(deck,next);if(!same(incoming,next))persist(deck,next);changed();schedule();}
  }catch{}
 });
 setInterval(()=>{if(ready()&&!document.hidden)schedule(0);},60000);
 async function flushLocal(){await Promise.allSettled([...persistence.values()]);}
 async function adminRequest(path,method="GET",payload){if(member()||!owner())throw Error("권한이 없습니다.");keys=keys||await getCredentials();if(!keys?.auth)throw Error("비밀번호 확인이 필요합니다.");const body=payload===undefined?"":JSON.stringify(payload),headers=await K.signedHeaders(keys.auth,method,path,body),r=await fetch(endpoint+path,{method,headers,body:payload===undefined?undefined:body,cache:"no-store",credentials:"omit"});const data=await r.json();if(!r.ok){const e=Error(data.error||"연결 오류");e.status=r.status;throw e;}return data;}
 async function draftCredentials(password){
  const user=window.StudyAuth?.currentUser();
  if(user?.role==="standard")return password===undefined?await window.StudyMembers.progressKey():await window.StudyMembers.reauth(password);
  if(user?.role!=="admin")throw Error("권한이 없습니다.");
  if(password===undefined)return keys?.auth?keys:await getCredentials();
  if(!await window.GeoCrypto.verifyLoginPassword(password))throw Error("비밀번호가 올바르지 않습니다.");
  let remember=false;try{remember=localStorage.getItem("geo-quiz-screen-lock:v1")==="unlocked";}catch{}
  return await saveCredentials(await K.derive(password),remember);
 }
 return Object.freeze({draftCredentials,adminRequest,enabled,owner,ready,prepare,initialize,unlock,known,attempts,resetStamp,mark,unmark,reset,resetAll,importLocal,hasLocal:()=>anonymousRecords().length>0,status:()=>status+(localError?" · 기기 저장 오류":""),syncNow,flushLocal,lock});
})();

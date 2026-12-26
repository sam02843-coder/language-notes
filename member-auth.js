"use strict";
window.StudyMembers=(()=>{
 const endpoint="https://study-sync.sam02843.workers.dev", key="study-member-v2", dbname="study-member-keys-v2", enc=new TextEncoder();
 const b64=x=>{let s="",a=new Uint8Array(x);for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");};
 const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
 let cached=null,gradeCached=null,regradeSweep=null;
 const regrades=new Map();
 function session(){try{const s=JSON.parse(sessionStorage.getItem(key)||localStorage.getItem(key)||"null");return s?.expires>Date.now()&&s.user&&s.token?s:null;}catch{return null;}}
 function user(){return session()?.user||null;}
 function save(s,remember){sessionStorage.removeItem(key);localStorage.removeItem(key);(remember?localStorage:sessionStorage).setItem(key,JSON.stringify(s));}
 function clear(){try{sessionStorage.removeItem(key);localStorage.removeItem(key);sessionStorage.removeItem(key+":aes");}catch{}cached=null;gradeCached=null;regradeSweep=null;regrades.clear();}
 async function api(path,method="GET",payload,auth=true){
  const s=session(),headers={"Content-Type":"application/json"};if(auth&&s)headers.Authorization="Bearer "+s.token;
  const r=await fetch(endpoint+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload),cache:"no-store",credentials:"omit"});
  const data=await r.json();if(!r.ok){const e=Error(data.error||"연결 오류");e.status=r.status;throw e;}return data;
 }
 async function derive(password,salt){
  const key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]);
  const raw=new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:unb64(salt),iterations:600000},key,768));
  const d={proof:b64(raw.slice(0,32)),progress:raw.slice(32,64),wrap:raw.slice(64)};raw.fill(0);return d;
 }
 const aes=(raw,uses=["encrypt","decrypt"])=>crypto.subtle.importKey("raw",raw,"AES-GCM",false,uses);
 function dbop(mode,action){return new Promise((resolve,reject)=>{const req=indexedDB.open(dbname,1);req.onupgradeneeded=()=>req.result.createObjectStore("keys");req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction("keys",mode),r=action(tx.objectStore("keys"));tx.oncomplete=()=>{db.close();resolve(r.result)};tx.onabort=tx.onerror=()=>{db.close();reject(tx.error)}};});}
 async function rememberKey(d,s,remember){
  cached={id:s.user.id,encryption:await aes(d.progress)};
  if(remember){try{await dbop("readwrite",o=>o.put(cached.encryption,s.user.id));return;}catch{}}
  try{sessionStorage.setItem(key+":aes",JSON.stringify({id:s.user.id,value:b64(d.progress)}));}catch{}
 }
 async function progressKey(){const s=session();if(!s)return null;if(cached?.id===s.user.id)return cached;try{const v=JSON.parse(sessionStorage.getItem(key+":aes")||"null");if(v?.id===s.user.id)return cached={id:v.id,encryption:await aes(unb64(v.value))};if(localStorage.getItem(key)){const k=await dbop("readonly",o=>o.get(s.user.id));if(k)return cached={id:s.user.id,encryption:k};}}catch{}return null;}
 async function signup(username,password,invite){
  const s=await api("/v2/signup/check","POST",{username,invite},false),d=await derive(password,s.salt);
  const kp=await crypto.subtle.generateKey({name:"RSA-OAEP",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["encrypt","decrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12)),privateRaw=await crypto.subtle.exportKey("pkcs8",kp.privateKey);
  const privateKey=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode("member-key-v2:"+s.id)},await aes(d.wrap),privateRaw);
  new Uint8Array(privateRaw).fill(0);
  return api("/v2/signup/complete","POST",{username,invite,proof:d.proof,keyring:{iv:b64(iv),privateKey:b64(privateKey),publicKey:b64(await crypto.subtle.exportKey("spki",kp.publicKey))}},false);
 }
 const remembered=s=>{
  try{return !!s&&JSON.parse(localStorage.getItem(key)||"null")?.token===s.token;}catch{return false;}
 };
 const sameSession=s=>!!s&&session()?.token===s.token&&session()?.user?.id===s.user.id&&session()?.user?.role==="standard";
 const gradeId=s=>"member:"+s.user.id;
 const binding=async s=>b64(await crypto.subtle.digest("SHA-256",enc.encode(s.token)));
 const validGradeKey=k=>k?.type==="private"&&k.extractable===false&&k.algorithm?.name==="RSA-OAEP"&&k.algorithm.modulusLength===2048&&k.algorithm.hash?.name==="SHA-256"&&k.usages.includes("decrypt");
 async function unlockGradeKey(d,s,r){
  if(!sameSession(s))throw Error("로그인이 필요합니다.");
  const raw=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(r.iv),additionalData:enc.encode("member-key-v2:"+s.user.id)},await aes(d.wrap),unb64(r.privateKey)));
  let pk;
  try{pk=await crypto.subtle.importKey("pkcs8",raw,{name:"RSA-OAEP",hash:"SHA-256"},false,["decrypt"]);}finally{raw.fill(0);}
  if(!sameSession(s))throw Error("로그인이 필요합니다.");
  return pk;
 }
 async function rememberGradeKey(d,s,r){
  const pk=await unlockGradeKey(d,s,r);
  gradeCached={token:s.token,id:s.user.id,privateKey:pk};
  if(remembered(s)){
   try{
    const id=await binding(s);
    if(sameSession(s)&&remembered(s))await window.StudyGradeKeys?.put(gradeId(s),{session:id,privateKey:pk});
   }catch{/* Memory-only fallback */}
  }
  if(!sameSession(s))throw Error("로그인이 필요합니다.");
  return pk;
 }
 async function gradeKey(){
  const s=session();if(!sameSession(s))return null;
  if(gradeCached?.token===s.token&&gradeCached.id===s.user.id){kickRegrade(s,gradeCached.privateKey);return gradeCached.privateKey;}
  if(!remembered(s))return null;
  try{
   const stored=await window.StudyGradeKeys?.get(gradeId(s)),id=await binding(s);
   if(!sameSession(s)||!remembered(s)||stored?.session!==id||!validGradeKey(stored.privateKey))return null;
   gradeCached={token:s.token,id:s.user.id,privateKey:stored.privateKey};kickRegrade(s,stored.privateKey);return stored.privateKey;
  }catch{return null;}
 }
 async function login(username,password,remember){
  const c=await api("/v2/login/challenge","POST",{username},false),d=await derive(password,c.salt);
  const s=await api("/v2/login","POST",{username,proof:d.proof,remember},false);
  try{
   window.StudySync?.lock();await window.StudyAuth?.clear();gradeCached=null;regradeSweep=null;regrades.clear();save(s,remember);
   await rememberKey(d,s,remember);
   try{await window.StudyGradeKeys?.remove(gradeId(s));}catch{}
   if(s.user.role==="standard"){
    try{
     const data=await api("/v2/reauth","POST",{proof:d.proof});
     const pk=remember?await rememberGradeKey(d,s,data.keyring):await unlockGradeKey(d,s,data.keyring);
     await kickRegrade(s,pk);
    }catch{/* Manual grade unlock remains available; retry on next unlock. */}
   }
   return s.user;
  }finally{d.progress.fill(0);d.wrap.fill(0);}
 }
 async function reauth(password,grade=false){
  const s=session();if(!s)throw Error("로그인이 필요합니다.");const d=await derive(password,s.salt);
  try{
   const data=await api("/v2/reauth","POST",{proof:d.proof});
   if(session()?.token!==s.token)throw Error("로그인이 필요합니다.");
   await rememberKey(d,s,!!localStorage.getItem(key));
   if(grade){const pk=await rememberGradeKey(d,s,data.keyring);kickRegrade(s,pk);return pk;}
   if(s.user.role==="standard")try{await kickRegrade(s,await unlockGradeKey(d,s,data.keyring));}catch{}
   return cached;
  }finally{d.progress.fill(0);d.wrap.fill(0);}
 }
 // Only a single result's temporary AES key is sent to the authenticated grading API.
 async function ensureGradeEnvelope(scope,r,pk,s){
  if(r.gradingVersion>=2)return r;
  if(!sameSession(s))throw Error("로그인이 필요합니다.");
  const id=s.token+":"+scope+":"+r.day+":"+r.wrapped;
  if(regrades.has(id))return regrades.get(id);
  const pending=(async()=>{
   const raw=new Uint8Array(await crypto.subtle.decrypt({name:"RSA-OAEP"},pk,unb64(r.wrapped)));
   try{
    if(!sameSession(s))throw Error("로그인이 필요합니다.");
    const data=await api("/v2/grades/regrade","POST",{scope,day:r.day,wrapped:r.wrapped,rawKey:b64(raw)});
    if(!sameSession(s)||data.result?.day!==r.day||data.result.gradingVersion!==2)throw Error("재채점 결과 형식 오류");
    return data.result;
   }catch(e){if(e.status===404)return r;throw e;}finally{raw.fill(0);}
  })();
  regrades.set(id,pending);
  try{return await pending;}finally{if(regrades.get(id)===pending)regrades.delete(id);}
 }
 function kickRegrade(s,pk){
  if(!sameSession(s))return Promise.resolve();
  if(regradeSweep?.token===s.token)return regradeSweep.promise;
  const job={token:s.token,promise:null};regradeSweep=job;
  job.promise=(async()=>{
   let retry=false;
   for(const [scope,path] of [["geography","/v2/geo/results"],["geomorphology","/v2/geomorph/results"]]){
    if(!sameSession(s))return;
    try{
     const data=await api(path);
     for(const record of data.results){
      if(!sameSession(s))return;
      const r=scope==="geography"?record:record.result;
      if(!r||r.gradingVersion>=2)continue;
      try{const updated=await ensureGradeEnvelope(scope,r,pk,s);if(updated.gradingVersion!==2)retry=true;}catch{retry=true;}
     }
    }catch{retry=true;}
   }
   if(retry&&regradeSweep===job)regradeSweep=null;
  })();
  return job.promise;
 }
 async function decryptResult(scope,r,pk,kind,day){
  const s=session();if(!sameSession(s)||!pk)throw Error("비밀번호 확인이 필요합니다.");
  if(r.day!==day||(scope==="geomorphology"&&r.kind!==kind))throw Error("결과 형식 오류");
  if(scope==="geography"||kind==="answers")r=await ensureGradeEnvelope(scope,r,pk,s);
  if(!sameSession(s))throw Error("로그인이 필요합니다.");
  const raw=new Uint8Array(await crypto.subtle.decrypt({name:"RSA-OAEP"},pk,unb64(r.wrapped)));
  try{
   const aad=scope==="geography"?"member-grade-v2:"+s.user.id+":"+day:"member-geomorph-v1:"+s.user.id+":"+day+":"+kind;
   const data=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(r.iv),additionalData:enc.encode(aad)},await aes(raw),unb64(r.data));
   if(!sameSession(s))throw Error("로그인이 필요합니다.");
   return JSON.parse(new TextDecoder().decode(data));
  }finally{raw.fill(0);}
 }
 const decryptGrade=(r,pk)=>decryptResult("geography",r,pk,null,r.day);
 const decryptGeomorphGrade=(r,pk,kind,day)=>decryptResult("geomorphology",r,pk,kind,day);
 async function verify(){const s=session();if(!s)return null;try{const next=await api("/v2/me");if(session()?.token!==s.token)return null;if(next.user.role!==s.user.role){save({...s,...next},!!localStorage.getItem(key));location.reload();}if(next.user.role==="standard"&&remembered(s))gradeKey().catch(()=>{});return next.user;}catch(e){if(e.status===401&&session()?.token===s.token){clear();try{await window.StudyGradeKeys?.remove(gradeId(s));}catch{}window.StudySync?.lock();location.reload();}return null;}}
 async function logout(){const s=session();try{await api("/v2/logout","POST",{});}catch{}clear();if(s){try{await window.StudyGradeKeys?.remove(gradeId(s));}catch{}try{await dbop("readwrite",o=>o.delete(s.user.id));}catch{}}}
 return Object.freeze({session,user,api,login,signup,reauth,progressKey,gradeKey,decryptGrade,decryptGeomorphGrade,verify,logout});
})();
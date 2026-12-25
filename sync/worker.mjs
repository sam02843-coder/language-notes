// Cloudflare Worker: encrypted language progress and invite-only membership.
// Bind a D1 database as DB; set SYNC_HMAC_KEY as a Secret, not a variable.
const SITE = "https://study.sunwoos.pe.kr";
const enc = new TextEncoder();
const deckPattern = /^language-notes-v1:[1-9]\d{0,6}:(en|ja|es):(normal|reverse)$/;
const b64 = s => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const hex = b => [...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,"0")).join("");
const headers = {"Access-Control-Allow-Origin":SITE,"Access-Control-Allow-Methods":"GET, POST, PUT, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization, X-Study-Time, X-Study-Signature","Access-Control-Max-Age":"600","Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:{...headers,"Content-Type":"application/json; charset=utf-8"}});}
async function authorized(req,env,body){
 try {
  const ts=req.headers.get("X-Study-Time")||"", sig=req.headers.get("X-Study-Signature")||"";
  if(!/^\d{13}$/.test(ts)||Math.abs(Date.now()-Number(ts))>180000||!/^[A-Za-z0-9_-]{43}$/.test(sig)||!/^[A-Za-z0-9_-]{43}$/.test(env.SYNC_HMAC_KEY||""))return false;
  const path=new URL(req.url).pathname;
  const hash=hex(await crypto.subtle.digest("SHA-256",enc.encode(body)));
  const key=await crypto.subtle.importKey("raw",b64(env.SYNC_HMAC_KEY),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  return await crypto.subtle.verify("HMAC",key,b64(sig),enc.encode([req.method,path,ts,hash].join("\n")));
 }catch {return false;}
}
async function init(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS progress (deck TEXT PRIMARY KEY NOT NULL, revision INTEGER NOT NULL, iv TEXT NOT NULL, data TEXT NOT NULL) WITHOUT ROWID").run();
}
export default {async fetch(req,env){
 const url=new URL(req.url);
 if(req.headers.get("Origin")!==SITE)return reply({error:"origin"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(url.pathname==="/health"&&req.method==="GET")return reply({ready:!!env.DB&&!!env.SYNC_HMAC_KEY,membersVersion:2,geomorphVersion:1});
 if(url.pathname.startsWith("/v2/"))return memberApi(req,env,url);
 if(url.pathname!=="/v1/progress"||!["GET","PUT"].includes(req.method)||url.search)return reply({error:"not found"},404);
 if(!env.DB||!env.SYNC_HMAC_KEY)return reply({error:"not configured"},503);
 try {
  if(Number(req.headers.get("Content-Length")||0)>65536)return reply({error:"too large"},413);
  const body=req.method==="PUT"?await req.text():"";
  if(body.length>65536)return reply({error:"too large"},413);
  if(!await authorized(req,env,body))return reply({error:"unauthorized"},401);
  await init(env.DB);
  if(req.method==="GET"){
   const {results}=await env.DB.prepare("SELECT deck, revision, iv, data FROM progress").all();
   return reply({records:results});
  }
  let p;try{p=JSON.parse(body);}catch{return reply({error:"invalid JSON"},400);}
  if(!p||typeof p.deck!=="string"||!deckPattern.test(p.deck)||!Number.isSafeInteger(p.expectedRevision)||p.expectedRevision<0||p.expectedRevision>1000000000||typeof p.iv!=="string"||!/^[A-Za-z0-9_-]{16}$/.test(p.iv)||typeof p.data!=="string"||p.data.length<22||p.data.length>32000||!/^[A-Za-z0-9_-]+$/.test(p.data))return reply({error:"invalid record"},400);
  const result=p.expectedRevision===0
   ?await env.DB.prepare("INSERT OR IGNORE INTO progress (deck,revision,iv,data) VALUES (?,1,?,?)").bind(p.deck,p.iv,p.data).run()
   :await env.DB.prepare("UPDATE progress SET revision=revision+1,iv=?,data=? WHERE deck=? AND revision=?").bind(p.iv,p.data,p.deck,p.expectedRevision).run();
  if(result.meta.changes!==1)return reply({error:"conflict"},409);
  return reply({revision:p.expectedRevision+1});
 }catch{return reply({error:"storage unavailable"},503);}
}};

/* v2 membership. Legacy owner progress and keys are never migrated or overwritten. */
const tokenRE=/^[A-Za-z0-9_-]{43}$/;
const userRE=/^[A-Za-z0-9][A-Za-z0-9_.-]{1,31}$/;
const roleOK=r=>r==="basic"||r==="standard";
const randomToken=()=>toB64(crypto.getRandomValues(new Uint8Array(32)));
function toB64(bytes){let s="";const a=new Uint8Array(bytes);for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
const digest=async s=>hex(await crypto.subtle.digest("SHA-256",enc.encode(s)));
let tables;
async function memberInit(db){
 if(!tables)tables=db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS members_v2 (id TEXT PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, role TEXT NOT NULL CHECK(role IN ('basic','standard')), salt TEXT NOT NULL, invite_hash TEXT, invite_expires INTEGER, verifier TEXT, keyring TEXT, created INTEGER NOT NULL)"),
  db.prepare("CREATE TABLE IF NOT EXISTS sessions_v2 (token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL, expires INTEGER NOT NULL)"),
  db.prepare("CREATE INDEX IF NOT EXISTS sessions_member_v2 ON sessions_v2(member_id)"),
  db.prepare("CREATE TABLE IF NOT EXISTS member_progress_v2 (member_id TEXT NOT NULL, deck TEXT NOT NULL, revision INTEGER NOT NULL, iv TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(member_id,deck)) WITHOUT ROWID"),
  db.prepare("CREATE TABLE IF NOT EXISTS member_geo_v2 (member_id TEXT NOT NULL, day INTEGER NOT NULL, opened INTEGER NOT NULL, submitted INTEGER, result TEXT, PRIMARY KEY(member_id,day)) WITHOUT ROWID"),
  db.prepare("CREATE TABLE IF NOT EXISTS answer_keys_v2 (day INTEGER PRIMARY KEY, answers TEXT NOT NULL)"),
  db.prepare("CREATE TABLE IF NOT EXISTS member_geomorph_v2 (member_id TEXT NOT NULL, day INTEGER NOT NULL, opened INTEGER NOT NULL, submitted INTEGER, result TEXT, selfgraded INTEGER, selfresult TEXT, PRIMARY KEY(member_id,day)) WITHOUT ROWID"),
  db.prepare("CREATE TABLE IF NOT EXISTS geomorph_answer_keys_v2 (day INTEGER PRIMARY KEY, answers TEXT NOT NULL)"),
  db.prepare("CREATE TABLE IF NOT EXISTS attempts_v2 (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL)")
 ]).catch(e=>{tables=null;throw e;});await tables;
}
const cleanUser=m=>({id:m.id,username:m.username,role:m.role});
const adminUser={id:"legacy-owner",username:"sanu",role:"admin",pending:false};
function validUsername(s){return typeof s==="string"&&userRE.test(s)&&s.toLowerCase()!=="sanu";}
async function getMember(db,username){if(!validUsername(username))return null;return db.prepare("SELECT * FROM members_v2 WHERE username=? COLLATE NOCASE").bind(username).first();}
async function getSession(db,req){
 const bearer=req.headers.get("Authorization")||"";const token=bearer.startsWith("Bearer ")?bearer.slice(7):"";
 if(!tokenRE.test(token))return null;
 return db.prepare("SELECT m.*,s.token_hash,s.expires FROM sessions_v2 s JOIN members_v2 m ON m.id=s.member_id WHERE s.token_hash=? AND s.expires>? AND m.verifier IS NOT NULL").bind(await digest(token),Date.now()).first();
}
async function rate(db,req,kind){
 // Separate per-source rate budget; the IP itself is not persisted.
 const slot=Math.floor(Date.now()/600000),ip=req.headers.get("CF-Connecting-IP")||"unknown";
 const bucket=await digest(kind+":"+ip+":"+slot);
 const row=await db.prepare("INSERT INTO attempts_v2(bucket,count,expires) VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count").bind(bucket,(slot+2)*600000).first();
 if(Math.random()<0.02)await db.prepare("DELETE FROM attempts_v2 WHERE expires<?").bind(Date.now()).run();
 return row.count<=30;
}
async function invitation(db,m,token){
 return !!m&&!m.verifier&&m.invite_expires>Date.now()&&tokenRE.test(token||"")&&m.invite_hash===await digest(token);
}
async function newInvite(db,m){
 const token=randomToken(),expires=Date.now()+7*86400000;
 await db.prepare("UPDATE members_v2 SET invite_hash=?,invite_expires=? WHERE id=? AND verifier IS NULL").bind(await digest(token),expires,m.id).run();
 return {invite:token,expires};
}
async function createSession(db,m,remember){
 const token=randomToken(),expires=Date.now()+(remember?30*86400000:12*3600000);
 await db.batch([db.prepare("DELETE FROM sessions_v2 WHERE member_id=? AND expires<?").bind(m.id,Date.now()),db.prepare("INSERT INTO sessions_v2(token_hash,member_id,expires) VALUES (?,?,?)").bind(await digest(token),m.id,expires)]);
 return {user:cleanUser(m),token,expires};
}
const validKeyring=k=>k&&typeof k.publicKey==="string"&&/^[A-Za-z0-9_-]{300,800}$/.test(k.publicKey)&&typeof k.privateKey==="string"&&/^[A-Za-z0-9_-]{1000,4000}$/.test(k.privateKey)&&/^[A-Za-z0-9_-]{16}$/.test(k.iv||"");
const normalizeAnswer=s=>String(s||"").trim().normalize("NFC");
function validAnswers(a){return Array.isArray(a)&&a.length===20&&a.every(x=>x&&typeof x.ko==="string"&&typeof x.en==="string"&&x.ko.length<=300&&x.en.length<=300);}
const dateKST=t=>new Date(t+9*3600000).toISOString().slice(0,10);
const nextAt=t=>(Math.floor((t+9*3600000)/86400000)+1)*86400000-3600000;
async function quizManifest(){
 const response=await fetch(SITE+"/geography/data/manifest.json",{headers:{"Accept":"application/json"},cf:{cacheTtl:15,cacheEverything:true}});
 if(!response.ok)throw Error("manifest");const data=await response.json();if(!Array.isArray(data.days))throw Error("manifest");
 return data.days.filter(d=>Number.isSafeInteger(d.day)&&d.day>0&&/^day-\d{3,}\.json$/.test(d.file)).sort((a,b)=>a.day-b.day);
}
async function geoState(db,id){
 const days=await quizManifest(),{results}=await db.prepare("SELECT day,opened,submitted FROM member_geo_v2 WHERE member_id=? ORDER BY day").bind(id).all();
 const saved=new Map(results.map(x=>[x.day,x]));const visible=[];let blockedUntil=null,missing=false;
 for(let i=0;i<days.length;i++){
  const day=days[i],previous=i?saved.get(days[i-1].day):null;
  if(i&&(!previous?.submitted||Date.now()<nextAt(previous.submitted))){if(previous?.submitted)blockedUntil=nextAt(previous.submitted);break;}
  const row=saved.get(day.day);visible.push({day:day.day,file:day.file,date:row?dateKST(row.opened):null,completed:!!row?.submitted});
  if(!row?.submitted)break;
  if(i===days.length-1){missing=true;if(Date.now()<nextAt(row.submitted))blockedUntil=nextAt(row.submitted);}
 }
 return {days:visible,blockedUntil,allComplete:missing};
}
async function encryptMemberResult(m,result){
 const keyring=JSON.parse(m.keyring);
 const publicKey=await crypto.subtle.importKey("spki",b64(keyring.publicKey),{name:"RSA-OAEP",hash:"SHA-256"},false,["encrypt"]);
 const raw=crypto.getRandomValues(new Uint8Array(32)),iv=crypto.getRandomValues(new Uint8Array(12));
 const aes=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]);
 const data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode("member-grade-v2:"+m.id+":"+result.day)},aes,enc.encode(JSON.stringify(result)));
 const wrapped=await crypto.subtle.encrypt({name:"RSA-OAEP"},publicKey,raw);raw.fill(0);
 return {day:result.day,iv:toB64(iv),data:toB64(data),wrapped:toB64(wrapped)};
}

/* Geomorphology: independent per-member records; no changes to geography grade data. */
const geomorphNext=t=>(Math.floor((t+9*3600000)/86400000)+1)*86400000-3*3600000;
const geomorphText=(s,n)=>typeof s==="string"&&s.length<=n;
const geomorphNormalize=s=>normalizeAnswer(s).toLowerCase().replace(/[\s·\-‐‑–—]/g,"");
function geomorphKeyValid(a){
 return Array.isArray(a)&&a.length===10&&a.every((x,i)=>x&&geomorphText(x.correct,5000)&&x.correct.trim()&&geomorphText(x.explanation,4000)&&geomorphText(x.material,1000)&&(i<8
  ?Array.isArray(x.accepted)&&x.accepted.length>=1&&x.accepted.length<=20&&x.accepted.every(y=>geomorphText(y,300)&&y.trim())
  :Array.isArray(x.rubric)&&x.rubric.length>=1&&x.rubric.length<=10&&x.rubric.every(c=>c&&geomorphText(c.label,1000)&&c.label.trim()&&Number.isSafeInteger(c.max)&&c.max>=1&&c.max<=18)&&x.rubric.reduce((n,c)=>n+c.max,0)===18));
}
async function geomorphManifest(){
 const r=await fetch(SITE+"/geomorphology/data/manifest.json",{headers:{Accept:"application/json"},cf:{cacheTtl:15,cacheEverything:true}});
 if(!r.ok)throw Error("geomorph manifest");const data=await r.json();
 if(!Array.isArray(data.days))throw Error("geomorph manifest");
 const days=data.days.filter(d=>Number.isSafeInteger(d.day)&&d.day>0&&/^day-\d{3,}\.json$/.test(d.file)).sort((a,b)=>a.day-b.day);
 if(days.some((d,i)=>d.day!==i+1))throw Error("invalid day sequence");
 return days;
}
async function geomorphState(db,id){
 const days=await geomorphManifest(),{results}=await db.prepare("SELECT day,opened,submitted,selfgraded FROM member_geomorph_v2 WHERE member_id=? ORDER BY day").bind(id).all();
 const saved=new Map(results.map(x=>[x.day,x])),visible=[];let blockedUntil=null,allComplete=false;
 for(let i=0;i<days.length;i++){
  const d=days[i],previous=i?saved.get(days[i-1].day):null;
  if(i&&(!previous?.selfgraded||Date.now()<geomorphNext(previous.submitted))){if(previous?.selfgraded)blockedUntil=geomorphNext(previous.submitted);break;}
  const r=saved.get(d.day);visible.push({day:d.day,file:d.file,date:r?dateKST(r.opened):null,submitted:!!r?.submitted,completed:!!r?.selfgraded});
  if(!r?.selfgraded)break;
  if(i===days.length-1){allComplete=true;if(Date.now()<geomorphNext(r.submitted))blockedUntil=geomorphNext(r.submitted);}
 }
 return {days:visible,blockedUntil,allComplete};
}
async function encryptGeomorph(m,result,kind){
 const keyring=JSON.parse(m.keyring),pub=await crypto.subtle.importKey("spki",b64(keyring.publicKey),{name:"RSA-OAEP",hash:"SHA-256"},false,["encrypt"]);
 const raw=crypto.getRandomValues(new Uint8Array(32)),iv=crypto.getRandomValues(new Uint8Array(12));
 try{const aes=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt"]);
 const data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode("member-geomorph-v1:"+m.id+":"+result.day+":"+kind)},aes,enc.encode(JSON.stringify(result)));
 const wrapped=await crypto.subtle.encrypt({name:"RSA-OAEP"},pub,raw);
 return {day:result.day,kind,iv:toB64(iv),data:toB64(data),wrapped:toB64(wrapped)};
 }finally{raw.fill(0);}
}
async function geomorphApi(db,m,path,method,p){
 if(m.role!=="standard")return reply({error:"forbidden"},403);
 if(path==="/v2/geomorph/list"&&method==="GET")return reply(await geomorphState(db,m.id));
 if(path==="/v2/geomorph/results"&&method==="GET"){
  const {results}=await db.prepare("SELECT day,result,selfresult FROM member_geomorph_v2 WHERE member_id=? AND submitted IS NOT NULL ORDER BY day").bind(m.id).all();
  return reply({results:results.map(r=>({day:r.day,result:JSON.parse(r.result),selfresult:r.selfresult?JSON.parse(r.selfresult):null}))});
 }
 if(path==="/v2/geomorph/reset"&&method==="POST"){await db.prepare("DELETE FROM member_geomorph_v2 WHERE member_id=?").bind(m.id).run();return reply({ok:true});}
 if(method!=="POST"||!Number.isSafeInteger(p.day)||p.day<1)return reply({error:"invalid"},400);
 const state=await geomorphState(db,m.id),day=state.days.find(d=>d.day===p.day);
 if(!day)return reply({error:"not available"},403);
 if(path==="/v2/geomorph/open"){
  await db.prepare("INSERT OR IGNORE INTO member_geomorph_v2(member_id,day,opened) VALUES (?,?,?)").bind(m.id,p.day,Date.now()).run();
  return reply(await geomorphState(db,m.id));
 }
 if(path==="/v2/geomorph/submit"){
  if(day.submitted)return reply({error:"already submitted"},409);
  if(!day.date||!Array.isArray(p.answers)||p.answers.length!==10||!p.answers.every((a,i)=>geomorphText(a,i<8?300:4000)))return reply({error:"invalid answers"},400);
  const record=await db.prepare("SELECT answers FROM geomorph_answer_keys_v2 WHERE day=?").bind(p.day).first();
  if(!record)return reply({error:"answer key pending"},409);
  const key=JSON.parse(record.answers);if(!geomorphKeyValid(key))return reply({error:"invalid answer key"},503);
  const rows=p.answers.map((a,i)=>({number:i+1,answer:a,correct:key[i].correct,explanation:key[i].explanation,material:key[i].material,...(i<8?{accepted:key[i].accepted,score:geomorphNormalize(a)&&key[i].accepted.some(x=>geomorphNormalize(x)===geomorphNormalize(a))?8:0}:{rubric:key[i].rubric,score:null})}));
  const submitted=Date.now(),result={day:p.day,date:day.date,submitted,rows,fillScore:rows.slice(0,8).reduce((n,x)=>n+x.score,0)};
  const encrypted=await encryptGeomorph(m,result,"answers");
  const saved=await db.prepare("UPDATE member_geomorph_v2 SET submitted=?,result=? WHERE member_id=? AND day=? AND submitted IS NULL").bind(submitted,JSON.stringify(encrypted),m.id,p.day).run();
  return saved.meta.changes===1?reply({ok:true}):reply({error:"already submitted"},409);
 }
 if(path==="/v2/geomorph/selfgrade"){
  if(!day.submitted||day.completed)return reply({error:"not available"},409);
  const record=await db.prepare("SELECT answers FROM geomorph_answer_keys_v2 WHERE day=?").bind(p.day).first();
  if(!record)return reply({error:"answer key pending"},409);
  const key=JSON.parse(record.answers);if(!geomorphKeyValid(key))return reply({error:"invalid answer key"},503);
  if(!Array.isArray(p.scores)||p.scores.length!==2||p.scores.some((a,i)=>!Array.isArray(a)||a.length!==key[i+8].rubric.length||a.some((s,j)=>!Number.isSafeInteger(s)||s<0||s>key[i+8].rubric[j].max)))return reply({error:"invalid scores"},400);
  const selfgraded=Date.now(),encrypted=await encryptGeomorph(m,{day:p.day,scores:p.scores,selfgraded},"self");
  const saved=await db.prepare("UPDATE member_geomorph_v2 SET selfgraded=?,selfresult=? WHERE member_id=? AND day=? AND submitted IS NOT NULL AND selfgraded IS NULL").bind(selfgraded,JSON.stringify(encrypted),m.id,p.day).run();
  return saved.meta.changes===1?reply({ok:true}):reply({error:"already graded"},409);
 }
 return reply({error:"not found"},404);
}

async function memberApi(req,env,url){
 if(!env.DB||!env.SYNC_HMAC_KEY)return reply({error:"not configured"},503);
 const db=env.DB,path=url.pathname,method=req.method;
 if(url.search||!["GET","POST","PUT"].includes(method))return reply({error:"not found"},404);
 try{
  if(Number(req.headers.get("Content-Length")||0)>65536)return reply({error:"too large"},413);
  const body=method==="GET"?"":await req.text();if(body.length>65536)return reply({error:"too large"},413);
  let p={};try{if(body)p=JSON.parse(body);if(!p||typeof p!=="object"||Array.isArray(p))throw Error();}catch{return reply({error:"invalid"},400);}
  await memberInit(db);
  if(path.startsWith("/v2/admin/")){
   if(!await authorized(req,env,body))return reply({error:"unauthorized"},401);
   if(path==="/v2/admin/members"&&method==="GET"){
    const {results}=await db.prepare("SELECT id,username,role,verifier IS NULL AS pending,invite_expires FROM members_v2 ORDER BY created,username").all();
    return reply({members:[adminUser,...results.map(m=>({id:m.id,username:m.username,role:m.role,pending:!!m.pending,expires:m.invite_expires}))]});
   }
   if(path==="/v2/admin/add"&&method==="POST"){
    if(!validUsername(p.username)||!roleOK(p.role))return reply({error:"invalid username or role"},400);
    if(await getMember(db,p.username))return reply({error:"duplicate"},409);
    const id=crypto.randomUUID(),salt=randomToken(),token=randomToken(),expires=Date.now()+7*86400000;
    const r=await db.prepare("INSERT OR IGNORE INTO members_v2(id,username,role,salt,invite_hash,invite_expires,created) VALUES (?,?,?,?,?,?,?)").bind(id,p.username,p.role,salt,await digest(token),expires,Date.now()).run();
    if(r.meta.changes!==1)return reply({error:"duplicate"},409);
    return reply({member:{id,username:p.username,role:p.role,pending:true},invite:token,expires});
   }
   if(path==="/v2/admin/geomorph-answer-key"&&method==="POST"){
    if(!Number.isSafeInteger(p.day)||p.day<1||!geomorphKeyValid(p.answers))return reply({error:"invalid answer key"},400);
    const value=JSON.stringify(p.answers),previous=await db.prepare("SELECT answers FROM geomorph_answer_keys_v2 WHERE day=?").bind(p.day).first();
    if(previous?.answers===value)return reply({ok:true});
    const used=await db.prepare("SELECT 1 FROM member_geomorph_v2 WHERE day=? AND submitted IS NOT NULL LIMIT 1").bind(p.day).first();
    if(used)return reply({error:"answer key already used"},409);
    await db.prepare("INSERT INTO geomorph_answer_keys_v2(day,answers) VALUES (?,?) ON CONFLICT(day) DO UPDATE SET answers=excluded.answers").bind(p.day,value).run();
    return reply({ok:true});
   }
   if(path==="/v2/admin/answer-key"&&method==="POST"){
    if(!Number.isSafeInteger(p.day)||p.day<1||!validAnswers(p.answers)||p.answers.some(a=>!a.ko.trim()||!a.en.trim()))return reply({error:"invalid answer key"},400);
    await db.prepare("INSERT INTO answer_keys_v2(day,answers) VALUES (?,?) ON CONFLICT(day) DO UPDATE SET answers=excluded.answers").bind(p.day,JSON.stringify(p.answers.map(a=>({ko:a.ko.trim(),en:a.en.trim()})))).run();return reply({ok:true});
   }
   if(path==="/v2/admin/answer-keys"&&method==="GET"){
    const {results}=await db.prepare("SELECT day FROM answer_keys_v2 ORDER BY day").all();return reply({days:results.map(r=>r.day)});
   }
   if(method!=="POST"||typeof p.id!=="string"||p.id==="legacy-owner")return reply({error:"invalid"},400);
   const m=await db.prepare("SELECT * FROM members_v2 WHERE id=?").bind(p.id).first();if(!m)return reply({error:"not found"},404);
   if(path==="/v2/admin/role"&&roleOK(p.role)){await db.prepare("UPDATE members_v2 SET role=? WHERE id=?").bind(p.role,m.id).run();return reply({ok:true});}
   if(path==="/v2/admin/invite"&&!m.verifier)return reply(await newInvite(db,m));
   if(path==="/v2/admin/delete"){
    // Delete member only; never touch the legacy owner's table.
    await db.batch(["sessions_v2","member_progress_v2","member_geo_v2","member_geomorph_v2"].map(t=>db.prepare("DELETE FROM "+t+" WHERE member_id=?").bind(m.id)).concat(db.prepare("DELETE FROM members_v2 WHERE id=?").bind(m.id)));return reply({ok:true});
   }
   return reply({error:"invalid"},400);
  }
  if(path==="/v2/signup/check"&&method==="POST"){
   if(!await rate(db,req,"signup"))return reply({error:"rate limited"},429);
   const m=await getMember(db,p.username);
   if(!await invitation(db,m,p.invite))return reply({error:"unapproved"},403);
   return reply({id:m.id,salt:m.salt,role:m.role});
  }
  if(path==="/v2/signup/complete"&&method==="POST"){
   if(!await rate(db,req,"signup"))return reply({error:"rate limited"},429);
   const m=await getMember(db,p.username);
   if(!await invitation(db,m,p.invite))return reply({error:"unapproved"},403);
   if(!tokenRE.test(p.proof||"")||!validKeyring(p.keyring))return reply({error:"invalid"},400);
   try{const pub=await crypto.subtle.importKey("spki",b64(p.keyring.publicKey),{name:"RSA-OAEP",hash:"SHA-256"},false,["encrypt"]);if(pub.algorithm.modulusLength<2048)throw Error();}catch{return reply({error:"invalid key"},400);}
   const changes=await db.prepare("UPDATE members_v2 SET verifier=?,keyring=?,invite_hash=NULL,invite_expires=NULL WHERE id=? AND verifier IS NULL AND invite_hash=? AND invite_expires>?").bind(await digest(p.proof),JSON.stringify(p.keyring),m.id,await digest(p.invite),Date.now()).run();
   return changes.meta.changes===1?reply({ok:true}):reply({error:"unapproved"},403);
  }
  if(path==="/v2/login/challenge"&&method==="POST"){
   if(!await rate(db,req,"challenge"))return reply({error:"rate limited"},429);
   const m=await getMember(db,p.username);
   return reply({salt:m?.verifier?m.salt:randomToken()});
  }
  if(path==="/v2/login"&&method==="POST"){
   if(!await rate(db,req,"login"))return reply({error:"rate limited"},429);
   const m=await getMember(db,p.username);
   if(!m?.verifier||!tokenRE.test(p.proof||"")||m.verifier!==await digest(p.proof))return reply({error:"unauthorized"},401);
   return reply({...await createSession(db,m,p.remember===true),salt:m.salt});
  }
  const m=await getSession(db,req);if(!m)return reply({error:"unauthorized"},401);
  if(path==="/v2/me"&&method==="GET")return reply({user:cleanUser(m),salt:m.salt});
  if(path==="/v2/logout"&&method==="POST"){await db.prepare("DELETE FROM sessions_v2 WHERE token_hash=?").bind(m.token_hash).run();return reply({ok:true});}
  if(path==="/v2/reauth"&&method==="POST"){
   if(!await rate(db,req,"reauth"))return reply({error:"rate limited"},429);
   if(!tokenRE.test(p.proof||"")||m.verifier!==await digest(p.proof))return reply({error:"unauthorized"},401);
   return reply({ok:true,keyring:JSON.parse(m.keyring)});
  }
  if(path==="/v2/progress"&&method==="GET"){
   const {results}=await db.prepare("SELECT deck,revision,iv,data FROM member_progress_v2 WHERE member_id=?").bind(m.id).all();return reply({records:results});
  }
  if(path==="/v2/progress"&&method==="PUT"){
   if(typeof p.deck!=="string"||!deckPattern.test(p.deck)||!Number.isSafeInteger(p.expectedRevision)||p.expectedRevision<0||p.expectedRevision>1000000000||!/^[A-Za-z0-9_-]{16}$/.test(p.iv||"")||typeof p.data!=="string"||p.data.length<22||p.data.length>32000||!/^[A-Za-z0-9_-]+$/.test(p.data))return reply({error:"invalid record"},400);
   const result=p.expectedRevision===0?await db.prepare("INSERT OR IGNORE INTO member_progress_v2(member_id,deck,revision,iv,data) VALUES (?,?,1,?,?)").bind(m.id,p.deck,p.iv,p.data).run():await db.prepare("UPDATE member_progress_v2 SET revision=revision+1,iv=?,data=? WHERE member_id=? AND deck=? AND revision=?").bind(p.iv,p.data,m.id,p.deck,p.expectedRevision).run();
   return result.meta.changes===1?reply({revision:p.expectedRevision+1}):reply({error:"conflict"},409);
  }
  if(path.startsWith("/v2/geomorph/"))return await geomorphApi(db,m,path,method,p);
  if(path.startsWith("/v2/geo/")){
   if(m.role!=="standard")return reply({error:"forbidden"},403);
   if(path==="/v2/geo/list"&&method==="GET")return reply(await geoState(db,m.id));
   if(path==="/v2/geo/results"&&method==="GET"){
    const {results}=await db.prepare("SELECT day,result FROM member_geo_v2 WHERE member_id=? AND submitted IS NOT NULL ORDER BY day").bind(m.id).all();return reply({results:results.map(r=>JSON.parse(r.result))});
   }
   if(path==="/v2/geo/reset"&&method==="POST"){await db.prepare("DELETE FROM member_geo_v2 WHERE member_id=?").bind(m.id).run();return reply({ok:true});}
   if(method!=="POST"||!Number.isSafeInteger(p.day)||p.day<1)return reply({error:"invalid"},400);
   const state=await geoState(db,m.id),day=state.days.find(d=>d.day===p.day);if(!day)return reply({error:"not available"},403);
   if(path==="/v2/geo/open"){
    await db.prepare("INSERT OR IGNORE INTO member_geo_v2(member_id,day,opened) VALUES (?,?,?)").bind(m.id,p.day,Date.now()).run();return reply(await geoState(db,m.id));
   }
   if(path==="/v2/geo/submit"){
    if(day.completed)return reply({error:"already graded"},409);
    if(!day.date||!validAnswers(p.answers))return reply({error:"invalid answers"},400);
    const reference=await db.prepare("SELECT answers FROM answer_keys_v2 WHERE day=?").bind(p.day).first();
    if(!reference)return reply({error:"answer key pending"},409);
    const key=JSON.parse(reference.answers),rows=p.answers.map((a,i)=>({number:i+1,ko:a.ko,en:a.en,correctKo:key[i].ko,correctEn:key[i].en,koScore:normalizeAnswer(a.ko)===normalizeAnswer(key[i].ko)?3:0,enScore:normalizeAnswer(a.en)===normalizeAnswer(key[i].en)?2:0}));
    const koScore=rows.reduce((n,r)=>n+r.koScore,0),enScore=rows.reduce((n,r)=>n+r.enScore,0),submitted=Date.now(),result={day:p.day,date:day.date,submitted,koScore,enScore,score:koScore+enScore,rows};
    const encrypted=await encryptMemberResult(m,result);
    const saved=await db.prepare("UPDATE member_geo_v2 SET submitted=?,result=? WHERE member_id=? AND day=? AND submitted IS NULL").bind(submitted,JSON.stringify(encrypted),m.id,p.day).run();
    return saved.meta.changes===1?reply({ok:true}):reply({error:"already graded"},409);
   }
  }
  return reply({error:"not found"},404);
 }catch{return reply({error:"storage unavailable"},503);}
}

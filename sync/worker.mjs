// Cloudflare Worker: encrypted language progress, single-owner authentication.
// Bind a D1 database as DB; set SYNC_HMAC_KEY as a Secret, not a variable.
const SITE = "https://study.sunwoos.pe.kr";
const enc = new TextEncoder();
const deckPattern = /^language-notes-v1:[1-9]\d{0,6}:(en|ja|es):(normal|reverse)$/;
const b64 = s => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const hex = b => [...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,"0")).join("");
const headers = {"Access-Control-Allow-Origin":SITE,"Access-Control-Allow-Methods":"GET, PUT, OPTIONS","Access-Control-Allow-Headers":"Content-Type, X-Study-Time, X-Study-Signature","Access-Control-Max-Age":"600","Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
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
 if(url.pathname==="/health"&&req.method==="GET")return reply({ready:!!env.DB&&!!env.SYNC_HMAC_KEY});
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

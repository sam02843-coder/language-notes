"use strict";
window.StudySyncKeys=(()=>{
 const encoder=new TextEncoder();
 const salt=Uint8Array.from("05a6f8128d1a92fd343cf8f01a77060b0968d3d9b9c8529262c12e8066063641".match(/../g),x=>parseInt(x,16));
 const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
 const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
 const hex=b=>[...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,"0")).join("");
 async function derive(password){
  const key=await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveBits"]);
  const raw=new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",salt,hash:"SHA-256",iterations:600000},key,512));
  const result={auth:b64(raw.slice(0,32)),encryption:b64(raw.slice(32))};raw.fill(0);return result;
 }
 async function importKeys(raw){
  return {auth:await crypto.subtle.importKey("raw",unb64(raw.auth),{name:"HMAC",hash:"SHA-256"},false,["sign"]),encryption:await crypto.subtle.importKey("raw",unb64(raw.encryption),"AES-GCM",false,["encrypt","decrypt"])};
 }
 async function signedHeaders(key,method,path,body=""){
  const ts=String(Date.now()),hash=hex(await crypto.subtle.digest("SHA-256",encoder.encode(body)));
  const sig=b64(await crypto.subtle.sign("HMAC",key,encoder.encode([method,path,ts,hash].join("\n"))));
  return {"X-Study-Time":ts,"X-Study-Signature":sig,"Content-Type":"application/json"};
 }
 return Object.freeze({derive,importKeys,signedHeaders,b64,unb64,encoder});
})();

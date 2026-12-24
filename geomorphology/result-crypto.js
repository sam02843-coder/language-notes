"use strict";
// Public-key encrypted grade data. The login password and unwrapped key stay in memory only.
window.GeoCrypto = (() => {
  const dataBase = new URL("data/", document.currentScript.src);
  const VERSION=1, ITERATIONS=1000000, enc=new TextEncoder(), dec=new TextDecoder();
  const loginSalt="197c041ee914c119c776a065537e92a4d7769b86e35fa47f", loginVerifier="d29f080270b5ed8212d72c0014a4363bfe7a06f7828a629ffaaade5f706d0690", loginIterations=600000;
  let activeKey=null, activeId=null, inFlight=null, keyringPromise=null;
  const grades=new Map();
  const fromHex=h=>Uint8Array.from(h.match(/.{2}/g),v=>parseInt(v,16));
  const b64=v=>{const a=new Uint8Array(v);let s="";for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
  const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const keyAAD=id=>enc.encode("geography-keyring-v1:"+id);
  const resultAAD=(id,day,source)=>enc.encode("geomorphology-result-v1:"+id+":"+day+":"+source);
  const random=n=>crypto.getRandomValues(new Uint8Array(n));
  const fingerprint=async spki=>b64(await crypto.subtle.digest("SHA-256",spki)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  async function passwordKey(password,salt,iterations){
    const base=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveKey"]);
    return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations},base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  }
  async function verifyLoginPassword(password){
    const base=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]);
    const actual=new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:fromHex(loginSalt),iterations:loginIterations},base,256));
    const expected=fromHex(loginVerifier);let diff=0;for(let i=0;i<expected.length;i++)diff|=actual[i]^expected[i];return diff===0;
  }
  async function generateKeyring(password){
    if(!await verifyLoginPassword(password))throw Error("기존 로그인 비밀번호가 올바르지 않습니다.");
    const pair=await crypto.subtle.generateKey({name:"RSA-OAEP",modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["encrypt","decrypt"]);
    const spki=await crypto.subtle.exportKey("spki",pair.publicKey);
    const pkcs8=new Uint8Array(await crypto.subtle.exportKey("pkcs8",pair.privateKey));
    const keyId=await fingerprint(spki),salt=random(32),iv=random(12);
    try{
      const aes=await passwordKey(password,salt,ITERATIONS);
      const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:keyAAD(keyId),tagLength:128},aes,pkcs8);
      return {version:VERSION,keyId,publicKey:{algorithm:"RSA-OAEP-3072-SHA256",spki:b64(spki)},privateKey:{algorithm:"AES-256-GCM",kdf:"PBKDF2-SHA256",iterations:ITERATIONS,salt:b64(salt),iv:b64(iv),ciphertext:b64(ciphertext)}};
    }finally{pkcs8.fill(0);}
  }
  async function validateKeyring(k){
    if(k?.version!==VERSION||!k.publicKey||!k.privateKey||k.publicKey.algorithm!=="RSA-OAEP-3072-SHA256"||k.privateKey.algorithm!=="AES-256-GCM"||k.privateKey.kdf!=="PBKDF2-SHA256"||k.privateKey.iterations!==ITERATIONS||unb64(k.privateKey.salt).length!==32||unb64(k.privateKey.iv).length!==12||!k.privateKey.ciphertext)throw Error("암호화 키 파일 형식 오류");
    const spki=unb64(k.publicKey.spki);
    if(await fingerprint(spki)!==k.keyId)throw Error("암호화 키 식별자 불일치");
    const pub=await crypto.subtle.importKey("spki",spki,{name:"RSA-OAEP",hash:"SHA-256"},false,["encrypt"]);
    if(pub.algorithm.modulusLength!==3072)throw Error("암호화 공개키 형식 오류");
    return k;
  }
  async function getKeyring(){
    if(!keyringPromise)keyringPromise=(async()=>{
      const res=await fetch(new URL("../../geography/data/result-keyring.json",dataBase),{cache:"no-store"});
      if(res.status===404)return null;
      if(!res.ok)throw Error("암호화 키를 불러오지 못했습니다.");
      return validateKeyring(await res.json());
    })().catch(e=>{keyringPromise=null;throw e;});
    return keyringPromise;
  }
  async function unlockWithKeyring(k,password){
    await validateKeyring(k);
    const p=k.privateKey,aes=await passwordKey(password,unb64(p.salt),p.iterations);
    const raw=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(p.iv),additionalData:keyAAD(k.keyId),tagLength:128},aes,unb64(p.ciphertext)));
    try{
      const key=await crypto.subtle.importKey("pkcs8",raw,{name:"RSA-OAEP",hash:"SHA-256"},false,["decrypt"]);
      // Ensure the encrypted private key corresponds to the public key, not merely a valid unrelated key.
      const pub=await crypto.subtle.importKey("spki",unb64(k.publicKey.spki),{name:"RSA-OAEP",hash:"SHA-256"},false,["encrypt"]);
      const probe=random(32);
      const encrypted=await crypto.subtle.encrypt({name:"RSA-OAEP"},pub,probe);
      const check=new Uint8Array(await crypto.subtle.decrypt({name:"RSA-OAEP"},key,encrypted));
      if(probe.some((v,i)=>v!==check[i]))throw Error("공개키와 개인키 불일치");
      return key;
    }finally{raw.fill(0);}
  }
  async function unlock(password){
    if(activeKey)return true;
    if(inFlight)return inFlight;
    inFlight=(async()=>{const k=await getKeyring();if(!k)return false;activeKey=await unlockWithKeyring(k,password);activeId=k.keyId;return true;})();
    try{return await inFlight;}finally{inFlight=null;}
  }
  async function ready(){if(inFlight){try{await inFlight;}catch{}}return !!activeKey;}
  async function decryptEnvelope(envelope,key,expectedId,day,sourceDay){
    if(envelope?.version!==VERSION||envelope.algorithm!=="RSA-OAEP-256+A256GCM"||envelope.keyId!==expectedId||envelope.day!==day||envelope.sourceDay!==sourceDay||unb64(envelope.iv).length!==12)throw Error("게시 결과의 형식 또는 회차가 일치하지 않습니다.");
    const raw=new Uint8Array(await crypto.subtle.decrypt({name:"RSA-OAEP"},key,unb64(envelope.wrappedKey)));
    try{if(raw.length!==32)throw Error("암호화 키 길이 오류");
      const aes=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["decrypt"]);
      const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(envelope.iv),additionalData:resultAAD(expectedId,day,sourceDay),tagLength:128},aes,unb64(envelope.ciphertext));
      return JSON.parse(dec.decode(plain));
    }finally{raw.fill(0);}
  }
  async function readResult(d){
    if(!await ready())throw Error("RESULT_LOCKED");
    if(!/^day-\d{3,}-result\.enc\.json$/.test(d.resultFile))throw Error("결과 파일 경로 오류");
    const res=await fetch(new URL(d.resultFile,dataBase),{cache:"no-store"});
    if(!res.ok)throw Error("암호화 채점 결과를 불러오지 못했습니다.");
    const grade=await decryptEnvelope(await res.json(),activeKey,activeId,d.day,d.sourceDay);
    return grade;
  }
  function rememberGrade(day,result){grades.set(day,result);}
  function cachedGrade(day){return grades.get(day)||null;}
  function lock(){activeKey=null;activeId=null;grades.clear();}
  return {verifyLoginPassword,generateKeyring,validateKeyring,getKeyring,unlockWithKeyring,unlock,ready,decryptEnvelope,readResult,rememberGrade,cachedGrade,lock};
})();

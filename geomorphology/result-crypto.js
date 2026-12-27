"use strict";
// Public-key encrypted grade data. A remembered owner session may keep a non-extractable private CryptoKey in IndexedDB.
window.GeoCrypto = (() => {
  const dataBase = new URL("data/", document.currentScript.src);
  const VERSION=1, ITERATIONS=1000000, enc=new TextEncoder(), dec=new TextDecoder();
  const loginSalt="197c041ee914c119c776a065537e92a4d7769b86e35fa47f", loginVerifier="d29f080270b5ed8212d72c0014a4363bfe7a06f7828a629ffaaade5f706d0690", loginIterations=600000;
  let activeKey=null, activeId=null, activeSession=null, inFlight=null, restoreFlight=null, keyringPromise=null, epoch=0;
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
  const owner=()=>window.StudyAuth?.currentUser()?.role==="admin";
  const savedSession=create=>window.StudyAuth?.ownerGradeSession(create)||null;
  const validPrivateKey=k=>k?.type==="private"&&k.extractable===false&&k.algorithm?.name==="RSA-OAEP"&&k.algorithm.modulusLength===3072&&k.algorithm.hash?.name==="SHA-256"&&k.usages.includes("decrypt");
  async function unlock(password){
    if(!owner())return false;
    if(activeKey&&(!activeSession||activeSession===savedSession()))return true;
    if(inFlight)return inFlight;
    const generation=epoch;
    const task=(async()=>{
      const k=await getKeyring();if(!k)return false;
      const privateKey=await unlockWithKeyring(k,password);
      if(generation!==epoch||!owner())return false;
      const session=savedSession(true);
      activeKey=privateKey;activeId=k.keyId;activeSession=session;
      if(session){
        try{await window.StudyGradeKeys?.put("owner",{session,keyId:k.keyId,privateKey});}catch{/* Memory-only fallback */}
      }
      return generation===epoch&&owner()&&(!session||session===savedSession());
    })();
    inFlight=task;
    try{return await task;}finally{if(inFlight===task)inFlight=null;}
  }
  async function ready(){
    if(!owner()){lock();return false;}
    if(inFlight){try{await inFlight;}catch{}}
    if(!owner())return false;
    if(activeKey&&(!activeSession||activeSession===savedSession()))return true;
    const session=savedSession();if(!session)return false;
    if(restoreFlight)return restoreFlight;
    const generation=epoch;
    const task=(async()=>{
      try{
        const stored=await window.StudyGradeKeys?.get("owner");
        if(stored?.session!==session||!validPrivateKey(stored.privateKey))return false;
        const k=await getKeyring();
        if(!k||stored.keyId!==k.keyId||generation!==epoch||!owner()||savedSession()!==session)return false;
        activeKey=stored.privateKey;activeId=k.keyId;activeSession=session;
        return true;
      }catch{return false;}
    })();
    restoreFlight=task;
    try{return await task;}finally{if(restoreFlight===task)restoreFlight=null;}
  }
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
    const generation=epoch,key=activeKey,id=activeId;
    const res=await fetch(new URL(d.resultFile,dataBase),{cache:"no-store"});
    if(!res.ok)throw Error("암호화 채점 결과를 불러오지 못했습니다.");
    const grade=await decryptEnvelope(await res.json(),key,id,d.day,d.sourceDay);
    if(generation!==epoch||!owner()||(activeSession&&activeSession!==savedSession()))throw Error("RESULT_LOCKED");
    return grade;
  }
  async function readReport(d){
    if(!await ready())throw Error("RESULT_LOCKED");
    if(!Number.isSafeInteger(d.day)||d.day<1||d.sourceDay!==d.day)throw Error("회차 오류");
    const generation=epoch,key=activeKey,id=activeId;
    const res=await fetch(new URL("day-"+String(d.day).padStart(3,"0")+"-report.enc.json",dataBase),{cache:"no-store"});
    if(res.status===404)return null;
    if(!res.ok)throw Error("암호화 총평 자료를 불러오지 못했습니다.");
    const report=await decryptEnvelope(await res.json(),key,id,d.day,d.sourceDay);
    if(generation!==epoch||!owner()||(activeSession&&activeSession!==savedSession()))throw Error("RESULT_LOCKED");
    if(report?.kind!=="geomorph-report"||report.version!==1||report.day!==d.day||report.sourceDay!==d.sourceDay)throw Error("총평 자료 형식 오류");
    return report;
  }
  function rememberGrade(day,result){grades.set(day,result);}
  function cachedGrade(day){return owner()&&(!activeSession||activeSession===savedSession())?grades.get(day)||null:null;}
  function lock(){epoch++;activeKey=null;activeId=null;activeSession=null;inFlight=null;restoreFlight=null;grades.clear();}
  return {verifyLoginPassword,generateKeyring,validateKeyring,getKeyring,unlockWithKeyring,unlock,ready,decryptEnvelope,readResult,readReport,rememberGrade,cachedGrade,lock};
})();

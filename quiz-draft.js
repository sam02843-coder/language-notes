"use strict";
window.QuizDraft=(()=>{
 const enc=new TextEncoder(),label="답안 임시저장 ↻",pending="저장 중… ↻";
 const b64=bytes=>{const a=new Uint8Array(bytes);let s="";for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");};
 const unb64=StudySyncKeys.unb64;
 const who=()=>StudyAuth.currentUser();
 const identity=u=>u?.role==="admin"?"legacy-owner":u?.id;
 const isAllowed=u=>u?.role==="admin"||u?.role==="standard";
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const digest=async a=>b64(await crypto.subtle.digest("SHA-256",enc.encode(JSON.stringify(a))));
 function normalize(scope,a){
  const n=scope==="geography"?20:10;
  return Array.from({length:n},(_,i)=>{const x=a?.[i]||{},str=v=>typeof v==="string"?v:"",method=x.method==="자료 참고"?"자료 참고":"자력 인출";
   return scope==="geography"?(who()?.role==="admin"?{ko:str(x.ko),en:str(x.en),method}:{ko:str(x.ko),en:str(x.en)}):{answer:str(x.answer),method};
  });
 }
 function passwordDialog(){
  return new Promise((resolve,reject)=>{
   const d=document.createElement("dialog");d.className="draft-password-dialog";
   d.innerHTML='<form class="geo-login-fields"><p>사용자 정보 보호를 위해 비밀번호를 한번 더 입력해주세요.</p><label class="geo-login-label">Password<input type="password" autocomplete="current-password" required></label><p role="status"></p><div class="quiz-actions"><button type="submit" class="quiz-button primary">확인</button><button type="button" class="quiz-button">취소</button></div></form>';
   const form=d.querySelector("form"),input=form.querySelector("input"),status=form.querySelector('[role="status"]'),[submit,cancel]=form.querySelectorAll("button");
   let done=false;const close=(value,error)=>{if(done)return;done=true;input.value="";if(d.open)d.close();d.remove();error?reject(error):resolve(value);};
   cancel.onclick=()=>close(null,Error("cancelled"));d.addEventListener("cancel",e=>{e.preventDefault();close(null,Error("cancelled"));});
   form.onsubmit=async e=>{e.preventDefault();if(submit.disabled)return;const password=input.value;input.value="";submit.disabled=true;cancel.disabled=true;status.textContent="비밀번호 확인 중…";try{const key=await StudySync.draftCredentials(password);if(!key?.encryption)throw Error();close(key);}catch{status.textContent="비밀번호 또는 연결 상태를 확인해주세요.";submit.disabled=false;cancel.disabled=false;input.focus();}};
   document.body.append(d);try{d.showModal();}catch{close(null,Error("로그인을 다시 해주세요."));}
  });
 }
 async function open(scope,day,local){
  const account=who(),id=identity(account),admin=account?.role==="admin",path="/v2/"+(admin?"admin/":"")+"drafts/"+scope+"/"+day,metaKey="quiz-draft-meta:v1:"+id+":"+scope+":"+day;
  let revision=0,loaded=false,key=null,remote=null,saving=false,initialError=null;
  const localAnswers=normalize(scope,local);
  const stillCurrent=()=>isAllowed(who())&&identity(who())===id&&who()?.role===account.role;
  function assertAccount(){if(!stillCurrent())throw Error("로그인 상태를 다시 확인해주세요.");}
  const aad=rev=>enc.encode("study-quiz-draft-v1\n"+id+"\n"+scope+"\n"+day+"\n"+rev);
  const getMeta=()=>{try{return JSON.parse(localStorage.getItem(metaKey)||"null");}catch{return null;}};
  function setMeta(value){try{localStorage.setItem(metaKey,JSON.stringify(value));}catch{}}
  async function request(method,payload){
   assertAccount();const body=payload===undefined?undefined:JSON.stringify(payload);
   const headers=admin?await StudySyncKeys.signedHeaders(key.auth,method,path,body||""):{"Content-Type":"application/json",Authorization:"Bearer "+StudyMembers.session()?.token};
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
   try{const r=await fetch(STUDY_SYNC_ENDPOINT+path,{method,headers,body,cache:"no-store",credentials:"omit",signal:controller.signal});
    const data=await r.json();assertAccount();if(!r.ok){const e=Error(data.error||"연결 오류");e.status=r.status;throw e;}return data;
   }finally{clearTimeout(timeout);}
  }
  async function pull(){
   const data=await request("GET");const row=data.record;
   if(row===null){revision=0;remote=null;loaded=true;return;}
   if(!row||!Number.isSafeInteger(row.revision)||row.revision<1||typeof row.iv!=="string"||typeof row.data!=="string")throw Error("임시 답안 형식 오류");
   const bytes=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(row.iv),additionalData:aad(row.revision)},key.encryption,unb64(row.data));
   const raw=JSON.parse(new TextDecoder().decode(bytes));
   if(!Array.isArray(raw)||raw.length!==(scope==="geography"?20:10))throw Error("임시 답안 형식 오류");
   revision=row.revision;remote=normalize(scope,raw);loaded=true;
  }
  let answers=localAnswers;
  try{
   assertAccount();key=await StudySync.draftCredentials();
   if(!key?.encryption)throw Error("password");
   await pull();
   if(remote){
    const meta=getMeta(),hasLocal=Array.isArray(local)&&local.some(x=>x?.ko||x?.en||x?.answer||x?.method==="자료 참고");
    const localSynced=meta?.hash===await digest(localAnswers)&&meta?.revision>0;
    if((hasLocal||meta?.pending)&&!localSynced&&!same(localAnswers,remote)){
     if(confirm("이 기기의 임시 답안과 서버 저장본이 다릅니다. 서버에 저장된 답안을 불러올까요?"))answers=remote;
    }else answers=remote;
   }
  }catch(e){initialError=e;loaded=false;}
  function attach(button,read,saveLocal){
   if(!button)return;
   button.textContent=label;button.setAttribute("aria-live","polite");
   if(initialError){button.title="임시 답안 불러오기 실패. 버튼에서 다시 시도할 수 있습니다.";const note=document.createElement("p");note.className="draft-load-note";note.setAttribute("role","status");note.textContent="저장된 임시 답안을 불러오지 못했습니다. 연결 상태를 확인하고 임시저장 버튼을 눌러 다시 시도해주세요.";button.parentElement.after(note);}
   let timer;
   button.onclick=async()=>{
    if(saving)return;
    saving=true;clearTimeout(timer);button.disabled=true;button.textContent=pending;
    const snapshot=normalize(scope,read());let localSaved=false;
    try{
     assertAccount();
     const hash=await digest(snapshot);
     // A local fallback is written only when explicitly saving.
     localSaved=saveLocal(snapshot)!==false;setMeta({pending:true,hash});
     if(!key?.encryption)key=await passwordDialog();
     if(!loaded){await pull();if(remote&&!same(snapshot,remote)&&!confirm("서버에 다른 임시 답안이 있습니다. 현재 화면의 답안으로 덮어쓸까요?")){alert("서버 답안을 사용하려면 회차를 다시 열어주세요.");return;}}
     const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(revision+1)},key.encryption,enc.encode(JSON.stringify(snapshot)));
     const payload={expectedRevision:revision,iv:b64(iv),data:b64(data)};
     if(payload.data.length>60000)throw Error("답안이 너무 깁니다.");
     const r=await request("PUT",payload);
     if(r.revision!==revision+1)throw Error("저장 확인 실패");
     revision=r.revision;remote=snapshot;setMeta({revision,hash});initialError=null;button.title="";button.parentElement.nextElementSibling?.matches(".draft-load-note")&&button.parentElement.nextElementSibling.remove();button.textContent="임시저장 완료 ↻";
    }catch(e){
     if(e.status===409){loaded=false;alert("다른 기기의 임시 답안이 변경되었거나 이미 제출된 회차입니다. 저장 상태를 확인한 뒤 다시 시도해주세요.");}
     else if(e.message!=="cancelled"){loaded=false;alert(localSaved?"이 기기에 임시 답안을 저장했습니다. 서버 동기화는 완료하지 못했습니다. 연결 상태를 확인하고 다시 시도해주세요.":"서버에 임시 답안을 저장하지 못했습니다. 작성한 답안은 화면에 남아 있습니다. 연결 상태를 확인하고 다시 시도해주세요.");}
     button.textContent=label;
    }finally{saving=false;button.disabled=false;if(button.textContent===pending)button.textContent=label;timer=setTimeout(()=>{if(!saving)button.textContent=label;},1800);}
   };
  }
  return {answers,attach};
 }
 function heading(title,date,badge,klass=""){
  return '<div class="quiz-heading quiz-heading-with-draft"><h1>'+title+'</h1><span class="day-status '+klass+'">'+badge+'</span><p>'+date+'</p><button type="button" class="quiz-draft-button" id="quiz-draft-save">'+label+'</button></div>';
 }
 return Object.freeze({open,heading,passwordDialog});
})();

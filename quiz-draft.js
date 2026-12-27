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
 function normalize(scope,a,day){
  const n=scope==="geography"?20:day>=4?18:10;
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

 // Every answer screen has one save queue. Timers, manual saves and hash/history
 // navigation use the same queue; a submitted or removed screen cannot write again.
 let active=null,leaving=null,noticeText="";
 function track({button,form,read,persist,initialDirty=false}){
  const hash=location.hash,owner=who(),id=identity(owner);
  const current=()=>isAllowed(who())&&identity(who())===id&&who()?.role===owner.role;
  const signature=value=>JSON.stringify(value);
  let synced=initialDirty?null:signature(read()),tail=Promise.resolve({safe:true}),running=0,lastQueued=null,paused=false,finished=false,timer=null,reset=null,departing=false,pausedWait=null,releasePause=null;
  const start=()=>{clearInterval(timer);if(!finished&&!paused&&!departing)timer=setInterval(()=>{if(button.isConnected&&current()&&location.hash===hash)save(false);},60000);};
  function display(text,title=""){if(!button.isConnected)return;clearTimeout(reset);button.textContent=text;button.title=title;}
  function save(manual=false,force=false){
   if(finished||!current()||(!force&&(paused||departing)))return tail;
   const snapshot=JSON.parse(signature(read())),sig=signature(snapshot);
   if(running&&lastQueued===sig)return tail;
   if(!manual&&!running&&sig===synced)return Promise.resolve({safe:true,synced:true});
   running++;lastQueued=sig;button.disabled=true;display(manual?pending:"자동 저장 중… ↻");
   tail=tail.then(async()=>{
    if(finished||!current())return {safe:false};
    if(!manual&&sig===synced)return {safe:true,synced:true};
    let result;
    try{result=await persist(snapshot,manual);}catch(e){result={safe:false,message:e?.message||"임시저장 실패"};}
    if(result.synced){synced=sig;display("임시저장 완료 ↻","암호화된 답안을 서버에 저장했습니다.");reset=setTimeout(()=>{if(!running&&!finished)display(label);},2500);}
    else if(result.safe)display("기기 저장 · 동기화 대기 ↻",result.message||"이 기기에 저장했습니다. 서버 동기화는 대기 중입니다.");
    else display("임시저장 실패 ↻",result.message||"저장하지 못했습니다. 다시 시도해주세요.");
    if(manual&&!result.synced&&result.message&&button.isConnected)alert(result.message);
    return result;
   }).catch(()=>({safe:false})).finally(()=>{running--;if(!running&&!finished&&!paused){button.disabled=false;lastQueued=null;}});
   return tail;
  }
  const controller={
   hash,form,
   async depart(){departing=true;clearInterval(timer);if(form)form.inert=true;
    // Even if an earlier timed save is still running, queue the latest snapshot.
    if(pausedWait)await pausedWait;
    const result=finished?{safe:true,synced:true}:await save(false,true);
    if(!result.safe&&current()&&button.isConnected){departing=false;if(form)form.inert=false;start();return false;}
    if(result.safe&&!result.synced&&result.message)noticeText=result.message;
    controller.finish();return true;
   },
   async pause(){if(!paused){paused=true;pausedWait=new Promise(resolve=>{releasePause=resolve;});}clearInterval(timer);await tail;},
   resume(){paused=false;releasePause?.();pausedWait=null;releasePause=null;if(finished||departing)return;button.disabled=false;start();},
   flush(){return save(false,true);},
   finish(){finished=true;releasePause?.();pausedWait=null;releasePause=null;clearInterval(timer);clearTimeout(reset);if(active===controller)active=null;}
  };
  if(active)active.finish();active=controller;
  button.textContent=label;button.setAttribute("aria-live","polite");button.onclick=()=>save(true);
  start();return controller;
 }
 async function leave(){
  if(leaving)return leaving;
  const controller=active;if(!controller)return true;
  leaving=(async()=>{const ok=await controller.depart();if(!ok&&active===controller){
    // Stay on the answer screen rather than silently losing an unsaved answer.
    history.replaceState(history.state,"",location.pathname+location.search+controller.hash);
    alert("답안을 임시저장하지 못했습니다. 연결 상태를 확인하거나 임시저장 버튼을 눌러 다시 시도해주세요.");
   }return ok;})().finally(()=>{leaving=null;});
  return leaving;
 }
 function notice(app){if(!noticeText)return;const p=document.createElement("p");p.className="quiz-notice";p.setAttribute("role","status");p.textContent=noticeText;noticeText="";app.prepend(p);}
 async function open(scope,day,local){
  const account=who(),id=identity(account),admin=account?.role==="admin",path="/v2/"+(admin?"admin/":"")+"drafts/"+scope+"/"+day,metaKey="quiz-draft-meta:v1:"+id+":"+scope+":"+day;
  let revision=0,loaded=false,key=null,remote=null,initialError=null,conflict=false;
  const localAnswers=normalize(scope,local,day);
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
   if(!Array.isArray(raw)||raw.length!==(scope==="geography"?20:day>=4?18:10))throw Error("임시 답안 형식 오류");
   revision=row.revision;remote=normalize(scope,raw,day);loaded=true;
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
  function attach(button,read,saveLocal,form){
   if(!button)return null;
   if(initialError){const note=document.createElement("p");note.className="draft-load-note";note.setAttribute("role","status");note.textContent="서버 임시 답안 확인이 필요합니다. 자동저장은 기기에 보관하고, 서버 충돌이나 인증 문제가 있으면 임시저장 버튼에서 해결할 수 있습니다.";button.parentElement.after(note);}
   const initialDirty=Array.isArray(local)&&(!loaded||!remote||!same(answers,remote));
   async function persist(snapshot,manual){
    let localSaved=false;
    try{
     assertAccount();const hash=await digest(snapshot);
     localSaved=saveLocal(snapshot)!==false; if(localSaved)setMeta({pending:true,hash});
     if(!key?.encryption)key=await StudySync.draftCredentials();
     if(!key?.encryption){if(!manual)throw Error("비밀번호 확인이 필요합니다.");key=await passwordDialog();}
     if(!loaded){const previous=remote;await pull();if(remote&&!same(snapshot,remote)&&(!previous||!same(previous,remote)))conflict=true;}
     if(conflict&&remote&&!same(snapshot,remote)){
      if(!manual)throw Error("다른 기기의 답안과 충돌합니다. 임시저장 버튼에서 확인해주세요.");
      if(!confirm("서버에 다른 임시 답안이 있습니다. 현재 화면의 답안으로 덮어쓸까요?"))return {safe:localSaved,synced:false,message:localSaved?"서버 답안을 덮어쓰지 않았습니다. 기기의 답안을 보관했습니다.":"서버 답안을 덮어쓰지 않았고 기기 저장에도 실패했습니다."};
     }
     conflict=false;
     if(remote&&same(snapshot,remote)){if(localSaved)setMeta({revision,hash});const note=button.parentElement?.nextElementSibling;if(note?.matches(".draft-load-note"))note.remove();return {safe:true,synced:true};}
     const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(revision+1)},key.encryption,enc.encode(JSON.stringify(snapshot)));
     const payload={expectedRevision:revision,iv:b64(iv),data:b64(data)};
     if(payload.data.length>60000)throw Error("답안이 너무 깁니다.");
     const r=await request("PUT",payload);if(r.revision!==revision+1)throw Error("저장 확인 실패");
     revision=r.revision;remote=snapshot;if(localSaved)setMeta({revision,hash});initialError=null;
     const note=button.parentElement?.nextElementSibling;if(note?.matches(".draft-load-note"))note.remove();
     return {safe:true,synced:true};
    }catch(e){
     if(e.status===409){loaded=false;conflict=true;}
     else if(e.message!=="cancelled")loaded=false;
     const message=e.status===409||conflict?"다른 기기의 답안과 충돌했거나 이미 제출된 회차입니다. 임시저장 버튼에서 확인해주세요.":e.message==="cancelled"?"비밀번호 확인을 취소했습니다.":"서버 동기화를 완료하지 못했습니다. 연결 상태나 인증을 확인해주세요.";
     return {safe:localSaved,synced:false,message:(localSaved?"이 기기에 임시 답안을 저장했습니다. ":"답안을 저장하지 못했습니다. ")+message};
    }
   }
   return track({button,form,read:()=>normalize(scope,read(),day),persist,initialDirty});
  }
  return {answers,attach};
 }
 function heading(title,date,badge,klass=""){
  return '<div class="quiz-heading quiz-heading-with-draft"><h1>'+title+'</h1><span class="day-status '+klass+'">'+badge+'</span><p>'+date+'</p><button type="button" class="quiz-draft-button" id="quiz-draft-save">'+label+'</button></div>';
 }
 return Object.freeze({open,heading,passwordDialog,track,leave,notice});
})();


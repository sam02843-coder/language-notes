"use strict";
(()=>{
 const sitekey="0x4AAAAAAG_5Yj1A7bSNs7sa",endpoint="https://study-contact.sam02843.workers.dev/contact";
 const status=document.getElementById("contact-status"),widget=document.getElementById("contact-widget"),retry=document.getElementById("contact-retry"),mail=document.getElementById("contact-mail");
 let id=null,generation=0,timeout=null,clearTimer=null,loaded=false;
 const clearMail=()=>{mail.hidden=true;mail.removeAttribute("href");};
 function fail(message){status.textContent=message;retry.hidden=false;clearMail();}
 async function verified(token,run){
  if(run!==generation)return;
  status.textContent="인증 결과를 확인하고 있습니다…";
  try{
   const result=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(12000)});
   if(run!==generation)return;
   if(!result.ok)throw new Error("verification failed");
   const {email}=await result.json();if(run!==generation)return;
   if(typeof email!=="string"||!/^[^\s@?&#:]+@[^\s@?&#:]+\.[^\s@?&#:]+$/.test(email))throw new Error("invalid response");
   window.turnstile.remove(id);id=null;widget.hidden=true;
   status.textContent="인증이 완료되었습니다. 메일 앱이 열리지 않으면 아래 버튼을 눌러 주세요.";
   mail.href="mailto:"+email+"?subject="+encodeURIComponent("[학습 노트] 사이트 문의");
   mail.hidden=false;
   clearTimeout(clearTimer);clearTimer=setTimeout(()=>{clearMail();fail("인증 시간이 만료되었습니다. 다시 인증해 주세요.");},300000);
   try{window.location.href=mail.href;}catch{}
  }catch{if(run===generation)fail("인증을 확인하지 못했습니다. 다시 시도해 주세요.");}
 }
 function render(){
  if(!window.turnstile){fail("인증 서비스를 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요.");return;}
  if(id!==null){window.turnstile.remove(id);id=null;}
  clearTimeout(clearTimer);clearMail();retry.hidden=true;widget.hidden=false;status.textContent="보안 인증을 진행하고 있습니다…";
  const run=++generation;
  id=window.turnstile.render(widget,{sitekey,action:"contact",theme:"light",size:"flexible",language:"ko",callback:token=>verified(token,run),"error-callback":()=>{if(run===generation)fail("보안 인증이 실패했습니다. 다시 시도해 주세요.");},"expired-callback":()=>{if(run===generation)fail("인증 시간이 만료되었습니다. 다시 인증해 주세요.");},"timeout-callback":()=>{if(run===generation)fail("인증 시간이 초과되었습니다. 다시 시도해 주세요.");}});
 }
 function load(){
  if(loaded){render();return;}
  retry.hidden=true;status.textContent="보안 인증을 불러오는 중…";
  const script=document.createElement("script");window.studyContactTurnstileReady=()=>{if(loaded)return;loaded=true;clearTimeout(timeout);try{render();}catch{fail("보안 인증을 시작하지 못했습니다. 다시 시도해 주세요.");}};
  script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=studyContactTurnstileReady&render=explicit";script.async=true;
  script.onerror=()=>{script.remove();clearTimeout(timeout);fail("보안 인증을 불러올 수 없습니다. 다시 시도해 주세요.");};
  timeout=setTimeout(()=>{if(!loaded){script.remove();fail("보안 인증을 불러올 수 없습니다. 다시 시도해 주세요.");}},16000);
  document.head.append(script);
 }
 retry.addEventListener("click",load);
 load();
})();
"use strict";
(()=>{
 const $=id=>document.getElementById(id);let keys=null;
 $("setup").addEventListener("submit",async e=>{
  e.preventDefault();const password=$("password").value;$("password").value="";$("message").textContent="확인 중…";$("out").hidden=true;keys=null;$("secret").value="";
  try{
   if(!await GeoCrypto.verifyLoginPassword(password))throw Error("비밀번호가 올바르지 않습니다.");
   const raw=await StudySyncKeys.derive(password);keys=await StudySyncKeys.importKeys(raw);$("secret").value=raw.auth;$("out").hidden=false;$("message").textContent="인증 키를 생성했습니다.";
  }catch(e){$("message").textContent=e.message||"키를 생성하지 못했습니다.";}
 });
 $("copy").addEventListener("click",async()=>{try{await navigator.clipboard.writeText($("secret").value);$("message").textContent="복사했습니다. Cloudflare Secret에 붙여넣으세요.";}catch{$("secret").select();$("message").textContent="선택된 키를 복사하세요.";}});
 $("test").addEventListener("click",async()=>{
  const status=$("test-message");status.textContent="연결 확인 중…";
  try{
   if(!keys)throw Error("인증 키를 먼저 생성하세요.");
   const u=new URL($("endpoint").value);
   if(u.protocol!=="https:"||!u.hostname.endsWith(".workers.dev")||u.username||u.password)throw Error("HTTPS workers.dev 주소를 입력하세요.");
   const path="/v1/progress",headers=await StudySyncKeys.signedHeaders(keys.auth,"GET",path);
   const r=await fetch(u.origin+path,{headers,cache:"no-store"});if(!r.ok)throw Error("연결 실패 ("+r.status+"): Secret과 DB 바인딩을 확인하세요.");
   const result=await r.json();if(!Array.isArray(result.records))throw Error("서버 응답 형식이 올바르지 않습니다.");
   status.textContent="연결 성공! Worker 주소만 ChatGPT에 알려주세요.";
  }catch(e){status.textContent=e.message||"연결할 수 없습니다.";}
 });
})();

"use strict";
(async()=>{
  const form=document.getElementById("key-setup-form"),pw=document.getElementById("setup-password"),confirm=document.getElementById("setup-confirm"),submit=document.getElementById("setup-submit"),status=document.getElementById("setup-status"),download=document.getElementById("setup-download"),save=document.getElementById("setup-save");
  let busy=false;
  try{
    if(!window.crypto?.subtle)throw Error("HTTPS에서 접속하세요.");
    if(await GeoCrypto.getKeyring()){status.textContent="이미 암호화 키가 설정되어 있습니다. 새 키를 만들면 기존 결과를 열 수 없으므로 다시 설정하지 않습니다.";form.hidden=true;return;}
    status.textContent="기존 비밀번호로 암호화 키를 생성하세요.";submit.disabled=false;
  }catch(e){status.textContent="설정을 확인할 수 없습니다. "+e.message;return;}
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(busy)return;
    if(pw.value!==confirm.value){status.textContent="비밀번호 확인이 일치하지 않습니다.";return;}
    busy=true;submit.disabled=true;status.textContent="이 기기에서 암호화 키 생성 중…";
    const password=pw.value;pw.value="";confirm.value="";
    try{
      const keyring=await GeoCrypto.generateKeyring(password);
      await GeoCrypto.unlockWithKeyring(keyring,password);
      const blob=new Blob([JSON.stringify(keyring,null,2)+"\n"],{type:"application/json"});
      save.href=URL.createObjectURL(blob);download.hidden=false;form.hidden=true;
      status.textContent="생성 완료. 파일을 내려받아 퀴즈 채팅에 첨부하세요.";
      save.click();
    }catch(e){status.textContent=e.message||"키 생성에 실패했습니다.";submit.disabled=false;busy=false;pw.focus();}
  });
})();
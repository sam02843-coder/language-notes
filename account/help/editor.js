"use strict";
(() => {
 const $=id=>document.getElementById(id),status=$("help-editor-status"),unlock=$("help-unlock"),form=$("help-editor"),input=$("help-text"),save=form.querySelector("button"),password=$("help-password");
 const isAdmin=()=>StudyAuth.currentUser()?.id==="legacy-owner"&&StudyAuth.currentUser()?.role==="admin"&&!StudyMembers.user();
 let revision=null,busy=false;
 if(!isAdmin()){status.textContent="권한이 없습니다.";return;}
 async function load(){
  if(!isAdmin())throw Error("권한이 없습니다.");
  const data=StudyHelp.normalize(await StudySync.adminRequest("/v2/admin/help"));
  revision=data.revision;input.value=data.content;unlock.hidden=true;form.hidden=false;status.textContent="";
 }
 function report(e){
  if(e.status===404)status.textContent="도움말 편집 기능의 서버 배포가 필요합니다.";
  else if(e.status===401||e.status===undefined){unlock.hidden=false;status.textContent="관리자 비밀번호를 확인해 주세요.";}
  else status.textContent="도움말을 불러오지 못했습니다.";
 }
 unlock.onsubmit=async e=>{
  e.preventDefault();if(busy||!isAdmin())return;busy=true;const btn=unlock.querySelector("button");btn.disabled=true;
  const pw=password.value;password.value="";status.textContent="비밀번호 확인 중…";
  try{await StudySync.unlock(pw);await load();}catch(err){if(err.status===404)report(err);else status.textContent="비밀번호 또는 서버 연결을 확인해 주세요.";}
  finally{busy=false;btn.disabled=false;}
 };
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||revision===null||!isAdmin())return;
  const content=input.value.trim();if(!content||content.length>12000)return;
  busy=true;save.disabled=true;input.readOnly=true;status.textContent="저장 중…";
  try{
   const result=await StudySync.adminRequest("/v2/admin/help","PUT",{content,expectedRevision:revision});
   if(result.revision!==revision+1)throw Error();
   revision=result.revision;status.textContent="저장되었습니다.";
  }catch(err){
   status.textContent=err.status===409?"다른 기기에서 도움말이 수정되었습니다. 작성한 내용을 복사한 뒤 새로고침해 주세요.":err.status===401?"관리자 인증이 만료되었습니다. 작성한 내용을 복사한 뒤 다시 로그인해 주세요.":"저장하지 못했습니다. 다시 시도해 주세요.";
  }finally{busy=false;save.disabled=false;input.readOnly=false;}
 };
 load().catch(report);
})();

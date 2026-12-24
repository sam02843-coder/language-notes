"use strict";
(()=>{const $=id=>document.getElementById(id),form=$("signup"),msg=$("feedback"),invite=new URLSearchParams(location.hash.slice(1)).get("invite")||"";
const unapproved="승인되지 않은 사용자입니다. username을 다시 확인해주세요.";
form.addEventListener("submit",async e=>{e.preventDefault();let pw=$("password").value;if(pw.length<4){msg.textContent="비밀번호는 4자 이상으로 설정해주세요.";return;}if(pw!==$("confirm").value){msg.textContent="password가 일치하지 않습니다. 다시 확인해주세요.";return;}const button=form.querySelector("button");if(button.disabled)return;button.disabled=true;msg.textContent="가입 처리 중…";try{await StudyMembers.signup($("username").value.trim(),pw,invite);form.reset();history.replaceState(null,"",location.pathname);form.hidden=true;$("done").hidden=false;}catch(e){msg.textContent=e.status===403?unapproved:e.status===429?"잠시 후 다시 시도해주세요.":"가입할 수 없습니다. 다시 시도해주세요.";}finally{button.disabled=false;pw="";}});
if(!invite)msg.textContent=unapproved+" 관리자에게 받은 가입 링크를 열어주세요.";
})();
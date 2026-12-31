"use strict";
(() => {
  // This is a client-side display lock, not server-side authentication.
  // The verifier is public by design; never store credentials or private data here.
  const USERNAME = "sanu";
  const SALT = "197c041ee914c119c776a065537e92a4d7769b86e35fa47f";
  const VERIFIER = "d29f080270b5ed8212d72c0014a4363bfe7a06f7828a629ffaaade5f706d0690";
  const ITERATIONS = 600000;
  const STATE_KEY = "geo-quiz-screen-lock:v1";
  const login = document.getElementById("geo-login");
  const quiz = document.getElementById("quiz-app");
  const footer = document.querySelector(".quiz-footer");
  const form = document.getElementById("geo-login-form");
  const username = document.getElementById("geo-username");
  const password = document.getElementById("geo-password");
  const remember = document.getElementById("geo-remember");
  const message = document.getElementById("geo-login-message");
  const submit = document.getElementById("geo-login-submit");
  let unlocked = false;
  let pending = false;
  const auth = window.StudyAuth;
  const returnTo = auth.returnTarget();
  if(returnTo) {
    document.getElementById("geo-login-title").textContent = "학습 노트";
    const title = document.getElementById("geo-note-link");
    if(title){title.textContent="학습 노트";title.href="../";}
  }
  function saved() { return auth.isLoggedIn(); }
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    login.hidden = true;
    quiz.hidden = false;
    footer.hidden = false;
    auth.refresh();
    password.value = "";
    const role=auth.currentUser()?.role;
    if(role==="basic"){quiz.innerHTML='<section class="submit-panel"><p role="alert">권한이 없습니다. 계정을 업그레이드하거나 관리자에게 문의하세요</p><div class="quiz-actions single"><a class="quiz-button primary" href="/">학습 홈으로 돌아가기</a></div></section>';return;}
    const script = document.createElement("script");
    script.src = role==="standard"?"member-quiz.js?v=review-history1":"quiz.js?v=review-history1";
    script.onerror = () => {
      quiz.innerHTML = '<p class="muted" role="alert">퀴즈를 불러올 수 없습니다. 새로고침 후 다시 시도해 주세요.</p>';
    };
    document.head.appendChild(script);
  }
  const fromHex = (hex) => Uint8Array.from(hex.match(/.{2}/g), x => parseInt(x, 16));
  async function passwordMatches(value) {
    if (!window.crypto?.subtle) throw new Error("보안 연결에서 로그인해 주세요.");
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(value), "PBKDF2", false, ["deriveBits"]);
    const actual = new Uint8Array(await crypto.subtle.deriveBits({
      name: "PBKDF2", hash: "SHA-256", salt: fromHex(SALT), iterations: ITERATIONS
    }, key, 256));
    const expected = fromHex(VERIFIER);
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= actual[i] ^ expected[i];
    return diff === 0;
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (pending) return;
    message.textContent = "";
    pending = true;
    submit.disabled = true;
    submit.textContent = "확인 중…";
    try {
      if(username.value.trim().toLowerCase()!==USERNAME){try{await window.StudyMembers.login(username.value.trim(),password.value,remember.checked);}catch(e){message.textContent=e.status===401?"Username 또는 Password가 올바르지 않습니다.":"로그인할 수 없습니다. 잠시 후 다시 시도해 주세요.";password.value="";return;}password.value="";if(returnTo)location.replace(returnTo.href);else location.reload();return;}
      const valid = await passwordMatches(password.value);
      if (username.value.trim().toLowerCase() !== USERNAME || !valid) {
        message.textContent = "Username 또는 Password가 올바르지 않습니다.";
        password.value = "";
        password.focus();
        return;
      }
      if(window.StudySync?.enabled){try{await window.StudySync.prepare(password.value,remember.checked);}catch{ /* Existing login stays usable; language sync can be unlocked again. */ }}
      const stored = auth.save(remember.checked);
      // Complete the key save before navigating to another page.
      if(stored&&(!returnTo||remember.checked)){try{await window.GeoCrypto?.unlock(password.value);}catch{/* Grade access can be unlocked manually. */}}
      if (returnTo) {
        if (!stored) {
          message.textContent = "로그인 상태를 저장할 수 없습니다. 브라우저의 사이트 데이터 설정을 확인해 주세요.";
          password.value = "";
          return;
        }
        password.value = "";
        location.replace(returnTo.href);
        return;
      }
      unlock();
    } catch {
      message.textContent = "로그인할 수 없습니다. HTTPS 연결을 확인한 뒤 다시 시도해 주세요.";
    } finally {
      pending = false;
      submit.disabled = false;
      submit.textContent = "로그인";
    }
  });
  document.getElementById("geo-note-link")?.addEventListener("click", event => {
    if(unlocked && !returnTo) {
      event.preventDefault();
      if(location.hash)location.hash="";
      else window.scrollTo(0,0);
    }
  });
  function checkSession() {
    if (unlocked !== saved()) {
      if(!saved())window.GeoCrypto?.lock();
      location.reload();
    }
  }
  window.addEventListener("storage", (event) => {
    if (event.key === STATE_KEY || event.key === null) checkSession();
  });
  window.addEventListener("pageshow", event => { if(event.persisted) checkSession(); });
  submit.disabled = false;
  if (saved()) {
    if(returnTo)location.replace(returnTo.href);
    else unlock();
  }
})();

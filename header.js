"use strict";
(() => {
  // Shared client-side display lock and remembered non-extractable grade key storage.
  const STATE_KEY = "geo-quiz-screen-lock:v1", STATE_VALUE = "unlocked";
  const GRADE_SESSION = "study-owner-grade-session-v1";
  // Store only non-extractable Web Crypto keys, never passwords, raw private keys or grades.
  function gradeDB(mode, action) {
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open("study-grade-keys-v1",1);
      open.onupgradeneeded=()=>open.result.createObjectStore("keys");
      open.onerror=()=>reject(open.error);
      open.onblocked=()=>reject(Error("키 저장소를 열 수 없습니다."));
      open.onsuccess=()=>{
        const db=open.result;
        try{
          const tx=db.transaction("keys",mode),req=action(tx.objectStore("keys"));
          tx.oncomplete=()=>{db.close();resolve(req.result);};
          tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||req.error);};
        }catch(e){db.close();reject(e);}
      };
    });
  }
  const gradeKeys=Object.freeze({
    get:id=>gradeDB("readonly",s=>s.get(id)),
    put:(id,value)=>gradeDB("readwrite",s=>s.put(value,id)),
    remove:id=>gradeDB("readwrite",s=>s.delete(id))
  });
  window.StudyGradeKeys=gradeKeys;
  const base = new URL(".", document.currentScript.src);
  const routes = Object.freeze({home:"", language:"language/", geography:"geography/", travel:"travel/", privacy:"privacy/", contact:"contact/", account:"account/",admin:"account/admin/", "grade-setup":"geography/grade-setup.html"});
  const auth = document.querySelector("[data-site-auth]");
  const returnKey = auth?.dataset.return || "home";
  const isLoggedIn = () => {
    if(window.StudyMembers?.user())return true;
    try { if (localStorage.getItem(STATE_KEY) === STATE_VALUE) return true; } catch {}
    try { return sessionStorage.getItem(STATE_KEY) === STATE_VALUE; } catch { return false; }
  };
  // Transitional identity adapter: the existing display lock represents only the legacy owner.
  // A future multi-user server session must replace this adapter; it does not authorize API requests.
  const legacyOwner = Object.freeze({id:"legacy-owner", username:"sanu", role:"admin"});
  const currentUser = () => window.StudyMembers?.user() || (isLoggedIn() ? legacyOwner : null);
  const secondary = auth?.parentElement?.querySelector("a.header-action:not([data-site-auth])");
  const secondaryOriginal = secondary ? {href:secondary.href,text:secondary.textContent} : null;
  let accountLink = null;
  function refreshAccountLink(logged) {
    if (!auth || ["account","admin"].includes(returnKey)) return;
    if (secondary) {
      secondary.href = logged ? new URL("account/",base).href : secondaryOriginal.href;
      secondary.textContent = logged ? "내 정보" : secondaryOriginal.text;
    } else if (returnKey === "home") {
      if(logged && !accountLink){
        accountLink=document.createElement("a");
        accountLink.className="portal-back header-action";
        accountLink.href=new URL("account/",base).href;accountLink.textContent="내 정보";
        auth.after(accountLink);
      }else if(!logged && accountLink){accountLink.remove();accountLink=null;}
    }
  }
  function ownerGradeSession(create=false) {
    if(currentUser()?.role!=="admin")return null;
    try{
      if(localStorage.getItem(STATE_KEY)!==STATE_VALUE)return null;
      let id=localStorage.getItem(GRADE_SESSION);
      if(!id&&create){id=crypto.randomUUID();localStorage.setItem(GRADE_SESSION,id);}
      return id||null;
    }catch{return null;}
  }
  function clearRaw() {
    window.GeoCrypto?.lock();
    try { localStorage.removeItem(GRADE_SESSION); } catch {}
    try { localStorage.removeItem(STATE_KEY); } catch {}
    try { sessionStorage.removeItem(STATE_KEY); } catch {}
  }
  function refresh() {
    if(!auth)return;
    const logged = isLoggedIn();
    auth.textContent = logged ? "로그아웃" : "로그인";
    const loginUrl = new URL("geography/", base);
    if(returnKey !== "geography") loginUrl.searchParams.set("return", returnKey);
    else loginUrl.hash = "geo-login-form";
    auth.href = logged ? location.href : loginUrl.href;
    refreshAccountLink(logged);
  }
  function save(persistent) {
    clearRaw();
    try { (persistent ? localStorage : sessionStorage).setItem(STATE_KEY, STATE_VALUE); }
    catch { if(persistent)try { sessionStorage.setItem(STATE_KEY, STATE_VALUE); }catch{} }
    if(!persistent)gradeKeys.remove("owner").catch(()=>{});
    refresh();
    return isLoggedIn();
  }
  function clear() { clearRaw(); refresh(); return gradeKeys.remove("owner").catch(()=>{}); }
  function returnTarget() {
    const key = new URLSearchParams(location.search).get("return");
    if(!key || key === "geography" || !Object.prototype.hasOwnProperty.call(routes,key))return null;
    return new URL(routes[key],base);
  }
  window.StudyAuth = Object.freeze({isLoggedIn,currentUser,save,clear,refresh,returnTarget,ownerGradeSession});
  let loggingOut=false;
  async function clearSyncKeys(){
    try{await window.StudySync?.flushLocal();}catch{}
    window.StudySync?.lock();
    try{sessionStorage.removeItem("study-sync-session-v1");}catch{}
    try{await new Promise(resolve=>{const request=indexedDB.deleteDatabase("study-sync-keys-v1");request.onsuccess=request.onerror=request.onblocked=resolve;setTimeout(resolve,1200);});}catch{}
  }
  auth?.addEventListener("click",async event=>{
    if(isLoggedIn()){
      event.preventDefault();
      if(loggingOut)return;loggingOut=true;
      window.GeoCrypto?.lock();
      try{localStorage.removeItem(GRADE_SESSION);}catch{}
      if(window.StudyMembers?.user()){await window.StudySync?.flushLocal();window.StudySync?.lock();await window.StudyMembers.logout();}else await clearSyncKeys();
      await clear();
      location.reload();
    }else if(returnKey==="geography"){
      const input=document.getElementById("geo-username");
      if(input){event.preventDefault();input.scrollIntoView({block:"center"});input.focus({preventScroll:true});}
    }
  });
  window.addEventListener("storage",event=>{
    if(event.key==="study-member-v2"){window.GeoCrypto?.lock();location.reload();return;}
    if(event.key===GRADE_SESSION||event.key===STATE_KEY||event.key===null){
      if(event.key===GRADE_SESSION||!isLoggedIn())window.GeoCrypto?.lock();
      refresh();
    }
  });
  window.addEventListener("pageshow",refresh);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
  refresh();window.StudyMembers?.verify();
})();

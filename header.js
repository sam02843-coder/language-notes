"use strict";
(() => {
  // Shared client-side display lock; never store a password or decryption key.
  const STATE_KEY = "geo-quiz-screen-lock:v1", STATE_VALUE = "unlocked";
  const base = new URL(".", document.currentScript.src);
  const routes = Object.freeze({home:"", language:"language/", geography:"geography/", travel:"travel/", privacy:"privacy/", contact:"contact/", "grade-setup":"geography/grade-setup.html"});
  const auth = document.querySelector("[data-site-auth]");
  const returnKey = auth?.dataset.return || "home";
  const isLoggedIn = () => {
    try { if (localStorage.getItem(STATE_KEY) === STATE_VALUE) return true; } catch {}
    try { return sessionStorage.getItem(STATE_KEY) === STATE_VALUE; } catch { return false; }
  };
  function clearRaw() {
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
  }
  function save(persistent) {
    clearRaw();
    try { (persistent ? localStorage : sessionStorage).setItem(STATE_KEY, STATE_VALUE); }
    catch { if(persistent)try { sessionStorage.setItem(STATE_KEY, STATE_VALUE); }catch{} }
    refresh();
    return isLoggedIn();
  }
  function clear() { clearRaw(); refresh(); }
  function returnTarget() {
    const key = new URLSearchParams(location.search).get("return");
    if(!key || key === "geography" || !Object.prototype.hasOwnProperty.call(routes,key))return null;
    return new URL(routes[key],base);
  }
  window.StudyAuth = Object.freeze({isLoggedIn,save,clear,refresh,returnTarget});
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
      await clearSyncKeys();
      clear();
      location.reload();
    }else if(returnKey==="geography"){
      const input=document.getElementById("geo-username");
      if(input){event.preventDefault();input.scrollIntoView({block:"center"});input.focus({preventScroll:true});}
    }
  });
  window.addEventListener("storage",event=>{if(event.key===STATE_KEY || event.key===null)refresh();});
  window.addEventListener("pageshow",refresh);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
  refresh();
})();

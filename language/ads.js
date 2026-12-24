"use strict";
// Load one standard responsive display ad per document, only with public study content.
(() => {
  const LIVE_ADS = true; // Owner confirmed the Auto ads exclusion for study.sunwoos.pe.kr.
  const STATE_KEY = "geo-quiz-screen-lock:v1";
  const STATE_VALUE = "unlocked";
  const CLIENT = "ca-pub-5346988492610406";
  const SLOT = "8213416250";
  const host = document.getElementById("language-ad");
  let requested = false;
  let googleLoaded = false;

  function ownerOrUnknown() {
    if(window.StudyMembers?.user())return true;
    try {
      return localStorage.getItem(STATE_KEY) === STATE_VALUE ||
        sessionStorage.getItem(STATE_KEY) === STATE_VALUE;
    } catch {
      // Fail closed if the browser does not allow reading its login state.
      return true;
    }
  }
  function remove() {
    if (!host) return;
    host.replaceChildren();
    host.hidden = true;
  }
  function show() {
    if (!LIVE_ADS || !host || requested || ownerOrUnknown()) return;
    const label = document.createElement("p");
    label.className = "ad-label";
    label.textContent = "광고";
    const ins = document.createElement("ins");
    ins.className = "adsbygoogle";
    ins.style.display = "block";
    ins.dataset.adClient = CLIENT;
    ins.dataset.adSlot = SLOT;
    ins.dataset.adFormat = "auto";
    ins.dataset.fullWidthResponsive = "true";
    host.replaceChildren(label, ins);
    host.hidden = false;
    requested = true;
    try {
      const script = document.createElement("script");
      script.async = true;
      script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + CLIENT;
      script.crossOrigin = "anonymous";
      script.addEventListener("error", remove, {once:true});
      document.head.append(script);
      googleLoaded = true;
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      remove();
    }
  }
  // If a remembered login changes while this document is open, reload to
  // ensure already-loaded third-party scripts cannot continue in the owner session.
  function checkOwner() {
    if (googleLoaded && ownerOrUnknown()) {
      remove();
      location.reload();
    }
  }
  window.addEventListener("storage", (event) => {
    if (event.key === STATE_KEY || event.key === "study-member-v2" || event.key === null) checkOwner();
  });
  window.addEventListener("pageshow", checkOwner);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkOwner();
  });
  window.languageStudyAd = {show, remove};
})();

"use strict";
const root=document.getElementById("app");
const LANGS={
 en:{name:"영어 어휘 학습하기",short:"영어 어휘",book:"EN",sub:"고급 어휘 · 지리 용어"},
 ja:{name:"한자 및 일본어 어휘 학습하기",short:"한자 및 일본어",book:"漢・日",sub:"한자 · 일본어"},
 es:{name:"스페인어 어휘 학습하기",short:"스페인어 어휘",book:"ES",sub:"Español · English"}
};
const $=(tag,cls="",txt="")=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e};
const btn=(text,cls,action)=>{const e=$("button",cls,text);e.type="button";e.addEventListener("click",action);return e};
const append=(p,...children)=>{p.append(...children);return p};
const shuffle=(arr)=>{const a=[...arr];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a};
const TYPES=["en","kanji","ja","es"];
const LANG_TYPES={en:["en"],ja:["kanji","ja"],es:["es"]};
const SIZES={en:2,kanji:5,ja:3,es:2};
let DAYS=[];
const dayCache=new Map(),detailCache=new Map();
const descriptor=(day,type,i)=>({id:`${day}-${type}-${i}`,day,type,lang:type==="kanji"?"ja":type,index:i});
const cardRefs=(d,lang)=> (lang?LANG_TYPES[lang]:TYPES).flatMap(type=>Array.from({length:d.counts[type]},(_,i)=>descriptor(d.day,type,i)));
const allRefs=()=>DAYS.flatMap(d=>cardRefs(d));
const totalCards=()=>DAYS.reduce((n,d)=>n+TYPES.reduce((s,t)=>s+d.counts[t],0),0);
async function getJson(path){
 const r=await fetch(path,{cache:"no-cache"});if(!r.ok)throw new Error("데이터 파일을 불러오지 못했습니다.");return r.json();
}
function validateManifest(data){
 if(!Array.isArray(data)||!data.length)throw new Error("목록 파일이 비어 있습니다.");
 const ids=new Set();
 for(const d of data){
  if(!Number.isInteger(d.day)||d.day<1||ids.has(d.day)||typeof d.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||!d.counts||!TYPES.every(t=>Number.isInteger(d.counts[t])&&d.counts[t]>=0))throw new Error("목록 파일의 형식이 잘못되었습니다.");
  ids.add(d.day);
 }return data.sort((a,b)=>a.day-b.day);
}
async function getDay(day){
 if(dayCache.has(day))return dayCache.get(day);
 const task=(async()=>{
  const d=await getJson("./data/day-"+String(day).padStart(3,"0")+".json"),m=DAYS.find(x=>x.day===day);
  if(!m||d.day!==day||d.date!==m.date||!TYPES.every(t=>Array.isArray(d[t])&&d[t].length===m.counts[t]&&d[t].every(row=>Array.isArray(row)&&row.length===SIZES[t]&&row.every(v=>typeof v==="string"))))throw new Error("목록 갱신 중입니다. 새로고침 후 다시 시도해 주세요.");
  return d;
 })();
 dayCache.set(day,task);try{return await task}catch(e){dayCache.delete(day);throw e;}
}
async function getWordDetails(day){
 if(detailCache.has(day))return detailCache.get(day);
 const task=(async()=>{
  try{
   const r=await fetch("./data/details/day-"+String(day).padStart(3,"0")+".json",{cache:"no-cache"});
   if(!r.ok)return {en:{},es:{}};
   const data=await r.json();
   if(data.day!==day||!data.en||!data.es||typeof data.en!=="object"||typeof data.es!=="object")return {en:{},es:{}};
   return {en:data.en,es:data.es,esHints:data.esHints&&typeof data.esHints==="object"?data.esHints:{},kanjiHints:data.kanjiHints&&typeof data.kanjiHints==="object"?data.kanjiHints:{}};
  }catch{return {en:{},es:{}};}
 })();
 detailCache.set(day,task);return task;
}
async function hydrate(refs){
 const dayNums=[...new Set(refs.map(r=>r.day))];
 const records=new Map(await Promise.all(dayNums.map(async day=>[day,await getDay(day)])));
 return refs.map(r=>({...r,data:records.get(r.day)[r.type][r.index]}));
}
let navigation=0;
function showLoading(){
 window.languageStudyAd?.remove();
 root.replaceChildren($( "p","help","단어 카드를 불러오는 중…"),btn("목록으로","outline",renderHome));
}
function showError(e){
 window.languageStudyAd?.remove();
 root.replaceChildren($("p","help",e?.message||"단어 목록을 불러올 수 없습니다."),btn("새로고침","outline",()=>location.reload()),btn("목록으로","outline",()=>DAYS.length?renderHome():location.reload()));
}
const progressKey=(day,lang,dir="normal")=>`language-notes-v1:${day}:${lang}:${dir}`;
const ownerSync=()=>window.StudySync?.owner()===true;
function readKnown(key){if(ownerSync())return StudySync.known(key);try{const v=JSON.parse(localStorage.getItem(key)||"[]");return Array.isArray(v)?new Set(v):new Set()}catch{return new Set()}}
function writeKnown(key,set){if(ownerSync())return;try{localStorage.setItem(key,JSON.stringify([...set]))}catch{}}
// Failed attempts stay on this device until the next mastered card; only
// the mastery action submits the accumulated batch to the encrypted server.
const attemptMemory=new Map(),pendingMemory=new Map(),pendingStorageErrors=new Set();
const attemptStorageKey=key=>"language-attempt-total:v1:"+key;
const pendingStorageKey=key=>"language-attempt-pending:v1:"+(ownerSync()?(window.StudyMembers?.user()?.id||"owner")+":":"guest:")+key;
function validAttemptCount(n){return Number.isSafeInteger(n)&&n>=0&&n<=1000000?n:0;}
function savedAttempts(key){
 if(ownerSync())return StudySync.attempts(key);
 try{return validAttemptCount(Number(localStorage.getItem(attemptStorageKey(key))||attemptMemory.get(key)||0));}
 catch{return attemptMemory.get(key)||0;}
}
function saveGuestAttempts(key,count){
 attemptMemory.set(key,count);try{localStorage.setItem(attemptStorageKey(key),String(count));}catch{}
}
function pendingEpoch(key){return ownerSync()?StudySync.resetStamp(key):"";}
function pendingAttempts(key){
 const storageKey=pendingStorageKey(key),epoch=pendingEpoch(key);
 let entry=pendingMemory.get(storageKey);
 try{if(!pendingStorageErrors.has(storageKey)){const raw=localStorage.getItem(storageKey);if(raw!==null)entry=JSON.parse(raw);else entry=null;}}catch{}
 return entry?.epoch===epoch?validAttemptCount(entry.count):0;
}
function setPendingAttempts(key,count){
 const storageKey=pendingStorageKey(key),entry={epoch:pendingEpoch(key),count};
 pendingMemory.set(storageKey,entry);
 try{if(count)localStorage.setItem(storageKey,JSON.stringify(entry));else localStorage.removeItem(storageKey);pendingStorageErrors.delete(storageKey);}catch{pendingStorageErrors.add(storageKey);}
}
function attemptTotal(key){return savedAttempts(key)+pendingAttempts(key);}
function dateLabel(str){const [y,m,d]=str.split("-").map(Number);return `${y}년 ${m}월 ${d}일`;}
let expanded=new Set(), session=null, studyUIReady=false, randomSetupOpen=false, homeSearch=null, searchIndexPromise=null;
function compactSyncText(status){
 if(status.includes("기기 저장 오류"))return "기기 저장 오류";
 if(status==="동기화 완료")return "학습 기록 동기화됨";
 if(status==="동기화 중…"||status==="저장 중…"||status.includes("병합 중"))return "동기화 중...";
 if(status.includes("잠금 해제")&&!StudySync.ready())return "비밀번호 확인 필요";
 if(status.includes("실패"))return "동기화 오류";
 return "동기화 대기";
}
function studySyncText(status){
 const text=compactSyncText(status);
 return (text==="학습 기록 동기화됨"?"동기화됨":text)+" ↻";
}
function setCompactSyncButton(button,status){
 const text=compactSyncText(status);
 button.textContent=text+" ↻";
 const action=StudySync.ready()?"지금 학습 기록 동기화":"비밀번호 확인";
 button.setAttribute("aria-label",text+" · "+action);
 button.title=status+" · "+action;
}
function updateSyncStatus(){
 const status=StudySync.status();
 for(const el of document.querySelectorAll(".sync-status")){
  if(el.classList.contains("compact-sync-label")){setCompactSyncButton(el,status);continue;}
  if(el.classList.contains("study-sync-status"))el.textContent=studySyncText(status);
  else el.textContent=status;
  el.title=status;
 }
}
function compactSyncRow(){
 const refresh=btn("","compact-sync sync-status compact-sync-label",()=>{
  if(StudySync.ready())StudySync.syncNow();
  else document.getElementById("sync-unlock-password")?.focus();
 });
 refresh.setAttribute("aria-live","polite");
 setCompactSyncButton(refresh,StudySync.status());
 return refresh;
}
function syncExtra(){
 if(!StudySync.ready()){
  const form=$("form","sync-unlock"),label=$("label","","Password");form.append($("p","","사용자 정보 보호를 위해 비밀번호를 한번 더 입력해주세요"));
  const password=$("input");password.type="password";password.required=true;password.autocomplete="current-password";password.id="sync-unlock-password";label.htmlFor=password.id;
  const submit=$("button","outline","잠금 해제");submit.type="submit";
  const msg=$("p","help");msg.setAttribute("role","alert");
  append(form,label,password,submit,msg);form.addEventListener("submit",async e=>{
   e.preventDefault();submit.disabled=true;msg.textContent="기록을 불러오는 중…";
   const value=password.value;password.value="";
   try{await StudySync.unlock(value);await StudyLanguageStats.initialize().catch(()=>{});renderHome();}
   catch(e){msg.textContent=e?.message||"잠금 해제 실패";submit.disabled=false;}
  });return form;
 }
 return null;
}
window.addEventListener("study-sync-status",updateSyncStatus);
function reconcileStudyKnown(s){
 const known=readKnown(s.key),totalAttempts=attemptTotal(s.key),attemptsChanged=totalAttempts!==s.attempts;
 s.attempts=totalAttempts;
 if(known.size===s.known.size&&[...known].every(id=>s.known.has(id)))return attemptsChanged;
 const oldFirst=s.queue[0]?.id;
 s.known=known;s.queue=s.queue.filter(c=>!known.has(c.id));
 const queued=new Set(s.queue.map(c=>c.id));
 s.queue.push(...shuffle(s.pool.filter(c=>!known.has(c.id)&&!queued.has(c.id))));
 if(oldFirst!==s.queue[0]?.id)s.flipped=false;
 return true;
}
window.addEventListener("study-sync-progress",()=>{
 if(!studyUIReady||!ownerSync()||!StudySync.ready())return;
 if(!session){if(randomSetupOpen)return;if(homeSearch?.form.isConnected&&homeSearch.isOpen()){refreshHomeProgress();return;}const y=window.scrollY;renderHome();window.scrollTo(0,y);return;}
 if(session.mode!=="daily")return;
 const s=session,updated=reconcileStudyKnown(s);
 if(s.view==="list"){updateVocabularyList(s);return;}
 if(updated)renderStudy();
});
const initialOwner=ownerSync();
window.addEventListener("storage",event=>{if(event.key==="geo-quiz-screen-lock:v1"&&initialOwner!==ownerSync())location.reload();});
window.addEventListener("pageshow",()=>{if(initialOwner!==ownerSync())location.reload();});

const deckCompleteLabel="완료 ✓";
function homeProgress(){
 const days=new Map();let learned=0,total=0;
 for(const d of DAYS){
  const decks=new Map();let dayLearned=0,dayTotal=0;
  for(const lang of ["en","ja","es"]){
   const cards=cardRefs(d,lang),known=readKnown(progressKey(d.day,lang)),completed=cards.filter(c=>known.has(c.id)).length;
   decks.set(lang,{completed,count:cards.length});dayLearned+=completed;dayTotal+=cards.length;
  }
  days.set(d.day,{learned:dayLearned,total:dayTotal,decks});learned+=dayLearned;total+=dayTotal;
 }
 return {days,learned,total};
}
function progressLabel(completed,total,suffix=""){return total>0&&completed===total?deckCompleteLabel:completed+"/"+total+suffix;}
function setDayProgress(el,stats){
 el.textContent=progressLabel(stats.learned,stats.total,"장");
 el.classList.toggle("is-complete",stats.total>0&&stats.learned===stats.total);
}
function setHomeTotal(el,progress){
 const showLearned=searchMember()&&progress.learned>0;
 el.replaceChildren($("strong","",String(showLearned?progress.learned:progress.total)),$("span","",showLearned?"/"+progress.total+"장 누적":"장 누적"));
}
function refreshHomeProgress(){
 const p=homeProgress(),total=root.querySelector("[data-home-total]");
 if(total)setHomeTotal(total,p);
 for(const el of root.querySelectorAll("[data-home-day]")){
  const stats=p.days.get(Number(el.dataset.homeDay));if(stats)setDayProgress(el,stats);
 }
 for(const el of root.querySelectorAll("[data-home-deck]")){
  const [day,lang]=el.dataset.homeDeck.split(":"),stats=p.days.get(Number(day))?.decks.get(lang);
  if(stats)el.textContent=progressLabel(stats.completed,stats.count);
 }
}
const searchMember=()=>window.StudyAuth?.isLoggedIn()===true;
function normalizeSearch(value){
 return String(value??"").normalize("NFKC").toLowerCase()
  .replace(/\p{Script=Latin}\p{M}*/gu,c=>c.normalize("NFD").replace(/\p{M}/gu,""))
  .replace(/[\u30a1-\u30f6]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60))
  .replace(/\s+/g," ").trim();
}
function validSearchQuery(value){
 const q=String(value??"").normalize("NFKC");
 const latin=(q.match(/\p{Script=Latin}/gu)||[]).length,hangul=(q.match(/\p{Script=Hangul}/gu)||[]).length;
 const kana=(q.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu)||[]).length;
 const kanaMarks=(q.match(/ー/g)||[]).length;
 return latin>=3||hangul>=2||(kana>0&&kana+kanaMarks>=2)||/\p{Script=Han}/u.test(q);
}
function cardKunReadings(character,reading){
 const readings=reading.split("・").map(value=>value.trim()).filter(Boolean);
 if(readings.length<=3)return reading;
 const preferred={
  "開":["あける","ひらく"],
  "閉":["しめる","とじる"],
  "空":["そら","あく"]
 }[character]||[];
 return [...new Set([...preferred.filter(value=>readings.includes(value)),...readings])].slice(0,2).join("・");
}
function kanjiRadicalText(entry){
 if(typeof entry?.radical!=="string"||!entry.radical.trim())return "";
 return entry.radical+(typeof entry.components==="string"&&entry.components.trim()?" + "+entry.components:"");
}
function searchIndex(){
 if(!searchIndexPromise){
  searchIndexPromise=(async()=>{
   const days=[...DAYS].sort((a,b)=>b.day-a.day),index=[];
   for(let offset=0;offset<days.length;offset+=4){
    const batch=await Promise.all(days.slice(offset,offset+4).map(async d=>{
     const [data,details]=await Promise.all([getDay(d.day),getWordDetails(d.day)]);
     return TYPES.flatMap(type=>data[type].map((row,i)=>{
      const card={...descriptor(d.day,type,i),data:row};
      const gloss=type==="es"?details.es?.[row[0]]:"";
      const terms=(type==="ja"||type==="kanji"?row.slice(0,2):row.slice(0,1)).filter(Boolean);
      const radical=type==="kanji"?kanjiRadicalText(details.kanjiHints?.[row[0]]):"";
      return {card,details,terms:terms.map(normalizeSearch),fields:[...row,gloss,radical].filter(Boolean).map(normalizeSearch)};
     }));
    }));
    for(const entries of batch)index.push(...entries);
   }
   return index;
  })().catch(error=>{searchIndexPromise=null;throw error;});
 }
 return searchIndexPromise;
}
function matchSearch(index,query){
 const q=normalizeSearch(query);
 if(!q||!validSearchQuery(query))return [];
 const hits=[];
 for(const item of index){
  const rank=item.terms.some(x=>x===q)?0:item.terms.some(x=>x.startsWith(q))?1:item.terms.some(x=>x.includes(q))?2:item.fields.some(x=>x.includes(q))?3:-1;
  if(rank>=0)hits.push({item,rank});
 }
 return hits.sort((a,b)=>a.rank-b.rank).map(x=>x.item);
}
function searchResult(item,onOpen){
 const {card,details}=item,[a,b,c,d,e]=card.data;
 const row=btn("",`language-search-result deck-${card.lang}`,()=>onOpen(card));
 const info=$("div","language-search-result-info");
 const kanjiOrJa=card.type==="kanji"||card.type==="ja",term=kanjiOrJa&&b&&b!==a?a+"（"+b+"）":a;
 let meaning=kanjiOrJa?c:b;
 if(card.type==="es"&&typeof details.es?.[a]==="string"&&details.es[a])meaning+=" · "+details.es[a];
 const word=$("strong","language-search-word",term);word.lang=card.type==="en"?"en":card.type==="es"?"es":"ja";
 append(info,word,$("span","language-search-meaning",meaning));
 if(card.type==="en"&&typeof details.en?.[a]?.etymology==="string"&&details.en[a].etymology.trim()){
  info.append($("span","language-search-etymology","어원: "+details.en[a].etymology));
 }
 if(card.type==="kanji"){
  const kun=cardKunReadings(a,d);
  if(kun||e)info.append($("span","language-search-reading",[kun&&"훈독 "+kun,e&&"음독 "+e].filter(Boolean).join(" · ")));
  const radical=kanjiRadicalText(details.kanjiHints?.[a]);
  if(radical)info.append($("span","language-search-etymology language-search-kanji","부수: "+radical));
 }
 const badge=$("span","language-search-badge");append(badge,$("strong","","DAY "+card.day),$("span","",LANGS[card.lang].short));append(row,info,badge);
 return row;
}
function createLanguageSearch(){
 const form=$("form","language-search");form.setAttribute("role","search");form.setAttribute("aria-label","언어 노트 어휘 검색");
 const input=$("input","language-search-input");input.type="search";input.placeholder="검색";input.autocomplete="off";input.spellcheck=false;input.enterKeyHint="search";input.setAttribute("aria-label","검색할 단어 또는 뜻");input.hidden=true;
 const button=$("button","language-search-button");button.type="submit";button.setAttribute("aria-label","검색창 열기");button.setAttribute("aria-expanded","false");button.setAttribute("aria-controls","language-search-results");
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","2");svg.setAttribute("stroke-linecap","round");
 const circle=document.createElementNS("http://www.w3.org/2000/svg","circle");circle.setAttribute("cx","10.8");circle.setAttribute("cy","10.8");circle.setAttribute("r","6.8");
 const handle=document.createElementNS("http://www.w3.org/2000/svg","path");handle.setAttribute("d","M16 16l4.7 4.7");append(svg,circle,handle);button.append(svg);
 const results=$("div","language-search-results");results.id="language-search-results";results.hidden=true;results.setAttribute("role","region");results.setAttribute("aria-label","어휘 검색 결과");
 append(form,input,button,results);let open=false,request=0;
 const hideResults=()=>{request++;results.hidden=true;results.replaceChildren();};
 const close=(focus=false)=>{if(!open)return;open=false;hideResults();input.hidden=true;input.value="";form.classList.remove("is-open");button.setAttribute("aria-expanded","false");button.setAttribute("aria-label","검색창 열기");if(focus)button.focus();};
 const openSearch=()=>{open=true;form.classList.add("is-open");input.hidden=false;button.setAttribute("aria-expanded","true");button.setAttribute("aria-label","검색 실행");input.focus();};
 const message=(value)=>{const p=$("div","language-search-message",value);p.setAttribute("role","status");results.replaceChildren(p);results.hidden=false;};
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  if(!searchMember()){close();return;}
  if(!open){openSearch();return;}
  const query=input.value.trim();
  if(!validSearchQuery(query)){
   request++;message("로마자 3글자, 한글 또는 가나 2글자, 한자 1글자 이상 입력하세요.");return;
  }
  const ticket=++request;message("검색 중…");
  if(typeof window.matchMedia==="function"&&window.matchMedia("(max-width:480px)").matches)input.blur();
  try{
   const index=await searchIndex();
   if(ticket!==request||!open||!form.isConnected||!searchMember())return;
   const hits=matchSearch(index,query);
   if(!hits.length){message("검색 결과가 없습니다.");return;}
   const fragment=document.createDocumentFragment();
   for(const hit of hits)fragment.append(searchResult(hit,card=>{
    if(!searchMember()){close();return;}
    if(ownerSync()&&!StudySync.ready()){
     close();document.getElementById("sync-unlock-password")?.focus();return;
    }
    close();startDay(card.day,card.lang,"normal","list",card.id);
   }));
   results.replaceChildren(fragment);results.hidden=false;results.scrollTop=0;
  }catch(error){if(ticket===request&&open&&form.isConnected)message("검색할 단어 목록을 불러오지 못했습니다. 다시 시도해 주세요.");}
 });
 // Editing only dismisses previous results; it never runs a search.
 input.addEventListener("input",hideResults);
 form.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();close(true);}});
 homeSearch={form,isOpen:()=>open,close};
 return form;
}
document.addEventListener("pointerdown",e=>{
 if(homeSearch?.form.isConnected&&homeSearch.isOpen()&&!homeSearch.form.contains(e.target))homeSearch.close();
});

function renderHome(){
 window.languageStudyAd?.remove();
 navigation++;session=null;randomSetupOpen=false;homeSearch=null;root.replaceChildren();
 const progress=homeProgress();
 const intro=$("div","intro intro-language"),heading=$("div","language-title-row"),guidance=$("div","language-intro-guidance");
 heading.append($("h1","","오늘의 언어 학습"));
 if(searchMember())heading.append(createLanguageSearch());
 guidance.append($("p","","날짜를 선택하고 단어 카드를 학습하세요."));
 if(ownerSync())guidance.append(compactSyncRow());
 append(intro,heading,guidance);root.append(intro);
 if(ownerSync()){const extra=syncExtra();if(extra)root.append(extra);}
 const member=reviewMemberId()!==null;
 const random=btn("","random-button",()=>member?renderRandomSetup():startRandom());const glyph=$("span","symbol","⤨");glyph.setAttribute("aria-hidden","true");
 const randomText=$("div");append(randomText,$("strong","","무작위 복습하기"),$("small","",member?"복습할 어휘 수 · 학습 범위 선택":"모든 DAY · 모든 언어에서 무작위 추출"));
 append(random,glyph,randomText,$("span","count",member?"1~30장":Math.min(10,totalCards())+"장"));random.disabled=!totalCards();root.append(random);
 const section=$("div","section-title"),total=$("div","total total-count");total.dataset.homeTotal="true";setHomeTotal(total,progress);append(section,$("h2","","DAY 목록"),total);root.append(section);
 const list=$("div","day-list");
 [...DAYS].sort((a,b)=>b.day-a.day).forEach(d=>{
  const detail=$("details","day");detail.open=expanded.has(d.day);detail.addEventListener("toggle",()=>{if(detail.open)expanded.add(d.day);else expanded.delete(d.day)});
  const summary=$("summary");const title=$("div");append(title,$("div","day-number","DAY "+d.day),$("div","day-date",dateLabel(d.date)));
  const meta=$("div","day-meta"),dayStats=progress.days.get(d.day),dayStatus=$("span","day-progress"),chevron=$("span","chevron");dayStatus.dataset.homeDay=String(d.day);setDayProgress(dayStatus,dayStats);chevron.setAttribute("aria-hidden","true");append(meta,dayStatus,chevron);append(summary,title,meta);detail.append(summary);
  const decks=$("div","day-decks");
  for(const lang of ["en","ja","es"]){
   const info=LANGS[lang],cards=cardRefs(d,lang),completed=dayStats.decks.get(lang).completed;
   const b=btn("",`deck-button deck-${lang}`,()=>startDay(d.day,lang));const label=$("div");append(label,$("span","deck-title",info.name),$("span","deck-meta",lang==="ja"?`한자 ${cards.filter(c=>c.type==="kanji").length}장 · 일본어 ${cards.filter(c=>c.type==="ja").length}장`:`${cards.length}장 · ${info.sub}`));
   const deckStatus=$("span","deck-status",progressLabel(completed,cards.length));deckStatus.dataset.homeDeck=d.day+":"+lang;append(b,$("span","book",info.book),label,deckStatus);
   b.disabled=!cards.length||(ownerSync()&&!StudySync.ready());decks.append(b);
  }
  detail.append(decks);list.append(detail);
 });root.append(list);
 window.scrollTo(0,0);
}
async function startDay(day,lang,dir="normal",view="cards",searchTarget=null){
 if(ownerSync()&&!StudySync.ready()){renderHome();return;}
 const ticket=++navigation;showLoading();
 try{
  const [pool,details]=await Promise.all([hydrate(cardRefs(DAYS.find(d=>d.day===day),lang)),getWordDetails(day)]);if(ticket!==navigation)return;
  const key=progressKey(day,lang,dir),known=readKnown(key);
  session={mode:"daily",view,day,lang,dir,pool,details,key,known,queue:shuffle(pool.filter(c=>!known.has(c.id))),attempts:attemptTotal(key),flipped:false,searchTarget:view==="list"&&pool.some(c=>c.id===searchTarget)?searchTarget:null};renderStudy(true);
 }catch(e){if(ticket===navigation)showError(e);}
}
// Member-only scope selection. Never use guest completion records for a member.
const REVIEW_TYPES=[["en","영어"],["ja","일본어"],["kanji","한자"],["es","스페인어"]];
function reviewMemberId(){return window.StudyAuth?.currentUser()?.id??null;}
function reviewDefaults(){
 return {count:10,fromDay:1,toDay:DAYS.at(-1).day,types:REVIEW_TYPES.map(([type])=>type),masteredOnly:false,mode:"all",memberId:reviewMemberId()};
}
function reviewRefs(config){
 if(!config)return allRefs(); // Guest uses the original ten-card review.
 if(reviewMemberId()===null||config.memberId!==reviewMemberId())throw Error("로그인이 필요합니다.");
 if(!Number.isInteger(config.count)||config.count<1||config.count>30)throw Error("복습할 어휘 수는 1~30 사이의 정수로 입력해 주세요.");
 let refs=allRefs().filter(r=>r.day>=config.fromDay&&r.day<=config.toDay&&config.types.includes(r.type));
 if(config.masteredOnly){
  if(!ownerSync()||!StudySync.ready())throw Error("학습 기록의 잠금을 해제한 뒤 다시 시도해 주세요.");
  const known=new Map();
  function completed(r,dir){
   const key=progressKey(r.day,r.lang,dir);
   if(!known.has(key))known.set(key,readKnown(key));
   return known.get(key).has(r.id);
  }
  // Spanish has two independent completion checkboxes; either one qualifies the word.
  refs=refs.filter(r=>completed(r,"normal")||(r.type==="es"&&completed(r,"reverse")));
 }
 if(refs.length<config.count)throw Error(`선택한 범위에는 어휘가 ${refs.length}개뿐입니다. 복습할 어휘 수를 줄이거나 범위를 넓혀 주세요.`);
 return refs;
}
function renderRandomSetup(previous=null,errorText=""){
 if(reviewMemberId()===null){renderHome();return;}
 const config=previous?.memberId===reviewMemberId()?previous:reviewDefaults(),latest=DAYS.at(-1).day;
 navigation++;session=null;randomSetupOpen=true;
 window.languageStudyAd?.remove();root.replaceChildren();
 const layout=$("section","study review-setup");
 const top=$("div","study-top");append(top,btn("목록으로","outline",renderHome));layout.append(top,$("h1","","무작위 복습"));
 const numberLabel=$("label","review-number-label","복습할 어휘 수 (1~30)"),number=$("input","review-number");
 number.type="number";number.id="review-count";number.min="1";number.max="30";number.step="1";number.inputMode="numeric";number.value=String(config.count);
 numberLabel.htmlFor=number.id;append(layout,numberLabel,number);
 const choices=$("div","review-choices"),custom=$("div","review-custom");
 custom.id="review-custom";custom.hidden=config.mode!=="custom";
 const error=$("p","review-error",errorText);error.setAttribute("role","alert");error.hidden=!errorText;
 function showReviewError(message){error.textContent=message;error.hidden=!message;}
 function checkbox(text,checked){
  const label=$("label","review-check"),input=$("input");input.type="checkbox";input.checked=checked;
  append(label,input,$("span","",text));return {label,input};
 }
 const mastered=checkbox("암기한 단어만",config.mode==="custom"&&config.masteredOnly);custom.append(mastered.label);
 const dayRange=$("fieldset","review-day-range");dayRange.append($("legend","","DAY 범위"));
 const rangeValue=$("output","review-range-value"),range=$("div","review-range");
 const track=$("div","review-range-track");track.setAttribute("aria-hidden","true");
 function slider(label,value){
  const input=$("input","review-range-input");input.type="range";input.min="1";input.max=String(latest);input.step="1";input.value=String(value);
  input.setAttribute("aria-label",label);input.disabled=latest===1;return input;
 }
 const lower=slider("시작 DAY",Math.min(latest,config.fromDay)),upper=slider("종료 DAY",Math.min(latest,config.toDay));
 lower.id="review-from-day";upper.id="review-to-day";rangeValue.setAttribute("for",lower.id+" "+upper.id);
 function updateRange(moved){
  let from=Number(lower.value),to=Number(upper.value);
  if(from>to){if(moved===lower){lower.value=String(to);from=to;}else{upper.value=String(from);to=from;}}
  rangeValue.textContent=`DAY${from} – DAY${to}`;
  lower.setAttribute("aria-valuetext","DAY"+from);upper.setAttribute("aria-valuetext","DAY"+to);
  range.style.setProperty("--range-start",latest===1?"0%":(from-1)/(latest-1)*100+"%");
  range.style.setProperty("--range-end",latest===1?"100%":(to-1)/(latest-1)*100+"%");
  // At the same endpoint keep the movable thumb above the other one.
  lower.style.zIndex=from===to&&to===latest?"3":"1";
  upper.style.zIndex=from===to&&to===latest?"1":"2";
 }
 lower.addEventListener("input",()=>{updateRange(lower);showReviewError("");});
 upper.addEventListener("input",()=>{updateRange(upper);showReviewError("");});
 append(range,track,lower,upper);updateRange(lower);
 const bounds=$("div","review-range-bounds");append(bounds,$("span","","DAY1"),$("span","","DAY"+latest));
 append(dayRange,rangeValue,range,bounds);custom.append(dayRange);
 const language=$("fieldset","review-language");language.append($("legend","","언어"));
 const langChecks=REVIEW_TYPES.map(([type,label])=>({type,...checkbox(label,config.mode!=="custom"||config.types.includes(type))}));
 langChecks.forEach(c=>{language.append(c.label);c.input.addEventListener("change",()=>showReviewError(""));});custom.append(language);
 mastered.input.addEventListener("change",()=>showReviewError(""));number.addEventListener("input",()=>showReviewError(""));
 function launch(mode){
  const next={...reviewDefaults(),count:Number(number.value),mode,memberId:config.memberId};
  if(mode==="mastered")next.masteredOnly=true;
  if(mode==="custom"){next.masteredOnly=mastered.input.checked;next.fromDay=Number(lower.value);next.toDay=Number(upper.value);next.types=langChecks.filter(c=>c.input.checked).map(c=>c.type);}
  startRandom(next,showReviewError);
 }
 append(choices,btn("전 범위 무작위 복습","review-choice",()=>launch("all")),btn("학습 완료한 어휘만 복습","review-choice",()=>launch("mastered")));
 const customButton=btn("범위 직접 선택","review-choice review-choice-custom",()=>{
  custom.hidden=!custom.hidden;customButton.setAttribute("aria-expanded",String(!custom.hidden));showReviewError("");
 });
 customButton.setAttribute("aria-controls",custom.id);customButton.setAttribute("aria-expanded",String(!custom.hidden));choices.append(customButton);
 custom.append(btn("복습 시작","review-start",()=>launch("custom")));
 append(layout,choices,custom,error);root.append(layout);window.scrollTo(0,0);
}
async function startRandom(config=null,showReviewError=null){
 let refs;
 try{refs=reviewRefs(config);}
 catch(e){
  if(showReviewError)showReviewError(e.message);
  else if(reviewMemberId()!==null)renderRandomSetup(config,e.message);
  else renderHome();
  return;
 }
 const ticket=++navigation;session=null;randomSetupOpen=!!config;showLoading();
 try{
  const selected=shuffle(refs).slice(0,config?.count??10);
  const detailDays=[...new Set(selected.filter(c=>c.type==="en"||c.type==="es"||c.type==="kanji").map(c=>c.day))];
  const [pool,detailEntries]=await Promise.all([hydrate(selected),Promise.all(detailDays.map(async day=>[day,await getWordDetails(day)]))]);
  if(ticket!==navigation)return;
  if(config&&reviewMemberId()!==config.memberId){renderHome();return;}
  randomSetupOpen=false;
  session={mode:"random",view:"cards",lang:"random",dir:"normal",pool,detailsByDay:new Map(detailEntries),known:new Set(),queue:[...pool],attempts:0,flipped:false,randomConfig:config,reviewCounts:new Map(),reviewSaveState:null};renderStudy(true);
 }catch(e){if(ticket===navigation){randomSetupOpen=false;showError(e);}}
}
function resetSession(){
 if(!session)return;
 if(session.mode==="random"){startRandom(session.randomConfig);return}
 if(ownerSync()){if(!StudySync.ready()){renderHome();return;}StudySync.reset(session.key);}else saveGuestAttempts(session.key,0);
 setPendingAttempts(session.key,0);
 session.known=new Set();writeKnown(session.key,session.known);session.queue=shuffle(session.pool);session.flipped=false;session.attempts=0;renderStudy();
}
// Counts follow answer actions, not repeated front/back toggles.
function recordReviewAttempt(s,card,known){
 const row=s.reviewCounts.get(card.id)||[0,0];row[0]++;if(!known)row[1]++;s.reviewCounts.set(card.id,row);
}
function reviewSaveMessage(s){
 if(!memberRandom(s))return "이번 복습 내용은 저장되지 않습니다.";
 if(s.reviewSaveState==="saved")return "복습 내용이 저장되었습니다. '내 정보'에서 확인할 수 있습니다.";
 if(s.reviewSaveState==="local")return "복습 내용이 기기에 저장되었습니다. 연결되면 동기화됩니다.";
 if(s.reviewSaveState==="error")return "복습 기록을 저장하지 못했습니다.";
 return "복습 기록을 저장하는 중…";
}
function updateReviewSaveMessage(s){
 if(session!==s)return;
 for(const el of root.querySelectorAll("[data-review-save]")){el.textContent=reviewSaveMessage(s);el.hidden=!!s.queue.length&&!s.reviewSaveState;}
}
function reviewSaveLabel(s){
 const el=$("p","review-save-status",reviewSaveMessage(s));el.dataset.reviewSave="true";el.setAttribute("role","status");el.hidden=!!s.queue.length&&!s.reviewSaveState;return el;
}
function finishReview(s){
 if(!memberRandom(s)||s.queue.length||s.reviewSaveState)return;
 s.reviewSaveState="saving";const completedAt=Date.now(),id=crypto.randomUUID();
 const cards=s.pool.map(card=>{
  const [a,b,c]=card.data,ja=card.type==="ja"||card.type==="kanji",word=ja&&b&&b!==a?a+"（"+b+"）":a;
  const gloss=card.type==="es"?s.detailsByDay.get(card.day)?.es?.[a]:null;
  const meaning=(ja?c:b)+(gloss?" · "+gloss:""),[attempts,retries]=s.reviewCounts.get(card.id)||[0,0];
  return [card.id,attempts,retries,word,meaning];
 });
 const {mode,fromDay,toDay,types,masteredOnly}=s.randomConfig,scope={mode,fromDay,toDay,types:[...types],masteredOnly};
 StudyLanguageStats.recordReview(s.randomConfig.memberId,id,completedAt,cards,scope).then(r=>{s.reviewSaveState=r.synced?"saved":"local";updateReviewSaveMessage(s);}).catch(()=>{s.reviewSaveState="error";updateReviewSaveMessage(s);});
}
function answer(known){
 const s=session;if(!s||!s.flipped||!s.queue.length||s.view==="list")return;
 if(s.mode==="daily"&&ownerSync()&&!StudySync.ready()){renderHome();return;}
 const c=s.queue.shift();
 if(s.mode==="daily"){
  const delta=pendingAttempts(s.key)+1;
  setPendingAttempts(s.key,delta);
  if(known){
   s.known.add(c.id);
   if(ownerSync())StudySync.mark(s.key,c.id,delta);
   else{writeKnown(s.key,s.known);saveGuestAttempts(s.key,savedAttempts(s.key)+delta);}
   setPendingAttempts(s.key,0);
  }else s.queue.push(c);
  s.attempts=attemptTotal(s.key);
  if(ownerSync())StudyLanguageStats.recordDaily(c.id,known).catch(()=>{if(!s.statsStorageError){s.statsStorageError=true;alert("카드별 통계 기록을 기기에 저장하지 못했습니다.");}});
 }else{
  s.attempts++;recordReviewAttempt(s,c,known);
  if(known)s.known.add(c.id);else s.queue.push(c);
  finishReview(s);
 }
 s.flipped=false;renderStudy();
}
function flip(){if(session&&session.queue.length){session.flipped=!session.flipped;renderFlash();}}
function cardContents(card,flip,dir,details){
 const [a,b,c,d,e]=card.data, frag=document.createDocumentFragment();
 if(card.type==="kanji"){
  const main=$("div","card-main kanji",flip&&b?`${a}（${b}）`:a);main.lang="ja";frag.append(main);
  if(flip){
   frag.append($("div","card-detail",c));
   const readings=$("div","reading");
   const kun=$("div"),on=$("div");const kd=$("span","",cardKunReadings(a,d)),od=$("span","",e);kd.lang=od.lang="ja";
   append(kun,$("small","","훈독"),kd);append(on,$("small","","음독"),od);append(readings,kun,on);frag.append(readings);
   const radical=kanjiRadicalText(details?.kanjiHints?.[a]);
   if(radical){const origin=$("div","card-etymology","부수: "+radical);origin.lang="ko";frag.append(origin);}
  }
 } else if(card.type==="ja"){
  const main=$("div","card-main",flip?`${a}（${b}）`:a);main.lang="ja";frag.append(main);if(flip)frag.append($("div","card-detail",c));
 } else {
  const reversed=card.type==="es"&&dir==="reverse";
  const value=(flip!==reversed)?b:a;const main=$("div","card-main",value);
  main.lang=card.type==="en"?(flip?"ko":"en"):((flip!==reversed)?"en":"es");
  frag.append(main);
  if(card.type==="en"&&flip){
   const etymology=details?.en?.[a]?.etymology;
   if(typeof etymology==="string"&&etymology.trim()){const origin=$("div","card-etymology","어원: "+etymology);origin.lang="ko";frag.append(origin);}
  }
  if(card.type==="es"&&flip){
   const hint=details?.esHints?.[a];
   if(typeof hint==="string"&&hint.trim()){const origin=$("div","card-etymology","어원: "+hint);origin.lang="ko";frag.append(origin);}
  }
 }
 return frag;
}
function kanjiFaces(card,flipped,dir,details){
 const faces=$("div","kanji-faces");
 for(const back of [false,true]){
  const face=$("div","kanji-face "+(back?"kanji-face-back":"kanji-face-front"));
  if(flipped!==back)face.setAttribute("aria-hidden","true");
  face.append(cardContents(card,back,dir,details));faces.append(face);
 }
 return faces;
}
function renderFlash(){
 const s=session,card=s.queue[0],area=document.getElementById("flash-area");if(!card||!area)return;
 area.replaceChildren();
 const flash=btn("",`flash-card deck-${card.lang}${s.flipped?" back":""}`,flip);
 flash.id="active-card";flash.setAttribute("aria-label",s.flipped?"카드 앞면으로 뒤집기":"카드 정답 보기");flash.setAttribute("aria-pressed",String(s.flipped));
 const categories={en:"EN · 영어",es:"ES · Español",kanji:"漢字 · 한자",ja:"単語 · 일본어"};
 const type=categories[card.type];
 const details=s.mode==="random"?s.detailsByDay?.get(card.day):s.details;
 append(flash,$("span","card-category",type),$("span","card-origin","DAY "+card.day),(card.type==="kanji"?kanjiFaces(card,s.flipped,s.dir,details):cardContents(card,s.flipped,s.dir,details)),$("span","card-hint",s.flipped?"탭하여 앞면 보기":"탭하여 정답 보기"));
 const actions=$("div","study-actions");const retry=btn("다시 학습","retry",()=>answer(false)),master=btn("암기 완료 ✓","master",()=>answer(true));retry.disabled=master.disabled=!s.flipped;
 append(actions,retry,master);append(area,flash,actions,$("p","help",s.flipped?"모르면 뒤로 보내고, 알면 암기 완료를 선택하세요.":"뜻이나 독음을 떠올린 뒤 카드를 뒤집으세요."));
}
function updateStudyProgress(s){
 const total=s.pool.length,done=total-s.queue.length;
 const count=document.getElementById("study-done"),remaining=document.getElementById("study-remaining"),track=document.getElementById("study-track"),fill=document.getElementById("study-fill");
 if(count)count.textContent=String(done);
 if(remaining)remaining.textContent=(total-done)+"장 남음";
 if(track)track.setAttribute("aria-valuenow",String(done));
 if(fill)fill.style.width=(total?done/total*100:0)+"%";
}
function listDirections(s){return s.lang==="es"?["normal","reverse"]:["normal"];}
function directionLabel(dir){return dir==="reverse"?"EN → ES":"ES → EN";}
function updateVocabularyList(s){
 if(session!==s||s.view!=="list")return;
 const knownByDir=new Map(listDirections(s).map(dir=>[dir,readKnown(progressKey(s.day,s.lang,dir))]));
 for(const input of root.querySelectorAll("input[data-vocab-id]")){
  const known=knownByDir.get(input.dataset.vocabDir);
  input.checked=!!known?.has(input.dataset.vocabId);
 }
 for(const count of root.querySelectorAll("[data-vocab-count]")){
  const known=knownByDir.get(count.dataset.vocabCount);
  count.textContent=s.pool.filter(c=>known?.has(c.id)).length+"/"+s.pool.length;
 }
 updateStudyProgress(s);
}
function setVocabularyKnown(s,card,dir,value){
 if(session!==s||s.view!=="list")return;
 try{
  const key=progressKey(s.day,s.lang,dir),known=readKnown(key);
  if(known.has(card.id)!==value){
   if(ownerSync()){
    if(!StudySync.ready()){renderHome();return;}
    if(value)StudySync.mark(key,card.id);else StudySync.unmark(key,card.id);
   }else{
    if(value)known.add(card.id);else known.delete(card.id);
    writeKnown(key,known);
   }
  }
  reconcileStudyKnown(s);updateVocabularyList(s);
 }catch{
  updateVocabularyList(s);alert("암기 기록을 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.");
 }
}
function vocabularyText(card,details,highlight=false){
 const [a,b,c,d,e]=card.data,box=$("div","vocab-text");
 let word=a,meaning=b,lang=card.type==="en"?"en":card.type==="es"?"es":"ja";
 if(card.type==="kanji"||card.type==="ja"){
  if(b&&b!==a)word=a+"（"+b+"）";
  meaning=c;
 }
 const term=$("strong","vocab-word",highlight?"":word);term.lang=lang;
 if(highlight)term.append($("mark","vocab-search-mark",word));
 const detail=$("span","vocab-meaning",meaning);detail.lang=card.type==="es"?"en":"ko";
 if(card.type==="es"){
  const korean=details?.es?.[a];
  if(typeof korean==="string"&&korean){const gloss=$("span","vocab-korean",korean);gloss.lang="ko";append(detail,document.createTextNode(" · "),gloss);}
 }
 append(box,term,detail);
 if(card.type==="es"){
  const hint=details?.esHints?.[a];
  if(typeof hint==="string"&&hint.trim()){const origin=$("span","vocab-etymology vocab-es-hint","어원: "+hint);origin.lang="ko";box.append(origin);}
 }
 if(card.type==="en"){
  const entry=details?.en?.[a];
  if(typeof entry?.etymology==="string"&&entry.etymology.trim()){
   const origin=$("span","vocab-etymology","어원: "+entry.etymology);origin.lang="ko";box.append(origin);
  }
  if(typeof entry?.example==="string"&&typeof entry?.translation==="string"){
   const example=$("div","vocab-example"),en=$("span","vocab-example-en",entry.example);
   const ko=$("button","vocab-example-ko"),translation=$("span","vocab-example-ko-text",entry.translation);
   en.lang="en";ko.lang="ko";ko.type="button";
   ko.setAttribute("aria-expanded","false");ko.setAttribute("aria-label","한국어 예문 해석 보기");
   ko.addEventListener("click",()=>{
    const reveal=ko.getAttribute("aria-expanded")!=="true";
    ko.setAttribute("aria-expanded",String(reveal));
    ko.setAttribute("aria-label",reveal?entry.translation+" (다시 눌러 숨기기)":"한국어 예문 해석 보기");
   });
   ko.append(translation);append(example,en,ko);box.append(example);
  }
 }
 if(card.type==="kanji"){
  const readings=$("span","vocab-reading");
  if(d){const value=$("span","",d);value.lang="ja";append(readings,document.createTextNode("훈독 "),value);}
  if(e){if(d)readings.append(document.createTextNode(" · "));const value=$("span","",e);value.lang="ja";append(readings,document.createTextNode("음독 "),value);}
  if(d||e)box.append(readings);
  const entry=details?.kanjiHints?.[a],radical=kanjiRadicalText(entry);
  if(radical){const origin=$("span","vocab-etymology vocab-kanji-detail","부수: "+radical);origin.lang="ko";box.append(origin);}
  const examples=Array.isArray(entry?.examples)?entry.examples.filter(v=>typeof v==="string"&&v.trim()):[];
  const hint=typeof entry?.hint==="string"?entry.hint.trim():"";
  if(examples.length||hint){
   const example=$("div","vocab-example");
   if(examples.length){const words=$("span","vocab-example-en",examples.join(" · "));words.lang="ko";example.append(words);}
   if(hint){const explanation=$("span","vocab-example-ko vocab-example-ko-text",hint);explanation.lang="ko";example.append(explanation);}
   box.append(example);
  }
 }
 return box;
}
function vocabularyRow(s,card,knownByDir){
 const row=$("div","vocab-row"),highlight=s.searchTarget===card.id;
 if(highlight)row.classList.add("vocab-search-target");
 row.append(vocabularyText(card,s.details,highlight));
 for(const dir of listDirections(s)){
  const cell=$("label","vocab-check"),input=$("input");input.type="checkbox";input.checked=knownByDir.get(dir).has(card.id);
  input.dataset.vocabId=card.id;input.dataset.vocabDir=dir;
  input.setAttribute("aria-label",card.data[0]+" · "+(s.lang==="es"?directionLabel(dir)+" ":"")+"암기 완료");
  input.addEventListener("change",()=>setVocabularyKnown(s,card,dir,input.checked));
  cell.append(input);row.append(cell);
 }
 return row;
}
function renderVocabularyList(s){
 const list=$("section","vocab-list"+(s.lang==="es"?" vocab-list-es":""));list.setAttribute("aria-label","단어 목록");
 const knownByDir=new Map(listDirections(s).map(dir=>[dir,readKnown(progressKey(s.day,s.lang,dir))]));
 const header=$("div","vocab-row vocab-header");header.append($("span","",s.lang==="en"?"단어 · 뜻 · 어원 · 예문":"단어 · 뜻"));
 for(const dir of listDirections(s)){
  const col=$("div","vocab-col-heading");
  col.append($("span","",s.lang==="es"?directionLabel(dir):"암기 완료"));
  if(s.lang==="es"){
   const count=$("small","",s.pool.filter(c=>knownByDir.get(dir).has(c.id)).length+"/"+s.pool.length);
   count.dataset.vocabCount=dir;col.append(count);
  }
  header.append(col);
 }
 list.append(header);
 const missing=s.lang==="en"?s.pool.some(c=>!s.details?.en?.[c.data[0]]):s.lang==="es"?s.pool.some(c=>!s.details?.es?.[c.data[0]]):false;
 if(missing)list.append($("p","vocab-missing",s.lang==="en"?"일부 카드의 예문 및 해석은 준비 중입니다.":"일부 카드의 한국어 뜻은 준비 중입니다."));
 if(s.lang==="ja"){
  for(const [type,title] of [["kanji","한자"],["ja","일본어 어휘"]]){
   const cards=s.pool.filter(c=>c.type===type);if(!cards.length)continue;
   list.append($("h3","vocab-group",title));
   for(const card of cards)list.append(vocabularyRow(s,card,knownByDir));
  }
 }else for(const card of s.pool)list.append(vocabularyRow(s,card,knownByDir));
 return list;
}
function memberRandom(s){return s.mode==="random"&&!!s.randomConfig&&reviewMemberId()!==null&&s.randomConfig.memberId===reviewMemberId();}
function setRandomVocabularyKnown(s,card,value){
 if(session!==s||s.view!=="list"||!memberRandom(s))return;
 if(value){s.known.add(card.id);s.queue=s.queue.filter(c=>c.id!==card.id);}
 else{s.known.delete(card.id);if(!s.queue.some(c=>c.id===card.id))s.queue.push(card);}
 s.flipped=false;updateStudyProgress(s);finishReview(s);updateReviewSaveMessage(s);
}
function renderRandomVocabularyList(s){
 const list=$("section","vocab-list");list.setAttribute("aria-label","무작위 복습 단어 목록");
 const header=$("div","vocab-row vocab-header");append(header,$("span","","단어 · 뜻 · 어원 · 예문"),$("span","vocab-col-heading","암기 완료"));list.append(header);
 const labels={en:"영어",ja:"일본어",kanji:"한자",es:"스페인어"};
 for(const card of s.pool){
  const row=$("div","vocab-row"),content=vocabularyText(card,s.detailsByDay.get(card.day));
  const origin=$("span","vocab-reading","DAY "+card.day+" · "+labels[card.type]);
  content.prepend(origin);
  const cell=$("label","vocab-check"),input=$("input");input.type="checkbox";input.checked=s.known.has(card.id);
  input.setAttribute("aria-label","DAY "+card.day+" · "+card.data[0]+" · 이번 복습 암기 완료");
  input.addEventListener("change",()=>setRandomVocabularyKnown(s,card,input.checked));
  cell.append(input);append(row,content,cell);list.append(row);
 }
 return list;
}
function selectStudyView(s,view,dir=s.dir){
 if(session!==s)return;
 if(s.mode==="random"){
  if(!memberRandom(s)||s.view===view)return;
  s.view=view;s.flipped=false;renderStudy();return;
 }
 if(view==="cards"&&dir!==s.dir){startDay(s.day,s.lang,dir);return;}
 if(s.view===view)return;
 s.searchTarget=null;s.view=view;s.flipped=false;reconcileStudyKnown(s);renderStudy();
}
function studyModes(s){
 const modes=$("div","mode-row");
 const choices=s.lang==="es"?[["cards","normal","ES → EN"],["cards","reverse","EN → ES"],["list",s.dir,"단어 목록"]]:[["cards","normal","단어 카드"],["list",s.dir,"단어 목록"]];
 for(const [view,dir,label] of choices){
  const b=btn(label,"",()=>selectStudyView(s,view,dir));
  b.setAttribute("aria-pressed",String(s.view===view&&(view==="list"||s.dir===dir)));modes.append(b);
 }
 return modes;
}

function renderStudy(scroll=false){
 const s=session;if(!s)return;
 root.replaceChildren();
 const layout=$("section","study deck-"+s.lang);
 const top=$("div","study-top");append(top,btn("목록으로","outline",renderHome),$("span","header-sub",s.mode==="daily"?"DAY "+s.day+" · "+dateLabel(DAYS.find(d=>d.day===s.day).date):"무작위 복습"));layout.append(top);
 const heading=$("div","study-heading");heading.append($("h1","",s.mode==="random"?"무작위 복습":LANGS[s.lang].short));
 const guidance=$("p","",s.mode==="random"?(memberRandom(s)?`이번 ${s.pool.length}장만 학습하며 복습 완료 시 기록이 저장됩니다.`:`이번 ${s.pool.length}장만 학습하며 암기 기록은 저장하지 않습니다.`):s.lang==="ja"?"한자와 일본어를 섞어 반복합니다.":"모르는 카드는 암기할 때까지 반복합니다.");
 if(s.mode==="daily"&&ownerSync()){
  const row=$("div","study-guidance"),status=$("span","sync-status study-sync-status",studySyncText(StudySync.status()));
  status.setAttribute("role","status");status.title=StudySync.status();append(row,guidance,status);heading.append(row);
 }else heading.append(guidance);
 layout.append(heading);
 const total=s.pool.length,done=total-s.queue.length;
 const progress=$("div","progress-row");const count=$("span"),doneCount=$("strong","",String(done)),remaining=$("span","",s.queue.length+"장 남음");
 doneCount.id="study-done";remaining.id="study-remaining";
 append(count,doneCount,document.createTextNode(" / "+total+"장 암기"));
 if(s.lang==="es"&&s.view==="list")count.append($("small","progress-scope",directionLabel(s.dir)+" 기준"));
 append(progress,count,remaining);
 const track=$("div","progress-track");track.id="study-track";track.setAttribute("role","progressbar");track.setAttribute("aria-label","암기 진행률");track.setAttribute("aria-valuemin","0");track.setAttribute("aria-valuemax",String(total));track.setAttribute("aria-valuenow",String(done));const fill=$("div","progress-fill");fill.id="study-fill";fill.style.width=(total?done/total*100:0)+"%";track.append(fill);append(layout,progress,track);
 if(s.mode==="daily"||memberRandom(s)){
  layout.append(studyModes(s));
  if(s.view==="list"){
   layout.append(s.mode==="random"?renderRandomVocabularyList(s):renderVocabularyList(s));if(memberRandom(s))layout.append(reviewSaveLabel(s));root.append(layout);window.languageStudyAd?.remove();
   if(scroll){
    const target=s.searchTarget?layout.querySelector(".vocab-search-target"):null;
    if(target)requestAnimationFrame(()=>{if(session===s&&s.view==="list"&&target.isConnected)target.scrollIntoView({block:"start",inline:"nearest",behavior:"instant"});});
    else window.scrollTo(0,0);
   }
   return;
  }
 }
 if(s.queue.length){
  const area=$("div","card-container");area.id="flash-area";layout.append(area);
  const bottom=$("div","study-bottom");append(bottom,$("small","",`시도 ${s.attempts}회`),btn("남은 카드 섞기","subtle-button",()=>{s.queue=shuffle(s.queue);s.flipped=false;renderStudy()}));
  if(s.mode==="daily")bottom.append(btn("처음부터","subtle-button",()=>{if(confirm("이 학습의 암기 기록을 초기화할까요?"))resetSession()}));
  layout.append(bottom);
 }else{
  const doneBox=$("div","done");append(doneBox,$("div","done-icon","✓"),$("h2","","암기 완료!"),$("p","",`${total}장을 모두 암기했어요.`));
  if(s.mode==="random")doneBox.append(memberRandom(s)?reviewSaveLabel(s):$("p","","이번 복습 내용은 저장되지 않습니다."));
  const actions=$("div","done-actions");append(actions,btn(s.mode==="random"?`새 카드 ${s.randomConfig?.count??10}장`:"다시 학습","",resetSession),btn("목록으로","",renderHome));doneBox.append(actions,$("p","total-attempts",`총 ${s.attempts}회 시도`));layout.append(doneBox);
 }
 root.append(layout);
 if(s.queue.length){
  renderFlash();
  if(s.mode==="daily")window.languageStudyAd?.show();
 }else window.languageStudyAd?.remove();
 if(scroll)window.scrollTo(0,0);
}
document.getElementById("home-link").addEventListener("click",event=>{event.preventDefault();renderHome();});
document.addEventListener("keydown",e=>{if(!session||session.view==="list"||!session.queue.length||["BUTTON","INPUT","TEXTAREA"].includes(e.target.tagName)||e.repeat)return;if(e.code==="Space"){e.preventDefault();flip();}else if(e.key==="1"&&session.flipped){answer(false)}else if(e.key==="2"&&session.flipped){answer(true)}});
(async()=>{
 try{DAYS=validateManifest(await getJson("./data/manifest.json"));expanded.add(DAYS.at(-1).day);if(ownerSync()){await StudySync.initialize();await StudyLanguageStats.initialize().catch(()=>{});}studyUIReady=true;renderHome();}
 catch(e){showError(e);}
})();

"use strict";
(()=>{
 const $=id=>document.getElementById(id),details=$("language-stats"),content=$("language-stats-content"),status=$("language-stats-status"),unlock=$("language-stats-unlock");
 if(!details)return;
 const user=window.StudyAuth?.currentUser();if(!user)return;
 const sameUser=()=>window.StudyAuth?.currentUser()?.id===user.id;
 const make=(tag,txt="",cls="")=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e;};
 const labels={en:"영어",ja:"일본어",kanji:"한자",es:"스페인어"};
 const colors={en:"#d9ac48",es:"#55aa83",ja:"#6396d9",kanji:"#6396d9"};
 const groups=[["en","영어",colors.en],["es","스페인어",colors.es],["ja","일본어·한자",colors.ja]];
 const fmt=n=>n.toLocaleString("ko-KR");
 const cardParts=id=>{const [day,type,index]=id.split("-");return {day:Number(day),type,index:Number(index)};};
 const dayFiles=new Map();
 let version=0,busy=false;
 async function json(path){const r=await fetch(path,{cache:"no-cache"});if(!r.ok)throw Error("어휘 목록을 불러오지 못했습니다.");return r.json();}
 function getDay(day){
  if(!dayFiles.has(day))dayFiles.set(day,json("../data/day-"+String(day).padStart(3,"0")+".json").catch(e=>{dayFiles.delete(day);throw e;}));
  return dayFiles.get(day);
 }
 // Use the same normal-direction mastery definition as the language home.
 function mastery(days){
  const counts={en:0,ja:0,es:0};
  for(const d of days)for(const [lang,types] of [["en",["en"]],["ja",["kanji","ja"]],["es",["es"]]]){
   const known=StudySync.known("language-notes-v1:"+d.day+":"+lang+":normal");
   for(const type of types)for(let i=0;i<d.counts[type];i++)if(known.has(d.day+"-"+type+"-"+i))counts[lang]++;
  }
  return counts;
 }
 function completedDecks(days){
  const rows=[];
  for(const d of days)for(const [lang,types] of [["en",["en"]],["ja",["kanji","ja"]],["es",["es"]]]){
   const total=types.reduce((n,type)=>n+d.counts[type],0);
   if(!total)continue;
   for(const dir of lang==="es"?["normal","reverse"]:["normal"]){
    const key="language-notes-v1:"+d.day+":"+lang+":"+dir,attempts=StudySync.attempts(key);
    if(!attempts)continue;
    const known=StudySync.known(key);
    if(!types.every(type=>Array.from({length:d.counts[type]},(_,i)=>d.day+"-"+type+"-"+i).every(id=>known.has(id))))continue;
    const label=lang==="ja"?"일본어·한자":labels[lang]+(lang==="es"?" · "+(dir==="normal"?"ES → EN":"EN → ES"):"");
    rows.push({day:d.day,lang,dir,attempts,label});
   }
  }
  return rows.sort((a,b)=>b.attempts-a.attempts||a.day-b.day||a.lang.localeCompare(b.lang)||a.dir.localeCompare(b.dir));
 }
 function summarize(events){
  const daily=new Map(),review=new Map(),sets=[];
  for(const {payload:p} of events){
   const target=p.kind==="daily"?daily:review;
   for(const [id,attempts,retries,word] of p.cards){
    const row=target.get(id)||{id,attempts:0,retries:0,word:""};
    row.attempts+=attempts;row.retries+=retries;if(word)row.word=word;target.set(id,row);
   }
   if(p.kind==="review")sets.push(p);
  }
  const rank=(m,metric)=>[...m.values()].sort((a,b)=>b[metric]-a[metric]||a.id.localeCompare(b.id));
  return {daily:rank(daily,"attempts"),review:rank(review,"retries"),sets:sets.sort((a,b)=>b.completedAt-a.completedAt),cards:sets.reduce((n,s)=>n+s.cards.length,0)};
 }
 async function fillLabels(pairs){
  const byDay=new Map();
  for(const [r,el] of pairs){if(r.word)continue;const p=cardParts(r.id);if(!byDay.has(p.day))byDay.set(p.day,[]);byDay.get(p.day).push([p,el]);}
  const days=[...byDay.keys()];
  for(let i=0;i<days.length;i+=6)await Promise.all(days.slice(i,i+6).map(async day=>{
   try{
    const data=await getDay(day);
    for(const [p,el] of byDay.get(day)){
     const row=data[p.type]?.[p.index];if(row&&el.isConnected)el.textContent=(p.type==="ja"||p.type==="kanji")&&row[1]&&row[1]!==row[0]?row[0]+"（"+row[1]+"）":row[0];
    }
   }catch{}
  }));
 }
 function rankList(rows,start,max,metric="retries",deck=false){
  const list=make("ol","","language-rank"),pairs=[];
  for(const [i,r] of rows.entries()){
   const p=deck?{day:r.day,type:r.lang}:cardParts(r.id),li=make("li","","language-rank-row"),name=make("div","","language-rank-label"),word=make("span",deck?"DAY "+r.day:r.word||"DAY "+p.day+" · "+labels[p.type]+" "+(p.index+1));
   name.append(word,make("small",deck?r.label:"DAY "+p.day+" · "+labels[p.type]));
   const track=make("div","","language-rank-track"),bar=make("div","","language-rank-fill");bar.style.width=(100*r[metric]/max)+"%";bar.style.setProperty("--rank-color",colors[p.type]);track.append(bar);track.setAttribute("aria-hidden","true");
   li.append(make("span",String(start+i),"language-rank-number"),name,track,make("span",fmt(r[metric])+"회","language-rank-count"));list.append(li);if(!deck)pairs.push([r,word]);
  }
  return {list,pairs};
 }
 function rankSection(title,rows,metric="retries",deck=false){
  const section=make("section","","language-stats-section");section.append(make("h3",title));
  if(!rows.length){section.append(make("p",deck?"완료된 학습 세트가 없습니다.":metric==="attempts"?"기록된 학습 어휘가 없습니다.":"기록된 재시도 어휘가 없습니다.","account-muted"));return section;}
  const max=Math.max(1,rows[0][metric]),top=rankList(rows.slice(0,5),1,max,metric,deck);section.append(top.list);queueMicrotask(()=>fillLabels(top.pairs));
  if(rows.length>5){
   const more=make("details","","language-rank-more"),closedLabel="전체 보기 ("+fmt(rows.length)+"개)",summary=make("summary",closedLabel,"language-rank-toggle"),extra=make("div","","language-rank-extra");more.append(summary,extra);section.append(more);
   let expanded=false;more.addEventListener("toggle",()=>{summary.textContent=more.open?"접기":closedLabel;if(!more.open||expanded)return;expanded=true;const rest=rankList(rows.slice(5),6,max,metric,deck);extra.append(rest.list);void fillLabels(rest.pairs);});
  }
  return section;
 }
 function shareSection(counts){
  const section=make("section","","language-stats-section");section.append(make("h3","언어별 학습 완료 어휘 비중"));
  const total=Object.values(counts).reduce((a,b)=>a+b,0),row=make("div","","language-stats-share"),donut=make("div","","language-stats-donut"),center=make("div","","language-stats-donut-center"),legend=make("div","","language-stats-legend");
  const segments=[];let end=0;
  for(const [lang,label,color] of groups){const n=counts[lang],pct=total?n/total*100:0,start=end;end+=pct;if(pct>0)segments.push(color+" "+start+"% "+end+"%");const dot=make("i","","language-stats-dot");dot.style.background=color;const item=make("div","","language-stats-legend-row");item.append(dot,make("span",label),make("strong",fmt(n)+"장 ("+pct.toFixed(1)+"%)"));legend.append(item);}
  if(total)donut.style.setProperty("--share-gradient","conic-gradient("+segments.join(",")+")");
  center.append(make("strong",fmt(total)),make("small","학습 완료"));donut.append(center);donut.setAttribute("aria-label","총 "+fmt(total)+"장 학습 완료");row.append(donut,legend);section.append(row);return section;
 }
 function koreanTime(ms){
  const parts=new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(ms));
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return p.year.slice(-2)+". "+Number(p.month)+". "+Number(p.day)+". "+p.hour+":"+p.minute;
 }
 function reviewScopeLabel(scope){
  if(!scope)return "";
  if(scope.mode==="all")return "범위: 전 범위";
  if(scope.mode==="mastered")return "범위: 학습한 어휘만";
  const {fromDay,toDay,types,masteredOnly}=scope,oneDay=fromDay===toDay;
  const day="DAY "+fromDay+(oneDay?"":"-"+toDay),languages=[];
  // The quick options and an unrestricted mastered filter need no language list.
  if(!(masteredOnly&&types.length===4)){
   if(types.includes("en"))languages.push("영어");
   if(types.includes("ja")&&types.includes("kanji"))languages.push("한자 및 일본어");
   else if(types.includes("kanji"))languages.push("한자");
   else if(types.includes("ja"))languages.push("일본어");
   if(types.includes("es"))languages.push("스페인어");
  }
  let label="범위: "+day;
  if(languages.length)label+=(oneDay?" · ":" ")+languages.join(" · ");
  if(masteredOnly)label+=" · 학습한 어휘만";
  return label;
 }
 function history(sets,onClose){
  const box=make("section","","language-review-history");box.hidden=true;box.id="language-review-history";
  const header=make("div","","language-review-header"),close=make("button","접기","language-review-close");close.type="button";close.setAttribute("aria-label","완료된 복습 세트 접기");close.addEventListener("click",onClose);header.append(make("h3","완료된 복습 세트"),close);box.append(header);
  if(!sets.length){box.append(make("p","완료된 복습 세트가 없습니다.","account-muted"));return box;}
  for(const set of sets){
   const item=make("details","","language-review-entry"),sum=make("summary","","language-review-summary"),total=set.cards.reduce((n,c)=>n+c[1],0);
   const line=make("span","","language-review-line");line.append(make("span",koreanTime(set.completedAt)+" -","language-review-time"),make("span","단어 "+fmt(set.cards.length)+"개 · 시도 "+fmt(total)+"회","language-review-counts"));sum.append(line);item.append(sum);
   let shown=false;item.addEventListener("toggle",()=>{if(!item.open||shown)return;shown=true;const scope=reviewScopeLabel(set.scope);if(scope)item.append(make("p",scope,"language-review-scope"));const list=make("ol","","language-review-words");
    for(const [cardId,attempts,retries,word,meaning] of set.cards){const p=cardParts(cardId),li=make("li","","language-review-word"),main=make("div"),meta=make("small","DAY "+p.day+" · "+labels[p.type]);main.append(meta,make("strong",word),make("p",meaning));li.append(main,make("span",fmt(attempts)+"회 시도","language-review-attempts"));list.append(li);}item.append(list);
   });
   box.append(item);
  }
  return box;
 }
 function render(counts,data,decks){
  const stats=summarize(data.events),total=Object.values(counts).reduce((a,b)=>a+b,0),grid=make("div","","stats-grid language-stats-metrics");
  function metric(label,value,unit,button=false){const el=make(button?"button":"div","","stats-metric"+(button?" language-stats-metric-button":""));el.append(make("span",label),make("strong",fmt(value)+unit));if(button)el.type="button";return el;}
  const setButton=metric("누적 복습 세트",stats.sets.length,"회",true),panel=history(stats.sets,()=>setHistoryOpen(false,true));setButton.setAttribute("aria-expanded","false");setButton.setAttribute("aria-controls",panel.id);
  function setHistoryOpen(open,focus=false){panel.hidden=!open;setButton.setAttribute("aria-expanded",String(open));if(focus)setButton.focus();}
  setButton.addEventListener("click",()=>setHistoryOpen(panel.hidden));
  grid.append(metric("누적 암기 어휘",total,"장"),metric("누적 복습 카드",stats.cards,"장"),setButton);content.replaceChildren(grid,panel,rankSection("신규 학습 시 시도 횟수 TOP 5 세트",decks,"attempts",true),rankSection("신규 학습 시 시도 횟수 TOP 5 어휘",stats.daily,"attempts"),rankSection("무작위 복습 시 재시도 횟수 TOP 5 어휘",stats.review),shareSection(counts));content.hidden=false;
  status.textContent=data.pending?"동기화 대기 중인 완료 기록을 함께 표시합니다.":"";
 }
 async function load(){
  if(!details.open||busy||!sameUser())return;
  const ticket=++version;busy=true;content.hidden=true;content.replaceChildren();status.textContent="학습 기록 확인 중…";
  try{
   await StudySync.initialize();
   if(!StudySync.ready()){status.textContent="사용자 정보 보호를 위해 비밀번호를 한번 더 입력해주세요";unlock.hidden=false;return;}
   unlock.hidden=true;
   const [days,data]=await Promise.all([json("../data/manifest.json"),StudyLanguageStats.load()]);
   if(ticket!==version||!sameUser()||!details.open)return;
   render(mastery(days),data,completedDecks(days));
  }catch(e){if(ticket===version&&sameUser())status.textContent=e?.status===404?"통계 서버가 아직 연결되지 않았습니다.":"통계를 불러오지 못했습니다. 닫고 다시 열어 주세요.";}
  finally{busy=false;if(details.open&&ticket!==version&&sameUser())void load();}
 }
 details.addEventListener("toggle",()=>{if(details.open)void load();else{++version;content.replaceChildren();content.hidden=true;unlock.hidden=true;status.textContent="";}});
 unlock.addEventListener("submit",async e=>{
  e.preventDefault();if(busy||!sameUser())return;
  const input=$("language-stats-password"),pw=input.value,button=unlock.querySelector("button");input.value="";button.disabled=true;busy=true;status.textContent="비밀번호 확인 중…";
  try{await StudySync.unlock(pw);unlock.hidden=true;}catch{status.textContent="비밀번호를 다시 확인해 주세요.";input.focus();return;}finally{busy=false;button.disabled=false;}
  void load();
 });
 window.addEventListener("language-stats-reset",()=>{++version;dayFiles.clear();if(details.open)void load();});
})();

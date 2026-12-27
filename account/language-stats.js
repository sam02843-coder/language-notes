"use strict";
(()=>{
 const $=id=>document.getElementById(id),details=$("language-stats"),content=$("language-stats-content"),status=$("language-stats-status"),unlock=$("language-stats-unlock");
 if(!details)return;
 const user=window.StudyAuth?.currentUser();if(!user)return;
 const sameUser=()=>window.StudyAuth?.currentUser()?.id===user.id;
 const make=(tag,txt="",cls="")=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e;};
 const labels={en:"영어",ja:"일본어",kanji:"한자",es:"스페인어"};
 const groups=[["en","영어","#6396d9"],["es","스페인어","#55aa83"],["ja","일본어·한자","#d9ac48"]];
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
  const rank=m=>[...m.values()].sort((a,b)=>b.retries-a.retries||a.id.localeCompare(b.id));
  return {daily:rank(daily),review:rank(review),sets:sets.sort((a,b)=>b.completedAt-a.completedAt),cards:sets.reduce((n,s)=>n+s.cards.length,0)};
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
 function rankList(rows,start,max,color){
  const list=make("ol","","language-rank"),pairs=[];
  for(const [i,r] of rows.entries()){
   const p=cardParts(r.id),li=make("li","","language-rank-row"),name=make("div","","language-rank-label"),word=make("span",r.word||"DAY "+p.day+" · "+labels[p.type]+" "+(p.index+1));
   name.append(word,make("small","DAY "+p.day+" · "+labels[p.type]));
   const track=make("div","","language-rank-track"),bar=make("div","","language-rank-fill");bar.style.width=(100*r.retries/max)+"%";bar.style.setProperty("--rank-color",color);track.append(bar);track.setAttribute("aria-hidden","true");
   li.append(make("span",String(start+i),"language-rank-number"),name,track,make("span",fmt(r.retries)+"회","language-rank-count"));list.append(li);pairs.push([r,word]);
  }
  return {list,pairs};
 }
 function rankSection(title,rows,color){
  const section=make("section","","language-stats-section");section.append(make("h3",title));
  if(!rows.length){section.append(make("p","기록된 재시도 어휘가 없습니다.","account-muted"));return section;}
  const max=Math.max(1,rows[0].retries),top=rankList(rows.slice(0,5),1,max,color);section.append(top.list);queueMicrotask(()=>fillLabels(top.pairs));
  if(rows.length>5){
   const more=make("details","","language-rank-more"),summary=make("summary","전체 보기 ("+fmt(rows.length)+"개)","language-rank-toggle"),extra=make("div","","language-rank-extra");more.append(summary,extra);section.append(more);
   let expanded=false;more.addEventListener("toggle",()=>{if(!more.open||expanded)return;expanded=true;const rest=rankList(rows.slice(5),6,max,color);extra.append(rest.list);void fillLabels(rest.pairs);});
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
  return p.year+"년 "+Number(p.month)+"월 "+Number(p.day)+"일 "+p.hour+":"+p.minute;
 }
 function history(sets){
  const box=make("section","","language-review-history");box.hidden=true;box.id="language-review-history";box.append(make("h3","완료된 복습 세트"));
  if(!sets.length){box.append(make("p","완료된 복습 세트가 없습니다.","account-muted"));return box;}
  for(const set of sets){
   const item=make("details","","language-review-entry"),sum=make("summary","","language-review-summary"),total=set.cards.reduce((n,c)=>n+c[1],0);
   sum.append(make("span",koreanTime(set.completedAt)+" - 단어 "+fmt(set.cards.length)+"개 · 시도 "+fmt(total)+"회"));item.append(sum);
   let shown=false;item.addEventListener("toggle",()=>{if(!item.open||shown)return;shown=true;const list=make("ol","","language-review-words");
    for(const [cardId,attempts,retries,word,meaning] of set.cards){const p=cardParts(cardId),li=make("li","","language-review-word"),main=make("div"),meta=make("small","DAY "+p.day+" · "+labels[p.type]);main.append(meta,make("strong",word),make("p",meaning));li.append(main,make("span",fmt(attempts)+"회 시도","language-review-attempts"));list.append(li);}item.append(list);
   });
   box.append(item);
  }
  return box;
 }
 function render(counts,data){
  const stats=summarize(data.events),total=Object.values(counts).reduce((a,b)=>a+b,0),grid=make("div","","stats-grid language-stats-metrics");
  function metric(label,value,unit,button=false){const el=make(button?"button":"div","","stats-metric"+(button?" language-stats-metric-button":""));el.append(make("span",label),make("strong",fmt(value)+unit));if(button)el.type="button";return el;}
  const setButton=metric("누적 복습 세트",stats.sets.length,"회",true),panel=history(stats.sets);setButton.setAttribute("aria-expanded","false");setButton.setAttribute("aria-controls",panel.id);
  setButton.addEventListener("click",()=>{panel.hidden=!panel.hidden;setButton.setAttribute("aria-expanded",String(!panel.hidden));});
  grid.append(metric("누적 암기 어휘",total,"장"),metric("누적 복습 카드",stats.cards,"장"),setButton);content.replaceChildren(grid,panel,rankSection("신규 학습 시 재시도 횟수 TOP 5",stats.daily,"#6495ce"),rankSection("무작위 복습 시 재시도 횟수 TOP 5",stats.review,"#d5a35a"),shareSection(counts),make("p","카드별 시도와 복습 세트는 통계 기능 추가 이후의 기록만 집계합니다.","language-stats-note"));content.hidden=false;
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
   render(mastery(days),data);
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

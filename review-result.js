"use strict";
window.ReviewResult=(()=>{
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const crumb='<nav class="quiz-crumb"><a href="#" class="quiz-button">← 회차 목록</a></nav>';
 const slotFromHash=hash=>hash==="#review-random/result"?"random":/^#day-([1-9]\d*)\/review-result$/.test(hash)?"daily-"+hash.match(/^#day-(\d+)/)[1]:null;
 const resultHash=slot=>slot==="random"?"#review-random/result":"#day-"+slot.slice(6)+"/review-result";
 const modelFor=(q,r)=>q.type==="dual"?{correctKo:r.correctKo,correctEn:r.correctEn}:q.type==="choice"&&q.options===undefined?{correctChoice:r.correctChoice}:{correct:r.correct,...(q.type==="choice"?{correctChoice:r.correctChoice}:{})};
 const hasModel=(q,m)=>!!m&&(q.type==="dual"?typeof m.correctKo==="string"&&typeof m.correctEn==="string":q.type==="choice"?/^[A-E]$/.test(m.correctChoice||""):typeof m.correct==="string");
 const validRows=(rows,qs)=>Array.isArray(rows)&&rows.length===qs.length&&rows.every((r,i)=>r&&r.day===qs[i].day&&r.index===qs[i].index);
 function storeModels(value,rows,qs){
   const next={...value,models:qs.map((q,i)=>modelFor(q,rows[i]))};
   // The encrypted server field has a 60 KB base64 limit; retain the original compact record if needed.
   return next.models.every((m,i)=>hasModel(qs[i],m))&&new TextEncoder().encode(JSON.stringify(next)).length<=44000?next:value;
 }
 function savedAnswers(scope,qs,rows){
   if(!validRows(rows,qs))throw Error("복습 결과 형식 오류");
   return qs.map((q,i)=>{
     const r=rows[i];
     if(scope==="geography"){
       if(q.type==="choice"){const v=r.answer??r.choice??r.ko??"";return {ko:v,en:v};}
       return {ko:r.ko??"",en:r.en??""};
     }
     return {answer:r.answer??""};
   });
 }
 async function modelsFor(c,record,value,qs){
   if(Array.isArray(value.models)&&value.models.length===qs.length&&value.models.every((m,i)=>hasModel(qs[i],m)))return value.models;
   // Older records stored only answers and scores. The grade endpoint is read-only.
   const {rows}=await c.request(c.path+"/grade","POST",{generation:record.generation,expectedRevision:record.revision,answers:savedAnswers(c.scope,qs,value.rows)},true);
   if(!validRows(rows,qs))throw Error("모범 답안 형식 오류");
   const models=qs.map((q,i)=>modelFor(q,rows[i]));
   if(models.some((m,i)=>!hasModel(qs[i],m)))throw Error("모범 답안 형식 오류");
   return models;
 }
 async function originalGrades(scope,qs){
   if(StudyAuth.currentUser()?.role!=="admin"||!await GeoCrypto.ready())throw Error("비밀번호 확인이 필요합니다.");
   const response=await fetch("data/manifest.json",{cache:"no-store"});
   if(!response.ok)throw Error("해설 목록 오류");
   const manifest=await response.json(),days=[...new Set(qs.map(q=>q.day))];
   return new Map(await Promise.all(days.map(async day=>{
     try{
       const d=manifest.days.find(x=>x.day===day&&x.status==="completed");if(!d)return [day,null];
       const prefix=scope==="geography"?"geo-quiz-v1:result:":"geomorphology:v1:owner:result:";
       const grade=d.resultFile?await GeoCrypto.readResult(d):JSON.parse(localStorage.getItem(prefix+day)||"null");
       if(!grade||grade.day!==day||grade.sourceDay!==d.sourceDay||!Array.isArray(grade.rows))return [day,null];
       let report=grade.report;
       if(scope==="geomorphology"&&!report&&d.resultFile&&day<=2&&GeoCrypto.readReport){try{report=await GeoCrypto.readReport(d);}catch{}}
       return [day,{rows:grade.rows,report}];
     }catch{return [day,null];}
   })));
 }
 const block=(label,html,cls="")=>'<div'+(cls?' class="'+cls+'"':"")+'><span class="grade-label">'+label+'</span>'+html+'</div>';
 const mark=correct=>correct?"정답":"오답";
 const choiceText=(q,v)=>{const options=q.options||GeoContent.choice(q.prompt)?.options;return /^[A-E]$/.test(v||"")?v+". "+(options?.[v.charCodeAt(0)-65]||""):"미응답";};
 function rowHtml(scope,q,r,m,original,visuals,admin,i){
   const geo=scope==="geography",dual=q.type==="dual",choice=q.type==="choice",essay=q.type==="essay";
   const score=dual?r.koScore+r.enScore:r.score;
   const verdict=dual?"한국어 "+mark(r.koScore===3)+" · 영어 "+mark(r.enScore===2):essay?"자기 채점 "+score+" / "+q.points+"점":mark(score===q.points);
   const question=geo?GeoContent.promptHtml(q.prompt)+(q.privateFigure||""):'<p class="question-text">'+esc(q.prompt+(choice?"\n"+q.options.map((o,j)=>"ABCDE"[j]+". "+o).join("\n"):""))+'</p>'+GeomorphContent.figure(q);
   const formatPair=(ko,en)=>'<strong>'+esc(ko||"미응답")+'</strong><span lang="en">'+esc(en||"미응답")+'</span>';
   const answer=dual?formatPair(r.ko,r.en):esc(choice?choiceText(q,r.answer??r.choice??r.ko):r.answer||"미응답");
   const model=dual?formatPair(m.correctKo,m.correctEn):esc(choice?choiceText(q,m.correctChoice):m.correct);
   let detail="";
   if(admin){
     const source=original?.get(q.day),x=source?.rows?.[q.index];
     if(x?.number===q.index+1){
       if(x.clue)detail+=block("핵심 독해",esc(x.clue));
       if(x.explanation)detail+=block("해설",esc(x.explanation));
       if(visuals)detail+=visuals(x,source.report)||"";
       if(x.material)detail+=block("단권화 자료",geo&&GeoContent.materialHtml?GeoContent.materialHtml(x.material):esc(x.material));
       if(!detail)detail=block("해설","등록된 해설이 없습니다.");
     }else detail=block("해설","해설을 불러오지 못했습니다.");
   }
   return '<details class="grade-item"><summary><span>Q'+(i+1)+'. DAY '+q.day+' · Q'+(q.index+1)+'</span><span>'+esc(verdict)+'</span></summary><div class="grade-body">'+question+block("모범 답안",model,"grade-answer")+block("복습 제출 답안",answer)+detail+'</div></details>';
 }
 async function show(c,app,questions,visuals){
   const hash=location.hash,random=c.slot==="random",day=c.slot.slice(6),title=random?"무작위 복습 퀴즈 채점 결과":"DAY "+day+" 복습 퀴즈 채점 결과";
   const current=()=>{if(location.hash!==hash)return false;try{c.assert();return true;}catch{return false;}};
   const heading=crumb+'<div class="quiz-heading"><h1>'+title+'</h1></div>';
   if(!current())return;
   // Unlock the owner grade key only when owner explanations are requested.
   if(c.admin&&!await GeoCrypto.ready()){
     if(!current())return;
     app.innerHTML=heading+'<div class="submit-panel"><p>사용자 정보 보호를 위해 비밀번호를 한번 더 입력해주세요.</p><form id="review-result-unlock" class="geo-login-fields"><label class="geo-login-label">Password<input type="password" autocomplete="current-password" required></label><button type="submit" class="quiz-button primary">결과 열기</button><p role="status"></p></form></div>';
     const form=app.querySelector("form"),input=form.querySelector("input"),button=form.querySelector("button"),status=form.querySelector('[role="status"]');
     form.onsubmit=async e=>{e.preventDefault();if(button.disabled)return;const password=input.value;input.value="";button.disabled=true;status.textContent="비밀번호 확인 중…";try{
       if(!await GeoCrypto.verifyLoginPassword(password)||!await GeoCrypto.unlock(password))throw Error();
       if(!await StudySync.draftCredentials())await StudySync.draftCredentials(password);
       if(current())await show(c,app,questions,visuals);
     }catch{if(current()){status.textContent="비밀번호 또는 연결 상태를 확인해 주세요.";button.disabled=false;input.focus();}}};return;
   }
   if(!current())return;
   app.innerHTML=heading+'<p role="status">복습 채점 결과 불러오는 중…</p>';
   try{
     const {record}=await c.read(true);if(!current())return;
     if(!record?.result){app.innerHTML=heading+'<div class="submit-panel"><p>저장된 복습 채점 결과가 없습니다.</p></div>';return;}
     const value=await c.decrypt("result",record,true);
     const qs=await questions(c.scope,record.refs);
     if(!value||!validRows(value.rows,qs)||!Number.isFinite(value.score)||!Number.isFinite(value.total))throw Error("복습 결과 형식 오류");
     if(!current())return;
     const [models,original]=await Promise.all([modelsFor(c,record,value,qs),c.admin?originalGrades(c.scope,qs).catch(()=>new Map()):null]);
     if(!current())return;
     const retry=random?"#review-random":"#day-"+day+"/retry",back=random?"#":"#day-"+day+"/result";
     app.innerHTML=heading+'<div class="submit-panel"><h2>'+esc(value.score)+' / '+esc(value.total)+'점</h2></div><section class="quiz-section">'+qs.map((q,i)=>rowHtml(c.scope,q,value.rows[i],models[i],original,visuals,c.admin,i)).join("")+'</section><div class="quiz-actions"><a class="quiz-button primary" href="'+retry+'">다시 풀기</a><a class="quiz-button" href="'+back+'">'+(random?"회차 목록":"최초 채점 결과")+'</a></div>';
     window.scrollTo(0,0);
   }catch(e){
     if(!current())return;
     app.innerHTML=heading+'<div class="submit-panel"><p role="alert">'+esc(e?.message==="answer key pending"?"모범답안이 아직 등록되지 않았습니다.":"복습 채점 결과를 불러오지 못했습니다.")+'</p><button class="quiz-button" type="button">다시 시도</button></div>';
     app.querySelector("button").onclick=()=>show(c,app,questions,visuals);
   }
 }
 return Object.freeze({slotFromHash,resultHash,storeModels,show});
})();

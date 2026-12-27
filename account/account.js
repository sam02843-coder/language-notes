"use strict";
(() => {
 const $=id=>document.getElementById(id);
 const user=window.StudyAuth?.currentUser();
 const loginUrl=new URL("../geography/?return=account",location.href);
 if(!user){location.replace(loginUrl.href);return;}
 if(window.StudyMembers?.user()){window.StudyMemberAccount.start(user);return;}
 $("admin-menu").hidden=false;
 const roleLabels=Object.freeze({admin:"관리자",standard:"Standard",basic:"Basic"});
 // Only the legacy owner is connected to the existing grade files and sync backend.
 // The future multi-user provider must supply its own account-scoped data adapter.
 const legacyOwner=user.id==="legacy-owner"&&user.role==="admin";
 $("account-role").textContent=roleLabels[user.role]||"회원";
 $("account-username").textContent=user.username;
 $("account-loading").hidden=true;$("account-content").hidden=false;
 const buttons=[...document.querySelectorAll("[data-reset]")];
 if(!legacyOwner){
   for(const b of buttons)b.disabled=true;
   $("geo-reset-status").textContent="준비 중";$("geomorph-reset-status").textContent="준비 중";
   $("reset-note").textContent="회원별 학습 기록 저장 기능 연결 후 이용할 수 있습니다.";
 }
 const stillOwner=()=>legacyOwner&&window.StudyAuth?.currentUser()?.id===user.id;
 const checkSession=()=>{
   if(window.StudyAuth?.currentUser()?.id!==user.id){
     $("account-content").hidden=true;window.GeoCrypto?.lock();window.StudySync?.lock();
     location.replace(loginUrl.href);
   }
 };
 window.addEventListener("storage",checkSession);
 window.addEventListener("pageshow",checkSession);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkSession();});
 async function json(path){
   const response=await fetch(new URL(path,location.href),{cache:"no-store"});
   if(!response.ok)throw Error("데이터를 불러오지 못했습니다.");
   return response.json();
 }
 function validGrade(day,g){
   return g&&g.day===day.day&&g.sourceDay===day.sourceDay&&Array.isArray(g.rows)&&g.rows.length===20&&g.rows.every((r,i)=>r.number===i+1&&Number.isInteger(r.koScore)&&r.koScore>=0&&r.koScore<=3&&Number.isInteger(r.enScore)&&r.enScore>=0&&r.enScore<=2)&&g.koScore===g.rows.reduce((a,r)=>a+r.koScore,0)&&g.enScore===g.rows.reduce((a,r)=>a+r.enScore,0)&&g.score===g.koScore+g.enScore;
 }
 let statsBusy=false,statsLoaded=false;
 const statsStatus=$("stats-status"),statsUnlock=$("stats-unlock"),statsContent=$("stats-content");
 function make(tag,text,className){
   const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;
 }
 function validGeomorphGrade(day,g){
   return g&&g.day===day.day&&g.sourceDay===day.sourceDay&&Array.isArray(g.rows)&&g.rows.length===10&&g.rows.every((r,i)=>r.number===i+1&&Number.isInteger(r.score)&&r.score>=0&&r.score<=(i<8?8:18))&&g.fillScore===g.rows.slice(0,8).reduce((sum,r)=>sum+r.score,0)&&g.essayScore===g.rows.slice(8).reduce((sum,r)=>sum+r.score,0)&&g.score===g.fillScore+g.essayScore;
 }
 const statScopes=[
   {title:"영어 지리 노트",path:"geography",labels:["한국어 / 60","영어 / 40"],keys:["koScore","enScore"],localPrefix:"geo-quiz-v1:result:",read:day=>window.GeoCrypto.readResult(day),valid:validGrade},
   {title:"지형학 노트",path:"geomorphology",labels:["기입형 / 64","서술형 / 36"],keys:["fillScore","essayScore"],localPrefix:"geomorphology:v1:owner:result:",read:day=>window.GeoCrypto.readGeomorphResult(day),valid:validGeomorphGrade}
 ];
 function showStats(groups){
   statsContent.replaceChildren();
   const messages=[];
   for(const {scope,results,failed,manifestError} of groups){
     const section=make("h3",scope.title);
     if(scope.path==="geomorphology")section.className="stats-note";
     if(manifestError){statsContent.append(section,make("p","성적 목록을 불러오지 못했습니다. 통계를 닫고 다시 열어 주세요.","account-muted"));continue;}
     if(!results.length){
       statsContent.append(section,make("p",failed?"성적을 불러오지 못했습니다. 통계를 닫고 다시 열어 주세요.":"아직 채점된 퀴즈가 없습니다.","account-muted"));
       continue;
     }
     if(failed)messages.push(scope.title+": "+failed+"개 회차의 성적을 불러오지 못했습니다.");
     const avg=results.reduce((sum,{grade})=>sum+grade.score,0)/results.length;
     const metrics=make("div",undefined,"stats-grid");
     for(const [label,value] of [["채점 완료",results.length+"회"],["평균 점수",Number(avg.toFixed(1))+"점"],["최고 점수",Math.max(...results.map(r=>r.grade.score))+"점"]]){
       const item=make("div",undefined,"stats-metric");item.append(make("span",label),make("strong",value));metrics.append(item);
     }
     const table=make("table",undefined,"stats-table");table.setAttribute("aria-label",scope.title+" 회차별 성적");
     const head=make("thead"),headerRow=make("tr");
     for(const title of ["회차",...scope.labels,"총점 / 100"]){const cell=make("th",title);cell.scope="col";headerRow.append(cell);}
     head.append(headerRow);const tbody=make("tbody");
     for(const {day,grade} of results.sort((a,b)=>b.day.day-a.day.day)){
       const row=make("tr"),cell=make("td"),link=make("a","DAY "+day.day);
       link.href=new URL("../"+scope.path+"/#day-"+day.day+"/result",location.href).href;cell.append(link);
       row.append(cell,...scope.keys.map(key=>make("td",grade[key])),make("td",grade.score));tbody.append(row);
     }
     table.append(head,tbody);
     if(scope.path==="geography")statsContent.append(metrics,section,table);
     else statsContent.append(section,metrics,table);
   }
   statsStatus.textContent=messages.length?messages.join(" ")+" 확인된 성적만 집계합니다.":"";
   statsContent.hidden=false;
 }
 async function loadStats(){
   if(statsBusy||statsLoaded||!$("quiz-stats").open)return;
   if(!stillOwner()){statsStatus.textContent="회원별 성적 통계 연결 후 이용할 수 있습니다.";return;}
   statsBusy=true;statsStatus.textContent="성적 목록 확인 중…";
   try{
     const groups=await Promise.all(statScopes.map(async scope=>{
       const group={scope,days:[],results:[],failed:0,manifestError:false};
       try{
         const manifest=await json("../"+scope.path+"/data/manifest.json");
         if(!Array.isArray(manifest.days))throw Error("잘못된 퀴즈 목록");
         group.days=manifest.days.filter(d=>Number.isSafeInteger(d.day)&&d.day>0&&d.status==="completed");
       }catch{group.manifestError=true;}
       return group;
     }));
     if(!stillOwner())return;
     if(groups.some(group=>group.days.some(d=>d.resultFile))&&!await window.GeoCrypto.ready()){
       if(!stillOwner())return;
       statsStatus.textContent="사용자 정보 보호를 위해 비밀번호를 한번 더 입력해주세요";
       statsUnlock.hidden=false;return;
     }
     if(!stillOwner())return;
     statsUnlock.hidden=true;statsStatus.textContent="성적 집계 중…";
     for(const group of groups){
       for(const day of group.days){
         if(!stillOwner())return;
         try{
           const grade=day.resultFile?await group.scope.read(day):JSON.parse(localStorage.getItem(group.scope.localPrefix+day.day)||"null");
           if(group.scope.valid(day,grade))group.results.push({day,grade});else group.failed++;
         }catch{group.failed++;}
       }
     }
     if(stillOwner()){showStats(groups);statsLoaded=groups.every(g=>!g.manifestError&&g.failed===0);}
   }catch{if(stillOwner())statsStatus.textContent="성적 목록을 불러오지 못했습니다. 통계를 닫고 다시 열어 주세요.";}
   finally{statsBusy=false;}
 }
 $("quiz-stats").addEventListener("toggle",loadStats);
 statsUnlock.addEventListener("submit",async e=>{
   e.preventDefault();if(statsBusy||!stillOwner())return;
   const input=$("stats-password"),password=input.value,button=statsUnlock.querySelector("button");
   input.value="";button.disabled=true;statsBusy=true;statsStatus.textContent="비밀번호 확인 중…";
   try{
     if(!await window.GeoCrypto.verifyLoginPassword(password)||!await window.GeoCrypto.unlock(password))throw Error();
     statsUnlock.hidden=true;
   }catch{statsStatus.textContent="비밀번호가 올바르지 않습니다. 다시 확인해주세요.";input.focus();return;}
   finally{statsBusy=false;button.disabled=false;}
   await loadStats();
 });
 const feedback=$("reset-feedback"),syncUnlock=$("sync-unlock");
 const eligible=buttons.filter(b=>["language","all"].includes(b.dataset.reset));
 let resetBusy=false;
 function setBusy(value){
   resetBusy=value;for(const button of eligible)button.disabled=value||!legacyOwner;
 }
 async function languageDecks(){
   const manifest=await json("../data/manifest.json");
   if(!Array.isArray(manifest)||!manifest.length||manifest.some(d=>!Number.isSafeInteger(d.day)||d.day<=0||d.day>9999999))throw Error("언어 학습 목록을 확인할 수 없습니다.");
   return manifest.flatMap(d=>[["en","normal"],["ja","normal"],["es","normal"],["es","reverse"]].map(([lang,dir])=>"language-notes-v1:"+d.day+":"+lang+":"+dir));
 }
 async function resetRecords(kind){
   if(resetBusy||!stillOwner())return;
   setBusy(true);feedback.textContent="학습 기록 연결 확인 중…";
   try{
     const sync=window.StudySync;
     if(!sync?.enabled)throw Error("학습 기록 동기화 서버가 연결되지 않았습니다.");
     await sync.initialize();
     if(!sync.ready()){
       syncUnlock.hidden=false;feedback.textContent="사용자 정보 보호를 위해 비밀번호를 한번 더 입력해주세요";
       $("sync-password").focus();return;
     }
     syncUnlock.hidden=true;
     const message=kind==="all"?"초기화 가능한 모든 학습 기록을 초기화할까요? 현재는 언어 노트만 해당하며 영어 지리 노트와 지형학 노트 성적은 보존됩니다.":"언어 노트의 모든 암기 기록과 시도 횟수를 모든 로그인 기기에서 초기화할까요?";
     if(!window.confirm(message+"\n초기화한 기록은 복구할 수 없습니다. 비로그인 상태의 기록은 유지됩니다.")){feedback.textContent="";return;}
     if(!stillOwner())return;
     feedback.textContent="학습 기록 초기화 및 동기화 중…";
     await sync.resetAll(await languageDecks());
     await StudyLanguageStats.reset();
     if(stillOwner())feedback.textContent="언어 노트 학습 기록이 초기화되었으며 서버 동기화까지 완료됐습니다.";
   }catch(e){feedback.textContent=e?.message||"초기화하지 못했습니다. 다시 시도해 주세요.";}
   finally{setBusy(false);}
 }
 for(const button of eligible)button.addEventListener("click",()=>resetRecords(button.dataset.reset));
 syncUnlock.addEventListener("submit",async e=>{
   e.preventDefault();if(resetBusy||!stillOwner())return;
   const input=$("sync-password"),button=syncUnlock.querySelector("button"),password=input.value;
   input.value="";button.disabled=true;setBusy(true);feedback.textContent="비밀번호 확인 중…";
   try{
     if(!await window.StudySync.unlock(password))throw Error("학습 기록을 잠금 해제하지 못했습니다.");
     syncUnlock.hidden=true;feedback.textContent="잠금 해제되었습니다. 초기화 버튼을 다시 선택하세요.";
   }catch{feedback.textContent="잠금 해제할 수 없습니다. 비밀번호와 연결 상태를 확인하세요.";input.focus();}
   finally{button.disabled=false;setBusy(false);}
 });
})();

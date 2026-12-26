"use strict";
window.StudyMemberAccount={start(user){
const $=id=>document.getElementById(id),api=(...a)=>StudyMembers.api(...a),feedback=$("reset-feedback"),status=$("stats-status"),standard=user.role==="standard",buttons=[...document.querySelectorAll("[data-reset]")];
$("account-role").textContent=standard?"Standard":"Basic";$("account-username").textContent=user.username;$("account-loading").hidden=true;$("account-content").hidden=false;$("admin-menu").hidden=true;
for(const [kind,id] of [["geography","geo"],["geomorphology","geomorph"]]){
 const label=$(id+"-reset-status");label.textContent=standard?"":"이용 권한 없음";label.hidden=standard;
 $(id+"-reset-chevron").hidden=!standard;
 document.querySelector('[data-reset="'+kind+'"]').disabled=!standard;
}
if(!standard)$("quiz-stats").hidden=true;
let gradeKey=null,busy=false,statsVersion=0;
const make=(tag,t)=>{const e=document.createElement(tag);e.textContent=t??"";return e;};
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
async function decryptGeomorph(r,kind,key,day){
 if(r.day!==day||r.kind!==kind)throw Error("result mismatch");
 const raw=new Uint8Array(await crypto.subtle.decrypt({name:"RSA-OAEP"},key,unb64(r.wrapped)));
 try{const aes=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(r.iv),additionalData:new TextEncoder().encode("member-geomorph-v1:"+user.id+":"+day+":"+kind)},aes,unb64(r.data));
 return JSON.parse(new TextDecoder().decode(plain));
 }finally{raw.fill(0);}
}
function showGrades(content,title,path,labels,grades){
 const section=make("section"),heading=make("h3",title);section.append(heading);content.append(section);
 if(!grades.length){const empty=make("p","아직 채점된 퀴즈가 없습니다.");empty.className="account-muted";section.append(empty);return;}
 const metrics=make("div");metrics.className="stats-grid";
 for(const [k,v] of [["채점 완료",grades.length+"회"],["평균 점수",Number((grades.reduce((n,g)=>n+g.score,0)/grades.length).toFixed(1))+"점"],["최고 점수",Math.max(...grades.map(g=>g.score))+"점"]]){
 const e=make("div");e.className="stats-metric";e.append(make("span",k),make("strong",v));metrics.append(e);}
 const t=make("table");t.className="stats-table";t.setAttribute("aria-label",title+" 회차별 성적");
 const h=make("tr");for(const k of ["회차",...labels,"총점 / 100"]){const th=make("th",k);th.scope="col";h.append(th);}const thead=make("thead");thead.append(h);t.append(thead);
 const tbody=make("tbody");for(const g of grades.sort((a,b)=>b.day-a.day)){const row=make("tr"),cell=make("td"),link=make("a","DAY "+g.day);link.href="../"+path+"/#day-"+g.day+"/result";cell.append(link);row.append(cell,make("td",g.first),make("td",g.second),make("td",g.score));tbody.append(row);}t.append(tbody);section.append(metrics,t);
}
async function stats(){
 if(!standard||!$("quiz-stats").open)return;
 gradeKey=await StudyMembers.gradeKey();
 if(StudyMembers.user()?.id!==user.id||!$("quiz-stats").open)return;
 if(!gradeKey){status.textContent="사용자 정보 보호를 위해 비밀번호를 한번 더 입력해주세요";$("stats-unlock").hidden=false;return;}
 $("stats-unlock").hidden=true;
 const v=++statsVersion,key=gradeKey;status.textContent="성적 확인 중…";
 const [geo,geom]=await Promise.allSettled([
 (async()=>{const d=await api("/v2/geo/results"),grades=[];for(const r of d.results){const g=await StudyMembers.decryptGrade(r,key);grades.push({day:g.day,first:g.koScore,second:g.enScore,score:g.score});}return grades;})(),
 (async()=>{const d=await api("/v2/geomorph/results"),grades=[];for(const r of d.results){if(!r.selfresult)continue;const a=await decryptGeomorph(r.result,"answers",key,r.day),s=await decryptGeomorph(r.selfresult,"self",key,r.day);const essay=s.scores.flat().reduce((n,x)=>n+x,0);grades.push({day:r.day,first:a.fillScore,second:essay,score:a.fillScore+essay});}return grades;})()
 ]);
 if(v!==statsVersion||StudyMembers.user()?.id!==user.id)return;
 const content=$("stats-content");content.replaceChildren();content.hidden=false;status.textContent="";
 for(const [result,title,path,labels] of [[geo,"영어 지리 노트","geography",["한국어 / 60","영어 / 40"]],[geom,"지형학 노트","geomorphology",["기입형 / 64","서술형 / 36"]]]){
 if(result.status==="fulfilled")showGrades(content,title,path,labels,result.value);
 else{content.append(make("h3",title));const p=make("p","성적을 불러올 수 없습니다.");p.className="account-muted";content.append(p);}
 }
}
$("quiz-stats").ontoggle=stats;$("stats-unlock").onsubmit=async e=>{e.preventDefault();const pw=$("stats-password").value;$("stats-password").value="";status.textContent="비밀번호 확인 중…";try{gradeKey=await StudyMembers.reauth(pw,true);$("stats-unlock").hidden=true;await stats();}catch{status.textContent="비밀번호를 다시 확인해주세요.";}};
function clearPrefix(prefix){for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k?.startsWith(prefix))localStorage.removeItem(k);}}
async function reset(kind){
 if(busy||StudyMembers.user()?.id!==user.id)return;
 const language=kind==="language"||kind==="all",geo=standard&&(kind==="geography"||kind==="all"),geom=standard&&(kind==="geomorphology"||kind==="all");
 if(!language&&!geo&&!geom)return;
 busy=true;const completed=[];
 try{
 if(language){await StudySync.initialize();if(!StudySync.ready()){$("sync-unlock").hidden=false;feedback.textContent="사용자 정보 보호를 위해 비밀번호를 한번 더 입력해주세요";return;}}
 const scope=[language&&"언어 노트",geo&&"영어 지리 노트",geom&&"지형학 노트"].filter(Boolean).join(", ");
 if(!confirm(scope+" 학습 기록을 모든 기기에서 초기화할까요? 복구할 수 없습니다."))return;
 if(StudyMembers.user()?.id!==user.id)return;
 feedback.textContent="초기화 중…";
 if(language){const r=await fetch("../data/manifest.json",{cache:"no-store"});if(!r.ok)throw Error();const days=await r.json();await StudySync.resetAll(days.flatMap(d=>[["en","normal"],["ja","normal"],["es","normal"],["es","reverse"]].map(([l,dir])=>"language-notes-v1:"+d.day+":"+l+":"+dir)));completed.push("언어 노트");}
 if(geo){await api("/v2/geo/reset","POST",{});clearPrefix("member-geo:v2:"+user.id+":");clearPrefix("quiz-draft-meta:v1:"+user.id+":geography:");completed.push("영어 지리 노트");}
 if(geom){await api("/v2/geomorph/reset","POST",{});clearPrefix("geomorphology:v1:"+user.id+":draft:");clearPrefix("quiz-draft-meta:v1:"+user.id+":geomorphology:");completed.push("지형학 노트");}
 feedback.textContent="학습 기록 초기화 및 동기화 완료";
 }catch{feedback.textContent=completed.length?completed.join(", ")+" 초기화 완료. 나머지 기록은 초기화하지 못했습니다. 다시 시도해주세요.":"초기화 작업을 완료하지 못했습니다. 연결 상태를 확인하고 다시 시도해주세요.";}
 finally{if(completed.some(x=>x!=="언어 노트")){++statsVersion;$("stats-content").replaceChildren();await stats();}busy=false;}
}
for(const b of buttons)if(!b.disabled)b.onclick=()=>reset(b.dataset.reset);
$("sync-unlock").onsubmit=async e=>{e.preventDefault();const pw=$("sync-password").value;$("sync-password").value="";feedback.textContent="비밀번호 확인 중…";try{await StudySync.unlock(pw);$("sync-unlock").hidden=true;feedback.textContent="비밀번호 확인 완료. 초기화 버튼을 다시 선택해주세요.";}catch{feedback.textContent="비밀번호를 다시 확인해주세요.";}};
}};

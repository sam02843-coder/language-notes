"use strict";
const app=document.getElementById("quiz-app");
const draftPrefix="geo-quiz-v1:";
let manifest, current=null, answers=[], mode="", busy=false;
const $=(s)=>document.querySelector(s);
const chatKey="geo-quiz-v1:chat-url";
const gradeKey=(day)=>"geo-quiz-v1:result:"+day;
function chatUrl(){try{return localStorage.getItem(chatKey)||"";}catch{return "";}}
function setChatUrl(value){try{const u=new URL(value.trim());if(u.origin!=="https://chatgpt.com"||!/^\/c\/[0-9a-f-]+$/i.test(u.pathname))throw Error("ChatGPT 대화 주소가 필요합니다.");localStorage.setItem(chatKey,u.origin+u.pathname);return true;}catch{return false;}}
function localGrade(day){try{return JSON.parse(localStorage.getItem(gradeKey(day))||"null");}catch{return null;}}
function validateGrade(d,r){
 const qs=current?.day===d.day?current.sections.flatMap(s=>s.qs):null,invalid=()=>{throw Error("해당 회차의 올바른 채점 JSON이 아닙니다.");};
 if(!r||r.day!==d.day||r.sourceDay!==d.sourceDay||!Array.isArray(r.rows)||r.rows.length!==20)invalid();
 if(r.rows.some((x,i)=>!x||x.number!==i+1||!Number.isInteger(x.koScore)||x.koScore<0||x.koScore>3||!Number.isInteger(x.enScore)||x.enScore<0||x.enScore>2||(qs&&!!GeoContent.choice(qs[i])!==(x.type==="choice"))||(x.type==="choice"?(![0,5].includes(x.choiceScore)||x.koScore!==0||x.enScore!==0||!/^[A-E]$/.test(x.correctChoice)||!/^([A-E])?$/.test(x.choice)||x.choiceScore!==(x.choice===x.correctChoice?5:0)):(x.choiceScore??0)!==0)))invalid();
 const t=GeoContent.parts(r.rows);if(r.koScore!==t.koScore||r.enScore!==t.enScore||(r.choiceScore??0)!==t.choiceScore||r.score!==t.koScore+t.enScore+t.choiceScore)invalid();return r;
}
function importGrade(d,r){localStorage.setItem(gradeKey(d.day),JSON.stringify(validateGrade(d,r)));}
function chatLink(label){return chatUrl()?'<a class="quiz-button" href="'+esc(chatUrl())+'" target="_blank" rel="noopener">'+label+'</a>':'<button class="quiz-button" type="button" data-chat-settings>'+label+'</button>';}
function setupChat(){const val=window.prompt("기존 지리 퀴즈 ChatGPT 대화의 주소를 입력하세요. (이 기기에만 저장됩니다.)",chatUrl());if(val===null)return;if(setChatUrl(val)){render();}else window.alert("https://chatgpt.com/c/… 형식의 대화 주소를 확인하세요.");}
app.addEventListener("click",e=>{if(e.target.closest("[data-chat-settings]"))setupChat();});
const esc=(v)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateText=(d)=>{const [y,m,day]=d.split("-").map(Number);return y+"년 "+m+"월 "+day+"일";};
const blank=()=>({ko:"",en:"",method:"자력 인출"});
const getDraft=(day,kind)=>{try{return JSON.parse(localStorage.getItem(draftPrefix+day+":"+kind))||null;}catch{return null;}};
const setDraft=(day,kind,value)=>{try{localStorage.setItem(draftPrefix+day+":"+kind,JSON.stringify(value));return true;}catch{return false;}};
async function refreshManifest(){manifest=await GeoContent.manifest();await render();}
const jump=()=>{window.scrollTo({top:0,behavior:"instant"});app.focus({preventScroll:true});};
const route=(day,type)=>{location.hash=day?"day-"+day+"/"+type:"";};
function statusFor(d){
 if(d.status==="completed")return ["학습 완료",""];
 if(d.status==="submitted")return ["채점 대기","pending"];
 let old=getDraft(d.day,"official");if(old?.preparedAt)return ["전송용 답안 준비","pending"];
 if(old?.answers?.some(a=>a.ko||a.en))return ["학습 중","open"];return ["학습 가능","open"];
}
function showHome(){
 current=null;mode="";
 app.innerHTML='<div class="quiz-intro"><div><h1>일일 영어 독해 지리 퀴즈</h1><p>20문항 · 100점</p></div></div><div class="quiz-notice">한국 시간 기준 자정 전까지 답안을 제출하면 다음날 오전 8시에 새로운 회차가 생성됩니다<small>퀴즈 채팅에서 답안을 전송하고 채점까지 완료해야 다음 회차가 게시됩니다. 기존 채팅의 DAY 번호와 사이트의 DAY 번호는 다릅니다.</small></div><div class="section-title"><h2>일일 퀴즈</h2><span>'+manifest.days.length+'회차</span></div><div class="quiz-day-list">'+[...manifest.days].sort((a,b)=>b.day-a.day).map(d=>{
 let [label,cls]=statusFor(d),complete=d.status==="completed",submitted=d.status==="submitted",saved=GeoCrypto.cachedGrade(d.day)||(!d.resultFile?localGrade(d.day):null);
 return '<article class="quiz-day '+(complete?"":"active")+'"><div class="day-top"><div><div class="day-number">DAY '+d.day+'</div><p class="day-date">'+dateText(d.date)+'</p></div><span class="day-status '+cls+'">'+label+'</span></div><div class="day-info">'+(complete&&Number.isFinite(saved?.score)?'<strong>'+saved.score+'/100점</strong><span> · </span>':"")+'<span>20문항 · 100점</span></div><div class="quiz-actions '+(complete?"":"single")+'">'+(complete?'<a class="quiz-button primary" href="#day-'+d.day+'/result">채점 결과 보기</a><a class="quiz-button" href="#day-'+d.day+'/retry">다시 풀기</a>':submitted?chatLink("채점 채팅 보기"):'<a class="quiz-button primary" href="#day-'+d.day+'/solve">'+(getDraft(d.day,"official")?.answers?.some(a=>a.ko||a.en)?"이어서 풀기":"퀴즈 풀기")+'</a>')+'</div></article>';
 }).join("")+'</div><div class="submit-panel"><p>암호화된 채점 결과는 로그인 비밀번호로 여러 기기에서 열 수 있습니다. 퀴즈 채팅 주소는 이 기기에만 저장됩니다. 미제출 답안과 복습 답안은 60초마다, 회차 목록으로 돌아갈 때 자동 임시저장됩니다.</p>'+(!manifest.days.some(d=>d.resultFile)?'<p><a class="quiz-button" href="grade-setup.html">최초 암호화 설정</a></p>':"")+'<button type="button" class="quiz-button" data-chat-settings>'+(chatUrl()?"연결된 퀴즈 채팅 변경":"기존 퀴즈 채팅 연결")+'</button></div>';QuizReview.injectHome("geography",app);GeoContent.appendAdminPanel(app,refreshManifest,manifest.privateUnavailable);QuizDraft.notice(app);jump();
}
function counts(){const qs=current.sections.flatMap(s=>s.qs),dual=answers.filter((a,i)=>!GeoContent.choice(qs[i])),choice=answers.filter((a,i)=>GeoContent.choice(qs[i]));return {total:answers.filter(a=>a.ko.trim()||a.en.trim()).length,ko:dual.filter(a=>a.ko.trim()).length,en:dual.filter(a=>a.en.trim()).length,dualMax:dual.length,choice:choice.filter(a=>GeoContent.selected(a)).length,choiceMax:choice.length,refs:answers.filter(a=>a.method==="자료 참고").length}}
function save(){const kind=mode==="retry"?"retry":"official",prev=getDraft(current.day,kind)||{};return setDraft(current.day,kind,{...prev,answers,updatedAt:new Date().toISOString()})}
function updateProgress(){
 let c=counts(),n=answers.length;$("#answered").textContent=c.total+"/"+n+"문항";$("#ko-en-count").textContent="한국어 "+c.ko+"/"+c.dualMax+" · 영어 "+c.en+"/"+c.dualMax+(c.choiceMax?" · 선다형 "+c.choice+"/"+c.choiceMax:"");$("#method-count").textContent="자력 "+(n-c.refs)+" · 참고 "+c.refs;
 $("#progress-fill").style.width=(c.total/n*100)+"%";$("#progress-track").setAttribute("aria-valuenow",c.total);
}

/* Admin-only vocabulary collection. Keep it separate from answers and grades. */
const vocabWordRE=/^[A-Za-z]+(?:['’‑-][A-Za-z]+)*$/;
const vocabKey=(day)=>"geo-quiz-v1:unknown-vocab:"+day;
const canCollectVocab=()=>window.StudyAuth?.currentUser()?.role==="admin";
const vocabNormalize=(word)=>word.toLowerCase().replace(/’/g,"'").replace(/‑/g,"-");
function readVocab(day){
 try{const stored=JSON.parse(localStorage.getItem(vocabKey(day))||"[]");return Array.isArray(stored)?[...new Set(stored.filter(w=>typeof w==="string"&&vocabWordRE.test(w)).map(vocabNormalize))]:[];}catch{return [];}
}
function writeVocab(day,words){try{localStorage.setItem(vocabKey(day),JSON.stringify(words));return true;}catch{return false;}}
function passageHtml(text,collect){
 if(!collect)return esc(text);
 return text.split(/([A-Za-z]+(?:['’‑-][A-Za-z]+)*)/g).map((part,i)=>i%2?'<button type="button" class="vocab-word" data-vocab-word="'+esc(vocabNormalize(part))+'" aria-pressed="false">'+esc(part)+'</button>':esc(part)).join("");
}
function vocabPanelHtml(){
 return '<section class="submit-panel vocab-panel" aria-labelledby="unknown-vocab-title"><div class="vocab-heading"><h2 id="unknown-vocab-title">모르는 어휘 목록</h2><span id="unknown-vocab-count"></span></div><p>지문에서 모르는 단어를 눌러 추가하세요. 이 회차의 목록은 암호화되어 서버에 자동 저장됩니다.</p><ul id="unknown-vocab-list" class="unknown-vocab-list"></ul><p id="unknown-vocab-empty">아직 추가한 단어가 없습니다.</p><div class="quiz-actions single"><button type="button" id="unknown-vocab-copy" class="quiz-button">모르는 어휘 목록 복사하기</button></div><p id="unknown-vocab-status" role="status" aria-live="polite"></p><textarea id="unknown-vocab-fallback" class="submit-copy" aria-label="복사용 어휘 목록" readonly hidden></textarea></section><dialog class="vocab-dialog" aria-labelledby="vocab-dialog-question"><p id="vocab-dialog-question"></p><div class="quiz-actions"><button type="button" class="quiz-button" id="vocab-no" autofocus>아니요</button><button type="button" class="quiz-button primary" id="vocab-yes">예</button></div></dialog>';
}
function attachVocab(day,form){
 const panel=app.querySelector(".vocab-panel"),dialog=app.querySelector(".vocab-dialog"),list=panel.querySelector("#unknown-vocab-list"),copy=panel.querySelector("#unknown-vocab-copy"),feedback=panel.querySelector("#unknown-vocab-status"),fallback=panel.querySelector("#unknown-vocab-fallback");
 let words=readVocab(day),pending=null,opener=null,sync=null,syncBusy=true,legacy=false;
 function paint(){
  const selected=new Set(words);
  form.querySelectorAll("[data-vocab-word]").forEach(b=>b.setAttribute("aria-pressed",String(selected.has(b.dataset.vocabWord))));
  list.innerHTML=words.map(w=>'<li lang="en"><span>'+esc(w)+'</span><button type="button" class="vocab-remove" data-vocab-remove="'+esc(w)+'" aria-label="'+esc(w)+' 삭제">×</button></li>').join("");
  panel.querySelector("#unknown-vocab-count").textContent=words.length+"개";
  panel.querySelector("#unknown-vocab-empty").hidden=words.length>0;
  copy.disabled=!words.length;fallback.hidden=true;fallback.value="";
 }
 async function change(word,remove){
  if(!canCollectVocab()||syncBusy)return;
  syncBusy=true;feedback.textContent="동기화 중…";
  try{if(sync)words=await sync.change(word,remove);else if(legacy){const next=remove?words.filter(w=>w!==word):[...new Set([...words,word])];if(!writeVocab(day,next))throw Error();words=next;}else throw Error();
   if(panel.isConnected){paint();feedback.textContent=legacy?"서버 배포 대기 · 이 기기에 임시 저장했습니다.":(remove?"목록에서 삭제했습니다.":"목록에 추가했습니다.")+" 서버 동기화 완료.";}
  }catch(e){feedback.textContent="동기화에 실패했습니다. 다시 시도해 주세요.";}
  finally{syncBusy=false;}
 }
 form.addEventListener("click",e=>{
  const button=e.target.closest("[data-vocab-word]");
  if(!button||!canCollectVocab()||syncBusy)return;
  pending=button.dataset.vocabWord;opener=button;
  const remove=words.includes(pending),question="‘"+button.textContent+"’"+(remove?"를 모르는 어휘 목록에서 삭제할까요?":"를 모르는 어휘 목록에 추가할까요?");
  dialog.querySelector("#vocab-dialog-question").textContent=question;
  if(typeof dialog.showModal==="function"){if(!dialog.open)dialog.showModal();}
  else {if(window.confirm(question))change(pending,remove);pending=null;opener=null;}
 });
 dialog.querySelector("#vocab-no").addEventListener("click",()=>dialog.close());
 dialog.querySelector("#vocab-yes").addEventListener("click",()=>{if(pending)change(pending,words.includes(pending));dialog.close();});
 dialog.addEventListener("close",()=>{pending=null;opener?.focus({preventScroll:true});opener=null;});
 list.addEventListener("click",e=>{const button=e.target.closest("[data-vocab-remove]");if(button&&canCollectVocab())change(button.dataset.vocabRemove,true);});
 copy.addEventListener("click",async()=>{
  if(!words.length||!canCollectVocab())return;
  const message=words.join(", ");
  try{await navigator.clipboard.writeText(message);feedback.textContent="모르는 어휘 목록을 복사했습니다.";}
  catch{fallback.value=message;fallback.hidden=false;fallback.focus();fallback.select();feedback.textContent="자동 복사를 사용할 수 없습니다. 아래 목록을 직접 복사해 주세요.";}
 });
 paint();feedback.textContent="서버 목록 불러오는 중…";
 QuizReview.vocab(day,words).then(value=>{if(!panel.isConnected)return;sync=value;words=value.words;if(value.migrated)try{localStorage.removeItem(vocabKey(day));}catch{}paint();feedback.textContent="서버 동기화 완료."}).catch(e=>{if(!panel.isConnected)return;legacy=e.status===404;feedback.textContent=legacy?"서버 배포 대기 · 이 기기에 임시 저장합니다.":"서버 목록을 불러오지 못했습니다. 회차를 다시 열어주세요.";}).finally(()=>{syncBusy=false;});
}

function questionHtml(q,i,collect){
 let a=answers[i],mc=GeoContent.choice(q);
 return '<article class="question"><p class="question-text" lang="en"><span class="question-num">Q'+(i+1)+'.</span> '+passageHtml(mc?mc.stem:q,collect)+'</p>'+GeoContent.figure(current,i+1)+(mc?GeoContent.choiceField(q,a,i,"admin",collect?x=>passageHtml(x,true):null):'<div class="answer-grid"><label>한국어 용어(3점)<input type="text" name="ko" autocomplete="off" data-index="'+i+'" data-field="ko" placeholder="한국어 답안" value="'+esc(a.ko)+'"></label><label>English term (2 points)<input type="text" name="en" lang="en" autocapitalize="none" autocomplete="off" data-index="'+i+'" data-field="en" placeholder="English answer" value="'+esc(a.en)+'"></label></div>')+'<fieldset class="method-row"><legend>인출 방식</legend>'+["자력 인출","자료 참고"].map((m,k)=>'<input type="radio" id="method-'+i+'-'+k+'" name="method-'+i+'" data-index="'+i+'" data-field="method" value="'+m+'" '+(a.method===m?"checked":"")+'><label for="method-'+i+'-'+k+'">'+m+'</label>').join("")+'</fieldset></article>';
}
const crumb='<nav class="quiz-crumb" aria-label="현재 위치"><a href="#" class="quiz-button" style="min-height:38px;padding:6px 12px">← 회차 목록</a></nav>';
async function showQuiz(d,kind){
 const startHash=location.hash; mode=kind; const loadedQuiz=await GeoContent.load(d.day);if(location.hash!==startHash)return;current=loadedQuiz;
 const flat=current.sections.flatMap(s=>s.qs);
 if(flat.length!==20)throw Error("20문항 데이터가 필요합니다.");
 const old=getDraft(d.day,kind==="retry"?"retry":"official");
 const draft=kind==="solve"?await QuizDraft.open("geography",d.day,old?.answers):null;if(location.hash!==startHash)return;
 answers=draft?draft.answers:Array.from({length:flat.length},(_,i)=>({...blank(),...(old?.answers?.[i]||{})}));
 const collect=canCollectVocab();
 let i=0;
 app.innerHTML=crumb+(draft?QuizDraft.heading("DAY "+d.day,dateText(d.date),"학습 중","open"):'<div class="quiz-heading"><div><h1>DAY '+d.day+'</h1><p>'+dateText(d.date)+' · 다시 풀기</p></div><span class="day-status">복습 모드</span></div>')+'<p class="muted">'+(flat.some(GeoContent.choice)?"기입형은 한국어·영어를 각각 입력하고, 선다형은 한 개의 답을 선택하세요.":"한국어와 영어를 각각 입력하세요. 모르는 용어는 빈칸으로 두어도 됩니다.")+''+(kind==="retry"?" 복습 답안은 기존 성적에 영향을 주지 않습니다.":" 답안은 60초마다, 회차 목록으로 돌아갈 때 자동 임시저장됩니다.")+'</p><div class="quiz-progress"><div class="progress-top"><strong>작성 현황</strong><strong id="answered"></strong></div><div id="progress-track" class="progress-track" role="progressbar" aria-label="작성 현황" aria-valuemin="0" aria-valuemax="20"><div id="progress-fill" class="progress-fill"></div></div><div class="progress-bottom"><span id="ko-en-count"></span><span id="method-count"></span></div></div><form id="quiz-form">'+current.sections.map(s=>'<section class="quiz-section"><h2 lang="en">'+esc(s.name)+'</h2><p class="section-detail">'+esc(s.sub)+'</p>'+s.qs.map(q=>questionHtml(q,i++,collect)).join("")+'</section>').join("")+'<div class="submit-panel"><h2>'+(kind==="retry"?"복습 완료":"DAY "+d.day+" 답안 제출")+'</h2><p>'+ (kind==="retry"?"작성한 답안은 이 기기에 보관됩니다. 채점 결과에서 모범 답안을 확인할 수 있습니다.":"제출 버튼을 누르면 작성한 답안이 복사되고 기존 퀴즈 채팅이 열립니다. 채팅에 붙여넣고 전송해야 제출됩니다.")+'</p><div class="quiz-actions single"><button type="submit" class="quiz-button primary">'+(kind==="retry"?"복습 답안 저장 · 모범 답안 보기":"답안 제출 · ChatGPT 열기")+'</button></div>'+(kind==="retry"?"":'<div class="quiz-actions"><button type="button" id="copy-only" class="quiz-button">답안만 복사</button>'+chatLink("퀴즈 채팅 열기")+'</div><div id="submit-feedback" role="status" aria-live="polite"></div>')+'</div></form>'+(collect?vocabPanelHtml():"")+'<p class="quiz-notice">'+esc(current.tip||"")+'</p>';
 updateProgress();jump();
 const form=$("#quiz-form");
 if(collect)attachVocab(d.day,form);
 const sessionAnswers=answers;draft?.attach($("#quiz-draft-save"),()=>sessionAnswers,snapshot=>{const prev=getDraft(d.day,"official")||{};return setDraft(d.day,"official",{...prev,answers:snapshot,updatedAt:new Date().toISOString()});},form);
 form.addEventListener("input",e=>{const k=e.target.dataset.field,i=Number(e.target.dataset.index);if(!k||!answers[i]||!["ko","en","method","choice"].includes(k))return;if(k==="choice")GeoContent.choose(answers[i],e.target.value);else answers[i][k]=e.target.value;const saved=kind==="retry"?save():true;updateProgress();if(!saved&&$("#submit-feedback"))$("#submit-feedback").textContent="이 기기에서 임시 저장을 사용할 수 없습니다. 제출 전에 탭을 닫지 마세요.";});
 form.addEventListener("submit",e=>{e.preventDefault();if(kind==="retry"){save();route(d.day,"result");return;}prepare(true);});
 $("#copy-only")?.addEventListener("click",()=>prepare(false));
}
function submissionText(){
 const d=current,qs=d.sections.flatMap(s=>s.qs);
 const choiceN=qs.filter(GeoContent.choice).length,dualN=20-choiceN;
 const header="DAY"+d.sourceDay+" 영어·전공 이중 인출 퀴즈 답안 제출 (study.sunwoos.pe.kr 사이트 DAY"+d.day+", 학습일 "+d.date+"). "+(choiceN?"기입형 "+dualN+"문항은 한국어 "+(3*dualN)+"점, 영어 "+(2*dualN)+"점으로 독립 채점하고 선다형 "+choiceN+"문항은 각 5점(부분점수 없음), 총 "+(5*choiceN)+"점으로 별도 채점해 주세요. 선다형 정답·오답도 선택지별 해설을 포함해 주세요.":"한국어 60점, 영어 40점으로 독립 채점해 주세요.")+" 자력 인출과 자료 참고를 구분해 주세요. 총점을 정확히 합산하고 단권화 수록 여부와 다음 회차 복습 목록을 갱신해 주세요. 모든 영역의 오답 해설에는 핵심 영어 독해 구절 및 한국어 해석을 포함하고, 한·영 동시 0점 개념은 노트 필기용 영어와 한국어 한 줄 정의를 추가해 주세요. 답안만으로 독해 오류와 전공 개념 오류를 단정하지 말아 주세요.";
 const body=answers.map((a,i)=>"Q"+(i+1)+". "+qs[i]+GeoContent.diagramText(d,i+1)+(GeoContent.choice(qs[i])?"\n선택 답안: "+(GeoContent.selected(a)||"미응답"):"\n한국어: "+(a.ko.trim()||"미응답")+" / 영어: "+(a.en.trim()||"미응답"))+" / "+a.method).join("\n\n");
 const publish="\n\n[웹사이트 연동 요청]\n채점 완료 후 geography/RESULT-SCHEMA.md 스키마에 맞는 결과 JSON을 이 채팅에서만 제공해 주세요. 또한 geography/data/result-keyring.json의 공개키로 geography/tools/encrypt_result.py를 사용해 암호화한 DAY"+d.day+" 결과를 geography/data/day-"+String(d.day).padStart(3,"0")+"-result.enc.json에 게시하고, geography/data/manifest.json "+(d.day>=5?"해당 회차의 메타데이터(day, sourceDay, date, file 논리 식별자)만 추가·갱신하고 status를 completed, resultFile을 암호화 파일명으로 설정":"해당 회차 status를 completed로 바꾸며 resultFile에 암호화 파일명을 등록")+"해 주세요. 키 설정이 없거나 암호화·게시가 실패하면 원본 JSON은 절대 게시하지 말고 채팅에만 제공하며 완료 상태만 갱신하고 실패를 알려 주세요. 공개 저장소에는 평문 점수·답안·모범답안·해설·채팅 링크·비밀번호나 평문 개인키를 절대 게시하지 마세요. 다른 회차 및 언어 노트 데이터는 변경하지 마세요. "+(d.day>=4?"DAY5 이후 문제 JSON과 SVG는 절대 GitHub에 등록하지 마세요. 다음 퀴즈는 사용자 요청이 있을 때만 기존 자정 제출·다음날 오전 8시(한국 시간) 조건을 만족한 후 Cloudflare D1 비공개 API로 등록하세요.":"다음 퀴즈는 다음 오전 8시 기존 자동화에서 생성합니다.")+" GitHub 권한이 없으면 사용자에게 사실을 명시하세요.";
 return header+"\n\n"+body+publish;
}
function prepare(openChat){
 if(busy)return;
 if(openChat&&counts().total===0&&!window.confirm("모든 문항을 미응답으로 제출하시겠습니까?"))return;
 busy=true;const message=submissionText(),old=getDraft(current.day,"official")||{};
 setDraft(current.day,"official",{...old,answers,preparedAt:new Date().toISOString()});
 let copyPromise;
 try{copyPromise=navigator.clipboard.writeText(message);}catch{copyPromise=Promise.reject(Error("복사 제한"));}
 if(openChat&&chatUrl())window.open(chatUrl(),"_blank","noopener,noreferrer");
 copyPromise.then(()=>{ $("#submit-feedback").innerHTML='<p class="quiz-notice">답안을 복사했습니다. 기존 퀴즈 채팅에 붙여넣고 전송하세요. 전송 및 채점은 아직 확인되지 않았습니다.</p>'; }).catch(()=>{
 $("#submit-feedback").innerHTML='<p>자동 복사가 제한되었습니다. 아래 내용을 길게 눌러 복사한 후 채팅에 붙여넣으세요.</p><textarea aria-label="전송용 답안" class="submit-copy" readonly>'+esc(message)+'</textarea>';
 }).finally(()=>{busy=false;});
}
function gradeImageHtml(image){
 if(!image||image.mime!=="image/png"||typeof image.data!=="string"||image.data.length>2000000||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(image.data)||typeof image.alt!=="string")return "";
 return '<figure class="grade-diagram"><img alt="'+esc(image.alt)+'" loading="lazy" decoding="async" src="data:image/png;base64,'+image.data+'"><figcaption>'+esc(image.alt)+'</figcaption></figure>';
}
async function showResult(d){
 mode="result";current=await GeoContent.load(d.day);let r=null;
 if(d.resultFile){
   if(!await GeoCrypto.ready()){
     app.innerHTML=crumb+'<div class="quiz-heading"><div><h1>DAY '+d.day+' 채점 결과</h1><p>'+dateText(d.date)+'</p></div><span class="day-status">학습 완료</span></div><div class="submit-panel"><h2>비밀번호 확인</h2><p>사용자 정보 보호를 위해 비밀번호를 한번 더 입력해주세요</p><form id="result-unlock" class="geo-login-fields"><label class="geo-login-label">Password<input id="result-password" type="password" autocomplete="current-password" required></label><button class="quiz-button primary" id="result-unlock-button" type="submit">결과 열기</button><p id="result-unlock-message" role="status"></p></form></div>';
     $("#result-unlock").addEventListener("submit",async e=>{
       e.preventDefault();const input=$("#result-password"),button=$("#result-unlock-button"),message=$("#result-unlock-message");
       if(button.disabled)return;const password=input.value;input.value="";button.disabled=true;message.textContent="비밀번호 확인 중…";
       try{if(!await GeoCrypto.verifyLoginPassword(password)||!await GeoCrypto.unlock(password))throw Error("잠금 해제 실패");await showResult(d);}
       catch(err){message.textContent="비밀번호가 올바르지 않습니다. 다시 확인해주세요.";button.disabled=false;input.focus();}
     });jump();return;
   }
   try{r=validateGrade(d,await GeoCrypto.readResult(d));GeoCrypto.rememberGrade(d.day,r);window.StudySync?.adminRequest('/v2/admin/answer-key','POST',{day:d.day,answers:r.rows.map(GeoContent.keyRow)}).catch(()=>{});}
   catch(err){console.error(err);app.innerHTML=crumb+'<div class="submit-panel"><h2>암호화 결과를 열 수 없습니다</h2><p>배포 상태, 결과 파일 또는 키가 일치하는지 확인해야 합니다. 잠시 후 새로고침해 주세요.</p><div class="quiz-actions">'+chatLink("기존 채점 채팅 보기")+'<a class="quiz-button" href="#day-'+d.day+'/retry">다시 풀기</a></div></div>';jump();return;}
 }else{try{const local=localGrade(d.day);if(local)r=validateGrade(d,local);}catch(err){console.error(err);}}
 const qs=current.sections.flatMap(s=>s.qs);
 if(!r){app.innerHTML=crumb+'<div class="quiz-heading"><div><h1>DAY '+d.day+' 채점 결과</h1><p>'+dateText(d.date)+'</p></div><span class="day-status">학습 완료</span></div><div class="submit-panel"><h2>개인 채점 결과 불러오기</h2><p>이 회차의 암호화 결과가 아직 게시되지 않았습니다. 기존 채점 JSON을 이 기기에 가져오는 방법도 사용할 수 있습니다.</p><label class="quiz-button">채점 결과 JSON 가져오기<input id="grade-file" type="file" accept=".json,application/json" style="max-width:100%;font-size:12px"></label><p id="import-message" role="status"></p><div class="quiz-actions">'+chatLink("기존 채점 채팅 보기")+'<a class="quiz-button" href="#day-'+d.day+'/retry">다시 풀기</a></div></div>';$("#grade-file").addEventListener("change",async e=>{try{const f=e.target.files[0];if(!f)return;importGrade(d,JSON.parse(await f.text()));await showResult(d);}catch(err){$("#import-message").textContent=err.message;}});jump();return;}
 const retry=getDraft(d.day,"retry")?.answers;
 let i=0;
 app.innerHTML=crumb+'<div class="quiz-heading"><div><h1>DAY '+d.day+' 채점 결과</h1><p>'+dateText(d.date)+' · 기존 DAY '+d.sourceDay+'</p></div><span class="day-status">학습 완료</span></div><div class="score-card"><h2>확정 총점</h2><div class="score-total">'+esc(r.score)+'<small> / 100점</small></div>'+GeoContent.scoreGrid(r.rows,qs)+'<p class="score-meta">자력 인출 '+esc(r.self)+'문항 · 자료 참고 '+esc(r.reference)+'문항</p></div><p class="muted">'+esc(r.note||"")+'</p><div class="quiz-actions"><a class="quiz-button primary" href="#day-'+d.day+'/retry">다시 풀기</a>'+chatLink("기존 채점 채팅 보기")+'</div>'+current.sections.map(s=>{
 const rows=r.rows.slice(i,i+s.qs.length);const sum=rows.reduce((n,x)=>n+x.koScore+x.enScore+(x.choiceScore??0),0);const start=i;i+=s.qs.length;
 return '<section class="quiz-section"><h2>'+esc(s.name)+'</h2><p class="section-detail">'+esc(s.sub)+' · '+sum+'/'+(rows.length*5)+'점</p>'+rows.map((x,j)=>'<details class="grade-item"><summary><span>Q'+x.number+'. '+esc(GeoContent.modelLabel(x,qs[start+j]))+'</span><span>'+GeoContent.gradeLabel(x,qs[start+j])+'</span></summary><div class="grade-body">'+GeoContent.promptHtml(qs[start+j])+''+GeoContent.figure(current,start+j+1)+'<div class="grade-answer"><span class="grade-label">모범 답안</span>'+GeoContent.answerHtml(x,qs[start+j],true)+'</div>'+((x.ko!==undefined||x.en!==undefined)?'<div><span class="grade-label">최초 제출 답안</span>'+GeoContent.answerHtml(x,qs[start+j])+'</div>':'')+(retry?.[start+j]?'<div><span class="grade-label">다시 풀기 답안 (공식 성적에 미반영)</span>'+GeoContent.retryHtml(retry[start+j],qs[start+j])+'</div>':'')+'<div><span class="grade-label">핵심 독해</span>'+esc(x.clue||"")+'</div><div><span class="grade-label">해설</span>'+esc(x.explanation||"")+'</div>'+gradeImageHtml(x.image)+(x.material?'<div><span class="grade-label">단권화 자료</span>'+(GeoContent.materialHtml?GeoContent.materialHtml(x.material):esc(x.material))+'</div>':'')+'</div></details>').join("")+'</section>';
 }).join("")+(r.reviewNote?'<div class="quiz-notice" style="white-space:pre-wrap">'+esc(r.reviewNote)+'</div>':'');QuizReview.linkedResult("geography",d.day,app);jump();
}
async function render(){
 const target=location.hash;if(!await QuizDraft.leave()||location.hash!==target)return;
 try{if(target&&target!=="#")QuizReview.resetHome();if(target==="#review-list"){mode="review";await QuizReview.showHistory("geography",app);return;}const slot=QuizReview.resultSlot(target);if(slot){mode="review";await QuizReview.showResult("geography",slot,app,row=>gradeImageHtml(row.image));return;}const randomSlot=QuizReview.solveSlot(target);if(randomSlot){mode="review";await QuizReview.showRandom("geography",app,randomSlot);return;}const m=location.hash.match(/^#day-(\d+)\/(solve|retry|result)$/);if(!m){showHome();return;}const d=manifest.days.find(x=>x.day===Number(m[1]));if(!d){showHome();return;}if(m[2]==="result"&&d.status==="completed")await showResult(d);else if(m[2]==="retry"&&d.status==="completed"){mode="retry";const handled=await QuizReview.showDaily("geography",d.day,app,{answers:getDraft(d.day,"retry")?.answers,clear:()=>localStorage.removeItem(draftPrefix+d.day+":retry"),decoratePrompt:q=>passageHtml(q,true),vocabPanel:vocabPanelHtml,attachVocab:form=>attachVocab(d.day,form)});if(!handled)await showQuiz(d,"retry");}else if(m[2]==="solve"&&d.status==="open")await showQuiz(d,"solve");else showHome();}
 catch(e){app.innerHTML=crumb+'<div class="quiz-notice" role="alert">퀴즈를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.</div>';console.error(e);}
}
(async()=>{try{manifest=await GeoContent.manifest();if(location.hash.startsWith("#connect=")){try{setChatUrl(decodeURIComponent(location.hash.slice(9)));}catch{}history.replaceState(null,"",location.pathname+location.search);}window.addEventListener("hashchange",render);await render();}catch(e){app.innerHTML='<div class="quiz-notice" role="alert">퀴즈 목록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</div>';console.error(e);}})();

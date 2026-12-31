"use strict";
/* Private, encrypted review records. The original daily result is never updated. */
window.QuizReview=(()=>{
 const enc=new TextEncoder(),dec=new TextDecoder(),K=StudySyncKeys;
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const role=()=>StudyAuth.currentUser(),allowed=u=>u?.role==="admin"||u?.role==="standard";
 const identity=u=>u.role==="admin"?"legacy-owner":u.id;
 const crumb='<nav class="quiz-crumb"><a href="#" class="quiz-button">← 회차 목록</a></nav>';
 const day2="복습 퀴즈 세트 생성은 DAY2 이상 학습을 완료해야만 사용 가능합니다.";
 const unavailable="복습 서버가 아직 연결되지 않았습니다. 기존 일일 퀴즈는 계속 이용할 수 있습니다.";
 const errMsg=e=>e?.message==="answer key pending"?"모범답안이 아직 등록되지 않았습니다. 해당 DAY의 채점 결과를 먼저 확인하거나 관리자에게 문의해 주세요.":e?.status===409?"다른 기기에서 기록이 변경되었습니다. 목록으로 돌아가 다시 열어 주세요.":e?.status===404?unavailable:"저장 또는 연결에 실패했습니다. 다시 시도해 주세요.";
 function context(scope,slot){
  const u=role();if(!allowed(u))throw Error("권한이 없습니다.");
  const id=identity(u),admin=u.role==="admin",prefix="/v2/"+(admin?"admin/":""),path=prefix+"reviews/"+scope+"/"+slot;
  let key=null;
  function assert(){if(!allowed(role())||identity(role())!==id||role().role!==u.role)throw Error("로그인 상태가 변경되었습니다.");}
  async function credentials(promptUser=false){assert();key=key||await StudySync.draftCredentials();if(!key?.encryption&&promptUser)key=await QuizDraft.passwordDialog();if(!key?.encryption)throw Error("비밀번호 확인이 필요합니다.");assert();return key;}
  async function request(url,method="GET",payload,promptUser=false){
   assert();const body=payload===undefined?"":JSON.stringify(payload);
   let headers;if(admin){await credentials(promptUser);headers=await K.signedHeaders(key.auth,method,url,body);}
   else{headers={"Content-Type":"application/json",Authorization:"Bearer "+StudyMembers.session()?.token};}
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
   try{const r=await fetch(STUDY_SYNC_ENDPOINT+url,{method,headers,body:payload===undefined?undefined:body,cache:"no-store",credentials:"omit",signal:controller.signal});
    const data=await r.json();if(!r.ok){const e=Error(data.error||"연결 오류");e.status=r.status;e.day=data.day;throw e;}assert();return data;
   }finally{clearTimeout(timeout);}
  }
  async function cryptAAD(kind,generation,revision,data,encrypting,promptUser=true){
   await credentials(promptUser);const aad=enc.encode("study-quiz-review-v1\n"+id+"\n"+scope+"\n"+(ReviewResult.isRandom(slot)?"random":slot)+"\n"+generation+"\n"+kind+"\n"+revision);
   if(encrypting){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad},key.encryption,enc.encode(JSON.stringify(data)));const b=K.b64(new Uint8Array(cipher));if(b.length>60000)throw Error("답안이 너무 깁니다.");return {iv:K.b64(iv),data:b};}
   return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:K.unb64(data.iv),additionalData:aad},key.encryption,K.unb64(data.data))));
  }
  const read=(promptUser=false)=>request(path,"GET",undefined,promptUser);
  const decrypt=(kind,record,promptUser=true)=>record[kind]?cryptAAD(kind,record.generation,record[kind].revision,record[kind],false,promptUser):Promise.resolve(null);
  async function write(kind,record,value,promptUser=true){
   const cipher=await cryptAAD(kind,record.generation,record.revision+1,value,true,promptUser);
   return (await request(path+"/"+kind,"PUT",{generation:record.generation,expectedRevision:record.revision,...cipher},promptUser)).record;
  }
  return {scope,slot,admin,id,prefix,path,read,write,decrypt,credentials,request,cryptAAD,assert};
 }
 function validRef(r,scope){return Number.isSafeInteger(r.day)&&r.day>=1&&Number.isInteger(r.index)&&r.index>=0&&r.index<(scope==="geography"?20:10)&&/^day-\d{3,}\.json$/.test(r.file);}
 async function questions(scope,refs){
  const n=scope==="geography"?20:10;
  if(!Array.isArray(refs)||!refs.length||refs.some(r=>!validRef(r,scope)))throw Error("문항 형식 오류");
  if(scope==="geography"){
    if(refs.some(r=>r.file!==GeoContent.filename(r.day)))throw Error("문항 식별자 오류");
    const days=[...new Set(refs.map(r=>r.day))],byDay=new Map(await Promise.all(days.map(async day=>[day,await GeoContent.load(day)])));
    return refs.map((r,i)=>{const q=byDay.get(r.day),prompt=q.sections.flatMap(s=>s.qs)[r.index];return {...r,prompt,number:i+1,type:GeoContent.choice(prompt)?"choice":"dual",points:5,privateFigure:GeoContent.figure(q,r.index+1)};});
   }
   const files=[...new Set(refs.map(r=>r.file))],map=new Map(await Promise.all(files.map(async f=>{
   const r=await fetch("data/"+f,{cache:"no-store"});if(!r.ok)throw Error("문항 파일 오류");const q=await r.json(),items=scope==="geography"?q.sections?.flatMap(s=>s.qs):q.questions;
   if(!Array.isArray(items)||items.length!==n)throw Error("문항 형식 오류");return [f,items];
  })));
  return refs.map((r,i)=>{const q=map.get(r.file)[r.index];if(scope==="geography"){if(typeof q!=="string")throw Error("문항 형식 오류");return {...r,prompt:q,number:i+1,type:"dual",points:5};}
   if(!q||typeof q.prompt!=="string"||q.type!==(r.index<8?"fill":"essay")||q.points!==(r.index<8?8:18)||(q.type==="essay"&&!/^day-\d{3,}-q(?:09|10)\.svg$/.test(q.image||"")))throw Error("문항 형식 오류");return {...r,...q,day:r.day,index:r.index,number:i+1};
  });
 }
 const normal=(scope,items,n,admin)=>Array.from({length:n},(_,i)=>{const x=items?.[i]||{},str=(v,max)=>typeof v==="string"?v.slice(0,max):"",method=x.method==="자료 참고"?"자료 참고":"자력 인출";return scope==="geography"?{ko:str(x.ko,300),en:str(x.en,300),...(admin?{method}:{})}:{answer:str(x.answer,i<8?300:4000),...(admin?{method}:{})};});
 function methodHtml(i,a){return '<fieldset class="method-row"><legend>인출 방식</legend>'+["자력 인출","자료 참고"].map((m,j)=>'<input type="radio" id="rev-method-'+i+'-'+j+'" name="rev-method-'+i+'" data-i="'+i+'" data-k="method" value="'+m+'" '+(a.method===m?"checked":"")+'><label for="rev-method-'+i+'-'+j+'">'+m+'</label>').join("")+'</fieldset>';}
 function questionHtml(q,i,a,admin,decoratePrompt){
  const mc=q.type==="choice"?GeoContent.choice(q.prompt):null,stem=mc?mc.stem:q.prompt,points=' <strong>('+q.points+'점)</strong>',lead='<article class="question"><p class="question-text"'+(q.type==="dual"||mc?' lang="en"':'')+'><span class="question-num">Q'+(i+1)+'.</span> '+(decoratePrompt?decoratePrompt(stem):esc(stem))+points+'</p>';
  const figure=q.type==="dual"||mc?(q.privateFigure||""):q.image?'<figure class="geomorph-figure"><img src="data/'+esc(q.image)+'" alt="'+esc(q.caption||"서술형 자료")+'"><figcaption>'+esc(q.caption||"")+' · <a href="data/'+esc(q.image)+'" target="_blank" rel="noopener">그림 크게 보기</a></figcaption></figure>':"";
  const field=mc?GeoContent.choiceField(q.prompt,a,i,"review",decoratePrompt):q.type==="dual"?'<div class="answer-grid"><label>한국어 용어 (3점)<input maxlength="300" data-i="'+i+'" data-k="ko" autocomplete="off" value="'+esc(a.ko)+'"></label><label>English term (2 points)<input maxlength="300" data-i="'+i+'" data-k="en" autocapitalize="none" autocomplete="off" value="'+esc(a.en)+'"></label></div>':q.type==="fill"?'<label>답안<input class="geomorph-answer" maxlength="300" data-i="'+i+'" data-k="answer" autocomplete="off" value="'+esc(a.answer)+'"></label>':'<label>답안<textarea class="geomorph-answer" maxlength="4000" data-i="'+i+'" data-k="answer">'+esc(a.answer)+'</textarea></label>';
  return lead+figure+field+(admin?methodHtml(i,a):"")+'</article>';
 }
 async function show(scope,slot,app,legacy){
  const c=context(scope,slot),hash=location.hash;let record;
  try{record=(await c.read(true)).record;}catch(e){if(e.status===404&&legacy)return false;throw e;}
  if(!record){location.hash="";return true;}
  const qs=await questions(scope,record.refs),saved=await c.decrypt("draft",record);await c.credentials(true);if(location.hash!==hash)return true;
  // A failed network save leaves an encrypted, account- and generation-bound fallback on this device.
  const localKey="quiz-review-local:v1:"+c.id+":"+scope+":"+(ReviewResult.isRandom(slot)?"random":slot)+":"+record.generation;
  const readLocal=()=>{try{return localStorage.getItem(localKey);}catch{return null;}};
  function clearLocal(expected){try{if(readLocal()===expected)localStorage.removeItem(localKey);}catch{}}
  let cached=readLocal(),recovered=null;
  if(cached){try{const row=JSON.parse(cached);
    if(row.generation===record.generation&&Number.isSafeInteger(row.revision)&&row.revision>=0){
     const value=await c.cryptAAD("local-draft",row.generation,row.revision,row,false,false);
     if(Array.isArray(value.answers)&&value.answers.length===qs.length){
      const restored=normal(scope,value.answers,qs.length,c.admin),server=normal(scope,saved?.answers,qs.length,c.admin);
      if(saved&&JSON.stringify(restored)===JSON.stringify(server))clearLocal(cached);
      else if(row.revision===record.revision||confirm("이 기기의 복습 임시 답안과 서버 기록이 다릅니다. 기기에 저장된 답안을 이어서 풀까요?"))recovered=restored;
      else clearLocal(cached);
     }
    }
   }catch{/* A damaged local fallback cannot replace the server draft. */}}
  if(location.hash!==hash)return true;
  let a=normal(scope,recovered||saved?.answers||(!record.result&&legacy?legacy.answers:null),qs.length,c.admin),busy=false;
  const initialDirty=!!recovered||(!saved&&!record.result&&Array.isArray(legacy?.answers));
  const random=ReviewResult.isRandom(slot),title=random?"무작위 복습 퀴즈":"DAY "+slot.slice(6)+" 다시 풀기",total=scope==="geography"?qs.length*5:100;
  app.innerHTML=(random&&slot!=="random"?ReviewResult.historyCrumb:crumb)+QuizDraft.heading(title,qs.length+"문항 · "+total+"점","복습 모드")+'<p class="muted">복습 성적은 최초 성적과 별도로 암호화 저장됩니다. 답안은 60초마다, 회차 목록으로 돌아갈 때 자동 임시저장됩니다.</p><div class="quiz-progress"><div class="progress-top"><strong>작성 현황</strong><strong id="review-count"></strong></div><div class="progress-track"><div id="review-fill" class="progress-fill"></div></div></div><form id="review-form"><section class="quiz-section">'+qs.map((q,i)=>questionHtml(q,i,a[i],c.admin,legacy?.decoratePrompt)).join("")+'</section><div class="submit-panel"><button class="quiz-button primary" type="submit">복습 답안 제출</button><p id="review-status" role="status"></p></div></form>'+(legacy?.vocabPanel?.()||"");
  const form=app.querySelector("#review-form"),save=app.querySelector("#quiz-draft-save"),status=app.querySelector("#review-status"),submit=form.querySelector('button[type="submit"]');
  legacy?.attachVocab?.(form);
  const progress=()=>{const n=a.filter(x=>x.answer?.trim()||x.ko?.trim()||x.en?.trim()).length;app.querySelector("#review-count").textContent=n+"/"+qs.length+"문항";app.querySelector("#review-fill").style.width=(100*n/qs.length)+"%";};
  const setBusy=value=>{busy=value;save.disabled=value;submit.disabled=value;};
  const clearLegacy=()=>{try{legacy?.clear?.();}catch{}};
  const persist=async(snapshot,manual=false)=>{
   let localSaved=false,stored=null;const previousLocal=readLocal();
   try{
    const cipher=await c.cryptAAD("local-draft",record.generation,record.revision,{answers:snapshot},true,manual);
    stored=JSON.stringify({generation:record.generation,revision:record.revision,...cipher});localStorage.setItem(localKey,stored);localSaved=true;
   }catch{/* Try the encrypted server save even if device storage is unavailable. */}
   try{record=await c.write("draft",record,{answers:snapshot},manual);clearLegacy();clearLocal(stored||previousLocal);return {safe:true,synced:true};}
   catch(e){return {safe:localSaved,synced:false,message:(localSaved?"이 기기에 암호화된 복습 답안을 저장했습니다. ":"복습 답안을 저장하지 못했습니다. ")+errMsg(e)};}
  };
  const grade=async()=>{
   const attempted=new Set();
   for(;;){try{return (await c.request(c.path+"/grade","POST",{generation:record.generation,expectedRevision:record.revision,answers:a},true)).rows;}
    catch(e){if(!c.admin||e.message!=="answer key pending"||!Number.isInteger(e.day)||attempted.has(e.day)||!await GeoCrypto.ready())throw e;
     attempted.add(e.day);const response=await fetch("data/manifest.json",{cache:"no-store"});if(!response.ok)throw e;
     const d=(await response.json()).days.find(x=>x.day===e.day&&x.status==="completed"&&x.resultFile);if(!d)throw e;
     const g=await GeoCrypto.readResult(d);if(!Array.isArray(g.rows))throw e;
     const payload=scope==="geography"?g.rows.map(GeoContent.keyRow):g.rows.map((x,i)=>({correct:x.correct,explanation:x.explanation||"",material:x.material||"",...(i<8?{accepted:[...new Set([x.correct,...(x.accepted||[])])]}:{rubric:x.rubric})}));
     await c.request(c.prefix+(scope==="geography"?"answer-key":"geomorph-answer-key"),"POST",{day:d.day,answers:payload},true);
    }
   }
  };
  async function finish(rows,criteria){
   const minimal=rows.map((r,i)=>qs[i].type==="choice"?{day:r.day,index:r.index,answer:GeoContent.selected(a[i]),score:GeoContent.choicePoints(r),...(c.admin?{method:a[i].method}:{})}:qs[i].type==="dual"?{day:r.day,index:r.index,ko:r.ko,en:r.en,koScore:r.koScore,enScore:r.enScore,...(c.admin?{method:a[i].method}:{})}:{day:r.day,index:r.index,answer:r.answer,score:r.score===null?criteria[i].reduce((n,x)=>n+x,0):r.score,...(r.score===null?{criteria:criteria[i]}:{}),...(c.admin?{method:a[i].method}:{})});
   const score=minimal.reduce((n,r)=>n+(r.score??(r.koScore+r.enScore)),0);
   record=await c.write("result",record,ReviewResult.storeModels({rows:minimal,score,total,completedAt:new Date().toISOString()},rows,qs));
   autosave.finish();clearLegacy();
   if(location.hash!==hash)return;
   location.hash=ReviewResult.resultHash(slot==="random"&&record.round?"random-"+record.round:slot);
  }
  function selfgrade(rows){
   const essay=rows.map((r,i)=>({r,i})).filter(x=>Array.isArray(x.r.rubric));
   form.innerHTML='<section class="submit-panel"><h2>서술형 자기 채점</h2><p>모범답안과 배점 기준을 확인해 점수를 선택하세요. 저장하면 복습 성적이 갱신됩니다.</p>'+essay.map(({r,i})=>'<details class="grade-item" open><summary>Q'+(i+1)+'. 서술형</summary><div class="grade-body"><div><span class="grade-label">작성 답안</span>'+esc(r.answer||"미응답")+'</div><div class="grade-answer"><span class="grade-label">모범 답안</span>'+esc(r.correct)+'</div>'+r.rubric.map((c,j)=>'<label class="geomorph-rubric">'+esc(c.label)+' ('+c.max+'점)<br><select required data-essay="'+i+'" data-criterion="'+j+'"><option value="">점수 선택</option>'+Array.from({length:c.max+1},(_,s)=>'<option value="'+s+'">'+s+'점</option>').join("")+'</select></label>').join("")+'</div></details>').join("")+'<button class="quiz-button primary" type="submit">자기 채점 결과 저장</button><p role="status" id="review-self-status"></p></section>';
   autosave.finish();save.hidden=true;form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector("button"),msg=form.querySelector("#review-self-status");if(b.disabled)return;b.disabled=true;msg.textContent="암호화 저장 중…";try{const scores={};for(const {i,r} of essay)scores[i]=r.rubric.map(()=>0);for(const el of form.querySelectorAll("select")){if(el.value==="")throw Error("점수를 선택해주세요.");scores[Number(el.dataset.essay)][Number(el.dataset.criterion)]=Number(el.value);}await finish(rows,scores);}catch(e){msg.textContent=errMsg(e);b.disabled=false;}};
  }
  form.oninput=e=>{const i=Number(e.target.dataset.i),k=e.target.dataset.k;if(!a[i])return;if(k==="choice"&&qs[i].type==="choice")GeoContent.choose(a[i],e.target.value);else if(Object.hasOwn(a[i],k))a[i][k]=e.target.value;else return;progress();};
  const autosave=QuizDraft.track({button:save,form,read:()=>a,persist,initialDirty});
  form.onsubmit=async e=>{e.preventDefault();if(busy||!confirm("복습 답안을 제출할까요? 기존 최초 성적은 변경되지 않습니다."))return;setBusy(true);status.textContent="채점 중…";try{await autosave.pause();const saved=await persist(JSON.parse(JSON.stringify(a)),true);if(!saved.synced){status.textContent=saved.message;return;}const rows=await grade();if(rows.some(r=>r.score===null)){selfgrade(rows);return;}await finish(rows,{});}catch(e){status.textContent=errMsg(e);}finally{autosave.resume();setBusy(false);}};
  progress();window.scrollTo(0,0);return true;
 }
 let homePanel=null,homeIdentity="";
 function resetHome(){homePanel=null;homeIdentity="";}
 function injectHome(scope,app){
  if(!allowed(role())){resetHome();return;}const target=app.querySelector(".section-title");if(!target)return;
  const who=role().role+":"+identity(role())+":"+scope;
  if(homePanel&&homeIdentity===who){target.before(homePanel);return;}
  const panel=document.createElement("section");panel.className="review-home submit-panel";panel.style.margin="0 0 20px";target.before(panel);homePanel=panel;homeIdentity=who;
  const c=context(scope,"random");let loading=false;
  async function render(promptUser=false){
   if(loading||!panel.isConnected||homePanel!==panel)return;loading=true;panel.innerHTML='<p role="status">복습 퀴즈 확인 중…</p>';
   try{const {record,eligible,historyVersion}=await c.read(promptUser);if(!panel.isConnected||homePanel!==panel)return;
    const create=record?"새로운 복습 퀴즈 세트 만들기":"복습 퀴즈 세트 만들기";
    panel.innerHTML='<div class="quiz-actions single" style="margin:0">'+(!record?'<button class="quiz-button primary" data-r="create">'+create+'</button>':(!record.completed?'<button class="quiz-button primary" data-r="continue">복습 퀴즈 세트 이어서 풀기</button>':'<button class="quiz-button primary" data-r="create">'+create+'</button>')+'<a class="quiz-button" href="#review-list">복습 퀴즈 목록 보기</a>')+'</div>';
    panel.onclick=async e=>{const b=e.target.closest("[data-r]");if(!b||loading)return;const action=b.dataset.r;
     if(action==="continue"){location.hash="review-random";return;}
     if(!eligible){alert(day2);return;}
     if(historyVersion!==1){alert(unavailable);return;}
     if(record&&!confirm("새로운 복습 퀴즈 세트를 만들까요?"))return;
     b.disabled=true;try{await c.request(c.path,"POST",{expectedGeneration:record?.generation||null,expectedRevision:record?.revision??0},true);location.hash="review-random";}catch(err){alert(err.status===403?day2:errMsg(err));b.disabled=false;await render(true);}
    };
   }catch(e){if(!panel.isConnected||homePanel!==panel)return;panel.innerHTML='<button class="quiz-button" data-r="unlock">복습 퀴즈 세트 확인</button><p role="status">'+esc(e.status===404?unavailable:"복습 기록 확인을 위해 비밀번호 또는 서버 연결을 확인해 주세요.")+'</p>';panel.onclick=e=>{if(e.target.closest("[data-r]"))render(true);};}finally{loading=false;}
  }
  render();
 }
 function linkedResult(scope,day,app){
  const c=context(scope,"daily-"+day),target=app.querySelector(".score-card")||app.querySelector(".submit-panel");if(!target)return;
  const section=document.createElement("section");section.className="submit-panel";section.style.margin="12px 0 24px";section.hidden=true;target.after(section);
  async function load(promptUser=false){try{const {record}=await c.read(promptUser);if(!section.isConnected||!record?.result)return;const value=await c.decrypt("result",record,promptUser);if(!section.isConnected||!value)return;
   section.hidden=false;section.innerHTML='<h2>최근 복습 성적</h2><div class="score-total">'+esc(value.score)+'<small> / '+esc(value.total)+'점</small></div><p>최초 성적과 별도 · 새로운 복습을 제출하면 이 기록만 갱신됩니다.</p><a class="quiz-button" href="'+ReviewResult.resultHash("daily-"+day)+'">복습 퀴즈 채점 결과 보기</a>';
  }catch(e){if(section.isConnected&&e.status!==404){section.hidden=false;section.innerHTML='<button class="quiz-button" type="button">복습 성적 불러오기</button>';section.querySelector("button").onclick=()=>load(true);}}}
  load(false);
 }
 async function vocab(day,initial){
  const c=context("geography","vocab-"+day);if(!c.admin)throw Error("권한이 없습니다.");
  const path=c.prefix+"review-vocab/"+day,normalize=a=>[...new Set((Array.isArray(a)?a:[]).filter(w=>typeof w==="string"&&/^[a-z]+(?:['-][a-z]+)*$/.test(w)))];let record,words=[];
  async function pull(){record=(await c.request(path,"GET",undefined,true)).record;words=record?normalize(await c.cryptAAD("vocab","daily",record.revision,record,false)):[];return words;}
  async function put(next){const rev=record?.revision||0,cipher=await c.cryptAAD("vocab","daily",rev+1,next,true);const r=await c.request(path,"PUT",{expectedRevision:rev,...cipher},true);if(r.revision!==rev+1)throw Error();record={revision:r.revision,...cipher};words=next;return words.slice();}
  await pull();const old=normalize(initial),missing=old.filter(w=>!words.includes(w));let migrated=!missing.length;
  if(missing.length&&(!record||confirm("이 기기에만 남아 있는 모르는 어휘 "+missing.length+"개를 서버 목록에 합칠까요?"))){await put(normalize([...words,...old]));migrated=true;}
  async function change(word,remove){for(let i=0;i<2;i++){try{return await put(remove?words.filter(w=>w!==word):normalize([...words,word]));}catch(e){if(e.status!==409||i===1)throw e;await pull();}}}
  return {words:words.slice(),change,migrated};
 }
 return Object.freeze({showDaily:(scope,day,app,legacy)=>show(scope,"daily-"+day,app,legacy),showRandom:(scope,app,slot="random")=>show(scope,slot,app),showHistory:(scope,app)=>ReviewResult.showHistory(context(scope,"random"),app),solveSlot:ReviewResult.solveSlot,resetHome,injectHome,linkedResult,resultSlot:ReviewResult.slotFromHash,showResult:(scope,slot,app,visuals)=>ReviewResult.show(context(scope,slot),app,questions,visuals),vocab,errMsg});
})();
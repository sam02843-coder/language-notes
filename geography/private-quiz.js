"use strict";
// DAY1–4 are public legacy files. For DAY5+ there is no public-file fallback.
window.GeoContent=(()=>{
 const isAdmin=()=>StudyAuth.currentUser()?.role==="admin";
 const allowed=()=>["admin","standard"].includes(StudyAuth.currentUser()?.role);
 const filename=day=>"day-"+String(day).padStart(3,"0")+".json";
 const svgName=(day,n)=>"day-"+String(day).padStart(3,"0")+"-q"+String(n).padStart(2,"0")+".svg";
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

 // Keep source titles readable while preserving their original external URLs.
 function materialHtml(value){
  const source=String(value??"");
  let out="",cursor=0;
  for(const match of source.matchAll(/https?:\/\/[^\s<>"']+/gi)){
   const before=source.slice(cursor,match.index),address=match[0];
   let url;
   try{url=new URL(address);}catch{continue;}
   if(!["http:","https:"].includes(url.protocol)||url.username||url.password)continue;
   const markers=[...before.matchAll(/(?:출제 시 원어 추가 검증|보충 확인(?:\([^)]*\))?)\s*[:：]\s*/g)];
   const start=markers.length?markers[markers.length-1].index:before.length;
   const label=before.slice(start).trim().replace(/[:：]\s*$/,"").trim();
   out+=esc(before.slice(0,start))+'<a class="grade-source-link" href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+esc(label||"원문 보기")+'</a>';
   cursor=match.index+address.length;
  }
  return out+esc(source.slice(cursor));
 }

 // Multiple-choice prompts use five final A.–E. lines, so old D1 quiz strings remain valid.
 function choice(q){
  if(typeof q!=="string")return null;
  const lines=q.split("\n"),opts=lines.slice(-5);
  if(lines.length<6||opts.some((x,i)=>!x.startsWith(String.fromCharCode(65+i)+". ")||!x.slice(3).trim()))return null;
  return {stem:lines.slice(0,-5).join("\n"),options:opts.map(x=>x.slice(3))};
 }
 const letter=x=>typeof x==="string"&&/^[A-E]$/.test(x)?x:"";
 const selected=a=>letter(a?.choice??a?.ko);
 function choose(a,value){const v=letter(value);a.ko=v;a.en=v;} // compatible draft and pre-upgrade submission wire format
 function choiceField(q,a,i,mode,decorate){
  const c=choice(q);if(!c)return "";
  const name="geo-choice-"+mode+"-"+i,attrs=mode==="review"?' data-i="'+i+'" data-k="choice"':mode==="admin"?' data-index="'+i+'" data-field="choice"':' data-i="'+i+'" data-field="choice"';
  return '<fieldset class="geo-choice" lang="en"><legend>Select one answer (5 points)</legend>'+c.options.map((option,j)=>{
   const v=String.fromCharCode(65+j),id=name+"-"+v,caption=v+". "+option;
   return '<div class="geo-choice-option"><input type="radio" name="'+name+'" id="'+id+'"'+attrs+' value="'+v+'" aria-label="'+esc(caption)+'" '+(selected(a)===v?"checked":"")+'><label for="'+id+'">'+(decorate?v+".":esc(caption))+'</label>'+(decorate?'<span>'+decorate(option)+'</span>':"")+'</div>';
  }).join("")+'</fieldset>';
 }
 function promptHtml(q){
  const c=choice(q);return '<p class="question-text" lang="en">'+esc(c?c.stem:q)+'</p>'+(c?'<ol type="A" class="geo-choice-list" lang="en">'+c.options.map(o=>'<li>'+esc(o)+'</li>').join("")+'</ol>':"");
 }
 function choiceText(q,v){const c=choice(q),x=letter(v);return x?(c?x+". "+c.options[x.charCodeAt(0)-65]:x):"미응답";}
 const correctChoice=r=>letter(r.correctChoice??r.correctKo);
 const choicePoints=r=>r.choiceScore===5||(!Object.hasOwn(r,"choiceScore")&&r.koScore+r.enScore===5)?5:0;
 function parts(rows,qs=[]){
  const totals={koScore:0,enScore:0,choiceScore:0,koMax:0,enMax:0,choiceMax:0};
  rows.forEach((r,i)=>{if(r.type==="choice"||choice(qs[i])){totals.choiceMax+=5;totals.choiceScore+=choicePoints(r);}else{totals.koMax+=3;totals.enMax+=2;totals.koScore+=r.koScore;totals.enScore+=r.enScore;}});
  return totals;
 }
 function keyRow(r){return r.type==="choice"?{ko:correctChoice(r),en:correctChoice(r)}:{ko:r.correctKo,en:r.correctEn};}
 function scoreGrid(rows,qs){
  const t=parts(rows,qs);
  return '<div class="score-grid"><div>한국어 용어<strong>'+t.koScore+' / '+t.koMax+'</strong></div><div>영어 용어<strong>'+t.enScore+' / '+t.enMax+'</strong></div>'+(t.choiceMax?'<div>선다형<strong>'+t.choiceScore+' / '+t.choiceMax+'</strong></div>':"")+'</div>';
 }
 function gradeLabel(r,q){return r.type==="choice"||choice(q)?choicePoints(r)+"/5점":"한 "+r.koScore+"/3 · 영 "+r.enScore+"/2";}
 function modelLabel(r,q){return r.type==="choice"||choice(q)?choiceText(q,correctChoice(r)):r.correctKo;}
 function answerHtml(r,q,model=false){return r.type==="choice"||choice(q)?esc(choiceText(q,model?correctChoice(r):selected(r))):model?'<strong>'+esc(r.correctKo)+'</strong><span lang="en">'+esc(r.correctEn)+'</span>':esc(r.ko||"미응답")+' / '+esc(r.en||"미응답");}
 function retryHtml(r,q){return choice(q)?esc(choiceText(q,selected(r))):esc(r.ko||"미응답")+' / '+esc(r.en||"미응답");}

 async function publicJson(file){const r=await fetch("data/"+file,{cache:"no-store"});if(!r.ok)throw Error("문항 파일 오류");return r.json();}
 async function ownerRequest(path,method="GET",payload,promptUser=false){
  if(!isAdmin())throw Error("권한이 없습니다.");
  if(promptUser&&!await StudySync.draftCredentials())await QuizDraft.passwordDialog();
  return StudySync.adminRequest("/v2/admin/geo-quiz"+path,method,payload);
 }
 async function manifest(){
  if(!isAdmin())throw Error("권한이 없습니다.");
  try{const data=await ownerRequest("/list");if(!Array.isArray(data.days))throw Error("회차 목록 오류");return data;}
  catch{const data=await publicJson("manifest.json");return {...data,days:data.days.filter(d=>d.day<=4),privateUnavailable:true};}
 }
 function validate(q,day){
  if(q?.day!==day||!Array.isArray(q.sections)||q.sections.length!==6||q.sections.some((s,i)=>!Array.isArray(s.qs)||s.qs.length!==[4,4,5,3,2,2][i]||s.qs.some(v=>typeof v!=="string")))throw Error("문항 형식 오류");
  return q;
 }
 async function load(day){
  if(!allowed()||!Number.isSafeInteger(day)||day<1)throw Error("권한 또는 회차 오류");
  if(day<=4)return validate(await publicJson(filename(day)),day);
  const bundle=isAdmin()?await ownerRequest("/"+day,"GET",undefined,true):await StudyMembers.api("/v2/geo/quiz/"+day);
  const q=validate(bundle.quiz,day),svgs=bundle.svgs;
  if(q.sourceDay!==day+42||!Array.isArray(q.figures)||!svgs||typeof svgs!=="object"||Array.isArray(svgs))throw Error("서버 문항 형식 오류");
  const seen=new Set();
  for(const f of q.figures){
   if(!Number.isSafeInteger(f.number)||f.number<1||f.number>20||seen.has(f.number)||f.file!==svgName(day,f.number)||!Object.hasOwn(svgs,f.file)||typeof svgs[f.file]!=="string"||typeof f.caption!=="string")throw Error("비공개 그림 누락");
   seen.add(f.number);
  }
  if(Object.keys(svgs).length!==seen.size)throw Error("비공개 그림 형식 오류");
  return {...q,svgs};
 }
 function diagram(q,n){
  if(q.day<=4)return null;
  const f=q.figures?.find(x=>x.number===n);
  if(!f)return null;
  const svg=q.svgs?.[f.file];if(typeof svg!=="string")throw Error("비공개 그림 누락");
  return {...f,svg};
 }
 function figure(q,n){
  const f=diagram(q,n);if(!f)return "";
  const uri="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(f.svg);
  // SVG is displayed in image context only, not injected as markup or opened as an active document.
  return '<figure class="grade-diagram geo-private-figure"><img src="'+esc(uri)+'" alt="'+esc(f.caption||"문항 자료")+'"><figcaption>'+esc(f.caption||"")+' · <button type="button" class="quiz-button geo-enlarge">그림 크게 보기</button></figcaption></figure>';
 }
 function diagramText(q,n){const f=diagram(q,n);return f?"\n[비공개 SVG: "+f.file+" · "+f.caption+"]\n"+f.svg:"";}
 document.addEventListener("click",e=>{
  const b=e.target.closest?.(".geo-enlarge");if(!b)return;
  const img=b.closest("figure")?.querySelector("img");if(!img)return;
  const dialog=document.createElement("dialog"),close=document.createElement("button"),copy=img.cloneNode();
  dialog.style.cssText="width:min(96vw,1000px);max-width:96vw;max-height:95vh;border:1px solid #999;border-radius:12px;padding:12px;overflow:auto;background:Canvas;color:CanvasText";
  copy.style.cssText="display:block;width:100%;height:auto;max-height:80vh;object-fit:contain";
  close.type="button";close.className="quiz-button";close.textContent="닫기";close.onclick=()=>dialog.close();
  dialog.append(close,copy);document.body.appendChild(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
 });
 function same(saved,p){
  const q=saved.quiz,v=p.quiz,figures=[...(v.figures||[])].sort((a,b)=>a.number-b.number);
  return q?.day===v.day&&q.sourceDay===v.sourceDay&&q.date===v.date&&q.tip===v.tip&&q.sections.length===v.sections.length&&q.sections.every((x,i)=>x.name===v.sections[i].name&&x.sub===v.sections[i].sub&&JSON.stringify(x.qs)===JSON.stringify(v.sections[i].qs))&&
    q.figures.length===figures.length&&q.figures.every((x,i)=>x.number===figures[i].number&&x.file===figures[i].file&&x.caption===figures[i].caption)&&
    Object.keys(saved.svgs).length===Object.keys(p.svgs).length&&Object.entries(p.svgs).every(([f,svg])=>saved.svgs[f]===svg);
 }
 function appendAdminPanel(app,onRefresh,unavailable){
  if(!isAdmin())return;
  const panel=document.createElement("section");panel.className="submit-panel";
  const h=document.createElement("h2");h.textContent="비공개 회차 관리";panel.appendChild(h);
  if(unavailable){const note=document.createElement("p");note.textContent="비공개 회차를 불러오려면 관리자 인증과 최신 서버 배포를 확인하세요. DAY1~4만 표시합니다.";panel.appendChild(note);}
  const controls=document.createElement("div"),refresh=document.createElement("button"),input=document.createElement("input"),upload=document.createElement("button"),status=document.createElement("p");
  refresh.type=upload.type="button";refresh.className=upload.className="quiz-button";refresh.textContent="비공개 회차 새로고침";upload.textContent="파일 등록";input.type="file";input.accept=".json,application/json";input.setAttribute("aria-label","비공개 문항과 SVG JSON 파일");status.setAttribute("role","status");
  controls.append(refresh,input,upload);panel.append(controls,status);app.appendChild(panel);
  refresh.onclick=async()=>{refresh.disabled=true;try{await ownerRequest("/list","GET",undefined,true);await onRefresh();}catch{status.textContent="관리자 인증 또는 서버 배포를 확인하세요.";refresh.disabled=false;}};
  upload.onclick=async()=>{const file=input.files?.[0];if(!file){status.textContent="등록할 JSON 파일을 선택하세요.";return;}if(file.size>64000){status.textContent="파일이 너무 큽니다.";return;}
   upload.disabled=true;try{const payload=JSON.parse(await file.text());if(!Number.isSafeInteger(payload.quiz?.day)||payload.quiz.day<5)throw Error("DAY5 이후만 등록 가능합니다.");
    if(!confirm("DAY"+payload.quiz.day+"의 문제와 그림을 비공개 서버에 등록할까요?"))return;
    const r=await ownerRequest("","POST",payload,true);if(!r.ok)throw Error("등록 실패");
    const saved=await ownerRequest("/"+payload.quiz.day);if(!same(saved,payload))throw Error("등록 후 검증 실패");
    status.textContent="비공개 서버 등록 및 확인 완료";await onRefresh();
   }catch(e){status.textContent="등록 실패: "+(e?.message||"서버 확인 필요");}finally{upload.disabled=false;}
  };
 }
 return Object.freeze({filename,manifest,load,figure,diagramText,appendAdminPanel,choice,choiceField,choose,selected,choiceText,promptHtml,materialHtml,parts,choicePoints,keyRow,scoreGrid,gradeLabel,modelLabel,answerHtml,retryHtml});
})();

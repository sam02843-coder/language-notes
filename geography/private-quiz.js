"use strict";
// DAY1–4 are public legacy files. For DAY5+ there is no public-file fallback.
window.GeoContent=(()=>{
 const isAdmin=()=>StudyAuth.currentUser()?.role==="admin";
 const allowed=()=>["admin","standard"].includes(StudyAuth.currentUser()?.role);
 const filename=day=>"day-"+String(day).padStart(3,"0")+".json";
 const svgName=(day,n)=>"day-"+String(day).padStart(3,"0")+"-q"+String(n).padStart(2,"0")+".svg";
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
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
 return Object.freeze({filename,manifest,load,figure,diagramText,appendAdminPanel});
})();

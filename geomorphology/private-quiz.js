"use strict";
// DAY1/2 remain legacy public files. All later content is fetched through authenticated APIs only.
window.GeomorphContent=(()=>{
 const isAdmin=()=>StudyAuth.currentUser()?.role==="admin";
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 // Prompt text remains private and is always escaped. Support only bare line-break
 // markers and text tables; HTML, scripts, and attributes never become active markup.
 function promptHtml(value){
  const text=String(value??"").replace(/\r\n?/g,"\n").replace(/<br\s*\/?>/gi,"\n");
  const lines=text.split("\n"),out=[];
  const cells=line=>{
   if(!line.includes("|"))return null;
   const row=line.trim().replace(/^\|/,"").replace(/\|$/,"").split("|").map(s=>s.trim());
   return row.length>=2&&row.every(Boolean)?row:null;
  };
  const divider=row=>row.every(c=>/^:?-{3,}:?$/.test(c));
  function renderTable(rows){
   const header=rows.length>=3&&divider(rows[1]),body=header?rows.slice(2):rows;
   return '<div class="geomorph-prompt-table-wrap" role="region" aria-label="문항 자료 표" tabindex="0"><table class="geomorph-prompt-table">'+(header?'<thead><tr>'+rows[0].map(c=>'<th scope="col">'+esc(c)+'</th>').join("")+'</tr></thead>':"")+'<tbody>'+body.map(row=>'<tr>'+row.map((c,j)=>!header&&j===0?'<th scope="row">'+esc(c)+'</th>':'<td>'+esc(c)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
  }
  function prose(line){
   // Legacy long prompts had no paragraph markers. Separate the last question
   // and the lead from the body at sentence boundaries, never within decimals.
   if(line.length<145)return esc(line);
   const parts=line.split(/([.!?。！？])(?:[ \t\u3000]+)(?=\S)/);
   const sentences=[];
   for(let i=0;i<parts.length;i+=2)sentences.push(parts[i]+(parts[i+1]||""));
   if(sentences.length<3)return esc(line);
   if(sentences.length===3)return esc(sentences.slice(0,2).join(" "))+"<br><br>"+esc(sentences[2]);
   return esc(sentences[0])+"<br><br>"+esc(sentences.slice(1,-1).join(" "))+"<br><br>"+esc(sentences.at(-1));
  }
  for(let i=0;i<lines.length;){
   const first=cells(lines[i]);
   if(first){
    const rows=[first];let j=i+1;
    while(j<lines.length){const row=cells(lines[j]);if(!row||row.length!==first.length)break;rows.push(row);j++;}
    if(rows.length>=2&&(!divider(rows[1])||rows.length>=3)){
     out.push(renderTable(rows));i=j;if(i<lines.length&&lines[i].trim())out.push("<br>");continue;
    }
   }
   out.push(prose(lines[i]));
   i++;if(i<lines.length)out.push("<br>");
  }
  return out.join("");
 }
 const layout=day=>day>=4?{count:18,fill:10,choice:6,essay:2,fillPoints:5,essayPoints:10}:{count:10,fill:8,choice:0,essay:2,fillPoints:8,essayPoints:18};
 const type=(l,i)=>i<l.fill?"fill":i<l.fill+l.choice?"choice":"essay";
 const points=(l,i)=>type(l,i)==="essay"?l.essayPoints:l.fillPoints;
 const filename=day=>"day-"+String(day).padStart(3,"0")+".json";
 async function publicJson(file){const r=await fetch("data/"+file,{cache:"no-store"});if(!r.ok)throw Error("파일 오류");return r.json();}
 async function ownerRequest(path,method="GET",payload,promptUser=false){
  if(!isAdmin())throw Error("권한이 없습니다.");
  if(promptUser&&!await StudySync.draftCredentials())await QuizDraft.passwordDialog();
  return StudySync.adminRequest("/v2/admin/geomorph-quiz"+path,method,payload);
 }
 async function manifest(){
  try{const data=await ownerRequest("/list");if(!Array.isArray(data.days))throw Error("회차 목록 오류");return data;}
  catch{const data=await publicJson("manifest.json");return {...data,days:data.days.filter(d=>d.day<=2),privateUnavailable:true};}
 }
 async function load(day){
  if(!Number.isSafeInteger(day)||day<1)throw Error("회차 오류");
  if(day<=2)return publicJson(filename(day));
  const bundle=isAdmin()?await ownerRequest("/"+day):await StudyMembers.api("/v2/geomorph/quiz/"+day);
  const q=bundle.quiz,l=layout(day);
  if(q?.day!==day||!Array.isArray(q.questions)||q.questions.length!==l.count||typeof bundle.svg09!=="string"||typeof bundle.svg10!=="string")throw Error("서버 문항 형식 오류");
  return {...q,questions:q.questions.map((x,i)=>type(l,i)!=="essay"?x:{...x,privateSvg:i===l.fill+l.choice?bundle.svg09:bundle.svg10})};
 }
 function figure(q){
  if(!q.image)return "";
  if(typeof q.privateSvg==="string"){
   // SVG is displayed only as an image, never injected into HTML or opened as an active document.
   const uri="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(q.privateSvg);
   return '<figure class="geomorph-figure"><img src="'+esc(uri)+'" alt="'+esc(q.caption||"서술형 자료")+'"><figcaption>'+esc(q.caption||"")+' · <button type="button" class="quiz-button geomorph-enlarge">그림 크게 보기</button></figcaption></figure>';
  }
  if(!/^day-00[12]-q(?:09|10)\.svg$/.test(q.image))throw Error("비공개 이미지 누락");
  return '<figure class="geomorph-figure"><img src="data/'+esc(q.image)+'" alt="'+esc(q.caption||"서술형 자료")+'"><figcaption>'+esc(q.caption||"")+' · <a href="data/'+esc(q.image)+'" target="_blank" rel="noopener">그림 크게 보기</a></figcaption></figure>';
 }
 document.addEventListener("click",e=>{
  const b=e.target.closest?.(".geomorph-enlarge");if(!b)return;
  const img=b.closest("figure")?.querySelector("img");if(!img)return;
  const dialog=document.createElement("dialog"),close=document.createElement("button"),copy=img.cloneNode();
  dialog.style.cssText="width:min(96vw,1000px);max-width:96vw;max-height:95vh;border:1px solid #999;border-radius:12px;padding:12px;overflow:auto;background:Canvas;color:CanvasText";
  copy.style.cssText="display:block;width:100%;height:auto;max-height:80vh;object-fit:contain";
  close.className="quiz-button";close.textContent="닫기";close.onclick=()=>dialog.close();
  dialog.append(close,copy);document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
 });
 function appendAdminPanel(app,onRefresh,unavailable){
  if(!isAdmin())return;
  const panel=document.createElement("section");panel.className="submit-panel";
  const h=document.createElement("h2");h.textContent="비공개 회차 관리";panel.appendChild(h);
  if(unavailable){const note=document.createElement("p");note.textContent="비공개 회차를 불러오려면 관리자 인증과 최신 서버 배포를 확인하세요. DAY1·DAY2만 표시합니다.";panel.appendChild(note);}
  const controls=document.createElement("div"),refresh=document.createElement("button"),input=document.createElement("input"),upload=document.createElement("button"),status=document.createElement("p");
  refresh.type=upload.type="button";refresh.className=upload.className="quiz-button";refresh.textContent="비공개 회차 새로고침";upload.textContent="파일 등록";input.type="file";input.accept=".json,application/json";input.setAttribute("aria-label","비공개 문항과 SVG JSON 파일");status.setAttribute("role","status");
  controls.append(refresh,input,upload);panel.append(controls,status);app.appendChild(panel);
  refresh.onclick=async()=>{refresh.disabled=true;try{await ownerRequest("/list","GET",undefined,true);await onRefresh();}catch{status.textContent="관리자 인증 또는 서버 배포를 확인하세요.";refresh.disabled=false;}};
  upload.onclick=async()=>{const file=input.files?.[0];if(!file){status.textContent="등록할 JSON 파일을 선택하세요.";return;}if(file.size>64000){status.textContent="파일이 너무 큽니다.";return;}
   upload.disabled=true;try{const payload=JSON.parse(await file.text());if(!Number.isInteger(payload.quiz?.day)||payload.quiz.day<3)throw Error("DAY3 이후만 등록 가능합니다.");
    if(!confirm("DAY"+payload.quiz.day+"의 문제와 그림을 비공개 서버에 등록할까요?"))return;
    const r=await ownerRequest("","POST",payload,true);if(!r.ok)throw Error("등록 실패");
    const saved=await ownerRequest("/"+payload.quiz.day);if(saved.quiz?.day!==payload.quiz.day||saved.svg09!==payload.svg09||saved.svg10!==payload.svg10||saved.quiz.sourceDay!==payload.quiz.sourceDay||saved.quiz.date!==payload.quiz.date||saved.quiz.tip!==payload.quiz.tip||saved.quiz.questions.some((x,i)=>["number","type","points","prompt","image","caption","options"].some(k=>JSON.stringify(x[k])!==JSON.stringify(payload.quiz.questions[i]?.[k]))))throw Error("등록 후 검증 실패");
    status.textContent="비공개 서버 등록 및 확인 완료";await onRefresh();
   }catch(e){status.textContent="등록 실패: "+(e?.message||"서버 확인 필요");}finally{upload.disabled=false;}
  };
 }
 return Object.freeze({manifest,load,figure,promptHtml,appendAdminPanel,layout,type,points});
})();


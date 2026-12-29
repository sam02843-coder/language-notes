"use strict";
(() => {
 const $=id=>document.getElementById(id),status=$("help-editor-status"),unlock=$("help-unlock"),form=$("help-editor"),input=$("help-text"),save=form.querySelector("button[type=submit]"),password=$("help-password"),imageAdd=$("help-image-add"),imageFile=$("help-image-file");
 const isAdmin=()=>StudyAuth.currentUser()?.id==="legacy-owner"&&StudyAuth.currentUser()?.role==="admin"&&!StudyMembers.user();
 let revision=null,busy=false,cursor=0;
 const IMAGE_LIMIT=800*1024,IMAGE_ID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
 if(!isAdmin()){status.textContent="권한이 없습니다.";return;}
 async function load(){
  if(!isAdmin())throw Error("권한이 없습니다.");
  const data=StudyHelp.normalize(await StudySync.adminRequest("/v2/admin/help"));
  revision=data.revision;input.value=data.content;unlock.hidden=true;form.hidden=false;status.textContent="";
 }
 function report(e){
  if(e.status===404)status.textContent="도움말 편집 기능의 서버 배포가 필요합니다.";
  else if(e.status===401||e.status===undefined){unlock.hidden=false;status.textContent="관리자 비밀번호를 확인해 주세요.";}
  else status.textContent="도움말을 불러오지 못했습니다.";
 }
 unlock.onsubmit=async e=>{
  e.preventDefault();if(busy||!isAdmin())return;busy=true;const btn=unlock.querySelector("button");btn.disabled=true;
  const pw=password.value;password.value="";status.textContent="비밀번호 확인 중…";
  try{await StudySync.unlock(pw);await load();}catch(err){if(err.status===404)report(err);else status.textContent="비밀번호 또는 서버 연결을 확인해 주세요.";}
  finally{busy=false;btn.disabled=false;}
 };
 function setBusy(value){
  busy=value;save.disabled=imageAdd.disabled=value;input.readOnly=value;
 }
 function imageMarker(id){return "![이미지](help-image:"+id+")";}
 function insertion(text,at,marker){
  const left=text.slice(0,at),right=text.slice(at),before=left&& !left.endsWith("\n")?"\n":"",after=right.startsWith("\n")?"":"\n";
  const added=before+marker+after;
  return {text:left+added+right,position:at+added.length};
 }
 async function prepareImage(file){
  if(!file||file.size>25*1024*1024||/svg/i.test(file.type)||/\.svgz?$/i.test(file.name))throw Error("25MB 이하의 사진 또는 스크린샷을 선택해 주세요.");
  const url=URL.createObjectURL(file),img=new Image();
  try{
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("이미지를 열 수 없습니다. PNG, JPEG 또는 WebP 파일을 사용해 주세요."));img.src=url;});
   const w=img.naturalWidth,h=img.naturalHeight;
   if(!w||!h||w*h>60_000_000)throw Error("이미지 크기가 너무 큽니다.");
   const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
   if(!ctx)throw Error("이미지를 변환할 수 없습니다.");
   let scale=Math.min(1,2400/Math.max(w,h));
   const encode=(mime,quality)=>new Promise(resolve=>canvas.toBlob(resolve,mime,quality));
   for(let attempt=0;attempt<4;attempt++){
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    let blob=await encode("image/webp",0.92);
    if(blob&&blob.size<=IMAGE_LIMIT&&["image/webp","image/png","image/jpeg"].includes(blob.type))return blob;
    ctx.globalCompositeOperation="destination-over";ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.globalCompositeOperation="source-over";
    blob=await encode("image/jpeg",0.88);
    if(blob&&blob.type==="image/jpeg"&&blob.size<=IMAGE_LIMIT)return blob;
    scale*=0.8;
   }
   throw Error("이미지 용량을 줄이지 못했습니다.");
  }finally{URL.revokeObjectURL(url);}
 }
 async function base64(blob){
  const bytes=new Uint8Array(await blob.arrayBuffer());let binary="";
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
 }
 imageAdd.onclick=()=>{
  if(busy||revision===null||!isAdmin())return;
  cursor=input.selectionStart??input.value.length;
  imageFile.value="";imageFile.click();
 };
 imageFile.onchange=async()=>{
  const file=imageFile.files?.[0];imageFile.value="";
  if(!file||busy||revision===null||!isAdmin())return;
  const original=input.value,at=Math.max(0,Math.min(cursor,original.length));
  if(insertion(original,at,imageMarker("00000000-0000-0000-0000-000000000000")).text.length>12000){status.textContent="도움말의 최대 글자 수를 초과했습니다.";return;}
  setBusy(true);status.textContent="이미지 업로드 중…";
  let position=null;
  try{
   const blob=await prepareImage(file);
   const result=await StudySync.adminRequest("/v2/admin/help-image","POST",{mime:blob.type,data:await base64(blob)});
   if(!IMAGE_ID.test(result.id||""))throw Error("이미지 업로드에 실패했습니다.");
   const next=insertion(original,at,imageMarker(result.id));
   input.value=next.text;position=next.position;status.textContent="이미지가 삽입되었습니다. 저장하면 공개됩니다.";
  }catch(err){status.textContent=err.status===401?"관리자 인증을 다시 확인해 주세요.":err.status===404?"이미지 업로드 기능의 서버 배포가 필요합니다.":err.status?"이미지 업로드에 실패했습니다. 다시 시도해 주세요.":err.message||"이미지 업로드에 실패했습니다.";}
  finally{setBusy(false);if(position!==null){input.focus();input.setSelectionRange(position,position);}}
 };
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||revision===null||!isAdmin())return;
  const content=input.value.trim();if(!content||content.length>12000)return;
  setBusy(true);status.textContent="저장 중…";
  try{
   const result=await StudySync.adminRequest("/v2/admin/help","PUT",{content,expectedRevision:revision});
   if(result.revision!==revision+1)throw Error();
   revision=result.revision;status.textContent="저장되었습니다.";
  }catch(err){
   status.textContent=err.status===409?"다른 기기에서 도움말이 수정되었습니다. 작성한 내용을 복사한 뒤 새로고침해 주세요.":err.status===401?"관리자 인증이 만료되었습니다. 작성한 내용을 복사한 뒤 다시 로그인해 주세요.":err.status===400?"삽입된 이미지 또는 도움말 내용을 확인해 주세요.":"저장하지 못했습니다. 다시 시도해 주세요.";
  }finally{setBusy(false);}
 };
 load().catch(report);
})();

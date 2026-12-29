"use strict";
(() => {
 const draft="## 사이트 소개\n학습 노트는 시간과 장소에 구애받지 않고 학습할 수 있도록 만든 개인 학습 사이트입니다. 휴대전화, 태블릿, 컴퓨터에서 어휘를 암기하고 지리 개념을 복습할 수 있습니다.\n\n- 언어 노트: 영어 고급 어휘 및 지리 용어, 한자와 일본어, 스페인어 기초 어휘\n- 일일 영어 독해 지리 퀴즈: 영어 지문을 읽고 지리 용어를 인출하는 학습\n- 일일 지형학 퀴즈: 기입형, 선다형, 서술형을 통한 지형학 개념 복습\n- 간단한 여행 외국어 표현: 여행 중 활용할 수 있는 외국어 표현 학습\n\n## 회원 및 비회원 기능 차이\n### 비회원\n- 언어 노트의 날짜별 단어 카드와 단어 목록 이용\n- 전체 범위에서 무작위 어휘 복습 10장\n- 암기 기록은 학습한 브라우저에 저장되며 기기 간 동기화는 지원하지 않습니다.\n- 여행 외국어 표현 이용\n\n### Basic\n- 회원 전용 어휘 검색\n- 무작위 복습 카드 수(1~30장), DAY 및 언어 범위 선택, 암기한 어휘만 복습\n- 계정별 학습 기록 동기화 및 언어 노트 학습 통계\n- 광고 제거\n\n### Standard\n- Basic의 모든 기능\n- 일일 영어 독해 지리 퀴즈 및 일일 지형학 퀴즈\n- 채점 결과, 복습 퀴즈, 일일 퀴즈 성적 통계\n\n계정 생성을 원하시면 사이트 하단의 Contact me를 통해 관리자에게 문의해 주세요.\n\n## 사용 가이드\n### 언어 노트\n1. DAY 목록에서 날짜와 언어를 선택합니다.\n2. 단어 카드의 뜻이나 독음을 떠올린 후 카드를 눌러 뒷면을 확인합니다.\n3. 기억이 나지 않으면 ‘다시 학습’, 기억이 나면 ‘암기 완료’를 선택합니다.\n4. 단어 목록에서 해당 DAY의 어휘, 뜻, 어원, 예문 또는 한자 부수를 확인할 수 있습니다.\n5. 무작위 복습하기로 이전에 학습한 어휘를 반복해서 인출할 수 있습니다.\n\n회원은 언어 노트 상단의 돋보기를 눌러 어휘를 검색하고, 검색 결과를 누르면 해당 단어의 목록으로 이동할 수 있습니다.\n\n### 일일 퀴즈 (Standard)\n학습 가능한 DAY의 문제를 풀고 답안을 제출하면 채점 결과를 확인할 수 있습니다. 지형학 서술형은 모범 답안을 참고하여 자기 채점합니다. 학습을 완료한 회차는 다시 풀거나 복습할 수 있으며, 내 정보에서 성적 통계를 확인할 수 있습니다.\n\n## 홈 화면에 추가하기\n### iPhone · iPad (Safari)\n1. Safari에서 study.sunwoos.pe.kr에 접속합니다.\n2. 공유 메뉴를 열고 ‘홈 화면에 추가’를 선택합니다.\n3. ‘웹 앱으로 열기’ 옵션이 표시되면 켠 후 ‘추가’를 누릅니다.\n4. 홈 화면에 생성된 학습 노트 아이콘으로 실행합니다.\n\n### 갤럭시 · 기타 Android (Chrome)\n1. Chrome에서 study.sunwoos.pe.kr에 접속합니다.\n2. 오른쪽 위 더보기 메뉴(점 3개)를 누릅니다.\n3. ‘홈 화면에 추가’ 또는 앱 설치/바로가기 메뉴를 선택합니다.\n4. 추가된 아이콘으로 접속합니다.\n\n기기와 브라우저 버전에 따라 메뉴 이름이나 앱처럼 열리는 방식이 다를 수 있습니다. 학습 서비스를 이용하려면 인터넷 연결이 필요합니다.";
 function normalize(data){
  if(!data||!Number.isSafeInteger(data.revision)||data.revision<0||!(data.content===null&&data.revision===0||typeof data.content==="string"&&data.content.trim()&&data.content.length<=12000&&data.revision>0))throw Error("잘못된 도움말");
  return {revision:data.revision,content:data.content===null?draft:data.content};
 }
 function render(target,content){
  const fragment=document.createDocumentFragment();
  let section=null,list=null;
  const element=(tag,value,cls)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=value;return el;};
  function getSection(){if(!section){section=element("section",undefined,"account-card help-section");fragment.append(section);}return section;}
  for(const line of content.replace(/\r\n?/g,"\n").split("\n")){
   const value=line.trim();
   if(!value){list=null;continue;}
   if(value.startsWith("## ")){section=element("section",undefined,"account-card help-section");fragment.append(section);section.append(element("h2",value.slice(3)));list=null;continue;}
   if(value.startsWith("### ")){getSection().append(element("h3",value.slice(4)));list=null;continue;}
   const image=/^!\[([^\]\r\n]*)\]\(help-image:([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\)$/.exec(value);
   if(image){
    const picture=element("img",undefined,"help-image");
    picture.alt=image[1];picture.crossOrigin="anonymous";picture.loading="lazy";picture.decoding="async";
    picture.src=window.STUDY_SYNC_ENDPOINT+"/v2/help-image/"+image[2];
    getSection().append(picture);list=null;continue;
   }
   const item=/^(?:- |(\d+)\. )(.*)$/.exec(value);
   if(item){const tag=item[1]?"ol":"ul";if(!list||list.tagName.toLowerCase()!==tag){list=element(tag);if(item[1])list.start=Number(item[1]);getSection().append(list);}list.append(element("li",item[2]));continue;}
   list=null;getSection().append(element("p",value));
  }
  target.replaceChildren(fragment);
 }
 window.StudyHelp=Object.freeze({draft,normalize,render});
 const target=document.getElementById("help-content");
 if(target){
  render(target,draft);
  fetch(window.STUDY_SYNC_ENDPOINT+"/v2/help",{cache:"no-store",credentials:"omit"}).then(async r=>{
   if(r.status===404)return;
   if(!r.ok)throw Error();
   render(target,normalize(await r.json()).content);
  }).catch(()=>{document.getElementById("help-status").textContent="최신 도움말을 불러오지 못했습니다.";});
 }
})();

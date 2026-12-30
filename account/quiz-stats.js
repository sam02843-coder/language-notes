"use strict";
window.StudyQuizStats=(()=>{
 const sum=values=>values.reduce((n,x)=>n+x,0);
 const inRange=(value,max)=>Number.isInteger(value)&&value>=0&&value<=max;
 const ordered=(rows,count)=>Array.isArray(rows)&&rows.length===count&&rows.every((r,i)=>r?.number===i+1);
 const format=(score,max)=>max===0&&score===0?"-":score+" / "+max;
 const summary=parts=>{
   const score=sum(parts.map(p=>p[0])),max=sum(parts.map(p=>p[1]));
   return {score,cells:[...parts.map(p=>format(...p)),format(score,max)]};
 };
 // Historical owner grades may contain credit for reference-aided responses.
 // Keep raw-score validation, but derive official statistics from unaided rows.
 // Standard member submissions have no recall-method field and remain unchanged.
 const official=(row,points)=>row.method==="자료 참고"?0:points;
 const matches=(declared,points)=>declared.every((v,i)=>v===points[i]);
 function geography(g){
   if(!g||!ordered(g.rows,20))return null;
   let ko=0,en=0,choice=0,dualCount=0,choiceCount=0;
   let officialKo=0,officialEn=0,officialChoice=0;
   for(const r of g.rows){
     if(!inRange(r.koScore,3)||!inRange(r.enScore,2))return null;
     if(r.type==="choice"){
       if(r.koScore!==0||r.enScore!==0||![0,5].includes(r.choiceScore))return null;
       choice+=r.choiceScore;officialChoice+=official(r,r.choiceScore);choiceCount++;
     }else{
       if((r.choiceScore??0)!==0)return null;
       ko+=r.koScore;en+=r.enScore;officialKo+=official(r,r.koScore);officialEn+=official(r,r.enScore);dualCount++;
     }
   }
   const declared=[g.koScore,g.enScore,g.choiceScore??0,g.score];
   if(!matches(declared,[ko,en,choice,ko+en+choice])&&!matches(declared,[officialKo,officialEn,officialChoice,officialKo+officialEn+officialChoice]))return null;
   return summary([[officialKo,dualCount*3],[officialEn,dualCount*2],[officialChoice,choiceCount*5]]);
 }
 function geomorphology(g,selfGrade){
   if(!g||!Number.isSafeInteger(g.day)||g.day<1)return null;
   const l=GeomorphContent.layout(g.day),startEssay=l.fill+l.choice;
   if(!ordered(g.rows,l.count))return null;
   const member=selfGrade!==undefined;
   if(member&&(!selfGrade||selfGrade.day!==g.day||!Array.isArray(selfGrade.scores)||selfGrade.scores.length!==l.essay))return null;
   let fill=0,choice=0,essay=0,officialFill=0,officialChoice=0,officialEssay=0;
   for(let i=0;i<g.rows.length;i++){
     const r=g.rows[i],type=GeomorphContent.type(l,i),max=GeomorphContent.points(l,i);
     if(type==="essay"&&member){
       const scores=selfGrade.scores[i-startEssay];
       if(!Array.isArray(scores)||!Array.isArray(r.rubric)||scores.length!==r.rubric.length||scores.some((s,j)=>!inRange(s,r.rubric[j].max))||sum(r.rubric.map(c=>c.max))!==max)return null;
       const points=sum(scores);essay+=points;officialEssay+=official(r,points);
     }else{
       if(!inRange(r.score,max))return null;
       const awarded=official(r,r.score);
       if(type==="fill"){fill+=r.score;officialFill+=awarded;}
       else if(type==="choice"){choice+=r.score;officialChoice+=awarded;}
       else{essay+=r.score;officialEssay+=awarded;}
     }
   }
   const declared=member?[g.fillScore,g.choiceScore??0]:[g.fillScore,g.choiceScore??0,g.essayScore,g.score];
   const raw=member?[fill,choice]:[fill,choice,essay,fill+choice+essay];
   const unaided=member?[officialFill,officialChoice]:[officialFill,officialChoice,officialEssay,officialFill+officialChoice+officialEssay];
   if(!matches(declared,raw)&&!matches(declared,unaided))return null;
   return summary([[officialFill,l.fill*l.fillPoints],[officialChoice,l.choice*5],[officialEssay,l.essay*l.essayPoints]]);
 }
 return Object.freeze({geography,geomorphology});
})();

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
 function geography(g){
   if(!g||!ordered(g.rows,20))return null;
   let ko=0,en=0,choice=0,dualCount=0,choiceCount=0;
   for(const r of g.rows){
     if(!inRange(r.koScore,3)||!inRange(r.enScore,2))return null;
     if(r.type==="choice"){
       if(r.koScore!==0||r.enScore!==0||![0,5].includes(r.choiceScore))return null;
       choice+=r.choiceScore;choiceCount++;
     }else{
       if((r.choiceScore??0)!==0)return null;
       ko+=r.koScore;en+=r.enScore;dualCount++;
     }
   }
   if(g.koScore!==ko||g.enScore!==en||(g.choiceScore??0)!==choice||g.score!==ko+en+choice)return null;
   return summary([[ko,dualCount*3],[en,dualCount*2],[choice,choiceCount*5]]);
 }
 function geomorphology(g,selfGrade){
   if(!g||!Number.isSafeInteger(g.day)||g.day<1)return null;
   const l=GeomorphContent.layout(g.day),startEssay=l.fill+l.choice;
   if(!ordered(g.rows,l.count))return null;
   const member=selfGrade!==undefined;
   if(member&&(!selfGrade||selfGrade.day!==g.day||!Array.isArray(selfGrade.scores)||selfGrade.scores.length!==l.essay))return null;
   let fill=0,choice=0,essay=0;
   for(let i=0;i<g.rows.length;i++){
     const r=g.rows[i],type=GeomorphContent.type(l,i),max=GeomorphContent.points(l,i);
     if(type==="essay"&&member){
       const scores=selfGrade.scores[i-startEssay];
       if(!Array.isArray(scores)||!Array.isArray(r.rubric)||scores.length!==r.rubric.length||scores.some((s,j)=>!inRange(s,r.rubric[j].max))||sum(r.rubric.map(c=>c.max))!==max)return null;
       essay+=sum(scores);
     }else{
       if(!inRange(r.score,max))return null;
       if(type==="fill")fill+=r.score;
       else if(type==="choice")choice+=r.score;
       else essay+=r.score;
     }
   }
   if(g.fillScore!==fill||(g.choiceScore??0)!==choice||(!member&&(g.essayScore!==essay||g.score!==fill+choice+essay)))return null;
   return summary([[fill,l.fill*l.fillPoints],[choice,l.choice*5],[essay,l.essay*l.essayPoints]]);
 }
 return Object.freeze({geography,geomorphology});
})();

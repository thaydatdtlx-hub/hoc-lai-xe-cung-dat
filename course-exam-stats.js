// Pure calculations for course-assigned tests. A missing submission is never a failed test.
const toCount=value=>Number.isFinite(Number(value))?Math.max(0,Math.floor(Number(value))):0;
export const examNormalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase().trim();
export const examPercent=(n,d)=>d>0?Math.round(n*1000/d)/10:null;
export const examPercentLabel=value=>value==null?"—":new Intl.NumberFormat("vi-VN",{maximumFractionDigits:1}).format(value)+"%";
export function summarizeStudentRounds(rounds=[]){
 const result={assigned:rounds.length,submitted:0,passed:0,failed:0,absent:0,pending:0,average:null,rate:null};
 let sum=0,scored=0;
 for(const r of rounds){
   if(r.submitted_at){
     result.submitted++;if(r.passed===true||r.status==="passed")result.passed++;else if(r.passed===false||r.status==="failed")result.failed++;
     const score=Number(r.score),total=Number(r.rules?.count);if(r.score!==null&&r.score!==undefined&&Number.isFinite(score)&&score>=0&&total>0&&score<=total){sum+=score/total;scored++;}
   }else if(r.status==="absent")result.absent++;
   else result.pending++;
 }
 result.average=scored?Math.round(sum/scored*1000)/10:null;
 result.rate=examPercent(result.passed,result.submitted);return result;
}
export function summarizeAdminRounds(rounds=[]){
 const s={rounds:rounds.length,assigned:0,submitted:0,passed:0,failed:0,absent:0,pending:0,rate:null};
 for(const r of rounds){s.assigned+=toCount(r.total);s.submitted+=toCount(r.submitted);s.passed+=toCount(r.passed);s.failed+=toCount(r.failed);s.absent+=toCount(r.absent);}
 s.pending=Math.max(0,s.assigned-s.submitted-s.absent);s.rate=examPercent(s.passed,s.submitted);return s;
}
export function filterExamRows(rows=[],{search="",course="",license="",status=""}={}){
 const query=examNormalize(search);
 return rows.filter(r=>(!query||examNormalize([r.student_name,r.student_code,r.title].join(" ")).includes(query))&&(!course||r.course===course)&&(!license||r.license===license)&&(!status||r.status===status));
}
export function filterExamRounds(rounds=[],{search="",status=""}={}){
 const query=examNormalize(search);
 return rounds.filter(r=>(!query||examNormalize(r.title).includes(query))&&(!status||r.status===status));
}

// Preview-only fixtures. No network, account tokens or writes.
import {mountCourseExam} from "./course-exam.js";
import {summarizeStudentRounds,examNormalize} from "./course-exam-stats.js";
const rules={count:30,minutes:20,pass:27},now=new Date().toISOString(),start="2026-12-28T01:00:00.000Z",submitted="2026-12-28T01:15:00.000Z";
const dates={opens_at:start,closes_at:"2026-12-28T03:00:00.000Z"};
const row=(i,status,score=null,roundId="demo-1")=>({id:roundId,title:"Kiểm tra lý thuyết lần 1",student_id:"demo-student-"+i,student_name:"Học viên mẫu "+String(i).padStart(2,"0"),student_code:"HV-MAU-"+String(i).padStart(2,"0"),course:i%2?"B-2026-12":"B-2026-11",license:"B",rules,status,...dates,started_at:score===null?null:start,submitted_at:score===null?null:submitted,score,passed:score===null?null:status==="passed",critical_correct:score===null?null:status==="passed"});
const rows=Array.from({length:26},(_,i)=>i<17?row(i+1,"passed",28+i%3):i<22?row(i+1,"failed",22+i%4):row(i+1,"absent"));
const adminRounds=[{id:"demo-1",title:"Kiểm tra lý thuyết lần 1",status:"closed",...dates,total:26,submitted:22,passed:17,failed:5,absent:4},{id:"demo-2",title:"Đợt đánh giá trước thi sát hạch",status:"open",opens_at:"2026-12-29T00:00:00Z",closes_at:"2026-12-31T10:00:00Z",total:18,submitted:9,passed:7,failed:2,absent:0},{id:"demo-3",title:"Kiểm tra tổng ôn khóa B",status:"scheduled",opens_at:"2027-01-03T01:00:00Z",closes_at:"2027-01-03T04:00:00Z",total:12,submitted:0,passed:0,failed:0,absent:0}];
const details={ "demo-1":rows,"demo-2":Array.from({length:18},(_,i)=>({...row(i+1,i<7?"passed":i<9?"failed":"open",i<7?29:i<9?24:null,"demo-2"),title:adminRounds[1].title,opens_at:adminRounds[1].opens_at,closes_at:adminRounds[1].closes_at,started_at:i<9?"2026-12-29T00:00:00Z":null,submitted_at:i<9?"2026-12-29T00:15:00Z":null})),"demo-3":Array.from({length:12},(_,i)=>({...row(i+1,"scheduled",null,"demo-3"),title:adminRounds[2].title,opens_at:adminRounds[2].opens_at,closes_at:adminRounds[2].closes_at}))};
const studentRounds=[{...row(1,"passed",28),title:"Kiểm tra lý thuyết lần 1"},{...row(1,"failed",25,"demo-student-round-2"),title:"Kiểm tra kỹ năng xử lý tình huống",opens_at:"2026-12-25T01:00:00Z",closes_at:"2026-12-25T03:00:00Z",submitted_at:"2026-12-25T01:15:00Z"},{...row(1,"passed",30,"demo-student-round-3"),title:"Đợt đánh giá số 3"},{...row(1,"absent",null,"demo-student-round-4"),title:"Kiểm tra biển báo"},{...row(1,"scheduled",null,"demo-student-round-5"),title:"Kiểm tra tổng ôn khóa B",opens_at:"2027-01-03T01:00:00Z",closes_at:"2027-01-03T04:00:00Z"}];
const bank=Array.from({length:600},(_,i)=>({id:i+1,question:"Nội dung câu hỏi minh họa "+(i+1)+" (không phải câu hỏi thi chính thức).",answer:2,options:[{n:1,text:"Phương án minh họa A"},{n:2,text:"Phương án minh họa B"},{n:3,text:"Phương án minh họa C"},{n:4,text:"Phương án minh họa D"}]}));
function questionsFor(r){
 return Array.from({length:30},(_,i)=>({position:i+1,question_id:i+1,selected:r.critical_correct?i<r.score?2:i===28?null:1:i===0?1:i<=r.score?2:i===29?null:1,correct:2,options:4,critical:i===0}));
}
const histories=new Map();
for(const r of Object.values(details).flat()){if(!histories.has(r.student_id))histories.set(r.student_id,[]);histories.get(r.student_id).push(r);}
for(const group of histories.values())group.sort((a,b)=>b.opens_at.localeCompare(a.opens_at));
const people=[...histories.values()].map(group=>{const r=group[0];return {student_id:r.student_id,student_name:r.student_name,student_code:r.student_code,course:r.course,license:r.license,...summarizeStudentRounds(group),last_submitted_at:group.filter(x=>x.submitted_at).map(x=>x.submitted_at).sort().at(-1)||null};}).sort((a,b)=>a.student_code.localeCompare(b.student_code));
async function demoStats(action,data){
 const offset=Number(data.offset)||0;
 if(action==="list"){const q=examNormalize(data.search),list=people.filter(r=>(!q||examNormalize(r.student_name+" "+r.student_code).includes(q))&&(!data.course||r.course===data.course)&&(!data.license||r.license===data.license)&&(!data.attendance||(data.attendance==="absent"?r.absent>0:r.absent===0)));return {total:list.length,rows:list.slice(offset,offset+20),courses:[...new Set(people.map(r=>r.course))].sort()};}
 if(action==="history"){const summary=people.find(r=>r.student_id===data.student_id),list=(histories.get(data.student_id)||[]).filter(r=>!data.status||r.status===data.status);if(!summary)throw Error("Học viên chưa có lịch sử.");return {summary,total:list.length,rows:list.slice(offset,offset+20)};}
 throw Error("Thao tác minh họa không hợp lệ.");
}
export function mountCourseExamDemo(role){
 const call=async(action,{id}={})=>{
   if(action==="admin_list"&&role==="admin")return {now,rounds:adminRounds,students:rows.map(r=>({id:r.student_id,name:r.student_name,code:r.student_code,course:r.course,license:r.license,eligible:true}))};
   if(action==="student_list"&&role==="student")return {now,rounds:studentRounds};
   if(action==="report"&&role==="admin")return {title:adminRounds.find(r=>r.id===id)?.title,rows:details[id]||[]};
   if(action==="start"&&role==="student"){const r=studentRounds.find(r=>r.id===id&&r.submitted_at);if(r){const qs=questionsFor(r);return {...r,question_ids:qs.map(q=>q.question_id),answers:Object.fromEntries(qs.filter(q=>q.selected!==null).map(q=>[q.question_id,q.selected])),now,elapsed:900};}}
   throw Error("Bản minh họa chỉ xem dữ liệu mẫu, không tạo hoặc gửi bài thật.");
 };
 mountCourseExam({role,call,demo:true,studentStats:role==="admin"?demoStats:null,getQuestionBank:async()=>bank,printRecord:role==="admin"?async(roundId,studentId)=>{const r=details[roundId]?.find(r=>r.student_id===studentId&&r.submitted_at);if(!r)throw Error("Chưa nộp bài.");return {...r,round_id:roundId,student_id:studentId,questions:questionsFor(r)};}:null});
}

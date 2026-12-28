// Read-only internal readiness checklist; never certifies legal eligibility.
import {examDay,examDateLabel,examInstant} from "./exam-operations-data.js";
import {summarizeStudentExam} from "./student-exam-profile.js";
import {attendanceSummary} from "./attendance-utils.js";
import {parseScheduleFromNotes} from "./schedule-data.js";
import {EXAMS} from "./exam-config.js";

export const normalizeReadiness=value=>String(value??"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d");
export function readinessLicense(value){
  const n=normalizeReadiness(value).replace(/[^a-z0-9]+/g," ").trim();
  if(/(?:^| )a1(?: |$)/.test(n))return "A1";
  if(/(?:^| )a(?: |$)/.test(n))return "A";
  if(/(?:^| )c1(?: |$)/.test(n))return "C1";
  if(/(?:^| )b(?: |$)/.test(n))return "B";
  return "";
}
const stage=(key,label,state,detail,action="profile")=>({key,label,state,detail,action});
const knownState=(key,label,value,done,missing,action="profile")=>{
  const raw=String(value??"").trim(),v=normalizeReadiness(raw);
  return stage(key,label,done.includes(v)?"done":missing.includes(v)?"missing":"unknown",raw||"Chưa có dữ liệu",action);
};
const number=value=>typeof value==="number"||typeof value==="string"&&value.trim()!==""?Number(value):NaN;
const formatMoney=n=>new Intl.NumberFormat("vi-VN").format(n)+" ₫";
const resultPassed=v=>["da dau","da nhan bang lai","da dat"].includes(normalizeReadiness(v));
const historyFor=(records,type)=>records.filter(r=>r.exam_type===type&&Number(r.attempt_no)>0).sort((a,b)=>Number(a.attempt_no)-Number(b.attempt_no)||String(a.starts_at??"").localeCompare(String(b.starts_at??"")));
function theoryStage(student,progress,ready,license){
  if(!ready)return stage("theory","Thi thử lý thuyết","unknown","Chưa tải được dữ liệu thi thử","theory");
  if(!progress)return stage("theory","Thi thử lý thuyết","unknown","Chưa tìm thấy dữ liệu tiến độ","theory");
  if(!license)return stage("theory","Thi thử lý thuyết","unknown","Chưa xác định hạng đào tạo","theory");
  const latest=progress.latest_exam;
  if(!latest){
    const count=number(progress.exam_count);
    return stage("theory","Thi thử lý thuyết",count===0?"missing":"unknown",count===0?"Chưa có bài thi thử":"Chưa có kết quả lần thi gần nhất","theory");
  }
  if(readinessLicense(latest.license_class)!==license)return stage("theory","Thi thử lý thuyết","unknown","Lần thi gần nhất khác hạng đào tạo. Cần thi đúng hạng hoặc đối chiếu lịch sử.","theory");
  const expected=EXAMS[license],score=number(latest.score),total=number(latest.total);
  if(total!==expected.count||!Number.isInteger(score)||score<0||score>total||typeof latest.passed!=="boolean")return stage("theory","Thi thử lý thuyết","unknown","Kết quả gần nhất chưa đủ dữ liệu hoặc khác cấu trúc đề đang dùng.","theory");
  const pass=latest.passed===true&&latest.critical_correct===true&&score>=expected.pass;
  if(latest.passed===true&&!pass&&latest.critical_correct!==false)return stage("theory","Thi thử lý thuyết","unknown","Kết quả đạt chưa khớp cấu trúc hoặc chưa xác minh câu điểm liệt.","theory");
  return stage("theory","Thi thử lý thuyết",pass?"done":"missing",
    (pass?"Lần gần nhất đạt: ":"Lần gần nhất chưa đạt: ")+score+"/"+total+" điểm"+(latest.critical_correct===false?" · Sai câu điểm liệt":""),"theory");
}
function examScheduleStage(student,rows,ready,now){
  const latest=historyFor(rows,"exam").at(-1);
  if(!ready)return {day:"",label:"Chưa đồng bộ lịch",criterion:stage("schedule","Lịch sát hạch","unknown","Chưa tải được lịch thi","schedule"),completed:false};
  if(!latest){
    if(resultPassed(student.exam_status))return {completed:true};
    const legacy=parseScheduleFromNotes(student.notes||"")||{},value=legacy.dates?.exam,day=examDay(value);
    return {day,label:day?examDateLabel(value):"Chưa có lịch",completed:false,criterion:stage("schedule","Lịch sát hạch",day?"unknown":"missing",day?"Có lịch cũ, cần đối chiếu với lịch thi hiện tại.":"Chưa ghi nhận lịch sát hạch","schedule")};
  }
  const day=examDay(latest.starts_at),label=day?examDateLabel(latest.starts_at):"Chưa rõ ngày";
  const summary=summarizeStudentExam(student,"exam",rows,now);
  if(latest.result_unverified||summary.tone==="warning"&&summary.review){
    return {day,label,completed:false,criterion:stage("schedule","Lịch sát hạch","unknown",summary.review||"Lần thi chưa được xác minh","schedule")};
  }
  if(latest.result==="passed"&&resultPassed(student.exam_status))return {completed:true};
  if(latest.result!=="scheduled"){
    return {day:"",label:"Chưa có lịch mới",completed:false,criterion:stage("schedule","Lịch sát hạch","missing","Lần thi gần nhất đã kết thúc; chưa có lịch sát hạch mới","schedule")};
  }
  const millis=examInstant(latest.starts_at);
  const location=String(latest.location??"").trim();
  if(!Number.isFinite(millis)||!location)return {day,label,completed:false,criterion:stage("schedule","Lịch sát hạch","unknown","Lịch thi chưa rõ giờ hoặc địa điểm","schedule")};
  if(millis<=+now)return {day,label,completed:false,criterion:stage("schedule","Lịch sát hạch","missing","Đã đến giờ thi; cần xác nhận kết quả","schedule")};
  return {day,label,completed:false,criterion:stage("schedule","Lịch sát hạch","done",label+" · "+location,"schedule")};
}
function graduationStage(student,records,ready,now){
  const raw=knownState("graduation","Thi tốt nghiệp",student.graduation_status,["da hoan thanh","da dau","da dat"],["chua hoan thanh","thi rot","vang thi","da huy"],"profile");
  if(!ready)return stage("graduation","Thi tốt nghiệp","unknown","Chưa tải được lịch sử tốt nghiệp","profile");
  const last=historyFor(records,"graduation").at(-1);
  if(!last)return raw.state==="done"?stage("graduation","Thi tốt nghiệp","unknown","Hồ sơ ghi đã hoàn thành; chưa có lịch sử để đối chiếu","profile"):raw;
  const summary=summarizeStudentExam(student,"graduation",records,now);
  if(last.result_unverified||summary.review)return stage("graduation","Thi tốt nghiệp","unknown",summary.review||"Kết quả chưa xác minh","profile");
  return stage("graduation","Thi tốt nghiệp",last.result==="passed"&&raw.state==="done"?"done":last.result==="passed"?"unknown":"missing",summary.label,"profile");
}
export function buildExamReadiness({students=[],theoryProgress=[],attendanceRecords=[],examRecords=[],theoryReady=false,attendanceReady=false,examReady=false,now=new Date()}={}){
  const theory=new Map(theoryProgress.map(p=>[String(p.student_id),p]));
  const exams=new Map(),attendance=new Map();
  for(const r of examRecords){const k=String(r.student_id),list=exams.get(k)||[];list.push(r);exams.set(k,list)}
  for(const r of attendanceRecords){const k=String(r.student_id),list=attendance.get(k)||[];list.push(r);attendance.set(k,list)}
  const rows=[];let completed=0;
  for(const s of students){
    if(!s?.id||s.deleted_at!=null)continue;
    const id=String(s.id),license=readinessLicense(s.license_class),records=exams.get(id)||[];
    const schedule=examScheduleStage(s,records,examReady,now);
    if(schedule.completed){completed++;continue}
    const profile=knownState("profile","Hồ sơ",s.profile_status,["da nop ho so"],["thieu ho so"]);
    const tuition=number(s.tuition_total),paid=number(s.paid);
    const finance=(!Number.isFinite(tuition)||tuition<=0||!Number.isFinite(paid)||paid<0)?
      stage("finance","Học phí","unknown","Chưa có đủ số liệu học phí","finance"):
      stage("finance","Học phí",paid>=tuition?"done":"missing",paid>=tuition?"Đã thu đủ theo hồ sơ":"Còn "+formatMoney(tuition-paid),"finance");
    const criteria=[profile,finance,theoryStage(s,theory.get(id),theoryReady,license)];
    if(license==="B"||license==="C1"){
      criteria.push(knownState("online","Lý thuyết Online",s.online_status,["da hoan thanh"],["chua hoan thanh","dang hoc"]),
        knownState("cabin","Cabin",s.cabin_status,["da hoan thanh"],["chua hoan thanh","dang hoc"]),
        knownState("dat","DAT",s.dat_status,["da hoan thanh"],["chua thuc hien","dang thuc hien","chua hoan thanh"]),
        graduationStage(s,records,examReady,now));
    }else if(!license){criteria.push(stage("license","Hạng bằng","unknown","Hạng đào tạo chưa được xác định"))}
    criteria.push(schedule.criterion);
    const done=criteria.filter(c=>c.state==="done").length,missing=criteria.filter(c=>c.state==="missing").length,unknown=criteria.length-done-missing;
    const summary=attendanceReady?attendanceSummary(attendance.get(id)||[]):null;
    rows.push({id,name:s.name||"Chưa có tên",code:s.student_code||"",course:s.course||"",license:s.license_class||"",day:schedule.day||"",dateLabel:schedule.label,
      criteria,done,missing,unknown,status:missing?"missing":unknown?"unknown":"ready",attendance:summary});
  }
  rows.sort((a,b)=>(a.day||"9999").localeCompare(b.day||"9999")||a.name.localeCompare(b.name,"vi"));
  return {rows,completed};
}
export function readinessCounts(rows){
  return {all:rows.length,ready:rows.filter(r=>r.status==="ready").length,missing:rows.filter(r=>r.status==="missing").length,unknown:rows.filter(r=>r.status==="unknown").length};
}
export function filterReadiness(rows,{license="",course="",date="",query="",status="all",timeline="all"}={}){
  const q=normalizeReadiness(query),today=examDay(new Date()),end=examDay(new Date(Date.now()+7*86400000));
  return rows.filter(r=>(!license||r.license===license)&&(!course||r.course===course)&&(!date||r.day===date)&&
    (timeline==="all"||timeline==="unscheduled"&&!r.day||timeline==="soon"&&r.day>=today&&r.day<=end)&&
    (status==="all"||r.status===status)&&(!q||normalizeReadiness([r.name,r.code,r.course,r.license].join(" ")).includes(q)));
}

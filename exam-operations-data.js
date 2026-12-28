// Read-only classification and payload construction. The database rechecks every write.
import {isMotorcycleLicense} from "./schedule-data.js";
import {summarizeStudentExam} from "./student-exam-profile.js";
export const EXAM_TYPES={graduation:"Thi tốt nghiệp",exam:"Thi sát hạch"};
export const OUTCOMES={passed:"Đậu",failed:"Rớt",absent:"Vắng thi"};
export const PARTS={theory:"Lý thuyết",simulation:"Mô phỏng",yard:"Sa hình",road:"Đường trường"};
export const WORK_GROUPS=[
  {key:"overdue",label:"Quá ngày thi, chưa nhập kết quả",tone:"red"},
  {key:"retry",label:"Rớt / vắng thi, chưa có lịch thi lại",tone:"orange"},
  {key:"upcoming",label:"Hôm nay đến 3 ngày tới",tone:"blue"},
  {key:"license",label:"Đã đậu, chưa xác nhận nhận bằng",tone:"green"},
  {key:"review",label:"Hồ sơ cần đối chiếu",tone:"orange"}
];
const normalize=v=>String(v??"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d");
const DATE_TIME=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/;
const ZONE=/(?:Z|[+-]\d{2}:\d{2})$/;
const dateFormatter=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"});
const dateTimeFormatter=new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
export function examInstant(value){
  const s=String(value??"");
  if(!DATE_TIME.test(s))return NaN;
  return Date.parse(ZONE.test(s)?s:s+"+07:00");
}
export function examDay(value){
  const s=String(value??"");
  if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
  const time=value instanceof Date?+value:examInstant(s);
  if(!Number.isFinite(time))return "";
  const parts=Object.fromEntries(dateFormatter.formatToParts(new Date(time)).map(p=>[p.type,p.value]));
  return [parts.year,parts.month,parts.day].join("-");
}
export function examDateLabel(value){
  const time=examInstant(value);
  if(Number.isFinite(time))return dateTimeFormatter.format(time);
  const day=examDay(value);
  return day?day.split("-").reverse().join("/")+" · chưa rõ giờ":"Chưa rõ ngày";
}
function profileOutcome(student,type){
  const value=String(student?.[type==="exam"?"exam_status":"graduation_status"]??"").trim();
  if(["Đã đậu","Đã nhận bằng lái","Đã hoàn thành","Đã đạt"].includes(value))return "passed";
  if(value.startsWith("Thi rớt")||["Rớt","Không đạt"].includes(value))return "failed";
  if(value==="Vắng thi")return "absent";
  if(value==="Đã hủy")return "cancelled";
  if(value===(type==="exam"?"Chưa thi sát hạch":"Chưa hoàn thành"))return "scheduled";
  return null;
}
function indexed(students,attempts){
  const own=new Map();
  for(const r of Array.isArray(attempts)?attempts:[]){
    if(!r?.student_id||!EXAM_TYPES[r.exam_type]||!(Number(r.attempt_no)>0))continue;
    const key=String(r.student_id)+":"+r.exam_type;
    if(!own.has(key))own.set(key,[]);
    own.get(key).push(r);
  }
  const rows=[];
  for(const student of Array.isArray(students)?students:[]){
    if(!student?.id||student.deleted_at!=null)continue;
    for(const type of isMotorcycleLicense(student.license_class)?["exam"]:["graduation","exam"]){
      const history=(own.get(String(student.id)+":"+type)||[]).slice().sort((a,b)=>Number(a.attempt_no)-Number(b.attempt_no));
      rows.push({student,type,history,record:history.at(-1),profile:profileOutcome(student,type)});
    }
  }
  return rows;
}
export function allowedFailedParts(student,type){
  return type!=="exam"?[]:isMotorcycleLicense(student?.license_class)?["theory","yard"]:Object.keys(PARTS);
}
function eligibility(row,now){
  const {record:r,history,profile}=row;
  if(!r||r.result!=="scheduled"||r.result_unverified||profile!=="scheduled"||history.some(x=>x.result==="passed"&&!x.result_unverified))return false;
  if(!Number.isFinite(examInstant(r.starts_at))||examInstant(r.starts_at)>+now||!String(r.location||"").trim())return false;
  if(r.source==="saved")return Boolean(r.updated_at&&r.id);
  return r.source==="legacy"&&history.length===1&&Number(r.attempt_no)===1;
}
export function batchCandidates(students,attempts,now=new Date()){
  return indexed(students,attempts).filter(row=>eligibility(row,now)).map(row=>({
    ...row,key:String(row.record.id),day:examDay(row.record.starts_at),
    course:String(row.student.course??""),label:examDateLabel(row.record.starts_at)
  })).sort((a,b)=>b.day.localeCompare(a.day)||String(a.student.name).localeCompare(String(b.student.name),"vi"));
}
export function filterCandidates(rows,{course="",date="",type="",query=""}={}){
  const q=normalize(query);
  return rows.filter(row=>(!course||course==="course:"+row.course)&&(!date||row.day===date)&&(!type||row.type===type)&&(!q||normalize([row.student.name,row.student.student_code,row.course,row.student.license_class].join(" ")).includes(q)));
}
export function buildBatchPayload(rows,drafts){
  const items=[];
  for(const row of rows){
    const draft=drafts.get(row.key);
    if(!draft||!OUTCOMES[draft.result])continue;
    const r=row.record;
    if(!row.student?.id||!r?.id)throw Error("Lần thi không hợp lệ.");
    const parts=[...new Set(draft.parts||[])];
    if(parts.some(p=>!allowedFailedParts(row.student,row.type).includes(p)))throw Error("Phần thi chưa đạt không hợp lệ.");
    items.push({student_id:String(row.student.id),exam_type:row.type,source:r.source,attempt_id:String(r.id),attempt_no:Number(r.attempt_no),
      expected_course:String(row.student.course??""),result:draft.result,failed_parts:draft.result==="failed"&&row.type==="exam"?parts:[],
      ...(r.source==="saved"?{expected_updated_at:r.updated_at}:{expected_legacy_date:r.starts_at,expected_legacy_location:String(r.location??"")})});
  }
  if(items.length>50)throw Error("Mỗi lần lưu tối đa 50 kết quả. Vui lòng lọc theo khóa hoặc ngày thi.");
  return items;
}
export function buildExamWorkItems(students,attempts,now=new Date()){
  const today=examDay(now),limit=new Date(today+"T00:00:00+07:00");limit.setTime(+limit+3*86400000);
  const end=examDay(limit);
  const groups=Object.fromEntries(WORK_GROUPS.map(g=>[g.key,[]]));
  for(const row of indexed(students,attempts)){
    const {student,type,record:r,profile,history}=row,day=examDay(r?.starts_at),instant=examInstant(r?.starts_at);
    const item=(key,detail)=>({key:key+":"+student.id+":"+type,group:key,student,type,record:r,day,detail});
    const hasPass=history.some(x=>x.result==="passed"&&!x.result_unverified);
    const latestPass=r?.result==="passed"&&!r?.result_unverified;
    const summary=summarizeStudentExam(student,type,history,now);
    let review=summary.review;
    if(r&&r.result==="scheduled"&&(!Number.isFinite(instant)||!String(r.location||"").trim()))review=review||"Lịch chưa có ngày giờ hoặc địa điểm đầy đủ.";
    if(r?.result==="scheduled"&&profile!=="scheduled")review=review||"Trạng thái hồ sơ chưa khớp với lịch đang chờ thi.";
    if(hasPass&&!latestPass)review=review||"Có lần thi đậu trước đó nhưng lịch gần nhất chưa khớp.";
    if(review)groups.review.push(item("review",review));
    if(r?.result==="scheduled"&&!r.result_unverified&&!hasPass&&profile!=="passed"&&day){
      if(day<today)groups.overdue.push(item("overdue","Lần "+r.attempt_no+" · "+examDateLabel(r.starts_at)));
      else if(day<=end&&(!Number.isFinite(instant)||instant>=+now||day===today))groups.upcoming.push(item("upcoming","Lần "+r.attempt_no+" · "+examDateLabel(r.starts_at)));
    }
    const retryResult=r&&!r.result_unverified?r.result:(!r?profile:null);
    if(!hasPass&&profile!=="passed"&&["failed","absent","cancelled"].includes(retryResult)){
      groups.retry.push(item("retry",r?"Lần "+r.attempt_no+" · "+({failed:"Rớt",absent:"Vắng thi",cancelled:"Đã hủy"}[retryResult]):"Hồ sơ đã ghi nhận "+({failed:"rớt",absent:"vắng thi",cancelled:"hủy thi"}[retryResult])));
    }
    // A received license is not a task. A profile-only pass is visible, but its date is not inferred.
    if(type==="exam"&&profile==="passed"&&String(student.exam_status??"").trim()!=="Đã nhận bằng lái"&&(!r||latestPass)){
      groups.license.push(item("license",summary.passDate?"Ngày đậu "+summary.passDate:"Hồ sơ ghi nhận đã đạt; đối chiếu ngày thi/bằng lái"));
    }
  }
  for(const values of Object.values(groups))values.sort((a,b)=>(a.day||"9999").localeCompare(b.day||"9999")||String(a.student.name).localeCompare(String(b.student.name),"vi"));
  return groups;
}

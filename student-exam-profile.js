// Exam summaries are derived from the recorded attempt, never the edit timestamp.
const PARTS={theory:"Lý thuyết",simulation:"Mô phỏng",yard:"Sa hình",road:"Đường trường"};
const LABELS={passed:"Đã đậu",failed:"Thi rớt",absent:"Vắng thi",cancelled:"Đã hủy",scheduled:"Chưa thi"};
const DATE_FORMAT=new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric"});
const DATE_KEY=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric"});
const safe=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const examProfileIsMotorcycle=license=>["A1","A"].includes(String(license||"").trim().toUpperCase());

function dateKey(value){
  if(!value)return "";
  if(/^\d{4}-\d{2}-\d{2}$/.test(String(value)))return String(value);
  const date=new Date(value);if(!Number.isFinite(+date))return "";
  const parts=Object.fromEntries(DATE_KEY.formatToParts(date).map(p=>[p.type,p.value]));
  return [parts.year,parts.month,parts.day].join("-");
}
export function examProfileDate(value){
  if(!value)return "";
  if(/^\d{4}-\d{2}-\d{2}$/.test(String(value)))return String(value).split("-").reverse().join("/");
  const date=new Date(value);return Number.isFinite(+date)?DATE_FORMAT.format(date):"";
}
function profileResult(value){
  const v=String(value||"").trim();
  if(["Đã đậu","Đã nhận bằng lái","Đã hoàn thành","Đã đạt"].includes(v))return "passed";
  if(v.startsWith("Thi rớt")||["Rớt","Không đạt"].includes(v))return "failed";
  if(v==="Vắng thi")return "absent";if(v==="Đã hủy")return "cancelled";
  if(["Chưa thi sát hạch","Chưa hoàn thành"].includes(v))return "scheduled";
  return null;
}
const tone=result=>result==="passed"?"done":result==="failed"?"fail":result==="absent"||result==="cancelled"?"warning":"pending";
function failedLabel(record,profile=""){
  const names=(Array.isArray(record?.failed_parts)?record.failed_parts:[]).map(p=>PARTS[p]).filter(Boolean);
  if(names.length)return "Thi rớt: "+[...new Set(names)].join(", ");
  return profile.startsWith("Thi rớt")?profile:"Thi rớt";
}
function attemptLabel(record,type){
  if(record.result_unverified)return "Chưa xác minh";
  if(record.result==="failed")return failedLabel(record);
  if(record.result==="passed")return type==="graduation"?"Đã hoàn thành":"Đã đậu";
  return LABELS[record.result]||"Chưa xác minh";
}
export function summarizeStudentExam(student,type,records=[],now=new Date()){
  const fallback=type==="graduation"?"Chưa hoàn thành":"Chưa thi sát hạch";
  const rows=(Array.isArray(records)?records:[]).filter(r=>String(r.student_id)===String(student?.id)&&r.exam_type===type&&Number(r.attempt_no)>0)
    .sort((a,b)=>Number(a.attempt_no)-Number(b.attempt_no)||String(a.starts_at||"").localeCompare(String(b.starts_at||"")));
  const last=rows.at(-1),number=last?Number(last.attempt_no):0;
  const profile=String(student?.[type==="graduation"?"graduation_status":"exam_status"]||last?.profile_result||fallback);
  const expected=profileResult(profile);
  const no=number? " — Lần "+number:"";
  const today=dateKey(now),day=last?dateKey(last.starts_at):"";
  const history=rows.map(r=>({id:String(r.id||""),number:Number(r.attempt_no),date:examProfileDate(r.starts_at),result:r.result_unverified?"unknown":r.result,
    label:attemptLabel(r,type)+(r.source==="legacy"&&!r.result_unverified?" (lịch cũ)":""),tone:r.result_unverified?"warning":tone(r.result),legacy:r.source==="legacy"}));
  const basic={type,number,count:rows.length,history,profile,label:profile,tone:tone(expected),passDate:"",nextDate:"",review:"",referenceDate:""};
  if(!last){
    if(expected==="passed")basic.review="Hồ sơ đã đạt nhưng chưa có ngày thi đậu được xác minh.";
    return basic;
  }
  // A pending retry may still coexist with a prior failure in older profiles.
  const pendingRetry=last.result==="scheduled"&&number>1&&["failed","absent","cancelled"].includes(expected)
    &&rows.slice(0,-1).some(r=>r.result===expected&&!r.result_unverified);
  const mismatch=Boolean(expected&&expected!==last.result&&!last.result_unverified&&!pendingRetry);
  if(mismatch){
    basic.review="Trạng thái hồ sơ khác kết quả lần thi gần nhất. Cần đối chiếu lịch thi.";
    basic.tone="warning";
    // Do not report an unconfirmed pass date or overwrite the profile.
    return basic;
  }
  if(last.result_unverified){
    basic.review="Lần thi gần nhất chưa được xác minh. Vui lòng kiểm tra lịch thi.";
    return {...basic,tone:"warning"};
  }
  if(last.result==="passed"){
    basic.label=(type==="graduation"?"Đã hoàn thành":profile==="Đã nhận bằng lái"?"Đã nhận bằng lái":"Đã đậu")+no;
    basic.tone="done";
    if(last.source==="saved"&&day&&today&&day<=today)basic.passDate=examProfileDate(last.starts_at);
    else if(last.source==="legacy"&&day){basic.referenceDate=examProfileDate(last.starts_at);basic.review="Ngày theo lịch cũ, chưa xác minh là ngày thi đậu.";}
    else basic.review="Chưa có ngày thi đậu hợp lệ được xác minh.";
  }else if(last.result==="scheduled"){
    basic.label=(day&&today&&day<today?"Chờ cập nhật kết quả lần ":number>1?"Chờ thi lại lần ":"Chờ thi lần ")+number;
    basic.tone=number>1||day<today?"warning":"pending";
    basic.nextDate=examProfileDate(last.starts_at);
  }else{
    basic.label=(last.result==="failed"?failedLabel(last,profile):attemptLabel(last,type))+no;
    basic.tone=tone(last.result);
  }
  return basic;
}

export function renderStudentExamProfile(student,records,options={}){
  const types=examProfileIsMotorcycle(options.license||student?.license_class)?["exam"]:["graduation","exam"];
  return `<div class="student-exam-profile-head"><strong>Lịch thi và kết quả</strong><span>Đồng bộ từ lịch thi</span></div>
  <div class="student-exam-profile-grid">${types.map(type=>{
    const x=summarizeStudentExam(student,type,records,options.now);
    const title=type==="graduation"?"Thi tốt nghiệp":"Thi sát hạch / bằng lái";
    const timing=x.passDate?`<div><span>Ngày thi đậu</span><b>${safe(x.passDate)}</b></div>`:x.nextDate?`<div><span>Ngày thi</span><b>${safe(x.nextDate)}</b></div>`:x.referenceDate?`<div><span>Ngày lịch cũ</span><b>${safe(x.referenceDate)}</b></div>`:"";
    const history=x.history.length?`<details class="student-exam-history" ${type==="exam"?"open":""}><summary>Lịch sử thi (${x.count})</summary><ul>${x.history.map(row=>`<li><div><b>Lần ${row.number}</b><small>${safe(row.date||"Chưa rõ ngày")}</small></div><span class="student-exam-result" data-tone="${row.tone}">${safe(row.label)}</span></li>`).join("")}</ul></details>`:`<p class="student-exam-empty">Chưa có lịch sử thi được ghi nhận.</p>`;
    return `<article class="student-exam-card" data-exam-type="${type}"><h3>${title}</h3><div class="student-exam-status" data-tone="${x.tone}"><span class="student-exam-dot" aria-hidden="true"></span>${safe(x.label)}</div>
       <div class="student-exam-meta"><div><span>Số lần ghi nhận</span><b>${x.count?x.count+" lần":"Chưa có"}</b></div>${timing}</div>
       ${x.review?`<p class="student-exam-review" role="status">${safe(x.review)}</p>`:""}${history}</article>`;
  }).join("")}</div>`;
}

function norm(value){return String(value??"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d")}

function bike(value){const n=norm(value).toUpperCase().replace(/[^A-Z0-9]+/g," ").trim();return /(?:^| )(?:A1|A)(?: |$)/.test(n)&&!/(?:^| )(?:B|C1)(?: |$)/.test(n)}

function passed(value){return /^(?:da dau|da nhan bang|da dat|dat|da hoan thanh)(?:$|[ :])/.test(norm(value))}

function failed(value){return /rot|khong dat|vang thi|da huy/.test(norm(value))}

function day(value){if(!value)return "";if(/^\d{4}-\d{2}-\d{2}$/.test(String(value)))return String(value);const d=new Date(value);if(!Number.isFinite(+d))return "";const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}-${parts.day}`}

function classify(student,type,records,legacyDate,today){
 if(!student.id||student.deleted_at!=null||(type==="graduation"&&bike(student.license_class)))return {state:"na",label:"Không áp dụng"};
 const own=records.filter(r=>String(r.student_id)===String(student.id));
 const attempts=own.filter(r=>r.exam_type===type).sort((a,b)=>(Number(b.attempt_no)||0)-(Number(a.attempt_no)||0)||String(b.starts_at||"").localeCompare(String(a.starts_at||"")));
 const status=type==="graduation"?student.graduation_status:student.exam_status;
 if(passed(student.exam_status)||own.some(r=>r.exam_type==="exam"&&r.result==="passed")||passed(status)||attempts.some(r=>r.result==="passed"))return {state:"passed",label:"Đã đạt"};
 const latest=attempts[0];
 if(latest&&["failed","absent","cancelled"].includes(latest.result))return {state:"missing",label:({failed:"Rớt · chưa có lịch thi lại",absent:"Vắng thi · cần xếp lại",cancelled:"Đã hủy · cần xếp lại"})[latest.result]};
 if(!latest&&failed(status)&&day(legacyDate)<today)return {state:"missing",label:"Chưa có lịch thi lại"};
 const date=latest?latest.starts_at:legacyDate, key=day(date);
 if(key&&key>=today)return {state:"scheduled",label:"Có lịch",date};
 if(key)return {state:"review",label:"Quá ngày · chưa cập nhật kết quả",date};
 return {state:"missing",label:failed(status)?"Chưa có lịch thi lại":"Chưa có lịch thi"};
}
export {classify,day};

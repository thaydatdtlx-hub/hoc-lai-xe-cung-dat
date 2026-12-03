import "./admin-assistant.css";
import "./admin-floating-compact.css";
import "./admin-floating-menu.js";

const HISTORY_KEY="thay_dat_admin_assistant_v1";
const MAX_HISTORY=12;
const SUGGESTIONS=["Ai sắp thi sát hạch?","Ai đã thi rớt?","Công việc hôm nay","Lịch đào tạo 7 ngày tới","Kiểm tra trùng lịch","Doanh thu tháng này","Ai còn nợ học phí?","Soạn nhắc học phí","Cảnh báo tiến độ"];
const STOP_WORDS=new Set(["tim","kiem","tra","cuu","hoc","vien","thong","tin","cua","cho","toi","xem","ho","so","hoc","phi","ly","thuyet","diem","danh","so","dien","thoai","ma"]);

const normalize=value=>String(value??"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").replace(/[^a-z0-9\s]/g," ").replace(/\s+/g," ").trim();
const money=value=>new Intl.NumberFormat("vi-VN").format(Number(value)||0)+" ₫";
const duration=minutes=>{const value=Math.max(0,Number(minutes)||0),hours=Math.floor(value/60),rest=value%60;return hours?`${hours} giờ${rest?` ${rest} phút`:""}`:`${rest} phút`};
const dateTime=value=>{const parsed=new Date(value);return Number.isNaN(parsed.valueOf())?"Chưa cập nhật":new Intl.DateTimeFormat("vi-VN",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Ho_Chi_Minh"}).format(parsed)};
const context=(metadataOnly=false)=>typeof window.__THAY_DAT_ADMIN_ASSISTANT_CONTEXT__==="function"?window.__THAY_DAT_ADMIN_ASSISTANT_CONTEXT__(metadataOnly):null;

function studentScore(student,query){
  const q=normalize(query),fields=[student.studentCode,student.phone,student.cccd].map(normalize).filter(Boolean),name=normalize(student.name);
  if(fields.some(value=>q.includes(value)))return 120;
  if(name.length>=4&&q.includes(name))return 110;
  const tokens=q.split(" ").filter(token=>token.length>=2&&!STOP_WORDS.has(token));
  if(!tokens.length)return 0;
  const haystack=normalize(`${student.name} ${student.studentCode} ${student.phone} ${student.cccd}`),matched=tokens.filter(token=>haystack.includes(token)).length;
  return matched===tokens.length?60+matched:matched>=2?30+matched:0;
}
function matchedStudents(data,query){return data.students.map(student=>({student,score:studentScore(student,query)})).filter(item=>item.score>0).sort((a,b)=>b.score-a.score||a.student.name.localeCompare(b.student.name,"vi")).map(item=>item.student)}
function card(student,note=""){
  return{student,note:note||`${student.phone||"Chưa có SĐT"} · ${student.course||"Chưa có khóa"} · Hạng ${student.licenseClass||"—"}`};
}
function studentDetail(student){
  const warnings=student.warnings.length?`${student.warnings.length} cảnh báo (${student.warnings.map(item=>item.title).slice(0,2).join("; ")})`:"Không có cảnh báo";
  const best=student.theory.bestTotal?`${student.theory.bestScore}/${student.theory.bestTotal}`:"Chưa thi";
  const next=student.upcoming[0]?`${dateTime(student.upcoming[0].date)}${student.upcoming[0].location?` · ${student.upcoming[0].location}`:""}`:"Chưa có lịch sắp tới";
  return{
    text:[
      `${student.name} · ${student.studentCode||"Chưa có mã"}`,
      `Điện thoại: ${student.phone||"Chưa cập nhật"} · CCCD: ${student.cccd||"Chưa cập nhật"}`,
      `Khóa: ${student.course||"Chưa cập nhật"} · Hạng ${student.licenseClass||"—"}`,
      `Học phí: ${money(student.tuitionTotal)} · Đã đóng ${money(student.paid)} · Còn ${money(student.debt)}`,
      `Lý thuyết: ${student.theory.answered}/600 câu · ${student.theory.exams} bài thi · Tốt nhất ${best}`,
      `Chuyên cần: ${student.attendance.present}/${student.attendance.sessions} buổi · ${duration(student.attendance.actualMinutes)} · ${student.attendance.rate}%`,
      `Tiến độ: Online ${student.onlineStatus||"—"} · Cabin ${student.cabinStatus||"—"} · DAT ${student.datStatus||"—"}`,
      `Cảnh báo: ${warnings}`,
      `Lịch gần nhất: ${next}`
    ].join("\n"),cards:[card(student)]
  };
}
function overview(data){
  const total=data.students.length,learning=data.students.filter(item=>!/da dau|da nhan bang/.test(normalize(item.examStatus))).length,debtStudents=data.students.filter(item=>item.debt>0),debt=debtStudents.reduce((sum,item)=>sum+item.debt,0),activeTheory=data.students.filter(item=>item.theory.answered>0||item.theory.exams>0).length,lowAttendance=data.students.filter(item=>item.attendance.sessions>=2&&item.attendance.rate<80).length;
  return{text:`Tổng quan hiện tại: ${total} học viên; ${learning} đang học; ${debtStudents.length} học viên còn nợ ${money(debt)}; ${data.warnings.length} cảnh báo; ${activeTheory} học viên đã bắt đầu 600 câu; ${lowAttendance} học viên có chuyên cần dưới 80%.`,metrics:[{label:"Học viên",value:total},{label:"Còn nợ",value:debtStudents.length},{label:"Cảnh báo",value:data.warnings.length},{label:"Đã học 600 câu",value:activeTheory}]};
}
function listResult(text,students,note){return{text,studentIds:students.map(s=>s.id),cards:students.slice(0,8).map(student=>card(student,typeof note==="function"?note(student):note)),truncated:students.length>8}}

const isPassed=s=>/da dau|da nhan bang/.test(normalize(s.examStatus));
const isCar=s=>/(?:^| )(?:b|c1)(?: |$)/.test(normalize(s.licenseClass));
const isDone=status=>/da hoan thanh|da dau/.test(normalize(status));
const vnDay=value=>{const str=String(value??"");if(/^\d{4}-\d{2}-\d{2}(?:$|T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$)/.test(str))return str.slice(0,10);const d=new Date(value);if(!Number.isFinite(d.valueOf()))return "";return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).format(d)};
const dateLabel=value=>{const str=String(value||"");if(/^\d{4}-\d{2}-\d{2}$/.test(str))return str.split("-").reverse().join("/");if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(str))return dateTime(str+"+07:00");return dateTime(value)};
const eventLabel=type=>({online_start:"Bắt đầu online",online_end:"Kết thúc online",familiar:"Làm quen xe",dat_practice:"Thực hành DAT",cabin:"Học cabin",practice:"Học sa hình",dat_auto_start:"Bắt đầu DAT tự động",dat_auto_end:"Kết thúc DAT tự động",dat_manual_start:"Bắt đầu DAT cơ khí",dat_manual_end:"Kết thúc DAT cơ khí",graduation:"Thi tốt nghiệp",exam:"Thi sát hạch"})[type]||"Mốc đào tạo";
const isExam=e=>["exam","graduation"].includes(e.type);
const eventsFor=(data,predicate)=>data.students.flatMap(student=>(student.scheduleEntries||student.upcoming||[]).filter(e=>predicate(e,student)).map(event=>({student,event}))).sort((a,b)=>String(a.event.date).localeCompare(String(b.event.date)));
function dailyReport(data){
  const today=vnDay(new Date()),events=eventsFor(data,e=>safeDay(e.date)===today&&activeEvent(e)),exams=events.filter(x=>isExam(x.event)),learning=events.length-exams.length,owing=data.students.filter(s=>s.debt>0),debt=owing.reduce((sum,s)=>sum+s.debt,0);
  const ids=new Set(data.students.map(s=>s.id)),receipts=data.payments?.filter(p=>vnDay(p.date)===today&&ids.has(p.studentId)),paid=receipts?.reduce((sum,p)=>sum+p.amount,0);
  const warningText=data.readiness?.attendance===false||data.readiness?.theory===false?" (dữ liệu chuyên cần/lý thuyết chưa đầy đủ)":"";
  return {text:["Báo cáo ngày "+today.split("-").reverse().join("/")+" (giờ Việt Nam).","Phạm vi: "+(data.scope||"Hồ sơ đang tải")+".","Lịch theo hồ sơ: "+learning+" mốc học, "+exams.length+" lượt thi. Số lượt tính theo từng học viên, không phải số ca riêng.","Thu học phí hôm nay (phiếu chưa hủy): "+(paid==null?"Chưa tải được lịch sử thu":money(paid))+".","Công nợ hiện tại: "+owing.length+" học viên, "+money(debt)+".","Cảnh báo hiện có: "+data.warnings.length+warningText+".",scheduleSource(data)].join("\n"),metrics:[{label:"Mốc học",value:learning},{label:"Lượt thi",value:exams.length},{label:"Còn nợ",value:owing.length},{label:"Cảnh báo",value:data.warnings.length}],cards:events.slice(0,8).map(x=>card(x.student,eventLabel(x.event.type)+" · "+dateLabel(x.event.date)+(x.event.location?" · "+x.event.location:""))),truncated:events.length>8,globalAction:"schedule"};
}
function progressAlerts(data,q){
  const targeted=/\b(dat|cabin|online)\b/.test(q),field=/\bdat\b/.test(q)?"datStatus":/\bcabin\b/.test(q)?"cabinStatus":"onlineStatus";
  const checks=[["onlineStatus","Online"],["cabinStatus","Cabin"],["datStatus","DAT"]];
  const items=data.students.filter(s=>isCar(s)&&!isPassed(s)).map(s=>({s,missing:checks.filter(([key])=>(!targeted||key===field)&&!isDone(s[key])).map(([key,label])=>label+": "+(s[key]||"Chưa cập nhật"))})).filter(x=>x.missing.length).sort((a,b)=>b.missing.length-a.missing.length);
  return {text:items.length+" học viên ô tô B/C1 chưa hoàn thành hoặc chưa cập nhật "+(targeted?checks.find(([k])=>k===field)[1]:"Online, Cabin hoặc DAT")+". Đây là danh sách cần kiểm tra, không khẳng định học viên đã quá hạn.",cards:items.slice(0,8).map(x=>card(x.s,x.missing.join(" · "))),truncated:items.length>8};
}
function examWeek(data){
  const today=vnDay(new Date()),end=vnDay(new Date(Date.now()+6*86400000)),events=eventsFor(data,e=>isExam(e)&&vnDay(e.date)>=today&&vnDay(e.date)<=end);
  return {text:"Trong 7 ngày (gồm hôm nay), có "+events.length+" lượt thi lưu trong hồ sơ. Đối chiếu lịch đào tạo để xem ca thi lại hoặc thay đổi mới nhất.",cards:events.slice(0,8).map(x=>card(x.student,eventLabel(x.event.type)+(x.event.attemptNo?" · Lần "+x.event.attemptNo:"")+" · "+dateLabel(x.event.date)+" · "+(x.event.location||"Chưa cập nhật địa điểm"))),truncated:events.length>8,globalAction:"schedule"};
}
function retake(data){const items=data.students.filter(s=>/thi rot/.test(normalize(s.examStatus)));return {...listResult(items.length+" học viên có kết quả sát hạch chưa đạt trong hồ sơ. Kiểm tra lịch thi lại trước khi thông báo.",items,s=>s.examStatus),globalAction:"schedule"}}
function noticeDraft(data,q,matches){
  const person=matches.length===1&&studentScore(matches[0],q)>=100?matches[0]:null;
  const greet=person?"Chào bạn "+person.name+",":"Chào bạn,";
  let title,body;
  if(/chuc mung|thi dau|da dau/.test(q)){
    if(person&&!isPassed(person))return {text:"Hồ sơ của "+person.name+" chưa ghi nhận đậu sát hạch. Vui lòng kiểm tra kết quả trước khi soạn thông báo chúc mừng."};
    title="CHÚC MỪNG THI ĐẠT SÁT HẠCH";body=greet+"\nChúc mừng bạn đã thi đạt kỳ sát hạch lái xe! Chúc bạn luôn lái xe an toàn và tuân thủ quy định giao thông.\nHỌC LÁI XE CÙNG ĐẠT";
  }else if(/hoc phi|con no|cong no/.test(q)){
    if(person&&person.debt<=0)return {text:"Hồ sơ này không còn công nợ học phí. Không cần soạn nhắc đóng học phí."};
    title="NHẮC HỌC PHÍ";body=greet+"\nHọc phí còn lại: "+(person?money(person.debt):"[Số tiền còn lại]")+". Vui lòng kiểm tra thông tin học phí và liên hệ để thống nhất thời gian đóng.\nHỌC LÁI XE CÙNG ĐẠT";
  }else{
    const exam=/thi|sat hach|tot nghiep/.test(q);
    const events=person?eventsFor({students:[person]},e=>(exam?isExam(e):!isExam(e))&&vnDay(e.date)>=vnDay(new Date())):[];
    const e=events[0]?.event;
    title=exam?"THÔNG BÁO LỊCH THI":"THÔNG BÁO LỊCH HỌC";
    body=greet+"\nNội dung: "+(e?eventLabel(e.type):exam?"[Kỳ thi]":"[Nội dung buổi học]")+"\nThời gian: "+(e?dateLabel(e.date):"[Ngày, giờ]")+"\nĐịa điểm: "+(e?.location||"[Địa chỉ / Google Maps]")+"\nVui lòng kiểm tra lịch và chuẩn bị theo hướng dẫn.\nHỌC LÁI XE CÙNG ĐẠT";
  }
  return {text:"Bản nháp thông báo — chưa gửi. "+(person?"Đối chiếu hồ sơ "+person.name+".":"Mẫu chung, chưa chọn người nhận.")+" Kiểm tra và điền đủ thông tin trước khi gửi.",draft:title+"\n\n"+body};
}

function legacyAnswer(query,data){
  if(!data?.students)return{text:"Dữ liệu Admin đang được tải. Vui lòng chờ vài giây rồi hỏi lại."};
  const q=normalize(query),matches=matchedStudents(data,query);
  if(/soan|viet|tao thong bao|nhac hoc phi|gui thong bao/.test(q))return noticeDraft(data,q,matches);
  if(/bao cao hom nay|bao cao hang ngay|cong viec hom nay/.test(q))return dailyReport(data);
  if(/canh bao tien do|chua hoan thanh.*(?:dat|cabin|online)|chua (?:chay|hoc) (?:dat|cabin)/.test(q))return progressAlerts(data,q);
  if(/thi lai|thi rot|thi chua dat/.test(q))return retake(data);
  if(/lich thi.*(?:7 ngay|tuan)|sap thi/.test(q))return examWeek(data);
  if(matches.length===1&&studentScore(matches[0],query)>=60)return studentDetail(matches[0]);
  if(matches.length>1&&studentScore(matches[0],query)>=60)return listResult(`Tìm thấy ${matches.length} học viên phù hợp.`,matches,student=>`${student.studentCode||"Chưa có mã"} · ${student.phone||"Chưa có SĐT"}`);
  if(/tong quan|hom nay|bao cao nhanh|tinh hinh/.test(q))return overview(data);
  if(/con no|no hoc phi|hoc phi chua|chua dong|con thieu/.test(q)){
    const items=data.students.filter(item=>item.debt>0).sort((a,b)=>b.debt-a.debt),total=items.reduce((sum,item)=>sum+item.debt,0);
    return listResult(`${items.length} học viên còn nợ tổng cộng ${money(total)}.`,items,student=>`Còn ${money(student.debt)} · Đã đóng ${money(student.paid)}`);
  }
  if(/canh bao|can ho tro|khẩn|khan|uu tien/.test(q)){
    const ids=[...new Set(data.warnings.map(item=>item.studentId))],items=ids.map(id=>data.students.find(student=>student.id===id)).filter(Boolean).sort((a,b)=>b.warnings.length-a.warnings.length);
    return listResult(`${data.warnings.length} cảnh báo đang liên quan đến ${items.length} học viên.`,items,student=>student.warnings.map(item=>item.title).slice(0,2).join(" · "));
  }
  if(/chua hoc 600|chua bat dau.*600|ly thuyet.*chua|chua thi thu/.test(q)){
    const items=data.students.filter(item=>item.theory.answered===0&&item.theory.exams===0);
    return listResult(`${items.length} học viên chưa bắt đầu học hoặc thi thử 600 câu.`,items,"Chưa có dữ liệu học và thi thử");
  }
  if(/600 cau|ly thuyet|thi thu|ket qua thi/.test(q)){
    const items=data.students.filter(item=>item.theory.answered>0||item.theory.exams>0).sort((a,b)=>b.theory.answered-a.theory.answered);
    return listResult(`${items.length} học viên đã có hoạt động lý thuyết.`,items,student=>`${student.theory.answered}/600 câu · ${student.theory.exams} bài thi · ${student.theory.passedExams} bài đạt`);
  }
  if(/chuyen can thap|vang|diem danh|gio hoc|thuc hoc/.test(q)){
    const items=data.students.filter(item=>item.attendance.absent>0||item.attendance.excused>0||(item.attendance.sessions>=2&&item.attendance.rate<80)).sort((a,b)=>a.attendance.rate-b.attendance.rate);
    return listResult(`${items.length} học viên cần kiểm tra chuyên cần hoặc giờ thực học.`,items,student=>`${student.attendance.rate}% · ${student.attendance.absent} vắng · ${duration(student.attendance.actualMinutes)}`);
  }
  if(/ho so thieu|thieu ho so|ho so chua/.test(q)){
    const items=data.students.filter(item=>item.warnings.some(warning=>warning.type==="profile")||/chua|thieu/.test(normalize(item.profileStatus)));
    return listResult(`${items.length} học viên có hồ sơ cần kiểm tra.`,items,student=>student.profileStatus||"Hồ sơ chưa hoàn tất");
  }
  if(/lich|ca hoc|sap toi|30 ngay/.test(q)){
    const limit=Date.now()+30*86400000,items=data.students.map(student=>({student,event:student.upcoming.find(event=>new Date(event.date).valueOf()<=limit)})).filter(item=>item.event).sort((a,b)=>new Date(a.event.date)-new Date(b.event.date));
    return{text:`Có ${items.length} học viên có lịch trong 30 ngày tới.`,cards:items.slice(0,8).map(item=>card(item.student,`${dateTime(item.event.date)}${item.event.location?` · ${item.event.location}`:""}`)),truncated:items.length>8,globalAction:"schedule"};
  }
  if(matches.length)return listResult(`Tìm thấy ${matches.length} học viên có thông tin gần giống.`,matches,student=>`${student.studentCode||"Chưa có mã"} · ${student.phone||"Chưa có SĐT"}`);
  if(/tim|kiem|tra cuu|hoc vien|so dien thoai|ma hoc vien/.test(q))return{text:"Hãy nhập thêm họ tên, mã học viên, số điện thoại hoặc CCCD cần tìm. Ví dụ: “Tra cứu Nguyễn Văn An” hoặc “Tìm 0984…”."};
  return{unresolved:true,text:"Tôi chưa hiểu rõ yêu cầu. Bạn có thể nói thêm cần tra cứu học viên, học phí, tiến độ hay lịch thi?"};
}


function naturalText(query){
  return normalize(query).replace(/\b(?:hoc (?:fi|fhi|phii)|hpc phi)\b/g,"hoc phi").replace(/\b(?:no tien|thieu tien|chua dong du tien|chua nop du tien|chua tra het tien|chua thanh toan het|chua thanh toan du|chua dong het|chua nop het|chua dong du|chua nop du|can dong them tien|can nop them tien|chua tra du)\b/g,"con no hoc phi").replace(/\b(?:da thanh toan het|da dong du tien|da nop du tien|da dong du hoc phi|da dong het|khong con no|het no)\b/g,"da dong du").replace(/\b(?:dong tien|nop tien|dong them tien|thanh toan tien|nhac tien)\b/g,"hoc phi").replace(/\b(?:rot sat hach|rot thi|thi truot|thi hong|khong dat sat hach)\b/g,"thi rot").replace(/\b(?:da vuot qua sat hach|thi dat sat hach|thi do|da do)\b/g,"da dau").replace(/\b(?:tap lai dat|chay dat)\b/g,"dat");
}
const scopeRef=q=>/\b(?:trong so do|trong so nay|trong nhom do|trong nhom nay|trong danh sach (?:do|nay|tren)|nhung nguoi (?:do|tren)|cac ban (?:do|nay)|nhom (?:do|nay|tren)|so do|nhac ho|cho ho|ho con|ho da|ho chua|nhac cac ban nay|ban do|nguoi do|ban nay|nguoi nay|trong day)\b/.test(q);
function safeDay(value){
  const raw=String(value??"");
  if(/^\d{4}-\d{2}-\d{2}(?:$|T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$)/.test(raw))return raw.slice(0,10);
  const date=new Date(value);if(!Number.isFinite(date.valueOf()))return "";
  const p=new Intl.DateTimeFormat("en",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
  const get=k=>p.find(x=>x.type===k)?.value;return get("year")+"-"+get("month")+"-"+get("day");
}
function shiftDay(day,n){const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function periodFor(q,defaultDays=7){
  const today=safeDay(new Date()),dow=(new Date(today+"T12:00:00Z").getUTCDay()+6)%7;
  if(/\bngay mai\b/.test(q))return {start:shiftDay(today,1),end:shiftDay(today,1),label:"ngày mai"};
  if(/\bhom nay\b/.test(q))return {start:today,end:today,label:"hôm nay"};
  if(/\btuan (?:nay|toi|sau)\b/.test(q)){const start=shiftDay(today,-dow+(/\btuan (?:toi|sau)\b/.test(q)?7:0));return {start,end:shiftDay(start,6),label:/\btuan nay\b/.test(q)?"tuần này":"tuần tới"}}
  const explicit=q.match(/\b(\d{1,2}) ngay (?:toi|nua)\b/),days=explicit?Math.min(90,Math.max(1,Number(explicit[1]))):defaultDays;
  return {start:today,end:shiftDay(today,days-1),label:days+" ngày tới"};
}
function scheduleLookup(data,q){
  const all=/\b(?:lich dao tao|toan bo lich)\b/.test(q);
  const exam=/\b(?:thi|sat hach|tot nghiep)\b/.test(q),type=/\bsat hach\b/.test(q)?"exam":/\btot nghiep\b/.test(q)?"graduation":"";
  const field=/\bcabin\b/.test(q)?"cabin":/\bsa hinh\b/.test(q)?"practice":"";
  const period=periodFor(q,exam?7:30),events=eventsFor(data,e=>{const day=safeDay(e.date);return day>=period.start&&day<=period.end&&activeEvent(e)&&(all?true:type?e.type===type:exam?isExam(e):field?e.type===field:!isExam(e))});
  const ids=[...new Set(events.map(x=>x.student.id))];
  return {text:period.label.charAt(0).toUpperCase()+period.label.slice(1)+": "+ids.length+" học viên, "+events.length+" lượt "+(all?"học/thi":exam?"thi":"học")+". "+(all?"Ca đăng ký trong kỳ (toàn trung tâm): "+(slotsForPeriod(data,period)?.length??"Chưa tải được")+". ":"")+scheduleSource(data),studentIds:ids,cards:events.slice(0,8).map(x=>card(x.student,eventLabel(x.event.type)+(x.event.attemptNo?" · Lần "+x.event.attemptNo:"")+" · "+dateLabel(x.event.date)+" · "+(x.event.location||"Chưa cập nhật địa điểm"))),truncated:events.length>8,globalAction:"schedule"};
}
function narrowedData(data,students){
  const ids=new Set(students.map(s=>s.id));
  return {...data,students,warnings:data.warnings.filter(w=>ids.has(w.studentId)),scope:"Nhóm học viên đang tra cứu"};
}

function eventStamp(value){
  const raw=String(value||"");
  if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return NaN;
  return new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(raw)?raw+"+07:00":raw).valueOf();
}
function scheduleSource(data){
  const c=data.scheduleData;
  if(!c)return "Chưa tải ca và lịch thi lại; chỉ có lịch lưu hồ sơ.";
  const missing=[["sessions","buổi thực hành"],["exams","các lần thi"],["slots","ca đăng ký"],["requests","đăng ký chờ duyệt"]].filter(([k])=>!Array.isArray(c[k])).map(x=>x[1]);
  return missing.length?"Chưa tải được "+missing.join(", ")+". Kết quả chưa đầy đủ.":"Đã kết hợp lịch hồ sơ, buổi thực hành, ca đăng ký và các lần thi.";
}
const activeEvent=e=>!e.result||e.result==="scheduled";
function operationalData(data){
  const c=data.scheduleData;if(!c)return data;
  const rows=data.students.map(s=>{
    const id=String(s.id),exams=(c.exams||[]).filter(e=>String(e.student_id)===id&&["exam","graduation"].includes(e.exam_type)&&(isCar(s)||e.exam_type==="exam"));
    const sessions=(c.sessions||[]).filter(e=>String(e.student_id)===id&&isCar(s)&&e.status!=="cancelled"&&e.starts_at);
    const notes=(s.scheduleEntries||s.upcoming||[]).filter(e=>!exams.some(x=>x.exam_type===e.type)&&!sessions.some(x=>x.session_type===e.type&&eventStamp(x.starts_at)===eventStamp(e.date)));
    const assigned=sessions.map(e=>({type:e.session_type,date:e.starts_at,location:e.location||"",source:"session",duration:Number(e.duration_minutes)||0,instructor:e.instructor_name||"",vehicle:e.vehicle_plate||"",slotId:e.slot_id?String(e.slot_id):"",eventId:String(e.id)}));
    const attempts=exams.filter(e=>e.result!=="cancelled"&&e.starts_at).map(e=>({type:e.exam_type,date:e.starts_at,location:e.location||"",source:"exam_attempt",attemptNo:Number(e.attempt_no)||1,result:e.result||"scheduled",eventId:String(e.id)}));
    const entries=[...notes,...assigned,...attempts].filter(e=>safeDay(e.date));
    return {...s,scheduleEntries:entries,upcoming:entries.filter(e=>activeEvent(e)&&safeDay(e.date)>=safeDay(new Date())).sort((a,b)=>String(a.date).localeCompare(String(b.date)))};
  });return {...data,students:rows};
}
function slotsForPeriod(data,period){
  return Array.isArray(data.scheduleData?.slots)?data.scheduleData.slots.filter(s=>s.status!=="cancelled"&&safeDay(s.starts_at)>=period.start&&safeDay(s.starts_at)<=period.end):null;
}
function taskDashboard(data){
  const today=safeDay(new Date()),end=shiftDay(today,6),events=eventsFor(data,e=>safeDay(e.date)===today&&activeEvent(e)),exams=eventsFor(data,e=>isExam(e)&&activeEvent(e)&&safeDay(e.date)>=today&&safeDay(e.date)<=end);
  const studyIds=new Set(events.filter(x=>!isExam(x.event)).map(x=>x.student.id)),examIds=new Set(exams.map(x=>x.student.id));
  const owing=data.students.filter(s=>s.debt>0),needs=data.students.filter(s=>isCar(s)&&!isPassed(s)&&[s.onlineStatus,s.cabinStatus,s.datStatus].some(v=>!isDone(v))),retakes=data.students.filter(s=>/thi rot/.test(normalize(s.examStatus)));
  const scope=new Set(data.students.map(s=>String(s.id))),pending=Array.isArray(data.scheduleData?.requests)?data.scheduleData.requests.filter(r=>r.status==="pending"&&scope.has(String(r.student_id))).length:null;
  const slots=slotsForPeriod(data,{start:today,end:today});
  return {text:"Công việc hôm nay • "+today.split("-").reverse().join("/")+"\n"+studyIds.size+" học viên có lịch học hôm nay; "+examIds.size+" học viên sắp thi (7 ngày tới).\n"+owing.length+" học viên còn nợ; "+needs.length+" học viên ô tô chưa hoàn thành hoặc chưa cập nhật tiến độ; "+retakes.length+" hồ sơ sát hạch chưa đạt.\nCa đào tạo hôm nay (toàn trung tâm): "+(slots===null?"Chưa tải được":slots.length)+"; đăng ký chờ duyệt trong phạm vi: "+(pending===null?"Chưa tải được":pending)+".\n"+scheduleSource(data),metrics:[{label:"Có lịch học",value:studyIds.size},{label:"Sắp thi",value:examIds.size},{label:"Còn nợ",value:owing.length},{label:"Kiểm tra tiến độ",value:needs.length}],taskActions:["Ai sắp thi sát hạch?","Ai đã thi rớt?","Ai còn nợ học phí?","Cảnh báo tiến độ"],globalAction:"schedule"};
}
function conflicts(data,q){
  const period=periodFor(q,30),rows=eventsFor(data,e=>activeEvent(e)&&safeDay(e.date)>=period.start&&safeDay(e.date)<=period.end),found=[],seen=new Set(),buckets=new Map();
  const put=(student,reason,a,b)=>{const key=student.id+"|"+reason+"|"+a.date+"|"+b.date;if(!seen.has(key)){seen.add(key);found.push({student,note:reason+" · "+dateLabel(a.date)+" và "+dateLabel(b.date)})}};
  for(const row of rows){
    const e=row.event,start=eventStamp(e.date);if(!Number.isFinite(start))continue;
    const duration=e.source==="session"&&e.duration>0?e.duration*60000:0;
    const keys=[["student:"+row.student.id,"Học viên trùng lịch"]];
    if(duration){if(e.instructor)keys.push(["teacher:"+normalize(e.instructor),"Giáo viên trùng giờ"]);if(e.vehicle)keys.push(["vehicle:"+normalize(e.vehicle).replace(/ /g,""),"Xe trùng giờ"])}
    for(const [key,label] of keys){const items=buckets.get(key)||[];items.push({row,start,end:start+duration,label});buckets.set(key,items)}
  }
  for(const items of buckets.values()){
    items.sort((a,b)=>a.start-b.start);
    for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
      const x=items[i],y=items[j],a=x.row.event,b=y.row.event;
      if(y.start>x.end||y.start===x.end&&x.end>x.start)break;
      if(x.label!=="Học viên trùng lịch"&&a.slotId&&a.slotId===b.slotId)continue;
      if(x.row.student.id===y.row.student.id&&a.type===b.type&&x.start===y.start&&(!a.eventId||!b.eventId||a.eventId===b.eventId))continue;
      if(x.start===y.start||y.start<x.end){put(x.row.student,x.label,a,b);if(x.row.student.id!==y.row.student.id)put(y.row.student,x.label,b,a)}
    }
  }
  const ids=[...new Set(found.map(x=>x.student.id))];
  return {text:"Kiểm tra "+period.label+": "+ids.length+" học viên có dấu hiệu trùng lịch. Kiểm tra giờ bắt đầu trùng và khoảng thời gian buổi thực hành đã biết; không suy đoán thời lượng thi hoặc lịch cả ngày. Cùng ca không tính là xung đột xe/giáo viên. "+scheduleSource(data),studentIds:ids,cards:found.slice(0,8).map(x=>card(x.student,x.note)),truncated:found.length>8,globalAction:"schedule"};
}
function financePeriod(q){
  const today=safeDay(new Date()),year=Number(today.slice(0,4)),month=Number(today.slice(5,7));
  const range=q.match(/\btu (?:ngay )?(\d{1,2}) (\d{1,2}) (\d{4}) den (?:ngay )?(\d{1,2}) (\d{1,2}) (\d{4})\b/);
  const iso=(d,m,y)=>String(y).padStart(4,"0")+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0");
  const valid=d=>{const dt=new Date(d+"T12:00:00Z");return Number.isFinite(dt.valueOf())&&dt.toISOString().slice(0,10)===d};
  if(range){const start=iso(range[1],range[2],range[3]),end=iso(range[4],range[5],range[6]);return valid(start)&&valid(end)&&start<=end?{start,end,label:"khoảng đã chọn"}:null}
  if(/\bhom nay\b/.test(q))return {start:today,end:today,label:"hôm nay"};
  if(/\bhom qua\b/.test(q)){const d=shiftDay(today,-1);return {start:d,end:d,label:"hôm qua"}}
  const em=q.match(/\bthang (1[0-2]|[1-9])(?: nam)? (\d{4})\b/),eq=q.match(/\bquy ([1-4])(?: nam)? (\d{4})\b/),ey=q.match(/\bnam (\d{4})\b/);
  let date,months,label;
  if(em||/\bthang (?:nay|truoc)\b/.test(q)){date=new Date(Date.UTC(em?Number(em[2]):year,em?Number(em[1])-1:month-1-(/\bthang truoc\b/.test(q)?1:0),1));months=1;label="tháng "+(date.getUTCMonth()+1)+"/"+date.getUTCFullYear()}
  else if(eq||/\bquy (?:nay|truoc)\b/.test(q)){date=new Date(Date.UTC(eq?Number(eq[2]):year,eq?(Number(eq[1])-1)*3:Math.floor((month-1)/3)*3-(/\bquy truoc\b/.test(q)?3:0),1));months=3;label="quý "+(Math.floor(date.getUTCMonth()/3)+1)+"/"+date.getUTCFullYear()}
  else if(ey||/\bnam (?:nay|truoc)\b/.test(q)){date=new Date(Date.UTC(ey?Number(ey[1]):year-(/\bnam truoc\b/.test(q)?1:0),0,1));months=12;label="năm "+date.getUTCFullYear()}
  else return null;
  if(!Number.isFinite(date.valueOf()))return null;
  const start=date.toISOString().slice(0,10);date.setUTCMonth(date.getUTCMonth()+months);return {start,end:shiftDay(date.toISOString().slice(0,10),-1),label};
}
function financialReport(data,q){
  if(!Array.isArray(data.payments))return {text:"Chưa tải được lịch sử thu học phí; không thể báo cáo doanh thu."};
  const period=financePeriod(q);if(!period)return {text:"Hãy chọn hôm nay, tháng này, quý này, năm này hoặc từ ngày dd/mm/yyyy đến ngày dd/mm/yyyy."};
  const ids=new Set(data.students.map(s=>s.id)),receipts=data.payments.filter(p=>ids.has(p.studentId)&&safeDay(p.date)>=period.start&&safeDay(p.date)<=period.end);
  const amount=receipts.reduce((n,p)=>n+p.amount,0),debt=data.students.reduce((n,s)=>n+s.debt,0),owing=data.students.filter(s=>s.debt>0).length;
  return {text:"Tài chính "+period.label+" ("+period.start.split("-").reverse().join("/")+" – "+period.end.split("-").reverse().join("/")+")\nHọc phí đã thu theo phiếu chưa hủy: "+money(amount)+" từ "+receipts.length+" phiếu.\nCông nợ hiện tại: "+money(debt)+" của "+owing+" học viên (không phải công nợ cuối kỳ).\nPhạm vi: "+(data.scope||"Hồ sơ đang hiển thị")+".",metrics:[{label:"Thu trong kỳ",value:money(amount)},{label:"Phiếu thu",value:receipts.length},{label:"Nợ hiện tại",value:money(debt)},{label:"Còn nợ",value:owing}]};
}
function bulkNoticePlan(kind,students,q){
  const selected=students.filter(s=>kind==="fee"?s.debt>0:kind==="passed"?isPassed(s):true);
  if(!selected.length)return null;
  return {ids:[...new Set(selected.map(s=>s.id))],kind,examType:/\btot nghiep\b/.test(q)?"graduation":"exam",title:kind==="fee"?"NHẮC HOÀN TẤT HỌC PHÍ":kind==="passed"?"CHÚC MỪNG THI ĐẠT SÁT HẠCH":kind==="exam"?"THÔNG BÁO LỊCH THI":"THÔNG BÁO LỊCH HỌC",body:kind==="fee"?"Vui lòng kiểm tra số học phí còn lại trong tài khoản học viên và liên hệ Học lái xe cùng Đạt để thống nhất thời gian thanh toán.":kind==="passed"?"Chúc mừng bạn đã thi đạt sát hạch lái xe!":kind==="exam"?"Vui lòng chuẩn bị theo hướng dẫn và có mặt đúng giờ tập trung.":"Vui lòng chuẩn bị và có mặt đúng giờ theo lịch đào tạo."};
}


function examRecords(data,student){
  return (Array.isArray(data.scheduleData?.exams)?data.scheduleData.exams:[]).filter(e=>String(e.student_id)===String(student.id)&&e.exam_type==="exam").sort((a,b)=>(Number(b.attempt_no)||0)-(Number(a.attempt_no)||0)||String(b.starts_at||"").localeCompare(String(a.starts_at||"")));
}
const examResultLoaded=data=>Array.isArray(data.scheduleData?.exams);
function latestExamOutcome(data,student){
  return examRecords(data,student).find(e=>e.result==="passed"||e.result==="failed");
}
function failedExamInfo(data,student,historical=false){
  const records=examRecords(data,student),latest=records.find(e=>e.result==="passed"||e.result==="failed"),failed=records.find(e=>e.result==="failed");
  const profileFailed=/\b(?:thi rot|thi chua dat|thi truot)\b/.test(normalize(student.examStatus));
  const resolved=isPassed(student)||latest?.result==="passed";
  if(historical){if(!failed&&!profileFailed)return null}
  else if(resolved||!(latest?.result==="failed"||profileFailed))return null;
  const partLabels={theory:"Lý thuyết",simulation:"Mô phỏng",yard:"Sa hình",road:"Đường trường"};
  const parts=Array.isArray(failed?.failed_parts)?failed.failed_parts.map(x=>partLabels[x]).filter(Boolean):[];
  const detail=parts.length?"Rớt: "+parts.join(", "):profileFailed?student.examStatus:"Rớt sát hạch (chưa rõ phần thi)";
  const today=safeDay(new Date());
  const next=(student.scheduleEntries||student.upcoming||[]).filter(e=>e.type==="exam"&&activeEvent(e)&&safeDay(e.date)>=today).sort((x,y)=>safeDay(x.date).localeCompare(safeDay(y.date))||(eventStamp(x.date)||0)-(eventStamp(y.date)||0))[0];
  return {detail,failed,next,resolved};
}
function examSource(data){
  return examResultLoaded(data)?"Nguồn: hồ sơ học viên và lịch sử/lịch thi sát hạch.":"Chưa tải được lịch sử lần thi; chỉ đối chiếu thông tin trong hồ sơ. Kết quả có thể chưa đầy đủ.";
}
function examReportCards(text,items,metrics){
  return {text,metrics,studentIds:[...new Set(items.map(x=>x.student.id))],cards:items.slice(0,8).map(x=>card(x.student,x.note)),remainingCards:items.slice(8).map(x=>card(x.student,x.note)),truncated:items.length>8,globalAction:"schedule"};
}
function upcomingExamReport(data,q){
  const period=periodFor(q,7),today=safeDay(new Date()),start=period.start<today?today:period.start;
  const candidates=eventsFor(data,(e,s)=>e.type==="exam"&&activeEvent(e)&&safeDay(e.date)>=start&&safeDay(e.date)<=period.end&&!isPassed(s)&&latestExamOutcome(data,s)?.result!=="passed");
  candidates.sort((x,y)=>safeDay(x.event.date).localeCompare(safeDay(y.event.date))||(eventStamp(x.event.date)||0)-(eventStamp(y.event.date)||0));
  const byStudent=new Map();for(const x of candidates)if(!byStudent.has(x.student.id))byStudent.set(x.student.id,x);
  const items=[...byStudent.values()].map(({student,event})=>{
    const days=Math.round((Date.parse(safeDay(event.date)+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000);
    const label=days===0?"Hôm nay":days===1?"Ngày mai":"Còn "+days+" ngày";
    return {student,note:"Hạng "+(student.licenseClass||"—")+" · "+label+" · "+dateLabel(event.date)+(event.attemptNo?" · Lần "+event.attemptNo:"")+" · "+(event.location||"Chưa cập nhật địa điểm")};
  });
  return examReportCards("Có "+items.length+" học viên sắp thi sát hạch ("+period.label+"; "+start.split("-").reverse().join("/")+" – "+period.end.split("-").reverse().join("/")+", giờ Việt Nam). Chỉ tính lịch sát hạch chưa thi, không tính tốt nghiệp, lịch đã hủy hoặc học viên đã đậu. Mỗi học viên hiển thị lịch gần nhất.\n"+examSource(data),items,[{label:"Sắp thi sát hạch",value:items.length},{label:"Lượt thi trong kỳ",value:candidates.length}]);
}
function failedExamReport(data,q){
  const historical=/\b(?:tung|lich su)\b/.test(q),items=[];
  for(const student of data.students){
    const info=failedExamInfo(data,student,historical);if(!info)continue;
    const retake=info.resolved?"Đã đậu/nhận bằng sau đó":info.next?"Lịch tiếp theo: "+dateLabel(info.next.date)+(info.next.attemptNo?" (lần "+info.next.attemptNo+")":"")+" · "+(info.next.location||"Chưa cập nhật địa điểm"):examResultLoaded(data)?"Chưa có lịch sát hạch tiếp theo trong dữ liệu đang tải":"Chưa xác minh lịch thi lại";
    const note="Hạng "+(student.licenseClass||"—")+" · "+info.detail+(info.failed?.starts_at?" · Lần "+(info.failed.attempt_no||1)+" ("+dateLabel(info.failed.starts_at)+")":"")+" · "+retake;
    items.push({student,note,info});
  }
  items.sort((a,b)=>Number(Boolean(a.info.next))-Number(Boolean(b.info.next))||String(b.info.failed?.starts_at||"").localeCompare(String(a.info.failed?.starts_at||""))||a.student.name.localeCompare(b.student.name,"vi"));
  const active=items.filter(x=>!x.info.resolved),scheduled=active.filter(x=>x.info.next).length;
  return examReportCards("Có "+items.length+" học viên "+(historical?"từng thi rớt sát hạch (kể cả đã đậu sau đó)":"thi rớt sát hạch, chưa ghi nhận đậu lại")+". "+scheduled+" người trong nhóm chưa đạt có lịch tiếp theo; "+(active.length-scheduled)+" người chưa thấy lịch tiếp theo trong dữ liệu đang tải.\n"+examSource(data),items,[{label:historical?"Từng thi rớt":"Rớt chưa đậu lại",value:items.length},{label:"Có lịch tiếp theo",value:scheduled},{label:"Chưa thấy lịch",value:active.length-scheduled}]);
}

function answer(query,state={}){
  const snapshot=context();if(!snapshot?.students)return {text:"Dữ liệu Admin đang được tải. Vui lòng chờ vài giây rồi hỏi lại."};
  const full=operationalData(snapshot);
  const q=naturalText(query),follow=scopeRef(q),reset=/\b(?:tat ca|toan bo|ca trung tam|bo loc)\b/.test(q);
  if(follow&&!reset&&!Array.isArray(state.ids))return {text:"Bạn đang muốn nói đến nhóm học viên nào? Hãy tra cứu danh sách trước rồi hỏi tiếp."};
  let students=follow&&!reset?full.students.filter(s=>state.ids.includes(s.id)):full.students;
  const previousCount=students.length;
  const matches=matchedStudents({students},query),exact=matches.filter(s=>studentScore(s,query)>=100);
  const license=q.match(/\bhang (a1|a|b|c1)\b/);
  if(license)students=students.filter(s=>new RegExp("^(?:hang )?"+license[1]+"(?: |$)").test(normalize(s.licenseClass)));
  else if(/\bxe may\b/.test(q))students=students.filter(s=>/^(?:hang )?a1?(?: |$)/.test(normalize(s.licenseClass)));
  else if(/\boto\b|\bo to\b/.test(q))students=students.filter(isCar);
  const draft=/\b(?:soan|viet|tao thong bao|gui thong bao|nhac|nhan tin)\b/.test(q);
  const debt=/\b(?:con no|no hoc phi|cong no|chua dong|chua nop|con thieu|thieu hoc phi|chua thanh toan|can dong them|can nop them)\b/.test(q);
  const debtFree=/\bda dong du\b/.test(q);
  const fail=/\b(?:thi rot|thi lai|thi chua dat|rot sat hach|chua dat sat hach)\b/.test(q),passed=!fail&&/\b(?:da dau|thi dau|thi dat|nhan bang)\b/.test(q);
  const nearExam=/\bsat hach\b/.test(q)&&/\b(?:sap|gan|den ngay|lich|khi nao|tuan nay|tuan toi|tuan sau|hom nay|ngay mai|\d+ ngay)\b/.test(q)&&!/\btot nghiep\b/.test(q);
  const bothExam=nearExam&&/\b(?:thi rot|thi chua dat|rot sat hach)\b/.test(q)&&/\b(?:ai|hoc vien nao)\b.*\b(?:ai|hoc vien nao)\b/.test(q);
  const progressFields=[["dat","datStatus","DAT"],["cabin","cabinStatus","Cabin"],["online","onlineStatus","Online"]].filter(([word])=>new RegExp("\\b"+word+"\\b").test(q));
  const progress=/\b(?:chua|thieu|dang|canh bao tien do)\b/.test(q)&&progressFields.length>0;
  const revenue=/\b(?:doanh thu|thu hoc phi|thu duoc|tien thu)\b/.test(q)&&!debt&&!debtFree;
  const schedule=!revenue&&!/\b(?:bao cao|tong quan|cong viec)\b/.test(q)&&(/\b(?:lich|sap thi|khi nao)\b/.test(q)||(/\b(?:tuan nay|tuan toi|tuan sau|ngay mai|hom nay)\b/.test(q)&&(/\b(?:thi|sat hach|tot nghiep)\b/.test(q)&&!fail&&!passed||/\b(?:ca hoc|buoi hoc|hoc cabin|hoc sa hinh|thuc hanh)\b/.test(q))));
  const theoryMissing=/\b(?:chua hoc 600|chua bat dau.*600|chua on|chua luyen|chua thi thu|ly thuyet.*chua)\b/.test(q);
  const attendance=/\b(?:chuyen can|vang|nghi hoc|diem danh)\b/.test(q)&&/\b(?:thap|nhieu|duoi|kem|vang|nghi hoc)\b/.test(q);
  const profile=/\b(?:ho so thieu|thieu ho so|ho so chua|chua du ho so)\b/.test(q);
  const warning=/\b(?:canh bao|can ho tro|uu tien)\b/.test(q)&&!/\bcanh bao tien do\b/.test(q);
  const sumDebt=items=>items.reduce((n,s)=>n+s.debt,0);
  if(exact.length)students=students.filter(s=>exact.some(m=>m.id===s.id));
  if(debt&&!debtFree)students=students.filter(s=>s.debt>0);
  if(debtFree)students=students.filter(s=>s.debt===0);
  const rawAmount=String(query).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d");
  const amount=rawAmount.match(/\b(tren|hon|tu|duoi|it hon)\s+(\d+(?:[.,]\d+)?)\s*(trieu|tr|nghin|ngan|k)\b/);
  if(debt&&amount){const limit=Number(amount[2].replace(",","."))*(/trieu|^tr$/.test(amount[3])?1000000:1000);students=students.filter(s=>/duoi|it hon/.test(amount[1])?s.debt<limit:amount[1]==="tu"?s.debt>=limit:s.debt>limit)}
  if(fail&&!bothExam)students=students.filter(s=>Boolean(failedExamInfo(full,s,/\b(?:tung|lich su)\b/.test(q))));
  if(passed)students=students.filter(isPassed);
  if(progress)students=students.filter(s=>isCar(s)&&!isPassed(s)&&progressFields.every(([,field])=>!isDone(s[field])));
  if(theoryMissing)students=students.filter(s=>s.theory.answered===0&&s.theory.exams===0&&(!/\b600\b/.test(q)||isCar(s)));
  if(attendance)students=students.filter(s=>s.attendance.sessions>=2&&s.attendance.rate<80||s.attendance.absent>0);
  if(profile)students=students.filter(s=>s.warnings.some(w=>w.type==="profile")||/chua|thieu/.test(normalize(s.profileStatus)));
  if(warning)students=students.filter(s=>s.warnings.length||full.warnings.some(w=>w.studentId===s.id));
  const data=narrowedData(full,students),prefix=follow&&!reset?"Trong "+previousCount+" học viên ở kết quả trước: ":"";
  let reply;
  if(!draft&&/\b(?:trung lich|trung gio|xung dot lich)\b/.test(q))reply=conflicts(data,q);
  else if(!draft&&/\b(?:cong viec hom nay|viec can xu ly hom nay|can lam gi hom nay)\b/.test(q))reply=taskDashboard(data);
  else if(draft){
    const kind=/\b(?:chuc mung|thi dau|da dau|thi dat)\b/.test(q)?"chuc mung thi dau":/\b(?:hoc phi|con no|cong no)\b/.test(q)?"nhac hoc phi":/\b(?:thi|sat hach|tot nghiep)\b/.test(q)?"thong bao lich thi":/\b(?:hoc|lich|cabin|dat)\b/.test(q)?"thong bao lich hoc":"";
    if(!kind)return {text:"Bạn muốn soạn thông báo về lịch học, lịch thi, học phí hay chúc mừng thi đậu?"};
    if(exact.length===1){reply=noticeDraft(full,kind+" "+normalize(exact[0].name),[exact[0]]);}
    else if(follow||license||debt&&/\b(?:ai|nhung|tat ca|cac ban|hoc vien nao)\b/.test(q)){
      if(kind==="nhac hoc phi")students=students.filter(s=>s.debt>0);
      if(kind==="chuc mung thi dau")students=students.filter(isPassed);
      if(!students.length)return {text:"Không có học viên phù hợp để soạn thông báo.",studentIds:[]};
      const drafts=students.slice(0,8).map(s=>noticeDraft(full,kind+" "+normalize(s.name),[s]).draft).filter(Boolean);
      reply={text:"Đã soạn bản nháp cho "+Math.min(8,students.length)+"/"+students.length+" học viên phù hợp. Mỗi mẫu cần được duyệt riêng. Chưa gửi thông báo."+(students.length>8?" Hãy thu hẹp nhóm để soạn phần còn lại.":""),draft:drafts.join("\n\n──────────\n\n"),studentIds:students.map(s=>s.id)};
    }else reply=noticeDraft(full,kind,[]);
    const explicit=Boolean(exact.length||follow||license||(debt||passed)&&/\b(?:ai|nhung|tat ca|cac ban|hoc vien nao)\b/.test(q));
    let recipients=students;
    const timed=/\b(?:hom nay|ngay mai|tuan nay|tuan toi|\d+ ngay toi|sap thi)\b/.test(q);
    if((kind==="thong bao lich thi"||kind==="thong bao lich hoc")&&timed){const lookup=scheduleLookup(data,q),ids=new Set(lookup.studentIds||[]);recipients=students.filter(s=>ids.has(s.id))}
    if((explicit||timed)&&reply.draft){
      const bulk=bulkNoticePlan(kind==="nhac hoc phi"?"fee":kind==="chuc mung thi dau"?"passed":kind==="thong bao lich thi"?"exam":"study",recipients,q);
      if(bulk)reply={...reply,bulkNotice:bulk,studentIds:bulk.ids,text:reply.text+"\nCó thể chuyển "+bulk.ids.length+" người nhận sang Trung tâm thông báo để duyệt mẫu chung. Chưa gửi."};
    }
  }else if(bothExam){
    const upcoming=upcomingExamReport(data,q),failed=failedExamReport(data,q);
    const combined=[...upcoming.cards,...upcoming.remainingCards].map(x=>({...x,note:"SẮP THI · "+x.note})).concat([...failed.cards,...failed.remainingCards].map(x=>({...x,note:"THI RỚT · "+x.note})));
    reply=examReportCards(upcoming.text+"\n\n"+failed.text,combined,[{label:"Sắp thi sát hạch",value:upcoming.studentIds.length},{label:"Thi rớt",value:failed.studentIds.length}]);
  }else if(nearExam)reply=upcomingExamReport(data,q);
  else if(fail&&!schedule&&!/\btot nghiep\b/.test(q))reply=failedExamReport(data,q);
  else if(schedule)reply=scheduleLookup(data,q);
  else if(/\b(?:bao cao hom nay|bao cao hang ngay|cong viec hom nay)\b/.test(q))reply=dailyReport(data);
  else if(/\b(?:tong quan|bao cao nhanh|tinh hinh)\b/.test(q)&&!debt&&!revenue&&!debtFree&&!fail&&!passed&&!progress)reply=overview(data);
  else if(!revenue&&(debt||debtFree||fail||passed||progress||theoryMissing||attendance||profile||warning||license||follow)){
    if(!debt&&!debtFree&&!fail&&!passed&&!progress&&!theoryMissing&&!attendance&&!profile&&!warning&&!license&&follow&&!/\b(?:bao nhieu|danh sach|xem lai|thong tin)\b/.test(q))return {text:"Bạn muốn tra cứu thêm thông tin gì trong nhóm trước?"};
    if((theoryMissing&&full.readiness?.theory===false)||(attendance&&full.readiness?.attendance===false))return {text:"Dữ liệu lý thuyết hoặc điểm danh chưa tải đầy đủ. Không thể kết luận chính xác."};
    if(debt)students=[...students].sort((a,b)=>b.debt-a.debt);
    const labels=[debt?"còn nợ học phí":"",debtFree?"đã đóng đủ":"",fail?"thi sát hạch chưa đạt":"",passed?"đã đậu/nhận bằng":"",progress?"chưa hoàn thành hoặc chưa cập nhật "+progressFields.map(x=>x[2]).join(", "):"",theoryMissing?"chưa có hoạt động lý thuyết":"",attendance?"cần kiểm tra chuyên cần":"",profile?"hồ sơ cần kiểm tra":"",warning?"có cảnh báo":""].filter(Boolean);
    const total=debt?" Tổng công nợ: "+money(sumDebt(students))+".":"";
    reply=listResult(prefix+students.length+" học viên"+(labels.length?" "+labels.join(" và "):" phù hợp")+(license?" (hạng "+license[1].toUpperCase()+")":"")+"."+total,students,s=>[debt||debtFree?"Còn "+money(s.debt):"",fail||passed?s.examStatus:"",progress?progressFields.map(([,field,label])=>label+": "+(s[field]||"Chưa cập nhật")).join(" · "):"",theoryMissing?"Chưa có hoạt động lý thuyết":"",attendance?s.attendance.rate+"% · "+s.attendance.absent+" vắng":"",profile?s.profileStatus:"",warning?s.warnings.map(w=>w.title).slice(0,2).join(" · "):""].filter(Boolean).join(" · "));
    if(fail)reply.globalAction="schedule";
  }else if(revenue){
    reply=financialReport(data,q);
  }else if(/\b(?:bao nhieu|tong so|so luong)\b/.test(q)&&/\bhoc vien\b/.test(q)){reply={text:"Có "+students.length+" học viên trong phạm vi hồ sơ hiện tại.",studentIds:students.map(s=>s.id)};}
  else reply=legacyAnswer(query,data);
  if(reply.studentIds===undefined&&reply.cards?.length&&!reply.truncated)reply.studentIds=[...new Set(reply.cards.map(c=>c.student.id))];
  if(Array.isArray(reply.studentIds)){state.ids=[...new Set(reply.studentIds)];state.lastIntent=kindForContext(q);}
  else if(!reply.unresolved&&!draft&& !follow){delete state.ids;delete state.lastIntent;}
  return reply;
}
function kindForContext(q){return /thi|sat hach/.test(q)?"exam":/hoc phi|no tien|con no/.test(q)?"debt":/dat|cabin|online/.test(q)?"progress":"general"}
const GATEWAY_INTENTS={overview:"Tổng quan hôm nay",daily:"Báo cáo hôm nay",debt:"Ai còn nợ học phí?",paid:"Ai đã đóng đủ tiền?",exams:"Lịch thi 7 ngày tới",retake:"Ai cần thi lại?",progress:"Cảnh báo tiến độ",attendance:"Ai có chuyên cần thấp?",theory:"Ai chưa học 600 câu?",profile:"Hồ sơ thiếu",warning:"Học viên cần cảnh báo",unknown:""};
// Only a restricted vocabulary leaves the device, never full questions, names, records or chat history.
const CLASSIFIER_WORDS=new Set("ai nao nhung cac ban hoc vien con no tien phi cong thanh toan dong nop thieu du het them chua da bao cao tong quan thong ke tinh hinh hom nay tuan toi lich thi sat hach tot nghiep lai rot dat qua trinh tien do online cabin diem danh chuyen can vang nghi ho so canh bao ly thuyet on luyen thi thu chuc mung soan gui thong bao nhac xong ket qua bao nhieu xem kiem tra danh sach doi chieu can ho tro".split(" "));
function classifierInput(query){return naturalText(query).split(" ").filter(w=>CLASSIFIER_WORDS.has(w)).slice(0,40).join(" ")}
async function gatewayIntent(query,state){
  const words=classifierInput(query);if(words.split(" ").length<2||scopeRef(naturalText(query)))return "";
  const token=sessionStorage.getItem("hv_token")||localStorage.getItem("hv_token");if(!token)return "";
  const response=await fetch("/api/admin-assistant-intent",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({token,words,previous:state.lastIntent||"general"}),signal:AbortSignal.timeout(8000)});
  if(!response.ok)return "";
  const result=await response.json();return Object.prototype.hasOwnProperty.call(GATEWAY_INTENTS,result.intent)?GATEWAY_INTENTS[result.intent]:"";
}

function readHistory(){try{return JSON.parse(sessionStorage.getItem(HISTORY_KEY)||"[]").filter(item=>["user","assistant"].includes(item.role)&&typeof item.text==="string").slice(-MAX_HISTORY)}catch{return[]}}
function writeHistory(){/* Sensitive conversation data stays in this tab memory only. */}

function buildAssistant(){
  if(document.querySelector(".admin-assistant-launcher"))return;
  const launcher=document.createElement("button");launcher.type="button";launcher.className="admin-assistant-launcher";launcher.hidden=true;launcher.setAttribute("aria-label","Mở Trợ lý AI");launcher.setAttribute("aria-expanded","false");
  launcher.innerHTML='<span class="admin-assistant-launcher__mark"><img src="/tro-ly-cua-dat.png?v=1" alt=""></span><span class="admin-assistant-launcher__copy"><strong>Trợ lý AI</strong><small>Tra cứu dữ liệu nhanh</small></span><i></i>';
  const panel=document.createElement("section");panel.className="admin-assistant-panel";panel.hidden=true;panel.setAttribute("aria-label","Trợ lý AI dành cho quản trị viên");panel.setAttribute("aria-hidden","true");
  panel.innerHTML=`<header class="admin-assistant-header"><span class="admin-assistant-avatar"><img src="/tro-ly-cua-dat.png?v=1" alt=""></span><div><strong>Trợ lý AI</strong><small><i></i> Quản lý đào tạo · HỌC LÁI XE CÙNG ĐẠT</small></div><button class="admin-assistant-clear" type="button" aria-label="Xóa lịch sử" title="Xóa lịch sử">↻</button><button class="admin-assistant-close" type="button" aria-label="Đóng">×</button></header><div class="admin-assistant-privacy"><span>ADMIN</span>Dữ liệu chỉ hiển thị trong phiên quản trị đang đăng nhập.</div><div class="admin-assistant-messages" aria-live="polite"></div><div class="admin-assistant-suggestions"></div><form class="admin-assistant-form"><textarea rows="1" maxlength="240" placeholder="Tên, SĐT, mã học viên hoặc câu hỏi…" aria-label="Nội dung tra cứu"></textarea><button type="submit" aria-label="Tra cứu"><svg viewBox="0 0 24 24"><path d="m5 12 14-7-4 14-3-6Z"></path></svg></button></form>`;
  document.body.append(launcher,panel);
  const messagesEl=panel.querySelector(".admin-assistant-messages"),suggestionsEl=panel.querySelector(".admin-assistant-suggestions"),form=panel.querySelector("form"),input=panel.querySelector("textarea"),send=form.querySelector("button");let history=[],busy=false,conversation={};try{sessionStorage.removeItem(HISTORY_KEY)}catch{}
  function resultCard(item){
    const student=item.student,article=document.createElement("article");article.className="admin-assistant-result";const main=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("small"),note=document.createElement("p"),actions=document.createElement("div");title.textContent=student.name;meta.textContent=`${student.studentCode||"Chưa có mã"} · ${student.phone||"Chưa có SĐT"}`;note.textContent=item.note||"";main.append(title,meta,note);for(const [action,label] of [["profile","Hồ sơ"],["payment","Học phí"],["theory","600 câu"],["attendance","Điểm danh"]]){const button=document.createElement("button");button.type="button";button.dataset.adminAssistantAction=action;button.dataset.studentId=student.id;button.textContent=label;actions.append(button)}article.append(main,actions);return article;
  }
  function append(role,payload,{temporary=false}={}){
    const row=document.createElement("div");row.className=`admin-assistant-message ${role}`;if(role==="assistant"){const mark=document.createElement("span");mark.className="admin-assistant-mini";mark.innerHTML='<img src="/tro-ly-cua-dat.png?v=1" alt="">';row.append(mark)}const content=document.createElement("div");content.className="admin-assistant-bubble";
    if(temporary)content.innerHTML='<span class="admin-assistant-loading"><i></i><i></i><i></i></span>';else{const copy=document.createElement("p");copy.textContent=payload.text;content.append(copy);if(payload.metrics){const metrics=document.createElement("div");metrics.className="admin-assistant-metrics";for(const item of payload.metrics){const cell=document.createElement("span"),value=document.createElement("b"),label=document.createElement("small");value.textContent=item.value;label.textContent=item.label;cell.append(value,label);metrics.append(cell)}content.append(metrics)}if(payload.cards?.length){const list=document.createElement("div");list.className="admin-assistant-results";payload.cards.forEach(item=>list.append(resultCard(item)));content.append(list);if(payload.remainingCards?.length){const more=document.createElement("button");more.type="button";more.className="admin-assistant-global-action";let shown=0;const label=()=>more.textContent="Xem thêm "+Math.min(8,payload.remainingCards.length-shown)+" · còn "+(payload.remainingCards.length-shown)+" kết quả";label();more.addEventListener("click",()=>{if(context(true)?.role!=="admin")return;const batch=payload.remainingCards.slice(shown,shown+8);batch.forEach(item=>list.append(resultCard(item)));shown+=batch.length;if(shown>=payload.remainingCards.length)more.remove();else label()});content.append(more)}else if(payload.truncated){const more=document.createElement("small");more.className="admin-assistant-more";more.textContent="Đang hiển thị 8 kết quả đầu tiên. Hãy nhập tên hoặc mã để thu hẹp.";content.append(more)}}if(payload.globalAction){const button=document.createElement("button");button.type="button";button.className="admin-assistant-global-action";button.dataset.adminAssistantAction=payload.globalAction;button.textContent=payload.globalAction==="warnings"?"Mở cảnh báo":"Mở lịch đào tạo";content.append(button)}if(payload.draft){const draft=document.createElement("textarea");draft.className="admin-assistant-draft";draft.rows=8;draft.value=payload.draft;draft.setAttribute("aria-label","Bản nháp thông báo, chỉnh sửa trước khi sao chép");const copyBtn=document.createElement("button");copyBtn.type="button";copyBtn.className="admin-assistant-global-action";copyBtn.textContent="Sao chép bản nháp";copyBtn.addEventListener("click",async()=>{if(context(true)?.role!=="admin")return;try{await navigator.clipboard.writeText(draft.value);copyBtn.textContent="Đã sao chép"}catch{draft.focus();draft.select();copyBtn.textContent="Chọn văn bản để sao chép"}});content.append(draft,copyBtn)}
    if(payload.taskActions){const grid=document.createElement("div");grid.className="admin-assistant-task-actions";for(const query of payload.taskActions){const b=document.createElement("button");b.type="button";b.textContent=query;b.addEventListener("click",()=>ask(query));grid.append(b)}content.append(grid)}
    if(payload.bulkNotice){const b=document.createElement("button");b.type="button";b.className="admin-assistant-global-action";b.textContent="Duyệt thông báo chung · "+payload.bulkNotice.ids.length+" học viên";b.addEventListener("click",async()=>{if(context(true)?.role!=="admin"||b.disabled)return;b.disabled=true;try{const ok=await window.__THAY_DAT_ADMIN_ASSISTANT_NOTICE__?.(payload.bulkNotice);if(ok)setOpen(false);else b.textContent="Chưa mở được bản nháp · Thử lại"}catch{b.textContent="Chưa mở được bản nháp · Thử lại"}finally{b.disabled=false}});content.append(b)}
    }row.append(content);messagesEl.append(row);messagesEl.scrollTop=messagesEl.scrollHeight;return row;
  }
  function render(){messagesEl.textContent="";if(!history.length)append("assistant",{text:"Chào Admin! Bạn có thể hỏi bằng nhiều cách, ví dụ: “Bạn nào chưa đóng đủ tiền?”, “Tuần này ai thi sát hạch?”, rồi hỏi tiếp “Trong số đó ai còn nợ?”. Tôi sẽ tra cứu hồ sơ hiện có, không tự gửi thông báo."});else history.forEach(item=>append(item.role,{text:item.text}))}
  function setOpen(open){const next=Boolean(open&&context(true)?.role==="admin");if(panel.classList.contains("is-open")!==next)panel.classList.toggle("is-open",next);panel.setAttribute("aria-hidden",String(!next));launcher.setAttribute("aria-expanded",String(next));if(next&&!matchMedia("(pointer: coarse)").matches)setTimeout(()=>input.focus(),160)}
  function resize(){input.style.height="auto";input.style.height=`${Math.min(input.scrollHeight,104)}px`}
  async function ask(value){const query=value.trim();if(!query||busy||context(true)?.role!=="admin")return;busy=true;send.disabled=true;input.value="";resize();history.push({role:"user",text:query});history=history.slice(-MAX_HISTORY);writeHistory(history);append("user",{text:query});const loading=append("assistant",{text:""},{temporary:true});await new Promise(resolve=>setTimeout(resolve,180));let reply;try{const q=naturalText(query);await window.__THAY_DAT_ADMIN_ASSISTANT_REFRESH__?.({schedule:/lich|thi|hom nay|cong viec|trung gio|xung dot|sap toi|tuan|thong bao/.test(q),finance:/doanh thu|thu hoc phi|thu duoc|tien thu|bao cao hom nay|bao cao hang ngay/.test(q)});reply=answer(query,conversation);if(reply.unresolved){try{const canonical=await gatewayIntent(query,conversation);if(canonical&&context(true)?.role==="admin"){reply=answer(canonical,conversation);reply.text="AI diễn giải yêu cầu thành: "+canonical+"\n"+reply.text}}catch{}}}catch(error){console.error("Admin assistant query failed",error);reply={text:"Không thể tra cứu lúc này. Vui lòng thử lại."}}loading.remove();if(context(true)?.role!=="admin"){conversation={};busy=false;send.disabled=false;return}history.push({role:"assistant",text:reply.text});history=history.slice(-MAX_HISTORY);writeHistory(history);append("assistant",reply);busy=false;send.disabled=false;if(!matchMedia("(pointer: coarse)").matches)input.focus()}
  suggestionsEl.innerHTML=SUGGESTIONS.map(text=>`<button type="button">${text}</button>`).join("");suggestionsEl.addEventListener("click",event=>{const button=event.target.closest("button");if(button)ask(button.textContent)});
  panel.addEventListener("click",event=>{const button=event.target.closest("[data-admin-assistant-action]");if(!button)return;const worked=window.__THAY_DAT_ADMIN_ASSISTANT_ACTION__?.(button.dataset.adminAssistantAction,button.dataset.studentId||"");if(worked&&button.dataset.adminAssistantAction!=="schedule")setOpen(false)});
  launcher.addEventListener("click",()=>{const opening=!panel.classList.contains("is-open");setOpen(opening);if(opening&&!history.length&&!busy)void ask("Công việc hôm nay")});panel.querySelector(".admin-assistant-close").addEventListener("click",()=>setOpen(false));panel.querySelector(".admin-assistant-clear").addEventListener("click",()=>{history=[];conversation={};writeHistory(history);render()});form.addEventListener("submit",event=>{event.preventDefault();ask(input.value)});input.addEventListener("input",resize);input.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();form.requestSubmit()}});document.addEventListener("keydown",event=>{if(event.key==="Escape"&&panel.classList.contains("is-open"))setOpen(false)});
  function enable(){const data=context(true),allowed=data?.role==="admin";if(launcher.hidden===allowed)launcher.hidden=!allowed;if(panel.hidden===allowed)panel.hidden=!allowed;if(allowed)document.querySelectorAll(".ai-chat-launcher,.ai-chat-panel").forEach(node=>node.remove());else{setOpen(false);conversation={};if(history.length){history=[];writeHistory(history);render()}}}window.addEventListener("thaydat:admin-context",enable);enable();render();
}

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",buildAssistant);else buildAssistant();

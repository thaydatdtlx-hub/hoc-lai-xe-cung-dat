import "./admin-assistant.css";
import "./admin-floating-compact.css";
import "./admin-floating-menu.js";

const HISTORY_KEY="thay_dat_admin_assistant_v1";
const MAX_HISTORY=12;
const SUGGESTIONS=["Báo cáo hôm nay","Cảnh báo tiến độ","Ai chưa hoàn thành DAT?","Lịch thi 7 ngày tới","Ai cần thi lại?","Soạn thông báo lịch thi","Soạn nhắc học phí","Soạn chúc mừng thi đậu","Ai còn nợ học phí?","Ai chưa học 600 câu?","Ai có chuyên cần thấp?","Lịch học 30 ngày tới"];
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
function listResult(text,students,note){return{text,cards:students.slice(0,8).map(student=>card(student,typeof note==="function"?note(student):note)),truncated:students.length>8}}

const isPassed=s=>/da dau|da nhan bang/.test(normalize(s.examStatus));
const isCar=s=>/(?:^| )(?:b|c1)(?: |$)/.test(normalize(s.licenseClass));
const isDone=status=>/da hoan thanh|da dau/.test(normalize(status));
const vnDay=value=>{const str=String(value??"");if(/^\d{4}-\d{2}-\d{2}(?:$|T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$)/.test(str))return str.slice(0,10);const d=new Date(value);if(!Number.isFinite(d.valueOf()))return "";return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).format(d)};
const dateLabel=value=>{const str=String(value||"");if(/^\d{4}-\d{2}-\d{2}$/.test(str))return str.split("-").reverse().join("/");if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(str))return dateTime(str+"+07:00");return dateTime(value)};
const eventLabel=type=>({online_start:"Bắt đầu online",online_end:"Kết thúc online",familiar:"Làm quen xe",dat_practice:"Thực hành DAT",cabin:"Học cabin",practice:"Học sa hình",dat_auto_start:"Bắt đầu DAT tự động",dat_auto_end:"Kết thúc DAT tự động",dat_manual_start:"Bắt đầu DAT cơ khí",dat_manual_end:"Kết thúc DAT cơ khí",graduation:"Thi tốt nghiệp",exam:"Thi sát hạch"})[type]||"Mốc đào tạo";
const isExam=e=>["exam","graduation"].includes(e.type);
const eventsFor=(data,predicate)=>data.students.flatMap(student=>(student.scheduleEntries||student.upcoming||[]).filter(e=>predicate(e,student)).map(event=>({student,event}))).sort((a,b)=>String(a.event.date).localeCompare(String(b.event.date)));
function dailyReport(data){
  const today=vnDay(new Date()),events=eventsFor(data,e=>vnDay(e.date)===today),exams=events.filter(x=>isExam(x.event)),learning=events.length-exams.length,owing=data.students.filter(s=>s.debt>0),debt=owing.reduce((sum,s)=>sum+s.debt,0);
  const ids=new Set(data.students.map(s=>s.id)),receipts=data.payments?.filter(p=>vnDay(p.date)===today&&ids.has(p.studentId)),paid=receipts?.reduce((sum,p)=>sum+p.amount,0);
  const warningText=data.readiness?.attendance===false||data.readiness?.theory===false?" (dữ liệu chuyên cần/lý thuyết chưa đầy đủ)":"";
  return {text:["Báo cáo ngày "+today.split("-").reverse().join("/")+" (giờ Việt Nam).","Phạm vi: "+(data.scope||"Hồ sơ đang tải")+".","Lịch theo hồ sơ: "+learning+" mốc học, "+exams.length+" lượt thi. Số lượt tính theo từng học viên, không phải số ca riêng.","Thu học phí hôm nay (phiếu chưa hủy): "+(paid==null?"Chưa tải được lịch sử thu":money(paid))+".","Công nợ hiện tại: "+owing.length+" học viên, "+money(debt)+".","Cảnh báo hiện có: "+data.warnings.length+warningText+".","Chỉ tính lịch lưu trong hồ sơ; mở lịch đào tạo để đối chiếu ca đăng ký và lịch thi lại."].join("\n"),metrics:[{label:"Mốc học",value:learning},{label:"Lượt thi",value:exams.length},{label:"Còn nợ",value:owing.length},{label:"Cảnh báo",value:data.warnings.length}],cards:events.slice(0,8).map(x=>card(x.student,eventLabel(x.event.type)+" · "+dateLabel(x.event.date)+(x.event.location?" · "+x.event.location:""))),truncated:events.length>8,globalAction:"schedule"};
}
function progressAlerts(data,q){
  const targeted=/\b(dat|cabin|online)\b/.test(q),field=/\bdat\b/.test(q)?"datStatus":/\bcabin\b/.test(q)?"cabinStatus":"onlineStatus";
  const checks=[["onlineStatus","Online"],["cabinStatus","Cabin"],["datStatus","DAT"]];
  const items=data.students.filter(s=>isCar(s)&&!isPassed(s)).map(s=>({s,missing:checks.filter(([key])=>(!targeted||key===field)&&!isDone(s[key])).map(([key,label])=>label+": "+(s[key]||"Chưa cập nhật"))})).filter(x=>x.missing.length).sort((a,b)=>b.missing.length-a.missing.length);
  return {text:items.length+" học viên ô tô B/C1 chưa hoàn thành hoặc chưa cập nhật "+(targeted?checks.find(([k])=>k===field)[1]:"Online, Cabin hoặc DAT")+". Đây là danh sách cần kiểm tra, không khẳng định học viên đã quá hạn.",cards:items.slice(0,8).map(x=>card(x.s,x.missing.join(" · "))),truncated:items.length>8};
}
function examWeek(data){
  const today=vnDay(new Date()),end=vnDay(new Date(Date.now()+6*86400000)),events=eventsFor(data,e=>isExam(e)&&vnDay(e.date)>=today&&vnDay(e.date)<=end);
  return {text:"Trong 7 ngày (gồm hôm nay), có "+events.length+" lượt thi lưu trong hồ sơ. Đối chiếu lịch đào tạo để xem ca thi lại hoặc thay đổi mới nhất.",cards:events.slice(0,8).map(x=>card(x.student,eventLabel(x.event.type)+" · "+dateLabel(x.event.date)+" · "+(x.event.location||"Chưa cập nhật địa điểm"))),truncated:events.length>8,globalAction:"schedule"};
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

function answer(query){
  const data=context();if(!data?.students)return{text:"Dữ liệu Admin đang được tải. Vui lòng chờ vài giây rồi hỏi lại."};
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
  return{text:"Tôi chưa xác định được yêu cầu. Admin có thể hỏi về tổng quan, công nợ, cảnh báo, hồ sơ thiếu, 600 câu, điểm danh, lịch học hoặc nhập trực tiếp tên/SĐT/mã học viên."};
}

function readHistory(){try{return JSON.parse(sessionStorage.getItem(HISTORY_KEY)||"[]").filter(item=>["user","assistant"].includes(item.role)&&typeof item.text==="string").slice(-MAX_HISTORY)}catch{return[]}}
function writeHistory(items){try{sessionStorage.setItem(HISTORY_KEY,JSON.stringify(items.slice(-MAX_HISTORY)))}catch{}}

function buildAssistant(){
  if(document.querySelector(".admin-assistant-launcher"))return;
  const launcher=document.createElement("button");launcher.type="button";launcher.className="admin-assistant-launcher";launcher.hidden=true;launcher.setAttribute("aria-label","Mở Trợ lý AI");launcher.setAttribute("aria-expanded","false");
  launcher.innerHTML='<span class="admin-assistant-launcher__mark"><img src="/tro-ly-cua-dat.png?v=1" alt=""></span><span class="admin-assistant-launcher__copy"><strong>Trợ lý AI</strong><small>Tra cứu dữ liệu nhanh</small></span><i></i>';
  const panel=document.createElement("section");panel.className="admin-assistant-panel";panel.hidden=true;panel.setAttribute("aria-label","Trợ lý AI dành cho quản trị viên");panel.setAttribute("aria-hidden","true");
  panel.innerHTML=`<header class="admin-assistant-header"><span class="admin-assistant-avatar"><img src="/tro-ly-cua-dat.png?v=1" alt=""></span><div><strong>Trợ lý AI</strong><small><i></i> Quản lý đào tạo · HỌC LÁI XE CÙNG ĐẠT</small></div><button class="admin-assistant-clear" type="button" aria-label="Xóa lịch sử" title="Xóa lịch sử">↻</button><button class="admin-assistant-close" type="button" aria-label="Đóng">×</button></header><div class="admin-assistant-privacy"><span>ADMIN</span>Dữ liệu chỉ hiển thị trong phiên quản trị đang đăng nhập.</div><div class="admin-assistant-messages" aria-live="polite"></div><div class="admin-assistant-suggestions"></div><form class="admin-assistant-form"><textarea rows="1" maxlength="240" placeholder="Tên, SĐT, mã học viên hoặc câu hỏi…" aria-label="Nội dung tra cứu"></textarea><button type="submit" aria-label="Tra cứu"><svg viewBox="0 0 24 24"><path d="m5 12 14-7-4 14-3-6Z"></path></svg></button></form>`;
  document.body.append(launcher,panel);
  const messagesEl=panel.querySelector(".admin-assistant-messages"),suggestionsEl=panel.querySelector(".admin-assistant-suggestions"),form=panel.querySelector("form"),input=panel.querySelector("textarea"),send=form.querySelector("button");let history=readHistory(),busy=false;
  function resultCard(item){
    const student=item.student,article=document.createElement("article");article.className="admin-assistant-result";const main=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("small"),note=document.createElement("p"),actions=document.createElement("div");title.textContent=student.name;meta.textContent=`${student.studentCode||"Chưa có mã"} · ${student.phone||"Chưa có SĐT"}`;note.textContent=item.note||"";main.append(title,meta,note);for(const [action,label] of [["profile","Hồ sơ"],["payment","Học phí"],["theory","600 câu"],["attendance","Điểm danh"]]){const button=document.createElement("button");button.type="button";button.dataset.adminAssistantAction=action;button.dataset.studentId=student.id;button.textContent=label;actions.append(button)}article.append(main,actions);return article;
  }
  function append(role,payload,{temporary=false}={}){
    const row=document.createElement("div");row.className=`admin-assistant-message ${role}`;if(role==="assistant"){const mark=document.createElement("span");mark.className="admin-assistant-mini";mark.innerHTML='<img src="/tro-ly-cua-dat.png?v=1" alt="">';row.append(mark)}const content=document.createElement("div");content.className="admin-assistant-bubble";
    if(temporary)content.innerHTML='<span class="admin-assistant-loading"><i></i><i></i><i></i></span>';else{const copy=document.createElement("p");copy.textContent=payload.text;content.append(copy);if(payload.metrics){const metrics=document.createElement("div");metrics.className="admin-assistant-metrics";for(const item of payload.metrics){const cell=document.createElement("span"),value=document.createElement("b"),label=document.createElement("small");value.textContent=item.value;label.textContent=item.label;cell.append(value,label);metrics.append(cell)}content.append(metrics)}if(payload.cards?.length){const list=document.createElement("div");list.className="admin-assistant-results";payload.cards.forEach(item=>list.append(resultCard(item)));content.append(list);if(payload.truncated){const more=document.createElement("small");more.className="admin-assistant-more";more.textContent="Đang hiển thị 8 kết quả đầu tiên. Hãy nhập tên hoặc mã để thu hẹp.";content.append(more)}}if(payload.globalAction){const button=document.createElement("button");button.type="button";button.className="admin-assistant-global-action";button.dataset.adminAssistantAction=payload.globalAction;button.textContent=payload.globalAction==="warnings"?"Mở cảnh báo":"Mở lịch đào tạo";content.append(button)}if(payload.draft){const draft=document.createElement("textarea");draft.className="admin-assistant-draft";draft.rows=8;draft.value=payload.draft;draft.setAttribute("aria-label","Bản nháp thông báo, chỉnh sửa trước khi sao chép");const copyBtn=document.createElement("button");copyBtn.type="button";copyBtn.className="admin-assistant-global-action";copyBtn.textContent="Sao chép bản nháp";copyBtn.addEventListener("click",async()=>{if(context(true)?.role!=="admin")return;try{await navigator.clipboard.writeText(draft.value);copyBtn.textContent="Đã sao chép"}catch{draft.focus();draft.select();copyBtn.textContent="Chọn văn bản để sao chép"}});content.append(draft,copyBtn)}}row.append(content);messagesEl.append(row);messagesEl.scrollTop=messagesEl.scrollHeight;return row;
  }
  function render(){messagesEl.textContent="";if(!history.length)append("assistant",{text:"Chào Admin! Tôi hỗ trợ báo cáo hằng ngày, tiến độ, lịch thi, học phí, tra cứu học viên và soạn thông báo để bạn duyệt. Chọn một tác vụ bên dưới hoặc nhập câu hỏi."});else history.forEach(item=>append(item.role,{text:item.text}))}
  function setOpen(open){const next=Boolean(open&&context(true)?.role==="admin");if(panel.classList.contains("is-open")!==next)panel.classList.toggle("is-open",next);panel.setAttribute("aria-hidden",String(!next));launcher.setAttribute("aria-expanded",String(next));if(next&&!matchMedia("(pointer: coarse)").matches)setTimeout(()=>input.focus(),160)}
  function resize(){input.style.height="auto";input.style.height=`${Math.min(input.scrollHeight,104)}px`}
  async function ask(value){const query=value.trim();if(!query||busy)return;busy=true;send.disabled=true;input.value="";resize();history.push({role:"user",text:query});history=history.slice(-MAX_HISTORY);writeHistory(history);append("user",{text:query});const loading=append("assistant",{text:""},{temporary:true});await new Promise(resolve=>setTimeout(resolve,180));let reply;try{reply=answer(query)}catch(error){console.error("Admin assistant query failed",error);reply={text:"Không thể tra cứu lúc này. Vui lòng thử lại."}}loading.remove();history.push({role:"assistant",text:reply.text});history=history.slice(-MAX_HISTORY);writeHistory(history);append("assistant",reply);busy=false;send.disabled=false;input.focus()}
  suggestionsEl.innerHTML=SUGGESTIONS.map(text=>`<button type="button">${text}</button>`).join("");suggestionsEl.addEventListener("click",event=>{const button=event.target.closest("button");if(button)ask(button.textContent)});
  panel.addEventListener("click",event=>{const button=event.target.closest("[data-admin-assistant-action]");if(!button)return;const worked=window.__THAY_DAT_ADMIN_ASSISTANT_ACTION__?.(button.dataset.adminAssistantAction,button.dataset.studentId||"");if(worked&&button.dataset.adminAssistantAction!=="schedule")setOpen(false)});
  launcher.addEventListener("click",()=>setOpen(!panel.classList.contains("is-open")));panel.querySelector(".admin-assistant-close").addEventListener("click",()=>setOpen(false));panel.querySelector(".admin-assistant-clear").addEventListener("click",()=>{history=[];writeHistory(history);render()});form.addEventListener("submit",event=>{event.preventDefault();ask(input.value)});input.addEventListener("input",resize);input.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();form.requestSubmit()}});document.addEventListener("keydown",event=>{if(event.key==="Escape"&&panel.classList.contains("is-open"))setOpen(false)});
  function enable(){const data=context(true),allowed=data?.role==="admin";if(launcher.hidden===allowed)launcher.hidden=!allowed;if(panel.hidden===allowed)panel.hidden=!allowed;if(allowed)document.querySelectorAll(".ai-chat-launcher,.ai-chat-panel").forEach(node=>node.remove());else{setOpen(false);if(history.length){history=[];writeHistory(history);render()}}}window.addEventListener("thaydat:admin-context",enable);enable();render();
}

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",buildAssistant);else buildAssistant();

import "./admin-zalo-compose.css";

const BRAND="HỌC LÁI XE CÙNG ĐẠT";
const SITE="https://www.hoclaixecungdat.com/?login=1";
const norm=value=>String(value??"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").trim();
const text=value=>String(value??"").trim();
export function normalizeZaloPhone(value){
  const raw=text(value);
  if(!/^\+?[\d\s().-]+$/.test(raw))return "";
  let digits=raw.replace(/\D/g,"");
  if(/^84\d{9}$/.test(digits))digits="0"+digits.slice(2);
  return /^0[35789]\d{8}$/.test(digits)?digits:"";
}
export function zaloContactUrl(value){const phone=normalizeZaloPhone(value);return phone?"https://zalo.me/"+phone:"";}
const formatMoney=value=>new Intl.NumberFormat("vi-VN").format(value)+" đồng";
const dateParts=value=>{
  const raw=text(value);
  if(/^\d{4}-\d{2}-\d{2}$/.test(raw)){
    const d=new Date(raw+"T12:00:00+07:00");
    return Number.isFinite(+d)&&new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).format(d)===raw?{day:raw,date:raw.split("-").reverse().join("/"),time:"",stamp:d.valueOf()}:null;
  }
  const d=new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(raw)?raw+"+07:00":raw);
  if(!raw||!Number.isFinite(+d))return null;
  const parts=new Intl.DateTimeFormat("en",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(d);
  const get=k=>parts.find(p=>p.type===k)?.value;
  return {day:`${get("year")}-${get("month")}-${get("day")}`,date:`${get("day")}/${get("month")}/${get("year")}`,time:`${get("hour")}:${get("minute")}`,stamp:+d};
};
const examType=type=>type==="exam"||type==="graduation";
const labels={online_start:"Bắt đầu học lý thuyết online",online_end:"Kết thúc học lý thuyết online",familiar:"Làm quen xe",dat_practice:"Thực hành DAT",cabin:"Học cabin",practice:"Học sa hình",dat_auto_start:"Bắt đầu DAT tự động",dat_auto_end:"Kết thúc DAT tự động",dat_manual_start:"Bắt đầu DAT cơ khí",dat_manual_end:"Kết thúc DAT cơ khí",graduation:"Thi tốt nghiệp",exam:"Thi sát hạch"};
export function createStudentZaloDraft(student,kind,{now=new Date(),eventLabels=labels}={}){
  if(!student?.id||!text(student.name))return {error:"Vui lòng chọn học viên."};
  const greet=`Chào bạn ${student.name},`;
  const finish=(title,body)=>({draft:`${title}\n\n${greet}\n${body}\n\n${BRAND}\n${SITE}`});
  if(kind==="custom")return {draft:`${greet}\n\n${BRAND}`};
  if(kind==="fee"){
    const debt=Number(student.debt);
    return Number.isFinite(debt)&&debt>0?finish("THÔNG BÁO HỌC PHÍ",`Học phí còn lại theo hồ sơ hiện tại: ${formatMoney(debt)}. Bạn vui lòng kiểm tra tài khoản học viên và liên hệ để thống nhất thời gian thanh toán.`):{error:"Hồ sơ không ghi nhận công nợ cần nhắc."};
  }
  if(kind==="passed")return /^(da dau|da nhan bang)(?:\b|$)/.test(norm(student.examStatus))?finish("CHÚC MỪNG THI ĐẠT SÁT HẠCH","Chúc mừng bạn đã thi đạt kỳ sát hạch lái xe! Chúc bạn luôn lái xe an toàn."):{error:"Chưa có kết quả đạt sát hạch được ghi nhận."};
  if(kind==="failed")return /^(thi rot|thi chua dat)(?:\b|$)/.test(norm(student.examStatus))?finish("THÔNG BÁO KẾT QUẢ SÁT HẠCH","Hồ sơ ghi nhận kết quả sát hạch chưa đạt. Bạn vui lòng liên hệ để được hỗ trợ ôn tập và sắp xếp lịch thi lại."):{error:"Chưa có kết quả chưa đạt sát hạch được ghi nhận."};
  if(!["study","exam","graduation"].includes(kind))return {error:"Vui lòng chọn loại thông báo."};
  const today=dateParts(now.toISOString())?.day;
  const entries=(student.scheduleEntries||student.upcoming||[]).filter(event=>!event.result||event.result==="scheduled").filter(event=>kind==="study"?!examType(event.type)&&!!eventLabels[event.type]:event.type===kind).map(event=>({event,when:dateParts(event.date)})).filter(({when})=>when&&(when.time?when.stamp>=+now:when.day>=today)).sort((a,b)=>a.when.day.localeCompare(b.when.day)||(a.when.stamp-b.when.stamp));
  if(!entries.length)return {error:"Chưa tìm thấy lịch phù hợp sắp tới trong hồ sơ. Hãy kiểm tra lịch đào tạo hoặc chọn nội dung tự soạn."};
  const {event,when}=entries[0];
  const place=text(event.location)||"Chưa cập nhật; vui lòng kiểm tra trong tài khoản học viên.";
  const line=when.time?`Lúc ${when.time}, ngày ${when.date}`:`Ngày ${when.date} (chưa có giờ cụ thể)`;
  return finish(kind==="study"?"THÔNG BÁO LỊCH HỌC":"THÔNG BÁO LỊCH THI",`Nội dung: ${eventLabels[event.type]||labels[event.type]}${event.attemptNo?` · Lần ${event.attemptNo}`:""}\nThời gian: ${line}\nĐịa điểm: ${place}\nVui lòng kiểm tra lịch và chuẩn bị theo hướng dẫn.`);
}

const studentKinds=[["study","Lịch học sắp tới"],["exam","Lịch thi sát hạch"],["graduation","Lịch thi tốt nghiệp"],["fee","Nhắc học phí"],["passed","Chúc mừng thi đạt sát hạch"],["failed","Kết quả sát hạch chưa đạt"],["custom","Nội dung tự soạn"]];
const adminKinds=[["report","Báo cáo hôm nay"],["custom","Nội dung tự soạn"]];
const option=(value,label)=>new Option(label,value);
export function mountZaloComposer(panel,{allowed,getData,refresh,report,onClose}){
  const view=document.createElement("section");view.className="admin-zalo-compose";view.hidden=true;view.setAttribute("aria-label","Soạn thông báo Zalo cá nhân");
  view.innerHTML=`<div class="admin-zalo-heading"><div><strong>Thông báo Zalo</strong><small>Chế độ bán tự động · Chưa gửi</small></div><button type="button" data-zalo-close aria-label="Quay lại Trợ lý AI">Quay lại</button></div>
    <p class="admin-zalo-intro">Soạn từ hồ sơ học viên, sao chép nội dung và xác nhận gửi trong Zalo cá nhân.</p>
    <label>Người nhận<select data-zalo-mode><option value="student">Học viên</option><option value="admin">Quản trị viên</option></select></label>
    <div data-zalo-student-fields><label>Tìm học viên<input type="search" data-zalo-search placeholder="Tên, mã hoặc số điện thoại" autocomplete="off"></label><label>Chọn học viên<select data-zalo-student></select></label><small data-zalo-count></small></div>
    <div data-zalo-admin-fields hidden><label>Số điện thoại Zalo quản trị viên<input type="tel" data-zalo-admin-phone placeholder="VD: 09xx xxx xxx" autocomplete="off" inputmode="tel"></label></div>
    <div class="admin-zalo-target" data-zalo-target hidden><div><small>Số điện thoại người nhận</small><strong data-zalo-phone></strong></div><button type="button" data-zalo-copy-phone>Sao chép SĐT</button></div>
    <label>Loại thông báo<select data-zalo-kind></select></label>
    <button class="admin-zalo-primary" type="button" data-zalo-generate>Tạo bản nháp</button>
    <label>Nội dung (chỉnh sửa được)<textarea rows="7" data-zalo-draft maxlength="5000" placeholder="Bản nháp sẽ hiển thị ở đây..."></textarea></label>
    <div class="admin-zalo-actions"><button type="button" data-zalo-copy>Sao chép nội dung</button><button class="admin-zalo-primary" type="button" data-zalo-open>Mở Zalo</button></div>
    <p class="admin-zalo-help">Kiểm tra đúng người nhận trong Zalo, dán và bấm gửi. Nếu đường dẫn không mở được người nhận, tìm bằng số điện thoại trong ứng dụng hoặc <a href="https://chat.zalo.me/" target="_blank" rel="noopener noreferrer">Zalo Web</a>. Website không đọc tin nhắn hoặc xác nhận đã gửi.</p>
    <p class="admin-zalo-status" data-zalo-status role="status" aria-live="polite"></p>`;
  panel.append(view);
  const $=name=>view.querySelector(`[data-zalo-${name}]`),mode=$("mode"),search=$("search"),student=$("student"),adminPhone=$("admin-phone"),kind=$("kind"),draft=$("draft"),generate=$("generate"),copy=$("copy"),open=$("open"),copyPhone=$("copy-phone");
  let group=null,request=0,generatedFor="",generating=false,snapshot=null,seedReport="";
  const status=message=>{$("status").textContent=message;};
  const students=()=>{const rows=snapshot?.students;return Array.isArray(rows)?rows:[];};
  const currentStudent=()=>students().find(row=>String(row.id)===student.value);
  const target=()=>mode.value==="admin"?normalizeZaloPhone(adminPhone.value):normalizeZaloPhone(currentStudent()?.phone);
  const fingerprint=()=>mode.value+":"+(mode.value==="student"?student.value+":"+target():target())+":"+kind.value;
  const clearDraft=()=>{request++;generating=false;draft.value="";generatedFor="";status("");sync();};
  function sync(){
    const phone=target(),has=mode.value==="student"?!!currentStudent():!!phone;
    $("target").hidden=!phone;$("phone").textContent=phone;
    generate.disabled=!has||generating;copyPhone.disabled=!phone;open.disabled=!phone||!draft.value.trim()||generatedFor!==fingerprint();copy.disabled=!draft.value.trim()||generatedFor!==fingerprint();
  }
  function reloadStudents(chosen=student.value){
    const q=norm(search.value),all=students().filter(row=>!group||group.has(String(row.id))),filtered=all.filter(row=>norm(`${row.name} ${row.studentCode||""} ${row.phone||""}`).includes(q));
    student.replaceChildren(option("",filtered.length?"Chọn người nhận":"Không có học viên phù hợp"));
    for(const row of filtered.slice(0,150))student.append(option(String(row.id),`${row.name} · ${row.studentCode||row.phone||"Chưa có mã"}`));
    if(filtered.slice(0,150).some(row=>String(row.id)===chosen))student.value=chosen;
    else if(filtered.length===1)student.value=String(filtered[0].id);
    $("count").textContent=`${filtered.length} học viên${group?" trong nhóm AI đã tìm được":""}${filtered.length>150?" · Nhập tên để thu hẹp":""}.`;
  }
  function setMode(value,seedKind=""){
    mode.value=value;$("student-fields").hidden=value!=="student";$("admin-fields").hidden=value!=="admin";
    kind.replaceChildren(...(value==="admin"?(seedReport?[["answer","Báo cáo AI đang xem"],...adminKinds]:adminKinds):studentKinds).map(([key,label])=>option(key,label)));
    if([...kind.options].some(o=>o.value===seedKind))kind.value=seedKind;
    if(value==="student")reloadStudents();clearDraft();
  }
  function close(){request++;generating=false;view.hidden=true;panel.classList.remove("is-zalo");draft.value="";adminPhone.value="";search.value="";student.replaceChildren();group=null;snapshot=null;seedReport="";generatedFor="";status("");onClose?.();}
  function show(seed={}){
    if(!allowed())return;
    snapshot=getData();seedReport=text(seed.reportText).slice(0,4000);group=Array.isArray(seed.ids)&&seed.ids.length?new Set(seed.ids.map(String)):null;
    search.value="";student.replaceChildren();adminPhone.value="";setMode(seed.mode==="admin"?"admin":"student",seed.kind||"");
    if(group?.size===1)reloadStudents([...group][0]);
    view.hidden=false;panel.classList.add("is-zalo");view.scrollTop=0;sync();
    if(!snapshot?.students)status("Dữ liệu đang được tải. Hãy quay lại sau vài giây.");
  }
  mode.addEventListener("change",()=>setMode(mode.value));search.addEventListener("input",()=>{const prev=student.value;reloadStudents(prev);if(student.value!==prev)clearDraft();else sync();});student.addEventListener("change",clearDraft);adminPhone.addEventListener("input",clearDraft);kind.addEventListener("change",clearDraft);
  draft.addEventListener("input",()=>{if(!generating&&((mode.value==="student"&&currentStudent())||(mode.value==="admin"&&target())))generatedFor=fingerprint();sync();});
  generate.addEventListener("click",async()=>{
    if(!allowed()||generate.disabled)return;
    const id=++request,selected=student.value,type=kind.value,forAdmin=mode.value==="admin";generating=true;draft.value="";generatedFor="";sync();status("Đang tạo bản nháp...");
    try{
      if(type==="report"||["study","exam","graduation"].includes(type))await refresh?.({schedule:true,finance:type==="report"});
      if(id!==request||!allowed()||view.hidden)return;
      const data=getData();snapshot=data;let result;
      if(forAdmin)result=type==="answer"&&seedReport?{draft:`BÁO CÁO HỌC LÁI XE CÙNG ĐẠT\n\n${seedReport}\n\n${SITE}`} : type==="report"&&Array.isArray(data?.students)?{draft:`BÁO CÁO HỌC LÁI XE CÙNG ĐẠT\n\n${report(data)}\n\n${SITE}`} : type==="custom"?{draft:""}:{error:"Chưa tải được dữ liệu để báo cáo."};
      else result=createStudentZaloDraft(data?.students?.find(row=>String(row.id)===selected),type);
      if(result.error){status(result.error);return;}
      draft.value=result.draft;generatedFor=fingerprint();status("Đã tạo bản nháp · Chưa gửi. Kiểm tra nội dung trước khi sao chép.");
    }catch{if(id===request)status("Chưa tạo được bản nháp. Vui lòng thử lại.");}finally{if(id===request){generating=false;sync();}}
  });
  async function copyValue(value,field,success){
    try{await navigator.clipboard.writeText(value);if(allowed()&&!view.hidden)status(success);}
    catch{if(!allowed()||view.hidden)return;if(field){field.focus();field.select();}status(field?"Hãy dùng lệnh Sao chép của thiết bị để sao chép phần đã chọn.":"Không thể sao chép tự động. Hãy ghi lại số điện thoại hiển thị.");}
  }
  function validateCurrent(){if(!allowed()||view.hidden)return false;if(mode.value==="student"){const previous=fingerprint();snapshot=getData();if(!currentStudent()||fingerprint()!==previous){reloadStudents("");clearDraft();status("Hồ sơ hoặc số điện thoại đã thay đổi. Vui lòng kiểm tra lại người nhận.");return false;}}return true;}
  copy.addEventListener("click",()=>{if(validateCurrent()&&!copy.disabled&&generatedFor===fingerprint())void copyValue(draft.value,draft,"Đã sao chép nội dung · Chưa gửi.");});
  copyPhone.addEventListener("click",()=>{if(validateCurrent()&&target())void copyValue(target(),null,"Đã sao chép số điện thoại.");});
  open.addEventListener("click",()=>{if(!validateCurrent()||open.disabled||generatedFor!==fingerprint())return;const url=zaloContactUrl(target());if(!url)return;const a=document.createElement("a");a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.referrerPolicy="no-referrer";a.click();status("Hãy kiểm tra người nhận, dán nội dung và xác nhận gửi trong Zalo.");});
  $("close").addEventListener("click",close);
  return {show,close,isOpen:()=>!view.hidden,update:()=>{if(!allowed()){if(!view.hidden)close();return;}if(!view.hidden&&mode.value==="student"){const old=student.value;snapshot=getData();reloadStudents(old);if(old!==student.value||generatedFor&&generatedFor!==fingerprint())clearDraft();else sync();}}};
}

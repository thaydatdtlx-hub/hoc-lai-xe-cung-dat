import {summarizeExamHistory,examHistoryPage} from "./exam-history.js";
import {summarizeStudentExam,renderStudentExamProfile} from "./student-exam-profile.js";
import "./student-exam-profile.css";
import {mountExamWorkCenter} from "./exam-operations-ui.js";
import {authenticateUnified,managerLoginIdentity,loginDestination,restoredLearnerDestination,isStoredManager,isDefinitiveSessionError} from "./login-flow.js";
import {requestedNoticeId,withNoticeDestination,consumeRequestedNotice,findOwnedNotice,installedAppContext,defaultRemember} from "./mobile-app-entry.js";
import {hydrateDashboard} from "./dashboard-startup.js";
import {embedScheduleInNotes,parseScheduleFromNotes,stripScheduleFromNotes,SCHEDULE_FIELDS} from "./schedule-data.js";
import {studentRpc as assistantReadRpc} from "./student-rpc-client.js";
import {managerNotifications,markNoticesRead,readNoticeIds} from "./account-notifications.js";
import {installAdminNoticeCenter,createLegacyNoticeViewer} from "./notice-v5.js";
import {analyzeStudentImport,importSummary} from "./import-dedup.js";
import {openPaymentReceipt,paymentMethodLabel} from "./payment-receipt.js";
import {attendanceStatusLabel,attendanceSummary,attendanceTypeLabel,calculateAttendanceMinutes,formatAttendanceDuration} from "./attendance-utils.js";
import {buildEarlyWarnings,earlyWarningSummary,EARLY_WARNING_LEVELS} from "./early-warning-utils.js";

const SUPABASE_URL="https://pkzxkvcncipfszeukpwu.supabase.co";
const SUPABASE_KEY="sb_publishable_rrQ2fAG7ZpIKizN3-tss1w_4xPxq3Vo";
const $=id=>document.getElementById(id);
let token=localStorage.getItem("hv_token")||sessionStorage.getItem("hv_token")||"",authKind=localStorage.getItem("hv_auth_kind")||sessionStorage.getItem("hv_auth_kind")||"",me=null,students=[],users=[],studentAccounts=[],publicTheoryAccounts=[],trainingRequests=[],theoryProgress=[],deletedStudents=[],auditLogs=[],paymentHistory=[],attendanceRecords=[],attendanceViewRecords=[],adminReportRows=[],earlyWarnings=[],accountNotices=[],serverNotices=[],notificationTargets=[],studentAccountsReady=false,publicTheoryAccountsReady=false,theoryProgressReady=false,operationsReady=false,paymentsReady=false,attendanceReady=false,selectedStudentAccount=null,forcePasswordChange=false,currentPhoto="",statFilter="all",theorySummaryFilter="active",warningFilter="all",notificationFilter="all",notificationTimer=null,excelPreviewFile=null,excelPreviewUrl="",excelImportResolve=null;

async function rpc(fn,body={}){
  const r=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`,{method:"POST",headers:{apikey:SUPABASE_KEY,"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data=await r.json().catch(()=>null);
  if(!r.ok){const error=new Error(data?.message||data?.details||data?.error||"Không thể kết nối máy chủ");error.status=r.status;throw error}
  return data;
}
async function recordAudit(action,entityType="system",entityId="",entityLabel="",details={}){
  try{await rpc("app_record_audit",{p_token:token,p_action:action,p_entity_type:entityType,p_entity_id:String(entityId||""),p_entity_label:entityLabel||"",p_details:details})}catch{}
}
function busy(on){$("loading").classList.toggle("hidden",!on)}
function toast(s){$("toast").textContent=s;$("toast").classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>$("toast").classList.remove("show"),2800)}
function errText(err){return err?.message||"Có lỗi xảy ra. Vui lòng thử lại."}
function normalize(s){return String(s??"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d")}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]))}
function fixNoticeText(value){return String(value??"").replace(/\bng(?:à6|á6)(?=\s+\d{2}\/\d{2}\/\d{4})/giu,"ngày")}
function money(n){return new Intl.NumberFormat("vi-VN").format(Number(n||0))+" ₫"}
function toNumber(v){return Number(String(v??0).replace(/[^0-9-]/g,""))||0}
function dateTime(value){
  if(!value)return"Chưa có hoạt động";
  const parsed=new Date(value);if(Number.isNaN(parsed.valueOf()))return String(value);
  return new Intl.DateTimeFormat("vi-VN",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(parsed);
}
function dateOnly(value){
  if(!value)return"";
  const match=String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(match)return`${match[3]}/${match[2]}/${match[1]}`;
  const parsed=new Date(value);
  return Number.isNaN(parsed.valueOf())?String(value):new Intl.DateTimeFormat("vi-VN",{day:"2-digit",month:"2-digit",year:"numeric"}).format(parsed);
}
function dateRange(start,end){
  if(!start&&!end)return"";
  if(start&&end)return`${dateOnly(start)} – ${dateOnly(end)}`;
  return start?`Từ ${dateOnly(start)}`:`Đến ${dateOnly(end)}`;
}
function theoryDuration(seconds){
  const value=Math.max(0,Number(seconds)||0),minutes=Math.floor(value/60),rest=value%60;
  return `${minutes}:${String(rest).padStart(2,"0")}`;
}
function isExamPassed(value){const status=normalize(value);return status.includes("da dau")||status.includes("da nhan bang")}
function progressTone(v){const n=normalize(v);if(n.includes("thi rot"))return"fail";if(n.includes("dang"))return"doing";if(n.includes("da hoan thanh")||isExamPassed(n))return"done";return"pending"}
const studentExamRows=new Map();
let examRowsFetchedAt=0,examRowsFetchPending=null,examRowsGeneration=0;
let examWorkCenter=null,examWorkReadyToken="",examWorkReadError=false;
function examProgress(s,type){
  const records=studentExamRows.get(String(s.id));
  if(!records){
    const status=s[type==="graduation"?"graduation_status":"exam_status"]||(type==="graduation"?"Chưa hoàn thành":"Chưa thi sát hạch");
    return {label:status,tone:progressTone(status),date:""};
  }
  const summary=summarizeStudentExam(s,type,records);
  return {label:summary.label,tone:summary.tone==="warning"?"doing":summary.tone,date:summary.passDate||summary.nextDate||""};
}
function progressHtml(s){
  // Hạng A1/A (xe máy) chỉ theo dõi kỳ sát hạch. Tuyệt đối không hiển thị
  // ONLINE, CABIN, DAT hoặc TỐT NGHIỆP vốn dành cho đào tạo ô tô.
  const exam=examProgress(s,"exam"),graduation=examProgress(s,"graduation");
  if(isMotorcycleLicense(s.license_class)){
    return `<div class="progress-list progress-list--motorcycle"><span class="progress-chip ${exam.tone}"><b>Sát hạch</b><span>${esc(exam.label)}${exam.date?`<small>${esc(exam.date)}</small>`:""}</span></span></div>`;
  }
  const dates=(parseScheduleFromNotes(s.notes)||{}).dates||{},onlineDates=dateRange(dates.online_start,dates.online_end);
  return `<div class="progress-list"><span class="progress-chip ${progressTone(s.online_status)}"><b>Online</b><span>${esc(s.online_status||"Chưa hoàn thành")}${onlineDates?`<small>${esc(onlineDates)}</small>`:""}</span></span><span class="progress-chip ${progressTone(s.cabin_status)}"><b>Cabin</b>${esc(s.cabin_status||"Chưa hoàn thành")}</span><span class="progress-chip ${progressTone(s.dat_status)}"><b>DAT</b>${esc(s.dat_status||"Chưa thực hiện")}</span><span class="progress-chip ${graduation.tone}"><b>Tốt nghiệp</b><span>${esc(graduation.label)}${graduation.date?`<small>${esc(graduation.date)}</small>`:""}</span></span><span class="progress-chip ${exam.tone}"><b>Sát hạch</b><span>${esc(exam.label)}${exam.date?`<small>${esc(exam.date)}</small>`:""}</span></span></div>`;
}

let assistantStudentsReady=false,assistantScheduleCache=null,assistantSchedulePending=null,assistantPaymentCache=null;
let startupHydrating=false;
async function refreshAssistantSchedule(){
  if(!token||me?.role!=="admin"||me?.force_change_password)return false;
  if(assistantScheduleCache&&Date.now()-assistantScheduleCache.fetchedAt<30000)return true;
  if(assistantSchedulePending)return assistantSchedulePending;
  const activeToken=token,read=(fn,extra={})=>assistantReadRpc(fn,{p_token:activeToken,...extra},{proxyTimeoutMs:6500,directTimeoutMs:4500});
  const task=Promise.allSettled([
    read("app_list_training_sessions",{p_student_id:null}),
    read("app_list_exam_schedule_attempts",{p_student_id:null}),
    read("app_list_training_slots",{p_session_type:null}),
    read("app_list_training_requests",{p_student_id:null})
  ]).then(results=>{
    if(token!==activeToken||me?.role!=="admin")return false;
    const values=results.map(result=>result.status==="fulfilled"&&Array.isArray(result.value)?result.value:null);
    assistantScheduleCache={sessions:values[0],exams:values[1],slots:values[2],requests:values[3],fetchedAt:Date.now()};
    return true;
  }).finally(()=>{if(assistantSchedulePending===task)assistantSchedulePending=null});
  assistantSchedulePending=task;return task;
}
function publishAdminAssistantContext(){
  if(me?.role!=="admin")return;
  // Keep the launcher available on touch devices without preparing all student data at startup.
  window.__THAY_DAT_ADMIN_ASSISTANT_REFRESH__=async({schedule=false,finance=false}={})=>{
    if(!token||me?.role!=="admin"||me?.force_change_password)return;
    const activeToken=token,tasks=[];
    if(schedule)tasks.push(refreshAssistantSchedule());
    if(finance)tasks.push(assistantReadRpc("app_list_student_payments",{p_token:activeToken,p_student_id:null},{proxyTimeoutMs:6500,directTimeoutMs:4500}).then(rows=>{
      if(token===activeToken&&me?.role==="admin")assistantPaymentCache=Array.isArray(rows)?rows:null;
    }).catch(()=>{if(token===activeToken)assistantPaymentCache=null}));
    await Promise.allSettled(tasks);
  };
  window.__THAY_DAT_ADMIN_ASSISTANT_CONTEXT__=(metadataOnly=false)=>{
    if(!token||me?.role!=="admin"||me?.force_change_password)return null;
    if(metadataOnly)return {role:"admin"};
    if(!assistantStudentsReady)return {role:"admin",students:null};
  const theoryByStudent=new Map(theoryProgress.map(item=>[String(item.student_id),item]));
  const warningsByStudent=new Map();
  for(const warning of earlyWarnings){
    const key=String(warning.student_id),items=warningsByStudent.get(key)||[];
    items.push({id:warning.id,type:warning.type,severity:warning.severity,title:warning.title,detail:warning.detail});warningsByStudent.set(key,items);
  }
  const now=Date.now();
  const rows=students.map(student=>{
    const theory=theoryByStudent.get(String(student.id))||{};
    const records=attendanceRecords.filter(item=>String(item.student_id)===String(student.id));
    const attendance=attendanceSummary(records);
    const account=studentAccounts.find(item=>String(item.student_id)===String(student.id));
    const schedule=parseScheduleFromNotes(student.notes||"")||{dates:{},locations:{}};
    const scheduleEntries=Object.entries(schedule.dates||{}).filter(([type])=>SCHEDULE_FIELDS.some(f=>f.key===type)&&(!isMotorcycleLicense(student.license_class)||type==="exam")).map(([type,date])=>({type,date,location:schedule.locations?.[type]||""})).filter(item=>Number.isFinite(new Date(item.date).valueOf()));
    const upcoming=scheduleEntries.filter(item=>new Date(item.date).valueOf()>=now).sort((a,b)=>new Date(a.date)-new Date(b.date));
    return{
      id:String(student.id),name:student.name||"Chưa có tên",studentCode:student.student_code||"",phone:student.phone||"",cccd:student.cccd||"",course:student.course||"",licenseClass:student.license_class||"",address:student.address||"",profileStatus:student.profile_status||"",onlineStatus:student.online_status||"",cabinStatus:student.cabin_status||"",datStatus:student.dat_status||"",graduationStatus:student.graduation_status||"",examStatus:student.exam_status||"",tuitionTotal:Number(student.tuition_total)||0,paid:Number(student.paid)||0,debt:Math.max(0,(Number(student.tuition_total)||0)-(Number(student.paid)||0)),account:account?{username:account.username||"",active:Boolean(account.active)}:null,
      theory:{answered:Number(theory.answered_count)||0,correct:Number(theory.correct_count)||0,exams:Number(theory.exam_count)||0,passedExams:Number(theory.passed_exam_count)||0,bestScore:Number(theory.best_score)||0,bestTotal:Number(theory.best_total)||0,lastActivity:theory.last_activity||theory.latest_exam?.submitted_at||""},
      attendance:{sessions:attendance.sessions||0,present:attendance.present||0,absent:attendance.absent||0,excused:attendance.excused||0,actualMinutes:attendance.actualMinutes||0,rate:attendance.rate||0},
      warnings:warningsByStudent.get(String(student.id))||[],upcoming,scheduleEntries
    };
  });
  return {role:"admin",adminName:me.username||"Admin",updatedAt:new Date().toISOString(),students:rows,scope:$("ownerFilter")?.value?"Học viên theo bộ lọc nhân viên":"Toàn bộ hồ sơ đang hiển thị",scheduleData:assistantScheduleCache,readiness:{payments:paymentsReady,attendance:attendanceReady,theory:theoryProgressReady},payments:Array.isArray(assistantPaymentCache)?assistantPaymentCache.filter(item=>!item.voided_at).map(item=>({date:item.payment_date,amount:Number(item.amount)||0,studentId:String(item.student_id)})):null,warnings:earlyWarnings.map(item=>({id:item.id,studentId:String(item.student_id),studentName:item.student_name,studentCode:item.student_code,type:item.type,severity:item.severity,title:item.title,detail:item.detail}))};
  };
  window.__THAY_DAT_ADMIN_ASSISTANT_ACTION__=(action,studentId="")=>{
    if(!token||me?.role!=="admin"||me?.force_change_password)return false;
    if(action==="warnings"){const button=$("warningViewAll");if(!button||button.classList.contains("hidden"))return false;button.click();return true}
    if(action==="schedule"){location.href="/lich-dao-tao.html";return true}
    const student=students.find(item=>String(item.id)===String(studentId));if(!student)return false;
    if(action==="profile")openStudent(student);
    else if(action==="payment")openPaymentLedger(student);
    else if(action==="theory")openTheoryDetail(student);
    else if(action==="attendance")openAttendance(student);
    else return false;
    return true;
  };
  window.__THAY_DAT_ADMIN_ASSISTANT_NOTICE__=async draft=>{
    if(!token||me?.role!=="admin"||me?.force_change_password||!draft||!assistantNoticeCenter?.prepare)return false;
    const current=new Map(students.map(s=>[String(s.id),s]));
    if(!Array.isArray(draft.ids)||!draft.ids.length||draft.ids.some(id=>!current.has(String(id))))return false;
    if(draft.kind==="passed"&&draft.ids.some(id=>!isExamPassed(current.get(String(id)).exam_status)))return false;
    if(draft.kind==="fee"&&draft.ids.some(id=>Number(current.get(String(id)).tuition_total||0)<=Number(current.get(String(id)).paid||0)))return false;
    return assistantNoticeCenter.prepare(draft);
  };
  window.dispatchEvent(new CustomEvent("thaydat:admin-context"));
}

async function boot(freshManager=null){
  if(!token)return showLogin();
  try{
    // A stored learner kind is only a routing hint. The destination still
    // validates the token via app_student_me before showing protected data.
    const restoredDestination=restoredLearnerDestination(authKind,token);
    if(restoredDestination)return location.replace(withNoticeDestination(restoredDestination));
    if(authKind==="student"||authKind==="public_theory"){
      me=await rpc("app_student_me",{p_token:token});
      authKind=me.role==="public_theory"?"public_theory":"student";
      return location.replace(withNoticeDestination(authKind==="public_theory"?"/600-cau-hoi.html":"/hoc-vien.html"));
    }
    // Only a fresh, complete identity returned by the successful login RPC may
    // bypass a second app_me call. Restored sessions still require validation.
    if(freshManager)me=freshManager;
    else try{me=await rpc("app_me",{p_token:token})}
    catch(error){
      // A known manager token cannot be a learner token. Keep the legacy
      // fallback for sessions with an unknown account kind only.
      if(isStoredManager(authKind,token))throw error;
      me=await rpc("app_student_me",{p_token:token});
      authKind=me.role==="public_theory"?"public_theory":"student";
      return location.replace(withNoticeDestination(authKind==="public_theory"?"/600-cau-hoi.html":"/hoc-vien.html"));
    }
    if(!me?.id)throw new Error("Máy chủ chưa xác nhận được phiên đăng nhập.");
    authKind="manager";
    startupHydrating=true;
    showApp();
    await nextPaint();
    await loadDashboardStartup();
    notificationTimer=setInterval(async()=>{
      if(document.visibilityState!=="visible")return;
      await loadServerNotifications();renderAccountNotifications();
    },60000);
    if(me.force_change_password)openForcedPassword();else await openRequestedManagerNotice();
    window.dispatchEvent(new CustomEvent("hv-auth-ready"));
  }catch(err){
    // A failed network request is not a server-side session revocation.
    if(isDefinitiveSessionError(err)){clearAuth();showLogin();$("loginError").textContent=errText(err)}
    else {showLogin();showSessionRetry(err)}
  }
}
function showSessionRetry(error){
  const msg=$("loginError");msg.textContent="Chưa kết nối được máy chủ. Phiên đăng nhập vẫn được giữ. "+errText(error);
  let button=$("retrySavedSession");if(!button){button=document.createElement("button");button.id="retrySavedSession";button.type="button";button.className="primary";button.style.cssText="width:100%;min-height:44px;margin:4px 0 8px;background:#e9f2ff;color:#104c88;border:1px solid #c9def6";button.textContent="Thử kết nối lại";msg.after(button);button.onclick=()=>{button.disabled=true;location.reload()}}
}
function clearAuth(){for(const store of [localStorage,sessionStorage]){store.removeItem("hv_token");store.removeItem("hv_auth_kind")}token="";authKind="";startupHydrating=false;assistantStudentsReady=false;assistantScheduleCache=null;assistantSchedulePending=null;assistantPaymentCache=null;delete window.__THAY_DAT_ADMIN_ASSISTANT_REFRESH__;delete window.__THAY_DAT_ADMIN_ASSISTANT_CONTEXT__;delete window.__THAY_DAT_ADMIN_ASSISTANT_ACTION__;delete window.__THAY_DAT_ADMIN_ASSISTANT_NOTICE__;window.dispatchEvent(new CustomEvent("thaydat:admin-context"))}
function saveAuth(remember){for(const store of [localStorage,sessionStorage]){store.removeItem("hv_token");store.removeItem("hv_auth_kind")}const store=remember?localStorage:sessionStorage;store.setItem("hv_token",token);store.setItem("hv_auth_kind",authKind)}
function releaseAuthFirstPaint(){document.documentElement.classList.remove("auth-restoring")}
function showLogin(){
  const login=$("login"),app=$("app");
  login.hidden=false;login.removeAttribute("aria-hidden");login.style.removeProperty("display");login.classList.remove("hidden");
  app.classList.add("hidden");app.hidden=true;releaseAuthFirstPaint();
}
function showApp(){
  const login=$("login"),app=$("app");
  login.classList.add("hidden");login.hidden=true;login.setAttribute("aria-hidden","true");login.style.setProperty("display","none","important");
  app.hidden=false;app.classList.remove("hidden");app.removeAttribute("aria-hidden");app.style.removeProperty("display");releaseAuthFirstPaint();
  $("accountName").textContent=me.role==="admin"?`${me.username} · Admin`:me.username;
  document.body.classList.toggle("staff-only-view",me.role!=="admin");
  const staffFields=["onlineStatus","onlineStart","onlineEnd","cabinStatus","datStatus","graduationStatus","examStatus","tuitionTotal","paid"];
  for(const id of staffFields){
    const field=$(id)?.closest("label");
    if(field)field.classList.toggle("staff-restricted-field",me.role!=="admin");
  }
  document.querySelectorAll(".admin-only").forEach(x=>x.classList.toggle("hidden",me.role!=="admin"));
  $("ownerFilter").classList.toggle("hidden",me.role!=="admin");
  $("studentOwnerWrap").classList.toggle("hidden",me.role!=="admin");
  publishAdminAssistantContext();
}
function nextPaint(){return new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)))}

$("loginForm").onsubmit=async e=>{
  e.preventDefault();$("retrySavedSession")?.remove();$("loginError").textContent="";$("loginBtn").disabled=true;$("loginBtn").setAttribute("aria-busy","true");$("loginBtn").querySelector("span").textContent="Đang đăng nhập…";
  try{
    const username=$("username").value.trim(),remember=$("rememberLogin").checked;
    const result=await authenticateUnified(username,$("password").value,rpc);
    token=result.token;authKind=result.kind;saveAuth(remember);localStorage.setItem("hv_remember_preference",remember?"yes":"no");
    if(remember)localStorage.setItem("hv_saved_user",username);else localStorage.removeItem("hv_saved_user");
    const destination=withNoticeDestination(loginDestination(authKind));
    // The learner/theory page validates the token itself before loading data.
    // Do not repeat app_student_me here after a successful login.
    if(destination)return location.replace(destination);
    await boot(managerLoginIdentity(result));
  }
  catch(err){$("loginError").textContent=errText(err)}
  finally{$("loginBtn").disabled=false;$("loginBtn").removeAttribute("aria-busy");$("loginBtn").querySelector("span").textContent="Đăng nhập"}
};
$("openPublicRegisterBtn").onclick=()=>{
  $("publicRegisterError").textContent="";
  $("publicRegisterDialog").showModal();
  setTimeout(()=>$("publicRegisterName").focus(),50);
};
$("publicRegisterForm").onsubmit=async event=>{
  event.preventDefault();
  $("publicRegisterError").textContent="";
  const password=$("publicRegisterPassword").value;
  if(password!==$("publicRegisterConfirm").value){
    $("publicRegisterError").textContent="Hai lần nhập mật khẩu chưa giống nhau.";
    return;
  }
  const button=$("publicRegisterSubmit");
  button.disabled=true;button.textContent="Đang tạo tài khoản…";
  try{
    const result=await rpc("app_public_theory_register",{
      p_full_name:$("publicRegisterName").value.trim(),
      p_phone:$("publicRegisterPhone").value.trim(),
      p_username:$("publicRegisterUsername").value.trim().toLowerCase(),
      p_password:password
    });
    token=result.token;authKind="public_theory";
    saveAuth($("publicRegisterRemember").checked);
    location.replace("/600-cau-hoi.html");
  }catch(error){
    const message=errText(error);
    $("publicRegisterError").textContent=/app_public_theory_register|schema cache|PGRST202/i.test(message)
      ?"Tính năng đăng ký đang được quản trị viên kích hoạt. Vui lòng thử lại sau."
      :message;
  }finally{button.disabled=false;button.textContent="Tạo tài khoản & bắt đầu học"}
};
$("logoutBtn").onclick=async()=>{busy(true);try{await window.hvDisablePhonePush?.(token)}catch{}try{await rpc("app_logout",{p_token:token})}catch{}consumeRequestedNotice();clearAuth();location.reload()};

async function loadStudentList(){
  const rows=await rpc("app_list_students",{p_token:token,p_owner_id:me.role==="admin"?($("ownerFilter").value||null):null})||[];
  if(!Array.isArray(rows))throw new Error("Dữ liệu học viên không hợp lệ. Vui lòng tải lại trang.");
  students=rows;assistantStudentsReady=true;
}
async function loadStudentDetails(){
  const [requestsResult]=await Promise.allSettled([
    rpc("app_list_training_requests",{p_token:token,p_student_id:null}),
    me.role==="admin"?loadTheoryProgress():Promise.resolve(),
    loadServerNotifications()
  ]);
  if(requestsResult.status==="fulfilled")trainingRequests=requestsResult.value||[];
  else{
    const error=requestsResult.reason;
    if(!/app_list_training_requests|schema cache|PGRST202/i.test(error?.message||""))throw error;
    trainingRequests=[];
  }
  const requestsByStudent=new Map();
  for(const request of trainingRequests){
    const key=String(request.student_id),items=requestsByStudent.get(key)||[];
    items.push(request);requestsByStudent.set(key,items);
  }
  students.forEach(student=>student.training_requests=requestsByStudent.get(String(student.id))||[]);
}
function checkStudentProgressSchema(){
  if(me.role==="admin"&&students.length&&!Object.prototype.hasOwnProperty.call(students[0],"online_status")&&!sessionStorage.getItem("progress_sql_warning")){sessionStorage.setItem("progress_sql_warning","1");alert("Cơ sở dữ liệu chưa có đủ các mục tiến độ. Admin cần chạy file CAP-NHAT-TIEN-DO.sql trong Supabase SQL Editor.")}
}
async function loadStudents(){
  try{
    await loadStudentList();await nextPaint();await loadStudentDetails();
    safeRender("renderStudents-final",renderStudents);checkStudentProgressSchema();void refreshExamRowsForRoster(true);
  }catch(err){toast(errText(err))}
}
// Fetch only the trash count shown on the dashboard, not 250 audit records.
// Opening Operations still loads the complete current trash and audit data.
async function loadTrashCounter(){
  try{
    const rows=await rpc("app_list_deleted_students",{p_token:token})||[];
    if(operationsReady)return;
    const count=Array.isArray(rows)?rows.length:0;
    $("trashToolbarCount").textContent=count?count+" hồ sơ có thể khôi phục":"An toàn dữ liệu";
  }catch{}
}
async function loadDashboardStartup(){
  const admin=me.role==="admin";
  let listLoaded=false;
  try{
    const {secondary}=await hydrateDashboard({
      loadCore:loadStudentList,
      // Manager roster/account state and the payment feature remain part of
      // the first phase so editing/import cannot use an unverified paid field.
      critical:admin?[loadUsers,loadStudentAccounts,loadPaymentFeature]:[],
      onPrimaryReady:results=>{
        listLoaded=results[0].status==="fulfilled";
        if(!listLoaded){toast(errText(results[0].reason));return}
        safeRender("renderStudents-first",()=>renderStudents({searchOnly:true}));
        safeRender("renderFinance-first",renderFinanceDashboard);
      },
      paint:nextPaint,
      extras:[()=>listLoaded?loadStudentDetails():Promise.resolve(),
        ...(admin?[loadAttendanceFeature,loadTrashCounter]:[])]
    });
    if(secondary[0]?.status==="rejected")toast(errText(secondary[0].reason));
  }finally{
    startupHydrating=false;
    if(listLoaded){safeRender("renderStudents-final",renderStudents);checkStudentProgressSchema();void refreshExamRowsForRoster()}
    else $("studentListNote").textContent="Chưa tải được danh sách học viên. Vui lòng tải lại trang.";
  }
  // Public theory accounts and the complete audit log are loaded on demand
  // by their existing dialog actions. They are not needed for the dashboard.
}
async function loadTheoryProgress(){
  try{
    theoryProgress=await rpc("app_admin_list_theory_progress",{p_token:token})||[];
    theoryProgressReady=true;
  }catch(error){
    theoryProgress=[];theoryProgressReady=false;
    const missing=/app_admin_list_theory_progress|schema cache|PGRST202/i.test(errText(error));
    if(!missing)toast(errText(error));
  }
}
function theoryFor(studentId){return theoryProgress.find(item=>String(item.student_id)===String(studentId))}
function theoryHasStarted(item){return Number(item?.answered_count)>0||Number(item?.exam_count)>0}
function theoryProgressHtml(student,account,item){
  if(startupHydrating&&(!studentAccountsReady||!theoryProgressReady))return '<div class="theory-table-empty">Đang đồng bộ dữ liệu…</div>';
  if(!account)return'<div class="theory-table-empty">Chưa có tài khoản học viên</div>';
  if(!theoryProgressReady)return'<div class="theory-table-empty warning">Cần cập nhật CSDL tiến độ</div>';
  const answered=Number(item?.answered_count)||0,correct=Number(item?.correct_count)||0,exams=Number(item?.exam_count)||0;
  const accuracy=answered?Math.round(correct/answered*100):0;
  const bankTotal=isMotorcycleLicense(student.license_class)?250:600;
  return `<div class="theory-table-progress">
    <div><strong>${answered}/${bankTotal} câu</strong><span>${answered?`${accuracy}% trả lời đúng`:"Chưa bắt đầu học"}</span></div>
    <div><strong>${exams} bài thi</strong><span>${item?.best_total?`Tốt nhất ${Number(item.best_score)||0}/${Number(item.best_total)||0}`:"Chưa có kết quả"}</span></div>
    <button type="button" data-theory-progress="${student.id}">Xem học & thi</button>
  </div>`;
}
function renderTheoryDashboard(){
  if(me?.role!=="admin")return;
  const active=theoryProgress.filter(theoryHasStarted).length;
  const exams=theoryProgress.reduce((sum,item)=>sum+(Number(item.exam_count)||0),0);
  const passed=theoryProgress.reduce((sum,item)=>sum+(Number(item.passed_exam_count)||0),0);
  $("theoryStudentsActive").textContent=active;
  $("theoryExamTotal").textContent=exams;
  $("theoryExamPassed").textContent=passed;
  $("theoryDatabaseNotice").classList.toggle("hidden",theoryProgressReady);
}
function theorySummaryItems(filter=theorySummaryFilter){
  return theoryProgress.filter(item=>filter==="active"?theoryHasStarted(item):filter==="exams"?Number(item.exam_count)>0:Number(item.passed_exam_count)>0);
}
function theoryStudentFromProgress(item){
  return students.find(student=>String(student.id)===String(item.student_id))||{id:item.student_id,name:item.student_name,student_code:item.student_code,license_class:item.license_class};
}
function renderTheorySummary(){
  const query=normalize($("theorySummarySearch").value),all=theorySummaryItems(),items=all.filter(item=>!query||normalize(`${item.student_name} ${item.student_code} ${item.account_username} ${item.license_class}`).includes(query));
  $("theorySummaryCount").textContent=`${items.length}/${all.length} học viên`;
  $("theorySummaryList").innerHTML=items.length?items.map(item=>{
    const answered=Number(item.answered_count)||0,correct=Number(item.correct_count)||0,exams=Number(item.exam_count)||0,passed=Number(item.passed_exam_count)||0,accuracy=answered?Math.round(correct/answered*100):0;
    const latest=item.last_activity||item.latest_exam?.submitted_at,best=item.best_total?`${Number(item.best_score)||0}/${Number(item.best_total)||0}`:"—";
    return `<article class="theory-summary-student">
      <div class="theory-summary-person"><span>${esc((item.student_name||"?").trim().charAt(0).toUpperCase())}</span><div><strong>${esc(item.student_name||"Chưa có tên")}</strong><small>${esc(item.student_code||"Chưa có mã")} · Hạng ${esc(item.license_class||"—")}</small><em>${item.account_username?`@${esc(item.account_username)}${item.account_active?" · Đang hoạt động":" · Đang khóa"}`:"Chưa có tài khoản học viên"}</em></div></div>
      <div class="theory-summary-progress"><span><small>Đã học</small><b>${answered}/600</b></span><span><small>Chính xác</small><b>${accuracy}%</b></span><span><small>Thi thử</small><b>${exams} bài</b></span><span><small>Đã đạt</small><b>${passed} bài</b></span></div>
      <div class="theory-summary-action"><span>Điểm tốt nhất: <b>${best}</b></span><small>Hoạt động gần nhất: ${esc(dateTime(latest))}</small><button type="button" data-theory-summary-detail="${item.student_id}">Xem học & thi</button></div>
    </article>`;
  }).join(""):'<div class="theory-summary-empty"><strong>Không có học viên phù hợp</strong><span>Thử đổi từ khóa tìm kiếm hoặc chọn một ô thống kê khác.</span></div>';
}
function openTheorySummary(filter){
  if(me?.role!=="admin")return;
  if(!theoryProgressReady)return toast("Cần cập nhật CSDL tiến độ 600 câu trước.");
  theorySummaryFilter=filter;
  const items=theorySummaryItems(filter),examTotal=items.reduce((sum,item)=>sum+(Number(item.exam_count)||0),0),passedTotal=items.reduce((sum,item)=>sum+(Number(item.passed_exam_count)||0),0);
  const labels={active:["Học viên đã bắt đầu học",`${items.length} học viên đã có dữ liệu học hoặc thi thử`],exams:["Học viên đã thi thử",`${examTotal} lượt thi từ ${items.length} học viên`],passed:["Học viên có bài thi đạt",`${passedTotal} bài thi đạt từ ${items.length} học viên`]};
  $("theorySummaryTitle").textContent=labels[filter][0];$("theorySummaryMeta").textContent=labels[filter][1];$("theorySummarySearch").value="";$("theorySummaryError").textContent="";
  renderTheorySummary();$("theorySummaryDialog").showModal();setTimeout(()=>$("theorySummarySearch").focus(),50);
}
document.querySelectorAll("[data-theory-summary]").forEach(card=>card.onclick=()=>openTheorySummary(card.dataset.theorySummary));
$("theorySummarySearch").oninput=renderTheorySummary;
$("theorySummaryList").onclick=event=>{
  const button=event.target.closest("[data-theory-summary-detail]");if(!button)return;
  const item=theoryFor(button.dataset.theorySummaryDetail);if(!item)return;
  $("theorySummaryDialog").close();openTheoryDetail(theoryStudentFromProgress(item));
};
const auditLabels={
  exam_result_batch_updated:"Cập nhật kết quả thi hàng loạt",
  student_created:"Đã tạo hồ sơ học viên",student_updated:"Đã cập nhật hồ sơ học viên",student_moved_to_trash:"Đã chuyển học viên vào thùng rác",student_restored:"Đã khôi phục học viên",student_deleted_permanently:"Đã xóa vĩnh viễn học viên",
  manager_created:"Đã tạo tài khoản quản lý",manager_status_changed:"Đã đổi trạng thái tài khoản quản lý",manager_password_reset:"Đã đặt lại mật khẩu quản lý",
  student_account_created:"Đã tạo tài khoản học viên",student_account_status_changed:"Đã đổi trạng thái tài khoản học viên",student_password_reset:"Đã đặt lại mật khẩu học viên",
  public_account_status_changed:"Đã đổi trạng thái người học bên ngoài",public_password_reset:"Đã đặt lại mật khẩu người học bên ngoài",public_account_deleted:"Đã xóa người học bên ngoài",
  excel_import:"Đã nhập dữ liệu từ Excel",excel_export:"Đã xuất dữ liệu Excel",schedule_changed:"Đã cập nhật lịch đào tạo",
  attendance_created:"Đã ghi nhận điểm danh",attendance_updated:"Đã sửa bản điểm danh",attendance_deleted:"Đã xóa bản điểm danh",admin_report_export:"Đã xuất báo cáo Admin"
};
function auditLabel(log){return auditLabels[log.action]||String(log.action||"Thao tác hệ thống").replaceAll("_"," ")}
function renderDeletedStudents(){
  const query=normalize($("trashSearch").value),items=deletedStudents.filter(item=>!query||normalize(`${item.name} ${item.student_code} ${item.phone} ${item.course}`).includes(query));
  $("deletedStudentCount").textContent=`${deletedStudents.length} học viên`;$("trashToolbarCount").textContent=deletedStudents.length?`${deletedStudents.length} hồ sơ có thể khôi phục`:"An toàn dữ liệu";
  $("deletedStudentList").innerHTML=items.length?items.map(item=>`<article class="deleted-student-card">
    <div class="deleted-student-main"><span>${esc((item.name||"?").trim().charAt(0).toUpperCase())}</span><div><strong>${esc(item.name||"Chưa có tên")}</strong><small>${esc(item.student_code||"Chưa có mã")} · ${esc(item.license_class||"Chưa có hạng")}</small><em>Xóa lúc ${esc(dateTime(item.deleted_at))} bởi ${esc(item.deleted_by_username||"Tài khoản hệ thống")}</em></div></div>
    <div class="deleted-student-meta"><span>${esc(item.phone||"Chưa có số điện thoại")}</span><span>${esc(item.course||"Chưa có khóa học")}</span><span>Còn nợ ${money(Math.max(0,(Number(item.tuition_total)||0)-(Number(item.paid)||0)))}</span></div>
    <div class="deleted-student-actions"><button type="button" data-restore-student="${item.id}">Khôi phục</button><button class="danger" type="button" data-permanent-delete="${item.id}">Xóa vĩnh viễn</button></div>
  </article>`).join(""):'<div class="operations-empty"><strong>Thùng rác đang trống</strong><span>Học viên bị xóa sẽ xuất hiện tại đây để Admin có thể khôi phục.</span></div>';
}
function renderAuditLogs(){
  const query=normalize($("auditSearch").value),items=auditLogs.filter(log=>!query||normalize(`${log.actor_username} ${log.entity_label} ${auditLabel(log)} ${JSON.stringify(log.details||{})}`).includes(query));
  $("auditLogCount").textContent=`${auditLogs.length} thao tác`;
  $("auditLogList").innerHTML=items.length?items.map(log=>`<article class="audit-log-card"><span class="audit-log-dot" aria-hidden="true"></span><div><strong>${esc(auditLabel(log))}</strong><small>${esc(log.entity_label||"Hệ thống")}</small><em>${esc(log.actor_username||"Tài khoản hệ thống")} · ${esc(dateTime(log.created_at))}</em></div></article>`).join(""):'<div class="operations-empty"><strong>Chưa có nhật ký phù hợp</strong><span>Các thao tác mới sẽ tự động được ghi lại tại đây.</span></div>';
}
async function loadOperations(){
  $("operationsError").textContent="";
  try{
    [deletedStudents,auditLogs]=await Promise.all([
      rpc("app_list_deleted_students",{p_token:token}),
      rpc("app_list_audit_logs",{p_token:token,p_limit:250})
    ]);
    deletedStudents=Array.isArray(deletedStudents)?deletedStudents:[];auditLogs=Array.isArray(auditLogs)?auditLogs:[];operationsReady=true;
    $("operationsSetupNotice").classList.add("hidden");renderDeletedStudents();renderAuditLogs();
  }catch(error){
    operationsReady=false;deletedStudents=[];auditLogs=[];renderDeletedStudents();renderAuditLogs();
    const missing=/app_list_deleted_students|app_list_audit_logs|schema cache|PGRST202/i.test(errText(error));
    $("operationsSetupNotice").classList.toggle("hidden",!missing);if(!missing)$("operationsError").textContent=errText(error);
  }
}
$("operationsBtn").onclick=async()=>{
  if(startupHydrating)return toast("Đang đồng bộ dữ liệu. Vui lòng chờ giây lát.");
  $("trashSearch").value="";$("auditSearch").value="";$("operationsDialog").showModal();busy(true);try{await loadOperations()}finally{busy(false)}
};
$("refreshOperationsBtn").onclick=async()=>{busy(true);try{await loadOperations();toast("Đã làm mới dữ liệu an toàn")}finally{busy(false)}};
$("trashSearch").oninput=renderDeletedStudents;$("auditSearch").oninput=renderAuditLogs;
$("deletedStudentList").onclick=async event=>{
  const button=event.target.closest("button"),restoreId=button?.dataset.restoreStudent,deleteId=button?.dataset.permanentDelete,id=restoreId||deleteId;if(!id)return;
  const item=deletedStudents.find(student=>String(student.id)===String(id));if(!item)return;
  if(deleteId&&!confirm(`Xóa vĩnh viễn “${item.name}”? Toàn bộ hồ sơ, lịch học và tiến độ 600 câu sẽ không thể khôi phục.`))return;
  button.disabled=true;busy(true);
  try{
    await rpc(restoreId?"app_restore_student":"app_permanently_delete_student",{p_token:token,p_student_id:id});
    toast(restoreId?`Đã khôi phục ${item.name}`:`Đã xóa vĩnh viễn ${item.name}`);await Promise.all([loadOperations(),loadStudents(),loadStudentAccounts()]);
  }catch(error){$("operationsError").textContent=errText(error)}finally{button.disabled=false;busy(false)}
};
async function loadServerNotifications(){
  try{
    const rows=await rpc("app_list_notifications",{p_token:token})||[];
    serverNotices=rows.map(notice=>({...notice,title:fixNoticeText(notice.title),body:fixNoticeText(notice.body),id:`server-${notice.id}`,server_id:String(notice.id)}));return true;
  }catch(error){
    serverNotices=[];return false;
  }
}
function isNoticeRead(notice,read){return notice.server_id?Boolean(notice.read_at):read.has(notice.id)}
const notificationCategoryLabels={general:"Hệ thống",schedule:"Lịch học",attendance:"Điểm danh",training:"Giờ học",theory:"Kết quả thi",finance:"Học phí",profile:"Hồ sơ"};
function notificationCategory(notice){
  if(notice.category&&notice.category!=="general")return notice.category;
  const text=normalize(`${notice.title} ${notice.body}`);
  if(text.includes("hoc phi")||text.includes("con no")||text.includes("da dong"))return"finance";
  if(text.includes("ho so")||text.includes("giay to"))return"profile";
  if(text.includes("diem danh")||text.includes("chuyen can")||text.includes("vang"))return"attendance";
  if(text.includes("gio thuc")||text.includes("thieu gio"))return"training";
  if(text.includes("thi thu")||text.includes("600 cau")||text.includes("diem liet")||text.includes("ket qua thi"))return"theory";
  if(text.includes("lich")||text.includes("ca hoc")||text.includes("duyet")||text.includes("dao tao"))return"schedule";
  return"general";
}
function noticeTime(notice){return notice.event_at||notice.created_at?dateTime(notice.event_at||notice.created_at):""}
function mergedAccountNotices(){
  const local=managerNotifications(students,me?.role||"user"),serverKeys=new Set(serverNotices.map(notice=>`${notice.title}|${notice.body}`));
  const summary=earlyWarningSummary(earlyWarnings),warningNotice=me?.role==="admin"&&summary.total?[{id:`early-warning-${summary.total}-${summary.critical}-${summary.high}`,category:"general",tone:summary.critical?"red":"orange",icon:"!",title:`${summary.students} học viên cần được hỗ trợ`,body:`${summary.critical} cảnh báo khẩn cấp · ${summary.high} ưu tiên cao · ${summary.total} nội dung cần xử lý.`,href:"/#earlyWarningDashboard",action:"Mở cảnh báo sớm"}]:[];
  return [...warningNotice,...serverNotices,...local.filter(notice=>!serverKeys.has(`${notice.title}|${notice.body}`))];
}
function safeRender(name,fn){
  try{return fn()}
  catch(error){console.error(`[${name}]`,error);return null}
}

function studentSearchText(student){
  return normalize([student.name,student.cccd,student.phone,student.student_code,student.course].join(" ")).replace(/\s+/g," ");
}
function studentSearchScore(student,query){
  const name=normalize(student.name).replace(/\s+/g," ");
  return name===query?0:name.startsWith(query)?1:name.includes(query)?2:3;
}
// Đặt kết quả ngay dưới toolbar theo luồng trang, không tạo lớp phủ.
function positionStudentQuickSearch(){
  const input=$("search"),panel=$("studentQuickSearch"),toolbar=input?.closest(".toolbar");
  if(!input||!panel||!toolbar)return;
  if(panel.parentElement!==toolbar.parentElement||panel.previousElementSibling!==toolbar){
    toolbar.insertAdjacentElement("afterend",panel);
  }
  panel.style.removeProperty("--quick-search-left");
  panel.style.removeProperty("--quick-search-width");
}
function renderStudentQuickSearch(query){
  const panel=$("studentQuickSearch");
  if(!panel)return;
  positionStudentQuickSearch();
  const input=$("search");
  if(!query||!me){
    panel.hidden=true;panel.replaceChildren();
    input.setAttribute("aria-expanded","false");
    return;
  }
  const matches=students.filter(s=>studentSearchText(s).includes(query)).sort((a,b)=>
    studentSearchScore(a,query)-studentSearchScore(b,query)||String(a.name||"").localeCompare(String(b.name||""),"vi")
  );
  const top=matches.slice(0,5);
  const cards=top.map(s=>{
    const id=esc(String(s.id));
    const words=String(s.name||"").trim().split(/\s+/).filter(Boolean);
    const initials=words.slice(-2).map(word=>word.charAt(0).toLocaleUpperCase("vi")).join("")||"HV";
    const total=Math.max(0,Number(s.tuition_total)||0),paid=Math.max(0,Number(s.paid)||0);
    const debt=Math.max(0,total-paid);
    const actions=[
      '<button type="button" class="primary-quick" data-quick-student-action="edit" data-student-id="'+id+'">Xem / Sửa hồ sơ</button>',
      me.role==="admin"?'<button type="button" data-quick-student-action="finance" data-student-id="'+id+'">Học phí / Phiếu thu</button>':"",
      me.role==="admin"?'<button type="button" data-quick-student-action="theory" data-student-id="'+id+'">Lý thuyết</button>':"",
      me.role==="admin"?'<button type="button" data-quick-student-action="attendance" data-student-id="'+id+'">Điểm danh</button>':""
    ].join("");
    return `<article class="quick-student-card">
      <div class="quick-student-top">
        <span class="quick-student-avatar" aria-hidden="true">${esc(initials)}</span>
        <div class="quick-student-name">
          <h3>${esc(s.name||"Chưa có tên")}</h3>
          <p>${esc(s.student_code||"Chưa có mã")} · ${esc(s.license_class||"Chưa có hạng")} · ${esc(s.course||"Chưa có khóa")}</p>
        </div>
        <span class="quick-student-status">${esc(s.profile_status||"Đã ghi nhận")}</span>
      </div>
      <dl class="quick-student-details">
        <div><dt>Ngày sinh</dt><dd>${esc(dateOnly(s.date_of_birth)||"—")}</dd></div>
        <div><dt>Điện thoại</dt><dd>${esc(s.phone||"—")}</dd></div>
        <div><dt>CCCD</dt><dd>${esc(s.cccd||"—")}</dd></div>
        ${me.role==="admin"?`<div><dt>Thi sát hạch</dt><dd>${esc(s.exam_status||"Chưa cập nhật")}</dd></div>`:""}
        <div class="quick-address"><dt>Địa chỉ</dt><dd>${esc(s.address||"—")}</dd></div>
      </dl>
      ${me.role==="admin"?`<div class="quick-student-fees" aria-label="Thông tin học phí">
        <div><small>Tổng học phí</small><strong>${money(total)}</strong></div>
        <div><small>Đã thu</small><strong>${money(paid)}</strong></div>
        <div class="quick-debt"><small>Còn lại</small><strong>${money(debt)}</strong></div>
      </div>`:""}
      <div class="quick-student-actions">${actions}</div>
    </article>`;
  }).join("");
  panel.innerHTML=`<div class="quick-search-head">
    <div><h2>Thông tin học viên</h2><p role="status">Tìm thấy ${matches.length} học viên phù hợp</p></div>
    <button type="button" class="quick-search-clear" data-quick-student-action="clear">Xóa tìm kiếm ×</button>
  </div>
  ${cards||'<div class="quick-search-empty">Không tìm thấy học viên phù hợp. Kiểm tra lại họ tên, mã hoặc số điện thoại.</div>'}
  ${matches.length>top.length?'<p class="quick-search-more">Đang hiển thị 5 kết quả gần nhất. Nhập cụ thể hơn để thu hẹp danh sách.</p>':""}`;
  if(cards){
    const div=panel.querySelector(".quick-student-card");
    if(div){
      const grid=document.createElement("div");
      grid.className="quick-search-grid";
      while(panel.querySelector(".quick-student-card"))grid.appendChild(panel.querySelector(".quick-student-card"));
      panel.querySelector(".quick-search-head").after(grid);
    }
  }
  panel.scrollTop=0;
  panel.hidden=false;
  input.setAttribute("aria-expanded","true");
}

function renderStudents({searchOnly=false}={}){
  const q=normalize($("search").value).replace(/\s+/g," ");
  renderStudentQuickSearch(q);
  const inStat=s=>statFilter==="all"||(statFilter==="learning"&&!isExamPassed(s.exam_status))||(statFilter==="debt"&&(Number(s.tuition_total)||0)>(Number(s.paid)||0));
  const rows=students.filter(s=>inStat(s)&&studentSearchText(s).includes(q));
  const accountsByStudent=new Map(studentAccounts.map(item=>[String(item.student_id),item]));
  const theoryByStudent=new Map(theoryProgress.map(item=>[String(item.student_id),item]));
  $("studentRows").innerHTML=rows.map(s=>{
    const account=accountsByStudent.get(String(s.id));
    const accountButton=me.role==="admin"&&studentAccountsReady?`<button class="student-account-btn ${account?.active?"is-active":""}" data-student-account="${s.id}">${account?`Tài khoản: ${esc(account.username)}`:"＋ Tạo tài khoản"}</button>`:"";
    return `<tr><td><div class="student-cell">${s.photo_data?`<img class="student-photo" loading="lazy" decoding="async" src="${s.photo_data}" alt="Ảnh ${esc(s.name)}">`:`<span class="student-photo empty-photo">Ảnh<br>3×4</span>`}<div><span class="student-name">${esc(s.name)}</span><span class="sub">${esc(s.student_code)}${s.owner_username?` · ${esc(s.owner_username)}`:""}</span>${account?`<span class="student-login-state ${account.active?"active":"locked"}">${account.active?"Có tài khoản học viên":"Tài khoản đang khóa"}</span>`:""}</div></div></td><td>${esc(s.license_class||"—")}<span class="sub">${esc(s.course||"Chưa có khóa")}</span></td><td>${esc(s.phone||"—")}</td>${me.role==="admin"?`<td>${progressHtml(s)}</td><td>${theoryProgressHtml(s,account,theoryByStudent.get(String(s.id)))}</td><td>${money(s.tuition_total)}<span class="sub">Đã thu ${money(s.paid)} · Còn ${money(Math.max(0,(s.tuition_total||0)-(s.paid||0)))}</span></td>`:""}<td><div class="row-actions">${accountButton}${me.role==="admin"?`<button class="attendance-row-btn" data-attendance-student="${s.id}">Điểm danh</button><button class="payment-row-btn" data-payment-student="${s.id}">Học phí / Phiếu thu</button>`:""}<button data-edit="${s.id}">Sửa</button>${me.role==="admin"&&s.photo_data?`<button data-download-photo="${s.id}">Tải ảnh</button>`:""}${me.role==="admin"?`<button class="danger" data-delete="${s.id}">Xóa</button>`:""}</div></td></tr>`;
  }).join("");
  $("empty").classList.toggle("hidden",rows.length>0);$("resultCount").textContent=`${rows.length} học viên`;
  $("totalStudents").textContent=students.length;
  $("learningStudents").textContent=students.filter(s=>!isExamPassed(s.exam_status)).length;
  $("debtStudents").textContent=students.filter(s=>(s.tuition_total||0)>(s.paid||0)).length;
  if(!searchOnly&&!startupHydrating){
  safeRender("renderTheoryDashboard",renderTheoryDashboard);
  safeRender("renderFinanceDashboard",renderFinanceDashboard);
  safeRender("renderAttendanceDashboard",renderAttendanceDashboard);
  safeRender("renderEarlyWarnings",renderEarlyWarnings);
  }
  const labels={all:["Danh sách tất cả học viên","Toàn bộ hồ sơ đang quản lý"],learning:["Học viên đang học","Các học viên chưa đậu kỳ thi sát hạch"],debt:["Học viên còn nợ học phí","Các hồ sơ có số tiền đã thu thấp hơn tổng học phí"]};
  $("studentListTitle").textContent=labels[statFilter][0];$("studentListNote").textContent=labels[statFilter][1]+(startupHydrating?" · Đang đồng bộ dữ liệu bổ sung…":"");
  document.querySelectorAll("[data-stat-filter]").forEach(card=>{const active=card.dataset.statFilter===statFilter;card.classList.toggle("active",active);card.setAttribute("aria-pressed",String(active))});
  if(!searchOnly&&!startupHydrating)safeRender("renderAccountNotifications",renderAccountNotifications);
}
function warningIcon(type){return{attendance:"✓",theory:"600",finance:"₫",profile:"▤",schedule:"▣",training:"◷"}[type]||"!"}
function warningTypeLabel(type){return{attendance:"Chuyên cần",theory:"Lý thuyết",finance:"Học phí",profile:"Hồ sơ",schedule:"Lịch thi",training:"Giờ đào tạo"}[type]||"Cảnh báo"}
function warningCard(item){return `<article class="early-warning-item severity-${esc(item.severity)}" data-warning-card="${esc(item.id)}"><span class="warning-type-icon">${esc(warningIcon(item.type))}</span><div class="warning-person"><strong>${esc(item.student_name)}</strong><small>${esc(item.student_code||"Chưa có mã")} · ${esc(item.course||item.license_class||"Chưa có khóa")}</small></div><div class="warning-content"><span><b>${esc(EARLY_WARNING_LEVELS[item.severity]?.label||"Cần theo dõi")}</b><em>${esc(warningTypeLabel(item.type))}</em></span><strong>${esc(item.title)}</strong><small>${esc(item.detail)}</small></div><button type="button" data-warning-action="${esc(item.id)}">${esc(item.action_label)} →</button></article>`}
function warningMatches(item,filter,query){return(filter==="all"||item.severity===filter||item.type===filter)&&(!query||normalize(`${item.student_name} ${item.student_code} ${item.course} ${item.title} ${item.detail}`).includes(query))}
function renderExamWorkCenter(){
  if(me?.role!=="admin")return;
  const host=$("examWorkCenter");if(!host)return;
  if(!examWorkCenter)examWorkCenter=mountExamWorkCenter(host,{
    onRefresh:()=>{examWorkReadError=false;examWorkReadyToken="";renderExamWorkCenter();void refreshExamProfileStatuses(true);void refreshExamRowsForRoster(true)},
    onAction:item=>{
      const student=students.find(s=>String(s.id)===String(item.student.id));if(!student)return;
      if(item.group==="license"||item.group==="review")return openStudent(student);
      if(item.group==="retry"){
        const p=new URLSearchParams({examStudent:String(student.id),examType:item.type});location.href="/lich-dao-tao.html?"+p;return;
      }
      if(item.record?.id){
        const p=new URLSearchParams({examAttempt:String(item.record.id)});location.href="/lich-dao-tao.html?"+p;
      }else openStudent(student);
    }
  });
  const ready=examWorkReadyToken===token&&Boolean(token)&&students.every(s=>studentExamRows.has(String(s.id)));
  examWorkCenter.update({students,records:ready?students.flatMap(s=>studentExamRows.get(String(s.id))||[]):[],ready,
    message:examWorkReadError?"Không tải được dữ liệu lịch thi. Bấm Tải lại để thử lại.":undefined});
}
function renderEarlyWarnings(){
  if(me?.role!=="admin")return;
  renderExamWorkCenter();
  earlyWarnings=buildEarlyWarnings({students,attendanceRecords,theoryProgress});
  const summary=earlyWarningSummary(earlyWarnings);
  $("warningTotal").textContent=summary.total;$("warningCritical").textContent=summary.critical;$("warningHigh").textContent=summary.high;$("warningStudents").textContent=summary.students;
  $("earlyWarningPreview").innerHTML=earlyWarnings.slice(0,3).map(warningCard).join("");
  $("earlyWarningEmpty").classList.toggle("hidden",earlyWarnings.length>0);$("warningViewAll").classList.toggle("hidden",earlyWarnings.length===0);
  $("warningDataNotice").classList.toggle("hidden",attendanceReady&&theoryProgressReady);
}
function renderWarningDialog(){
  const query=normalize($("warningDialogSearch").value),items=earlyWarnings.filter(item=>warningMatches(item,warningFilter,query));
  $("warningDialogMeta").textContent=`${items.length}/${earlyWarnings.length} cảnh báo`;
  $("warningDialogList").innerHTML=items.map(warningCard).join("");
  $("warningDialogEmpty").classList.toggle("hidden",items.length>0);
  document.querySelectorAll("[data-warning-filter]").forEach(button=>button.classList.toggle("active",button.dataset.warningFilter===warningFilter));
}
async function handleWarningAction(event){
  const button=event.target.closest("[data-warning-action]");if(!button)return;
  const item=earlyWarnings.find(warning=>warning.id===button.dataset.warningAction),student=students.find(row=>String(row.id)===String(item?.student_id));if(!item||!student)return;
  $("warningDialog").open&&$("warningDialog").close();
  if(item.action==="attendance")return openAttendance(student);
  if(item.action==="theory")return openTheoryDetail(student);
  if(item.action==="finance")return openPaymentLedger(student);
  if(item.action==="profile")return openStudent(student);
  if(item.action==="schedule")location.href="/lich-dao-tao.html";
}
$("earlyWarningPreview").onclick=handleWarningAction;
$("warningViewAll").onclick=()=>{warningFilter="all";$("warningDialogSearch").value="";renderWarningDialog();$("warningDialog").showModal()};
$("warningDialogList").onclick=handleWarningAction;$("warningDialogSearch").oninput=renderWarningDialog;
document.querySelectorAll("[data-warning-filter]").forEach(button=>button.onclick=()=>{warningFilter=button.dataset.warningFilter;renderWarningDialog()});
const openLegacyNotice=createLegacyNoticeViewer();
let openingPushNotice=false;
async function openRequestedManagerNotice(){
  const id=requestedNoticeId();if(!id||!me?.id||me.force_change_password||!token||openingPushNotice)return false;
  openingPushNotice=true;const activeToken=token;
  try{
    let notice=findOwnedNotice(serverNotices,id);
    if(!notice){if(!await loadServerNotifications()){toast("Chưa tải được thông báo. Thử lại khi có mạng.");return false}notice=findOwnedNotice(serverNotices,id)}
    if(token!==activeToken||!me?.id||me.force_change_password||(localStorage.getItem("hv_token")!==activeToken&&sessionStorage.getItem("hv_token")!==activeToken))return false;
    if(!notice){consumeRequestedNotice();toast("Thông báo không còn khả dụng hoặc không thuộc tài khoản này.");return false}
    renderAccountNotifications();openLegacyNotice(notice);consumeRequestedNotice();
    if(!notice.read_at){try{await rpc("app_mark_notifications_read",{p_token:activeToken,p_ids:[notice.server_id]});notice.read_at=new Date().toISOString();renderAccountNotifications()}catch{}}
    return true;
  }catch{toast("Chưa mở được thông báo. Vui lòng thử lại.");return false}finally{openingPushNotice=false}
}
function renderAccountNotifications(){
  accountNotices=mergedAccountNotices();
  const read=readNoticeIds(me),unread=accountNotices.filter(notice=>!isNoticeRead(notice,read)).length;
  const query=normalize($("notificationSearch").value),visible=accountNotices.filter(notice=>(notificationFilter==="all"||notificationCategory(notice)===notificationFilter)&&(!query||normalize(`${notice.title} ${notice.body}`).includes(query)));
  $("notificationBadge").textContent=unread;$("notificationBadge").classList.toggle("hidden",unread===0);
  if(unread&&"setAppBadge" in navigator)navigator.setAppBadge(unread).catch(()=>{});else if(!unread&&"clearAppBadge" in navigator)navigator.clearAppBadge().catch(()=>{});
  $("notificationTitle").textContent=me?.role==="admin"?"Thông báo Admin":"Thông báo tài khoản quản lý";
  $("notificationSummary").textContent=`${visible.length}/${accountNotices.length} thông báo · ${unread} chưa đọc`;
  document.querySelectorAll("[data-notification-filter]").forEach(button=>button.classList.toggle("active",button.dataset.notificationFilter===notificationFilter));
  $("notificationList").innerHTML=visible.length?visible.map(notice=>`
    <article class="notification-item tone-${esc(notice.tone||"blue")} ${isNoticeRead(notice,read)?"is-read":""}">
      <span class="notification-icon">${esc(notice.icon||"•")}</span>
      <div><div class="notification-item-meta"><span>${esc(notificationCategoryLabels[notificationCategory(notice)]||"Hệ thống")}</span>${noticeTime(notice)?`<time>${esc(noticeTime(notice))}</time>`:""}${!isNoticeRead(notice,read)?"<b>Mới</b>":""}</div><strong>${esc(notice.title)}</strong><p>${esc(notice.body)}</p><button type="button" class="hv5-bell-open" data-legacy-notice="${esc(notice.id)}">Xem thông báo</button>${notice.href?`<a href="${esc(notice.href)}">${esc(notice.action||"Xem chi tiết")} →</a>`:""}</div>
    </article>`).join(""):`<div class="notification-empty"><span>🔔</span><strong>Chưa có thông báo</strong><p>Các thay đổi quan trọng sẽ hiển thị tại đây.</p></div>`;
}
$("notificationList").addEventListener("click",event=>{const button=event.target.closest("[data-legacy-notice]");if(button)openLegacyNotice(accountNotices.find(n=>n.id===button.dataset.legacyNotice))});
$("notificationBtn").onclick=async()=>{
  await loadServerNotifications();renderAccountNotifications();
  $("notificationDialog").showModal();
};
$("markNotificationsRead").onclick=async()=>{
  const serverIds=serverNotices.filter(notice=>!notice.read_at).map(notice=>notice.server_id);
  try{
    if(serverIds.length)await rpc("app_mark_notifications_read",{p_token:token,p_ids:serverIds});
    const now=new Date().toISOString();serverNotices.forEach(notice=>notice.read_at=notice.read_at||now);
    markNoticesRead(me,accountNotices.filter(notice=>!notice.server_id));
    renderAccountNotifications();toast("Đã đánh dấu tất cả thông báo là đã đọc");
  }catch(error){toast(errText(error))}
};
const assistantNoticeCenter=installAdminNoticeCenter({rpc,getToken:()=>token,getMe:()=>me,toast});
$("notificationSearch").oninput=renderAccountNotifications;
document.querySelectorAll("[data-notification-filter]").forEach(button=>button.onclick=()=>{notificationFilter=button.dataset.notificationFilter;renderAccountNotifications()});
async function loadNotificationTargets(){
  notificationTargets=await rpc("app_list_training_hour_targets",{p_token:token})||[];
}
function renderNotificationTargets(){
  const licenseClass=$("notificationTargetClass").value;
  document.querySelectorAll("[data-hour-target]").forEach(input=>{
    const target=notificationTargets.find(item=>item.license_class===licenseClass&&item.session_type===input.dataset.hourTarget);
    input.value=target?String(Math.round(Number(target.required_minutes)/6)/10):"";
  });
}
$("notificationSettingsBtn").onclick=async()=>{
  $("notificationSettingsError").textContent="";
  try{
    await loadNotificationTargets();renderNotificationTargets();$("notificationSettingsDialog").showModal();
  }catch(error){toast(/app_list_training_hour_targets|schema cache|PGRST202/i.test(errText(error))?"Cần chạy file SQL Bước 11 trên Supabase trước.":errText(error))}
};
$("notificationTargetClass").onchange=renderNotificationTargets;
$("notificationSettingsForm").onsubmit=async event=>{
  event.preventDefault();$("notificationSettingsError").textContent="";$("saveNotificationSettingsBtn").disabled=true;
  try{
    const targets={};document.querySelectorAll("[data-hour-target]").forEach(input=>targets[input.dataset.hourTarget]=Math.round(Math.max(0,Number(input.value)||0)*60));
    await rpc("app_save_training_hour_targets",{p_token:token,p_license_class:$("notificationTargetClass").value,p_targets:targets});
    await Promise.all([loadNotificationTargets(),loadServerNotifications()]);renderAccountNotifications();$("notificationSettingsDialog").close();toast("Đã lưu định mức và cập nhật nhắc giờ học");
  }catch(error){$("notificationSettingsError").textContent=errText(error)}finally{$("saveNotificationSettingsBtn").disabled=false}
};
function renderFinanceDashboard(){
  if(me?.role!=="admin")return;
  const total=students.reduce((sum,s)=>sum+Math.max(0,Number(s.tuition_total)||0),0);
  const paid=students.reduce((sum,s)=>sum+Math.max(0,Number(s.paid)||0),0);
  const debt=students.reduce((sum,s)=>sum+Math.max(0,(Number(s.tuition_total)||0)-(Number(s.paid)||0)),0);
  const debtCount=students.filter(s=>(Number(s.tuition_total)||0)>(Number(s.paid)||0)).length;
  const rate=total?Math.min(100,Math.round(paid/total*100)):0;
  const selected=$("ownerFilter").selectedOptions[0];
  $("financeTotal").textContent=money(total);
  $("financePaid").textContent=money(paid);
  $("financeDebt").textContent=money(debt);
  $("financeRate").textContent=`Đã thu ${rate}% tổng học phí`;
  $("financeDebtCount").textContent=`${debtCount} học viên còn nợ`;
  $("financeScope").textContent=$("ownerFilter").value?`Tài khoản: ${selected?.textContent||"đang chọn"}`:"Toàn bộ học viên";
}
async function loadPaymentFeature(){
  try{
    paymentHistory=await rpc("app_list_student_payments",{p_token:token,p_student_id:null})||[];
    paymentsReady=true;
  }catch(error){
    paymentHistory=[];paymentsReady=false;
    if(!/app_list_student_payments|schema cache|PGRST202/i.test(errText(error)))toast(errText(error));
  }
}
function paymentStudent(){return students.find(student=>String(student.id)===String($("paymentStudentSelect").value))}
function setPaymentFormState(student){
  const enabled=paymentsReady&&Boolean(student),debt=student?Math.max(0,Number(student.tuition_total||0)-Number(student.paid||0)):0;
  for(const id of ["paymentAmount","paymentDate","paymentMethod","paymentNote","savePaymentBtn"])$(id).disabled=!enabled||debt===0;
  $("paymentAmount").max=String(debt);
  if(enabled&&debt>0&&!Number($("paymentAmount").value))$("paymentAmount").value=debt;
  $("paymentEntryNote").textContent=!paymentsReady?"Cần kích hoạt CSDL lịch sử học phí.":!student?"Chọn một học viên để nhập giao dịch.":debt?`Có thể thu tối đa ${money(debt)}.`:"Học viên đã hoàn tất học phí.";
}
function renderPaymentLedger(){
  const selected=paymentStudent(),scope=selected?[selected]:students;
  const total=scope.reduce((sum,item)=>sum+Math.max(0,Number(item.tuition_total)||0),0);
  const paid=scope.reduce((sum,item)=>sum+Math.max(0,Number(item.paid)||0),0),debt=Math.max(0,total-paid);
  $("paymentTotalMetric").textContent=money(total);$("paymentPaidMetric").textContent=money(paid);$("paymentDebtMetric").textContent=money(debt);
  $("paymentFeatureState").textContent=paymentsReady?(selected?`${selected.student_code} · ${selected.name}`:"Toàn bộ giao dịch"):`Cần chạy file CAP-NHAT-LICH-SU-HOC-PHI-PHIEU-THU.sql`;
  $("paymentFeatureState").className=paymentsReady?"is-ready":"is-warning";
  $("paymentHistoryMeta").textContent=`${paymentHistory.length} giao dịch`;
  $("paymentRows").innerHTML=paymentHistory.map(item=>{
    const voided=Boolean(item.voided_at);
    return `<tr class="${voided?"is-voided":""}"><td><strong>${esc(item.receipt_no)}</strong><small>${esc(item.note||"Thu học phí")}</small></td><td><strong>${esc(item.student_name)}</strong><small>${esc(item.student_code||"—")}</small></td><td><b>${money(item.amount)}</b></td><td>${esc(dateOnly(item.payment_date))}<small>${esc(paymentMethodLabel(item.payment_method))}</small></td><td><span class="payment-status ${voided?"voided":"active"}">${voided?"Đã hủy":"Đã ghi nhận"}</span>${voided?`<small>${esc(item.void_reason||"")}</small>`:""}</td><td><div class="payment-actions">${voided?"":`<button type="button" data-print-payment="${item.id}">Xem / In phiếu</button><button class="danger" type="button" data-void-payment="${item.id}">Hủy phiếu</button>`}</div></td></tr>`;
  }).join("");
  $("paymentEmpty").classList.toggle("hidden",paymentHistory.length>0);
  setPaymentFormState(selected);
}
async function loadPaymentHistory(studentId=null){
  assistantPaymentCache=null;
  if(!paymentsReady)return renderPaymentLedger();
  paymentHistory=await rpc("app_list_student_payments",{p_token:token,p_student_id:studentId||null})||[];
  renderPaymentLedger();
}
async function openPaymentLedger(student=null){
  if(startupHydrating)return toast("Đang đồng bộ dữ liệu học phí. Vui lòng chờ giây lát.");
  if(!paymentsReady){
    await loadPaymentFeature();
    if(!paymentsReady)return alert("Để kích hoạt Sổ thu và Phiếu thu, hãy chạy file CAP-NHAT-LICH-SU-HOC-PHI-PHIEU-THU.sql trong Supabase SQL Editor.");
  }
  $("paymentStudentSelect").innerHTML='<option value="">Tất cả học viên</option>'+students.map(item=>`<option value="${item.id}">${esc(item.student_code)} · ${esc(item.name)}</option>`).join("");
  $("paymentStudentSelect").value=student?.id||"";$("paymentForm").reset();$("paymentDate").value=new Date().toISOString().slice(0,10);$("paymentError").textContent="";
  $("paymentDialog").showModal();
  busy(true);try{await loadPaymentHistory(student?.id||null)}catch(error){$("paymentError").textContent=errText(error)}finally{busy(false)}
}
$("paymentLedgerBtn").onclick=()=>openPaymentLedger();
$("paymentStudentSelect").onchange=async()=>{
  $("paymentAmount").value="";$("paymentError").textContent="";busy(true);
  try{await loadPaymentHistory($("paymentStudentSelect").value||null)}catch(error){$("paymentError").textContent=errText(error)}finally{busy(false)}
};
$("paymentForm").onsubmit=async event=>{
  event.preventDefault();$("paymentError").textContent="";const selected=paymentStudent(),amount=Number($("paymentAmount").value||0);
  if(!selected)return $("paymentError").textContent="Vui lòng chọn học viên.";
  if(amount<=0)return $("paymentError").textContent="Số tiền thu phải lớn hơn 0.";
  $("savePaymentBtn").disabled=true;busy(true);
  try{
    const result=await rpc("app_save_student_payment",{p_token:token,p_student_id:selected.id,p_amount:amount,p_payment_date:$("paymentDate").value,p_payment_method:$("paymentMethod").value,p_note:$("paymentNote").value.trim()});
    await loadStudents();await loadPaymentHistory(selected.id);$("paymentAmount").value="";$("paymentNote").value="";
    toast(`Đã tạo phiếu thu ${result.receipt_no}`);
  }catch(error){$("paymentError").textContent=errText(error)}finally{busy(false);setPaymentFormState(paymentStudent())}
};
$("paymentRows").onclick=async event=>{
  const printId=event.target.dataset.printPayment,voidId=event.target.dataset.voidPayment;
  if(printId){const item=paymentHistory.find(payment=>String(payment.id)===String(printId)),student=students.find(profile=>String(profile.id)===String(item?.student_id));if(item&&!openPaymentReceipt(item,student))toast("Trình duyệt đang chặn cửa sổ phiếu thu.");return}
  if(!voidId)return;
  const item=paymentHistory.find(payment=>String(payment.id)===String(voidId)),reason=prompt(`Nhập lý do hủy phiếu ${item?.receipt_no||""}:`);
  if(reason===null)return;if(reason.trim().length<3)return toast("Lý do hủy cần ít nhất 3 ký tự.");
  event.target.disabled=true;busy(true);
  try{await rpc("app_void_student_payment",{p_token:token,p_payment_id:voidId,p_reason:reason.trim()});await loadStudents();await loadPaymentHistory($("paymentStudentSelect").value||null);toast("Đã hủy phiếu và cập nhật lại công nợ")}
  catch(error){$("paymentError").textContent=errText(error)}finally{busy(false)}
};
async function loadAttendanceFeature(){
  try{
    attendanceRecords=await rpc("app_list_attendance_records",{p_token:token,p_student_id:null,p_from:null,p_to:null})||[];
    attendanceReady=true;
  }catch(error){
    attendanceRecords=[];attendanceReady=false;
    if(!/app_list_attendance_records|schema cache|PGRST202/i.test(errText(error)))toast(errText(error));
  }
}
function renderAttendanceDashboard(){
  if(me?.role!=="admin")return;
  const summary=attendanceSummary(attendanceRecords);
  $("attendanceSessionTotal").textContent=summary.sessions;
  $("attendanceHoursTotal").textContent=formatAttendanceDuration(summary.actualMinutes);
  $("attendanceRateTotal").textContent=`${summary.rate}%`;
  $("attendanceAbsentTotal").textContent=summary.absent+summary.excused;
  $("attendanceDatabaseNotice").classList.toggle("hidden",attendanceReady);
}
function attendanceStudent(){return students.find(student=>String(student.id)===String($("attendanceStudentSelect").value))}
function resetAttendanceForm(){
  $("attendanceForm").reset();$("attendanceRecordId").value="";$("attendanceDate").value=excelDate();$("attendanceStart").value="08:00";$("attendanceEnd").value="10:00";$("attendanceFormTitle").textContent="Ghi nhận buổi học";$("attendanceError").textContent="";syncAttendanceDuration();
}
function setAttendanceFormState(){
  const selected=attendanceStudent(),present=$("attendanceStatus").value==="present",enabled=attendanceReady&&Boolean(selected);
  for(const id of ["attendanceDate","attendanceType","attendanceStatus","attendanceNote","saveAttendanceBtn"])$(id).disabled=!enabled;
  for(const id of ["attendanceStart","attendanceEnd"])$(id).disabled=!enabled||!present;
  $("attendanceStart").required=present;$("attendanceEnd").required=present;
  $("attendanceFormNote").textContent=!attendanceReady?"Cần kích hoạt CSDL điểm danh.":!selected?"Chọn một học viên để bắt đầu.":present?"Số giờ thực tế được tính từ giờ bắt đầu và kết thúc.":"Buổi vắng được ghi nhận 0 giờ thực học.";
  syncAttendanceDuration();
}
function syncAttendanceDuration(){
  const minutes=$("attendanceStatus").value==="present"?calculateAttendanceMinutes($("attendanceStart").value,$("attendanceEnd").value):0;
  $("attendanceDuration").value=formatAttendanceDuration(minutes);$("attendanceDuration").dataset.minutes=String(minutes);
}
function renderAttendanceLedger(){
  const summary=attendanceSummary(attendanceViewRecords);
  $("attendanceDialogSessions").textContent=summary.sessions;$("attendanceDialogPresent").textContent=summary.present;$("attendanceDialogHours").textContent=formatAttendanceDuration(summary.actualMinutes);$("attendanceDialogRate").textContent=`${summary.rate}%`;
  $("attendanceFeatureState").textContent=attendanceReady?(attendanceStudent()?`${attendanceStudent().student_code} · ${attendanceStudent().name}`:"Toàn bộ học viên"):`Cần chạy file CAP-NHAT-DIEM-DANH-BAO-CAO.sql`;
  $("attendanceFeatureState").className=attendanceReady?"is-ready":"is-warning";$("attendanceHistoryMeta").textContent=`${attendanceViewRecords.length} bản ghi`;
  $("attendanceRows").innerHTML=attendanceViewRecords.map(record=>`<tr><td><strong>${esc(dateOnly(record.session_date))}</strong><small>${esc(attendanceTypeLabel(record.session_type))}${record.started_at&&record.ended_at?` · ${esc(String(record.started_at).slice(0,5))}–${esc(String(record.ended_at).slice(0,5))}`:""}</small></td><td><strong>${esc(record.student_name)}</strong><small>${esc(record.student_code||"—")}</small></td><td><span class="attendance-status ${esc(record.status)}">${esc(attendanceStatusLabel(record.status))}</span>${record.note?`<small>${esc(record.note)}</small>`:""}</td><td><b>${esc(formatAttendanceDuration(record.actual_minutes))}</b></td><td><div class="attendance-actions"><button type="button" data-edit-attendance="${record.id}">Sửa</button><button class="danger" type="button" data-delete-attendance="${record.id}">Xóa</button></div></td></tr>`).join("");
  $("attendanceEmpty").classList.toggle("hidden",attendanceViewRecords.length>0);setAttendanceFormState();
}
async function loadAttendanceRecords(studentId=null){
  attendanceViewRecords=await rpc("app_list_attendance_records",{p_token:token,p_student_id:studentId||null,p_from:null,p_to:null})||[];renderAttendanceLedger();
}
async function openAttendance(student=null){
  if(startupHydrating)return toast("Đang đồng bộ dữ liệu điểm danh. Vui lòng chờ giây lát.");
  if(!attendanceReady){await loadAttendanceFeature();if(!attendanceReady)return alert("Để kích hoạt Điểm danh và Báo cáo Admin, hãy chạy file CAP-NHAT-DIEM-DANH-BAO-CAO.sql trong Supabase SQL Editor.")}
  $("attendanceStudentSelect").innerHTML='<option value="">Tất cả học viên</option>'+students.map(item=>`<option value="${item.id}">${esc(item.student_code)} · ${esc(item.name)}</option>`).join("");$("attendanceStudentSelect").value=student?.id||"";resetAttendanceForm();$("attendanceDialog").showModal();busy(true);
  try{await loadAttendanceRecords(student?.id||null)}catch(error){$("attendanceError").textContent=errText(error)}finally{busy(false)}
}
$("attendanceBtn").onclick=()=>openAttendance();$("attendanceDashboardOpen").onclick=()=>openAttendance();
$("attendanceStudentSelect").onchange=async()=>{resetAttendanceForm();busy(true);try{await loadAttendanceRecords($("attendanceStudentSelect").value||null)}catch(error){$("attendanceError").textContent=errText(error)}finally{busy(false)}};
for(const id of ["attendanceStart","attendanceEnd"])$(id).oninput=syncAttendanceDuration;
$("attendanceStatus").onchange=setAttendanceFormState;$("attendanceResetBtn").onclick=resetAttendanceForm;
$("attendanceForm").onsubmit=async event=>{
  event.preventDefault();$("attendanceError").textContent="";const selected=attendanceStudent(),minutes=Number($("attendanceDuration").dataset.minutes||0);
  if(!selected)return $("attendanceError").textContent="Vui lòng chọn học viên.";
  if($("attendanceStatus").value==="present"&&minutes<=0)return $("attendanceError").textContent="Giờ kết thúc phải sau giờ bắt đầu.";
  $("saveAttendanceBtn").disabled=true;busy(true);
  try{
    await rpc("app_save_attendance_record",{p_token:token,p_record_id:$("attendanceRecordId").value||null,p_student_id:selected.id,p_session_date:$("attendanceDate").value,p_session_type:$("attendanceType").value,p_status:$("attendanceStatus").value,p_started_at:$("attendanceStatus").value==="present"?$("attendanceStart").value:null,p_ended_at:$("attendanceStatus").value==="present"?$("attendanceEnd").value:null,p_actual_minutes:minutes,p_note:$("attendanceNote").value.trim()});
    await Promise.all([loadAttendanceRecords(selected.id),loadAttendanceFeature()]);renderAttendanceDashboard();renderEarlyWarnings();renderAccountNotifications();resetAttendanceForm();toast("Đã lưu điểm danh và giờ học thực tế");
  }catch(error){$("attendanceError").textContent=errText(error)}finally{busy(false);setAttendanceFormState()}
};
$("attendanceRows").onclick=async event=>{
  const editId=event.target.dataset.editAttendance,deleteId=event.target.dataset.deleteAttendance;
  if(editId){const record=attendanceViewRecords.find(item=>String(item.id)===String(editId));if(!record)return;$("attendanceStudentSelect").value=String(record.student_id);$("attendanceRecordId").value=record.id;$("attendanceDate").value=record.session_date;$("attendanceType").value=record.session_type;$("attendanceStatus").value=record.status;$("attendanceStart").value=String(record.started_at||"08:00").slice(0,5);$("attendanceEnd").value=String(record.ended_at||"10:00").slice(0,5);$("attendanceNote").value=record.note||"";$("attendanceFormTitle").textContent="Sửa bản điểm danh";setAttendanceFormState();$("attendanceForm").scrollIntoView({behavior:"smooth",block:"center"});return}
  if(!deleteId||!confirm("Xóa bản điểm danh này? Nhật ký hệ thống vẫn ghi lại thao tác."))return;event.target.disabled=true;busy(true);
  try{await rpc("app_delete_attendance_record",{p_token:token,p_record_id:deleteId});await Promise.all([loadAttendanceRecords($("attendanceStudentSelect").value||null),loadAttendanceFeature()]);renderAttendanceDashboard();renderEarlyWarnings();renderAccountNotifications();resetAttendanceForm();toast("Đã xóa bản điểm danh")}
  catch(error){$("attendanceError").textContent=errText(error)}finally{busy(false)}
};
function reportTheory(item){return theoryProgress.find(theory=>String(theory.student_id)===String(item.student_id))||{}}
function filteredAdminReport(){const query=normalize($("reportSearch").value);return adminReportRows.filter(item=>!query||normalize(`${item.name} ${item.student_code} ${item.course} ${item.license_class}`).includes(query))}
function renderAdminReport(){
  const rows=filteredAdminReport(),sessions=rows.reduce((sum,item)=>sum+(Number(item.session_count)||0),0),minutes=rows.reduce((sum,item)=>sum+(Number(item.actual_minutes)||0),0),present=rows.reduce((sum,item)=>sum+(Number(item.present_count)||0),0),debt=rows.reduce((sum,item)=>sum+(Number(item.debt)||0),0),rate=sessions?Math.round(present/sessions*100):0;
  $("reportStudentTotal").textContent=rows.length;$("reportSessionTotal").textContent=sessions;$("reportHoursTotal").textContent=formatAttendanceDuration(minutes);$("reportRateAverage").textContent=`${rate}%`;$("reportDebtTotal").textContent=money(debt);
  $("adminReportRows").innerHTML=rows.map(item=>{const theory=reportTheory(item);return `<tr><td><strong>${esc(item.name)}</strong><small>${esc(item.student_code||"—")}</small></td><td>${esc(item.course||"Chưa có khóa")}<small>Hạng ${esc(item.license_class||"—")}</small></td><td><b>${Number(item.present_count)||0}/${Number(item.session_count)||0} buổi</b><small>Vắng ${Number(item.absent_count)||0} · Có phép ${Number(item.excused_count)||0} · ${Math.round(Number(item.attendance_rate)||0)}%</small></td><td><b>${esc(formatAttendanceDuration(item.actual_minutes))}</b></td><td><b>${Number(theory.answered_count)||0}/600 câu</b><small>${Number(theory.exam_count)||0} bài thi thử</small></td><td><b>Còn ${money(item.debt)}</b><small>Đã thu ${money(item.paid)}</small></td></tr>`}).join("");$("adminReportEmpty").classList.toggle("hidden",rows.length>0);
}
async function loadAdminReport(){
  adminReportRows=await rpc("app_admin_attendance_report",{p_token:token,p_from:$("reportFrom").value||null,p_to:$("reportTo").value||null,p_owner_id:$("ownerFilter").value||null})||[];renderAdminReport();
}
async function openAdminReport(){
  if(!attendanceReady){await loadAttendanceFeature();if(!attendanceReady)return alert("Để kích hoạt Điểm danh và Báo cáo Admin, hãy chạy file CAP-NHAT-DIEM-DANH-BAO-CAO.sql trong Supabase SQL Editor.")}
  const today=excelDate();$("reportFrom").value=`${today.slice(0,8)}01`;$("reportTo").value=today;$("reportSearch").value="";$("adminReportError").textContent="";$("adminReportDialog").showModal();busy(true);try{await loadAdminReport()}catch(error){$("adminReportError").textContent=errText(error)}finally{busy(false)}
}
$("adminReportBtn").onclick=openAdminReport;$("attendanceReportOpen").onclick=openAdminReport;$("refreshReportBtn").onclick=async()=>{busy(true);try{await loadAdminReport()}catch(error){$("adminReportError").textContent=errText(error)}finally{busy(false)}};$("reportSearch").oninput=renderAdminReport;
$("exportReportBtn").onclick=async()=>{
  const rows=filteredAdminReport();if(!rows.length)return toast("Không có dữ liệu để xuất báo cáo.");$("exportReportBtn").disabled=true;
  try{const ExcelJS=await getExcelJS(),wb=new ExcelJS.Workbook(),ws=wb.addWorksheet("BÁO CÁO ADMIN",{views:[{state:"frozen",ySplit:1}]});ws.addRow(["Mã học viên","Họ và tên","Khóa","Hạng","Tổng buổi","Có mặt","Vắng","Vắng có phép","Giờ thực học","Tỷ lệ chuyên cần","Đã học 600 câu","Bài thi thử","Tổng học phí","Đã thu","Còn nợ"]);for(const item of rows){const theory=reportTheory(item);ws.addRow([item.student_code,item.name,item.course,item.license_class,Number(item.session_count)||0,Number(item.present_count)||0,Number(item.absent_count)||0,Number(item.excused_count)||0,Math.round((Number(item.actual_minutes)||0)/60*100)/100,Number(item.attendance_rate)||0,Number(theory.answered_count)||0,Number(theory.exam_count)||0,Number(item.tuition_total)||0,Number(item.paid)||0,Number(item.debt)||0])}ws.columns=[14,24,16,12,12,10,10,14,14,16,16,12,16,16,16].map(width=>({width}));const header=ws.getRow(1);header.font={bold:true,color:{argb:"FFFFFFFF"}};header.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF155FAF"}};for(let row=2;row<=ws.rowCount;row++){ws.getCell(`I${row}`).numFmt='0.00 "giờ"';ws.getCell(`J${row}`).numFmt='0.0"%"';for(const col of ["M","N","O"])ws.getCell(`${col}${row}`).numFmt='#,##0 [$₫-vi-VN]'}const file=await buildExcelFile(wb,`Bao-cao-Admin-${$("reportFrom").value}-${$("reportTo").value}.xlsx`);renderExcelPreview({title:"Báo cáo Admin đã sẵn sàng",file,headers:["Học viên","Buổi","Giờ","Chuyên cần","Còn nợ"],rows:rows.slice(0,20).map(item=>[item.name,item.session_count,formatAttendanceDuration(item.actual_minutes),`${Math.round(Number(item.attendance_rate)||0)}%`,money(item.debt)]),note:`Báo cáo gồm ${rows.length} học viên trong khoảng thời gian đã chọn.`,mode:"export"});await recordAudit("admin_report_export","attendance_report","","Báo cáo tổng hợp",{student_count:rows.length,from:$("reportFrom").value,to:$("reportTo").value})}catch(error){$("adminReportError").textContent=errText(error)}finally{$("exportReportBtn").disabled=false}
};
$("search").oninput=()=>renderStudents({searchOnly:true});
$("search").addEventListener("focus",()=>{
  const query=normalize($("search").value).replace(/\s+/g," ");
  if(query)renderStudentQuickSearch(query);
});
$("search").addEventListener("keydown",event=>{
  if(event.key!=="Escape")return;
  $("studentQuickSearch").hidden=true;
  $("search").setAttribute("aria-expanded","false");
});
// Không ẩn khi bấm ra ngoài: học viên vẫn hiện để tra cứu và thao tác.
$("search").addEventListener("search",()=>renderStudents({searchOnly:true}));
let examProfileRefreshBusy=false,examProfileRefreshAt=0;
async function refreshExamProfileStatuses(force=false){
  if(!me||!["admin","user"].includes(me.role)||!students.length||examProfileRefreshBusy||
     (!force&&Date.now()-examProfileRefreshAt<10000))return;
  examProfileRefreshBusy=true;
  try{
    const rows=await rpc("app_list_exam_profile_statuses",{p_token:token});
    if(!Array.isArray(rows))return;
    const byId=new Map(rows.map(row=>[String(row.id),row]));
    let changed=false;
    for(const student of students){
      const status=byId.get(String(student.id));if(!status)continue;
      for(const key of ["graduation_status","exam_status"])if(typeof status[key]==="string"&&student[key]!==status[key]){
        student[key]=status[key];changed=true
      }
    }
    examProfileRefreshAt=Date.now();
    if(changed)safeRender("exam-profile-sync",renderStudents);
    void refreshExamRowsForRoster(true);
  }catch(error){console.warn("[exam-profile-sync] refresh failed",error?.message)}
  finally{examProfileRefreshBusy=false}
}
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="visible"){
    if($("search").value.trim())renderStudents({searchOnly:true});
    void refreshExamProfileStatuses();
  }
});
window.addEventListener("storage",event=>{if(event.key==="hv_exam_sync")void refreshExamProfileStatuses(true)});
$("studentQuickSearch").addEventListener("click",event=>{
  const button=event.target.closest("[data-quick-student-action]");
  if(!button)return;
  const action=button.dataset.quickStudentAction;
  if(action==="clear"){
    $("search").value="";
    renderStudents({searchOnly:true});
    $("search").focus();
    return;
  }
  const student=students.find(s=>String(s.id)===String(button.dataset.studentId));
  if(!student)return;
  if(action==="edit")return openStudent(student);
  if(me?.role!=="admin")return;
  if(action==="finance")return openPaymentLedger(student);
  if(action==="theory")return openTheoryDetail(student);
  if(action==="attendance")return openAttendance(student);
});
$("ownerFilter").onchange=loadStudents;
function selectStat(card){statFilter=card.dataset.statFilter;$("search").value="";renderStudents();document.querySelector(".panel").scrollIntoView({behavior:"smooth",block:"start"})}
document.querySelectorAll("[data-stat-filter]").forEach(card=>{card.onclick=()=>selectStat(card);card.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();selectStat(card)}}});

function setSelect(id,value){const el=$(id),v=value??"";if(v&&![...el.options].some(o=>o.value===v))el.add(new Option(v,v));el.value=v||el.options[0]?.value||""}
const MOTORCYCLE_LICENSES=new Set(["A1","A"]);
const MOTORCYCLE_HIDDEN_STUDENT_FIELDS=["onlineStatus","onlineStart","onlineEnd","cabinStatus","datStatus","graduationStatus"];
function isMotorcycleLicense(value){return MOTORCYCLE_LICENSES.has(String(value||"").trim().toUpperCase())}
function syncStudentLicenseFields(){
  const motorcycle=isMotorcycleLicense($("licenseClass")?.value);
  for(const id of MOTORCYCLE_HIDDEN_STUDENT_FIELDS){
    const label=$(id)?.closest("label");
    if(!label)continue;
    label.hidden=motorcycle;
    if(motorcycle)label.style.setProperty("display","none","important");
    else label.style.removeProperty("display");
  }
}
function showPhoto(value=""){currentPhoto=value||"";$("photoPreview").src=currentPhoto;$("photoPreview").classList.toggle("hidden",!currentPhoto);$("photoPlaceholder").classList.toggle("hidden",Boolean(currentPhoto))}
async function compressPhoto(file){return new Promise((resolve,reject)=>{const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{const ratio=img.width/img.height;if(Math.abs(ratio-.75)>.045){URL.revokeObjectURL(url);return reject(new Error("Ảnh không đúng tỷ lệ 3×4. Vui lòng chọn ảnh dọc 3×4 nền trắng."))}const check=document.createElement("canvas"),cw=180,ch=240;check.width=cw;check.height=ch;const cx=check.getContext("2d",{willReadFrequently:true});cx.drawImage(img,0,0,cw,ch);const p=cx.getImageData(0,0,cw,ch).data;let white=0,total=0;for(let y=0;y<ch*.72;y+=3)for(let x=0;x<cw;x+=3)if(y<ch*.18||x<cw*.1||x>cw*.9){const i=(y*cw+x)*4,totalPixel=p[i]+p[i+1]+p[i+2];total++;if(totalPixel>690&&Math.max(p[i],p[i+1],p[i+2])-Math.min(p[i],p[i+1],p[i+2])<32)white++}if(!total||white/total<.58){URL.revokeObjectURL(url);return reject(new Error("Ảnh chưa đạt yêu cầu nền trắng. Vui lòng chọn ảnh thẻ 3×4 có nền trắng rõ ràng."))}const canvas=document.createElement("canvas");canvas.width=450;canvas.height=600;canvas.getContext("2d").drawImage(img,0,0,450,600);URL.revokeObjectURL(url);resolve(canvas.toDataURL("image/jpeg",.82))};img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("Không đọc được file ảnh"))};img.src=url})}
let examStatusAtFormOpen=null,examProfileRequest=0;
function activeExamStudent(){
  const id=$("studentId").value;
  return $("studentDialog").open&&id?students.find(s=>String(s.id)===String(id)):null;
}
function syncVisibleExamFields(student){
  if(!student||!examStatusAtFormOpen||String($("studentId").value)!==String(student.id))return;
  for(const [key,id] of [["graduation_status","graduationStatus"],["exam_status","examStatus"]]){
    const current=student[key];
    if(typeof current==="string"&&$(id).value===examStatusAtFormOpen[key]){
      setSelect(id,current);examStatusAtFormOpen[key]=current;
    }
  }
}
function useExamRows(student,rows,updateFields=true){
  for(const type of ["graduation","exam"]){
    const record=rows.filter(r=>r.exam_type===type&&typeof r.profile_result==="string").sort((a,b)=>Number(b.attempt_no)-Number(a.attempt_no))[0];
    if(record&&updateFields)student[type==="graduation"?"graduation_status":"exam_status"]=record.profile_result;
  }
}
function showStudentExamProfile(student,rows){
  const panel=$("studentExamProfile");
  if(!student||String($("studentId").value)!==String(student.id)||!$("studentDialog").open)return;
  panel.hidden=false;panel.innerHTML=renderStudentExamProfile(student,rows,{license:$("licenseClass").value});
}
async function refreshExamRowsForRoster(force=false){
  if(!token||!me||!["admin","user"].includes(me.role)||!students.length||examRowsFetchPending||
    (!force&&Date.now()-examRowsFetchedAt<20000))return;
  const activeToken=token,startedAt=Date.now(),generation=++examRowsGeneration;
  const task=assistantReadRpc("app_list_exam_schedule_attempts",{p_token:activeToken,p_student_id:null},{proxyTimeoutMs:6500,directTimeoutMs:4500});
  examRowsFetchPending=task;
  try{
    const rows=await task;
    if(activeToken!==token||generation!==examRowsGeneration||!Array.isArray(rows))return;
    const grouped=new Map(students.map(s=>[String(s.id),[]]));
    for(const row of rows){const bucket=grouped.get(String(row.student_id));if(bucket)bucket.push(row)}
    // A specific profile read may have completed after this roster read started.
    // Preserve its newer revision and use the per-student response for that dialog.
    for(const s of students){
      const id=String(s.id),previous=studentExamRows.get(id);
      if(previous?.fetchedAt>startedAt)continue;
      const own=grouped.get(id)||[];own.fetchedAt=startedAt;
      studentExamRows.set(id,own);useExamRows(s,own);
    }
    examRowsFetchedAt=Date.now();examWorkReadyToken=activeToken;examWorkReadError=false;
    safeRender("exam-rows-sync",renderStudents);
    const active=activeExamStudent();
    if(active&&studentExamRows.has(String(active.id))){
      syncVisibleExamFields(active);showStudentExamProfile(active,studentExamRows.get(String(active.id)));
    }
  }catch(error){console.warn("[exam-profile] roster history unavailable",error?.message);if(activeToken===token){examWorkReadyToken="";examWorkReadError=true;renderExamWorkCenter()}}
  finally{if(examRowsFetchPending===task)examRowsFetchPending=null}
}
async function loadStudentExamProfile(student){
  const panel=$("studentExamProfile"),request=++examProfileRequest,id=String(student.id),activeToken=token,startedAt=Date.now();
  panel.hidden=false;
  const cached=studentExamRows.get(id);
  if(cached)showStudentExamProfile(student,cached);
  else panel.innerHTML='<p class="student-exam-message">Đang tải lịch thi và kết quả…</p>';
  try{
    const response=await assistantReadRpc("app_list_exam_schedule_attempts",{p_token:activeToken,p_student_id:id},{proxyTimeoutMs:6500,directTimeoutMs:4500});
    if(activeToken!==token||request!==examProfileRequest||!$("studentDialog").open||String($("studentId").value)!==id)return;
    if(!Array.isArray(response))throw new Error("Dữ liệu lịch thi không hợp lệ");
    const rows=response.filter(row=>String(row.student_id)===id);rows.fetchedAt=startedAt;
    const existing=studentExamRows.get(id);
    const current=activeExamStudent()||student;
    if(!existing||existing.fetchedAt<=startedAt){studentExamRows.set(id,rows);useExamRows(current,rows)}
    syncVisibleExamFields(current);
    showStudentExamProfile(current,studentExamRows.get(id)||rows);
  }catch(error){
    if(activeToken!==token||request!==examProfileRequest||String($("studentId").value)!==id||!$("studentDialog").open)return;
    panel.innerHTML='<p class="student-exam-message">Chưa tải được lịch thi. Không thể xác nhận ngày thi đậu lúc này.</p><button type="button" class="student-exam-retry">Tải lại lịch thi</button>';
    panel.querySelector("button").onclick=()=>void loadStudentExamProfile(activeExamStudent()||student);
  }
}
function resetStudentExamProfile(){
  ++examProfileRequest;$("studentExamProfile").hidden=true;$("studentExamProfile").replaceChildren();
}
function openStudent(s=null){
  if(startupHydrating)return toast("Đang đồng bộ hồ sơ. Vui lòng chờ giây lát trước khi chỉnh sửa.");
  resetStudentExamProfile();
  const schedule=parseScheduleFromNotes(s?.notes||"")||{dates:{}};
  $("studentForm").reset();$("studentError").textContent="";$("studentId").value=s?.id||"";$("studentTitle").textContent=s?"Sửa thông tin học viên":"Thêm học viên";
  $("name").value=s?.name||"";$("dob").value=s?.date_of_birth||"";$("cccd").value=s?.cccd||"";$("phone").value=s?.phone||"";$("course").value=s?.course||"";$("tuitionTotal").value=s?.tuition_total||"";$("paid").value=s?.paid||"";$("address").value=s?.address||"";$("notes").value=stripScheduleFromNotes(s?.notes||"");$("onlineStart").value=String(schedule.dates?.online_start||"").slice(0,10);$("onlineEnd").value=String(schedule.dates?.online_end||"").slice(0,10);$("photoFile").value="";showPhoto(s?.photo_data||"");
  $("paid").readOnly=paymentsReady;$("paidFieldHint").textContent=paymentsReady?"Được tính tự động từ Sổ thu & Phiếu thu.":"Nhập tổng số tiền đã thu.";
  setSelect("licenseClass",s?.license_class||"B số tự động");setSelect("profileStatus",s?.profile_status||"Đã ghi nhận");setSelect("onlineStatus",s?.online_status||"Chưa hoàn thành");setSelect("cabinStatus",s?.cabin_status||"Chưa hoàn thành");setSelect("datStatus",s?.dat_status||"Chưa thực hiện");setSelect("graduationStatus",s?.graduation_status||"Chưa hoàn thành");setSelect("examStatus",s?.exam_status||"Chưa thi sát hạch");syncStudentLicenseFields();
  examStatusAtFormOpen=s?{graduation_status:$("graduationStatus").value,exam_status:$("examStatus").value}:null;
  if(me.role==="admin"){$("studentOwner").value=s?.owner_id||$("ownerFilter").value||me.id;$("studentOwner").disabled=Boolean(s)}
  $("studentDialog").showModal();setTimeout(()=>$("name").focus(),50);if(s)void loadStudentExamProfile(s);
}
$("addStudentBtn").onclick=()=>openStudent();
$("licenseClass").addEventListener("change",()=>{
  syncStudentLicenseFields();
  const active=activeExamStudent();
  if(active&&studentExamRows.has(String(active.id)))showStudentExamProfile(active,studentExamRows.get(String(active.id)));
});
$("photoFile").onchange=async e=>{const file=e.target.files[0];if(!file)return;const ext=file.name.toLowerCase().split(".").pop(),validType=["image/jpeg","image/png"].includes(file.type)&&["jpg","jpeg","png"].includes(ext);if(!validType){e.target.value="";return $("studentError").textContent="Chỉ chấp nhận file ảnh JPG, JPEG hoặc PNG."}if(file.size>10*1024*1024){e.target.value="";return $("studentError").textContent="Ảnh gốc không được lớn hơn 10 MB."}try{$("studentError").textContent="Đang kiểm tra ảnh 3×4 nền trắng…";showPhoto(await compressPhoto(file));$("studentError").textContent=""}catch(err){e.target.value="";$("studentError").textContent=errText(err)}};
$("removePhotoBtn").onclick=()=>{$("photoFile").value="";showPhoto("")};
$("studentRows").onclick=async e=>{
  const edit=e.target.dataset.edit,del=e.target.dataset.delete,download=e.target.dataset.downloadPhoto,account=e.target.dataset.studentAccount,theory=e.target.dataset.theoryProgress,payment=e.target.dataset.paymentStudent,attendance=e.target.dataset.attendanceStudent;
  if(theory)return openTheoryDetail(students.find(s=>String(s.id)===String(theory)));
  if(account)return openStudentAccount(students.find(s=>String(s.id)===account));
  if(payment)return openPaymentLedger(students.find(s=>String(s.id)===String(payment)));
  if(attendance)return openAttendance(students.find(s=>String(s.id)===String(attendance)));
  if(download&&me.role==="admin"){const s=students.find(x=>x.id===download);if(!s?.photo_data)return toast("Học viên chưa có ảnh thẻ");const a=document.createElement("a"),safe=normalize(s.name).replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"hoc-vien";a.href=s.photo_data;a.download=`anh-the-3x4-${safe}.jpg`;document.body.appendChild(a);a.click();a.remove();return}
  if(edit)return openStudent(students.find(s=>s.id===edit));
  if(del&&startupHydrating)return toast("Đang đồng bộ hồ sơ. Vui lòng chờ giây lát trước khi xóa.");
  if(del&&!operationsReady){await loadOperations();if(!operationsReady)return toast("Cần chạy file SQL Thùng rác trước khi xóa học viên.")}
  if(del&&confirm("Chuyển học viên này vào Thùng rác? Admin có thể khôi phục lại sau.")){
    busy(true);try{await rpc("app_delete_student",{p_token:token,p_student_id:del});toast("Đã chuyển học viên vào Thùng rác");await loadStudents()}catch(err){toast(errText(err))}finally{busy(false)}
  }
};
$("studentForm").onsubmit=async e=>{
  e.preventDefault();$("studentError").textContent="";
  if(!$("name").value.trim())return $("studentError").textContent="Vui lòng nhập họ và tên.";
  if(me.role==="admin"&&$("paid").value&&Number($("paid").value)>Number($("tuitionTotal").value||0))return $("studentError").textContent="Số tiền đã thu không được lớn hơn tổng học phí.";
  const current=students.find(s=>s.id===$("studentId").value),schedule=parseScheduleFromNotes(current?.notes||"")||{version:1,dates:{},locations:{},note:""};
  const motorcycle=isMotorcycleLicense($("licenseClass").value);
  const onlineStart=motorcycle?"":$("onlineStart").value,onlineEnd=motorcycle?"":$("onlineEnd").value;
  if(!motorcycle&&Boolean(onlineStart)!==Boolean(onlineEnd))return $("studentError").textContent="Vui lòng nhập đủ ngày bắt đầu và kết thúc lý thuyết online.";
  if(!motorcycle&&onlineStart&&onlineEnd<onlineStart)return $("studentError").textContent="Ngày kết thúc lý thuyết online không được trước ngày bắt đầu.";
  schedule.dates=schedule.dates||{};schedule.locations=schedule.locations||{};
  if(onlineStart){schedule.dates.online_start=onlineStart;schedule.dates.online_end=onlineEnd}
  else{delete schedule.dates.online_start;delete schedule.dates.online_end;delete schedule.locations.online_start;delete schedule.locations.online_end}
  schedule.updatedAt=new Date().toISOString();
  const hasSchedule=Object.keys(schedule.dates).length||Object.keys(schedule.locations).length||schedule.note;
  const data={name:$("name").value.trim(),date_of_birth:$("dob").value||null,cccd:$("cccd").value.trim(),phone:$("phone").value.trim(),license_class:$("licenseClass").value,course:$("course").value.trim(),profile_status:$("profileStatus").value,online_status:$("onlineStatus").value,cabin_status:$("cabinStatus").value,dat_status:$("datStatus").value,graduation_status:$("graduationStatus").value,exam_status:$("examStatus").value,tuition_total:Number($("tuitionTotal").value||0),paid:Number($("paid").value||0),address:$("address").value.trim(),notes:embedScheduleInNotes($("notes").value.trim(),hasSchedule?schedule:null),photo_data:currentPhoto};
  // A profile dialog may have been open while another tab saved an exam.
  // Only send intentionally changed exam fields; never overwrite a more recent result.
  if(examStatusAtFormOpen){
    if(motorcycle||data.graduation_status===examStatusAtFormOpen.graduation_status)delete data.graduation_status;
    if(data.exam_status===examStatusAtFormOpen.exam_status)delete data.exam_status;
  }
  if(examStatusAtFormOpen&&("graduation_status" in data||"exam_status" in data)&&me.role==="admin"&&
    !confirm("Thay đổi trạng thái thi sẽ cập nhật kết quả của lần thi đã ghi nhận gần nhất (nếu có). Tiếp tục?"))return;
  $("saveStudentBtn").disabled=true;
  const isAdmin=me.role==="admin";
  const staffData={name:data.name,date_of_birth:data.date_of_birth,cccd:data.cccd,phone:data.phone,
    license_class:data.license_class,course:data.course,profile_status:data.profile_status,
    address:data.address,notes:embedScheduleInNotes($("notes").value.trim(),parseScheduleFromNotes(current?.notes||"")),photo_data:data.photo_data};
  try{const editingId=$("studentId").value||null,
    savedId=isAdmin
      ?await rpc("app_save_student",{p_token:token,p_student_id:editingId,p_data:data,p_owner_id:$("studentOwner").value})
      :await rpc("app_staff_save_student",{p_token:token,p_student_id:editingId,p_data:staffData});
    if(isAdmin)await recordAudit(editingId?"student_updated":"student_created","student",savedId,data.name,{student_code:current?.student_code||"",tuition_total:data.tuition_total,paid:data.paid});$("studentDialog").close();if("graduation_status" in data||"exam_status" in data){try{localStorage.setItem("hv_exam_sync",String(Date.now()))}catch{}}await loadStudents();const saved=students.find(s=>s.id===savedId);if(currentPhoto&&(!saved||!saved.photo_data)){alert("Thông tin đã lưu nhưng ảnh chưa được cơ sở dữ liệu ghi nhận. Hãy chạy file CAP-NHAT-ANH-3X4.sql trong Supabase rồi tải ảnh lại.")}else toast("Đã lưu thông tin học viên")}
  catch(err){$("studentError").textContent=errText(err)}finally{$("saveStudentBtn").disabled=false}
};

async function loadUsers(){
  const old=$("ownerFilter").value;
  users=await rpc("app_list_users",{p_token:token})||[];
  const options=users.map(u=>`<option value="${u.id}">${esc(u.username)}${u.deleted_at?" (Đã xóa)":u.role==="admin"?" (Admin)":""}</option>`).join("");
  const assignable=users.filter(u=>u.active&&!u.deleted_at).map(u=>'<option value="'+u.id+'">'+esc(u.username)+(u.role==="admin"?" (Admin)":"")+'</option>').join("");
  $("ownerFilter").innerHTML='<option value="">Tất cả tài khoản</option>'+options;$("studentOwner").innerHTML=assignable;
  if([...$("ownerFilter").options].some(o=>o.value===old))$("ownerFilter").value=old;
  $("userList").innerHTML=users.filter(u=>!u.deleted_at).map(u=>{
    const count=Number(u.student_count)||0;
    const archived=Math.max(0,count-(Number(u.active_student_count)||0));
    const details='<div class="manager-account-name"><strong>'+esc(u.username)+'</strong><span class="manager-account-meta">'+(u.role==="admin"?"Quản trị viên":"Nhân viên")+' · '+(u.active?"Đang hoạt động":"Đã khóa")+'</span><span class="manager-account-meta">'+count+' hồ sơ phụ trách'+(archived?' · '+archived+' trong Thùng rác':'')+'</span></div>';
    const edit='<button type="button" class="manager-edit-button" data-manager-edit="'+u.id+'">Chỉnh sửa</button>';
    const transfer=count?'<button type="button" class="manager-transfer-button" data-manager-transfer="'+u.id+'">Bàn giao</button>':'';
    const staff=u.role==="admin"?'':'<button type="button" data-reset="'+u.id+'">Đặt lại mật khẩu</button><button type="button" data-toggle="'+u.id+'" data-active="'+u.active+'">'+(u.active?"Khóa":"Mở khóa")+'</button>';
    const deleteBtn='<button type="button" class="manager-delete-button" data-manager-delete="'+u.id+'" '+(String(u.id)===String(me?.id)?'disabled title="Không thể xóa tài khoản đang dùng"':'')+'>Xóa</button>';
    return '<div class="user-item manager-account-row">'+details+'<div class="manager-account-actions">'+edit+transfer+staff+deleteBtn+'</div></div>';
  }).join("");
}
async function loadStudentAccounts(){
  try{
    studentAccounts=await rpc("app_list_student_accounts",{p_token:token})||[];
    studentAccountsReady=true;
  }catch(error){
    studentAccounts=[];studentAccountsReady=false;
    const missing=/app_list_student_accounts|schema cache|PGRST202/i.test(errText(error));
    if(!missing)toast(errText(error));
  }
}
async function loadPublicTheoryAccounts(){
  try{
    publicTheoryAccounts=await rpc("app_admin_list_public_theory_accounts",{p_token:token})||[];
    publicTheoryAccountsReady=true;
  }catch(error){
    publicTheoryAccounts=[];publicTheoryAccountsReady=false;
    const missing=/app_admin_list_public_theory_accounts|schema cache|PGRST202/i.test(errText(error));
    if(!missing)toast(errText(error));
  }
}
function renderPublicTheoryAccounts(){
  const query=normalize($("publicTheoryAccountSearch").value);
  const items=publicTheoryAccounts.filter(account=>!query||normalize(`${account.full_name} ${account.phone} ${account.username}`).includes(query));
  $("publicAccountTotal").textContent=publicTheoryAccounts.length;
  $("publicAccountActive").textContent=publicTheoryAccounts.filter(account=>account.active).length;
  $("publicAccountStarted").textContent=publicTheoryAccounts.filter(account=>Number(account.answered_count)>0||Number(account.exam_count)>0).length;
  $("publicAccountPassed").textContent=publicTheoryAccounts.reduce((sum,account)=>sum+(Number(account.passed_exam_count)||0),0);
  if(!publicTheoryAccountsReady){
    $("publicTheoryAccountList").innerHTML='<div class="public-account-empty">Cần chạy file <b>CAP-NHAT-TAI-KHOAN-NGUOI-HOC-BEN-NGOAI.sql</b> trong Supabase để kích hoạt tính năng này.</div>';
    return;
  }
  $("publicTheoryAccountList").innerHTML=items.length?items.map(account=>`
    <article class="public-account-card ${account.active?"":"is-locked"}">
      <div class="public-account-main">
        <span class="public-account-avatar">${esc((account.full_name||account.username||"?").trim().charAt(0).toUpperCase())}</span>
        <div><strong>${esc(account.full_name||"Chưa có tên")}</strong><span>@${esc(account.username)} · ${esc(account.phone||"Chưa có SĐT")}</span></div>
        <em class="${account.active?"active":"locked"}">${account.active?"Đang hoạt động":"Đã khóa"}</em>
      </div>
      <div class="public-account-progress">
        <span><small>Đã học</small><b>${Number(account.answered_count)||0}/600</b></span>
        <span><small>Thi thử</small><b>${Number(account.exam_count)||0} bài</b></span>
        <span><small>Đã đạt</small><b>${Number(account.passed_exam_count)||0} bài</b></span>
        <span><small>Điểm tốt nhất</small><b>${account.best_score==null?"—":`${Number(account.best_score)}/${Number(account.best_total)||0}`}</b></span>
      </div>
      <div class="public-account-meta"><span>Tạo: ${esc(dateTime(account.created_at))}</span><span>Đăng nhập: ${esc(dateTime(account.last_login_at))}</span><span>Học gần nhất: ${esc(dateTime(account.last_activity))}</span></div>
      <div class="public-account-actions">
        <button data-public-reset="${account.id}" type="button">Đặt lại mật khẩu</button>
        <button data-public-toggle="${account.id}" data-active="${account.active}" type="button">${account.active?"Khóa tài khoản":"Mở khóa"}</button>
        <button class="danger" data-public-delete="${account.id}" data-name="${esc(account.full_name||account.username)}" type="button">Xóa</button>
      </div>
    </article>`).join(""):'<div class="public-account-empty">Không tìm thấy tài khoản phù hợp.</div>';
}
$("publicTheoryAccountsBtn").onclick=async()=>{
  $("publicTheoryAccountError").textContent="";
  $("publicTheoryAccountSearch").value="";
  $("publicTheoryAccountsDialog").showModal();
  await loadPublicTheoryAccounts();renderPublicTheoryAccounts();
};
$("publicTheoryAccountSearch").oninput=renderPublicTheoryAccounts;
$("publicTheoryAccountList").onclick=async event=>{
  const button=event.target.closest("button");if(!button)return;
  const id=button.dataset.publicReset||button.dataset.publicToggle||button.dataset.publicDelete;
  if(!id)return;
  const currentAccount=publicTheoryAccounts.find(account=>String(account.id)===String(id));
  $("publicTheoryAccountError").textContent="";
  button.disabled=true;
  try{
    if(button.dataset.publicReset){
      const password=prompt("Nhập mật khẩu tạm mới (ít nhất 8 ký tự):");
      if(!password)return;
      await rpc("app_admin_reset_public_theory_password",{p_token:token,p_account_id:id,p_password:password});
      await recordAudit("public_password_reset","public_theory_account",id,currentAccount?.full_name||currentAccount?.username||"");
      toast("Đã đặt lại mật khẩu và mở khóa tài khoản");
    }else if(button.dataset.publicToggle){
      const active=button.dataset.active==="true";
      await rpc("app_admin_set_public_theory_active",{p_token:token,p_account_id:id,p_active:!active});
      await recordAudit("public_account_status_changed","public_theory_account",id,currentAccount?.full_name||currentAccount?.username||"",{active:!active});
      toast(active?"Đã khóa tài khoản":"Đã mở khóa tài khoản");
    }else{
      const name=button.dataset.name||"tài khoản này";
      if(!confirm(`Xóa vĩnh viễn ${name} và toàn bộ tiến độ học, lịch sử thi?`))return;
      await rpc("app_admin_delete_public_theory_account",{p_token:token,p_account_id:id});
      await recordAudit("public_account_deleted","public_theory_account",id,name);
      toast("Đã xóa tài khoản người học");
    }
    await loadPublicTheoryAccounts();renderPublicTheoryAccounts();
  }catch(error){$("publicTheoryAccountError").textContent=errText(error)}
  finally{button.disabled=false}
};
let theoryDetailRequest=0;
async function openTheoryDetail(student){
  if(me?.role!=="admin"||!student)return;
  if(!theoryProgressReady){toast("Chưa tải được tiến độ học viên. Vui lòng thử lại.");return;}
  const request=++theoryDetailRequest;
  const dialog=$("theoryProgressDialog"),bankTotal=isMotorcycleLicense(student.license_class)?250:600;
  $("theoryDetailKicker").textContent="LÝ THUYẾT "+bankTotal+" CÂU";
  $("theoryDetailTitle").textContent=`Tiến độ của ${student.name}`;
  $("theoryDetailMeta").textContent=`${student.student_code||"Chưa có mã"} · ${student.license_class||"Chưa có hạng"}`;
  $("theoryDetailError").textContent="";
  $("theoryDetailMetrics").innerHTML='<div class="theory-detail-loading">Đang tải tiến độ và lịch sử thi…</div>';
  $("theoryExamSummary").innerHTML="";
  $("theoryHistoryCaption").textContent="Đang tải toàn bộ lịch sử…";
  $("theoryExamHistory").innerHTML="";
  $("theoryHistoryPager").hidden=true;
  $("theoryHistoryPrev").onclick=null;
  $("theoryHistoryNext").onclick=null;
  if(!dialog.open)dialog.showModal();
  try{
    const detail=await rpc("app_admin_get_theory_detail",{p_token:token,p_student_id:student.id});
    if(request!==theoryDetailRequest||!dialog.open)return;
    const answered=Number(detail.answered_count)||0,correct=Number(detail.correct_count)||0,wrong=Number(detail.wrong_count)||0;
    const accuracy=answered?Math.round(correct/answered*100):0,attempts=Array.isArray(detail.attempts)?detail.attempts:[];
    const summary=summarizeExamHistory(attempts);
    $("theoryDetailMetrics").innerHTML=`
      <article><small>Đã học</small><strong>${answered}/${bankTotal}</strong><span>${answered>bankTotal?"Có dữ liệu học từ bộ câu hỏi cũ":Math.round(answered/bankTotal*100)+"% bộ câu hỏi"}</span></article>
      <article><small>Trả lời đúng</small><strong>${correct}</strong><span>${accuracy}% trong số đã học</span></article>
      <article><small>Cần ôn lại</small><strong>${wrong}</strong><span>${Number(detail.bookmarks_count)||0} câu đánh dấu</span></article>
      <article><small>Lần hoạt động cuối</small><strong class="date-value">${esc(dateTime(detail.last_activity))}</strong><span>Mã câu gần nhất: ${Number(detail.last_question_id)||1}</span></article>`;
    $("theoryExamSummary").innerHTML=`
      <article><small>Tổng bài thi</small><strong>${summary.total}</strong></article>
      <article><small>Đạt</small><strong class="history-passed">${summary.passed}</strong></article>
      <article><small>Chưa đạt</small><strong class="history-failed">${summary.failed}</strong></article>
      <article><small>Điểm cao nhất</small><strong>${summary.best?Number(summary.best.score)+"/"+Number(summary.best.total):"—"}</strong></article>`;
    $("theoryHistoryCaption").textContent=`Toàn bộ ${summary.total} bài thi đã lưu`+(summary.recovered?` · ${summary.recovered} bài khôi phục từ thông báo`:"");
    let page=1;
    function renderPage(){
      if(request!==theoryDetailRequest)return;
      const p=examHistoryPage(attempts,page,20);page=p.current;
      $("theoryExamHistory").innerHTML=p.rows.length?p.rows.map(attempt=>{
        const recovered=attempt.recovered_from_notification===true;
        const completed=attempt.client_completed_at;
        const delayed=completed&&Math.abs(Date.parse(completed)-Date.parse(attempt.submitted_at))>=60000;
        return `<tr>
          <td><strong>Hạng ${esc(attempt.license_class)}</strong><span>${esc(dateTime(attempt.submitted_at))}</span>${recovered?'<small class="history-recovered">Khôi phục từ thông báo</small>':""}${delayed?`<small class="history-recovered">Thi trên thiết bị: ${esc(dateTime(completed))}</small>`:""}</td>
          <td><b>${Number(attempt.score)||0}/${Number(attempt.total)||0}</b></td>
          <td><span class="exam-attempt-state ${attempt.passed?"passed":"failed"}">${attempt.passed?"Đạt":"Chưa đạt"}</span>${attempt.critical_correct?"":"<small>Sai câu điểm liệt</small>"}</td>
          <td>${attempt.elapsed_seconds==null?"Không có dữ liệu":esc(theoryDuration(attempt.elapsed_seconds))}</td></tr>`;
      }).join(""):'<tr><td colspan="4"><div class="theory-history-empty">Chưa có bài thi thử được lưu trên hệ thống.</div></td></tr>';
      $("theoryHistoryPager").hidden=p.total===0;
      $("theoryHistoryPage").textContent=`${p.first}–${p.last}/${p.total} · Trang ${p.current}/${p.pages}`;
      $("theoryHistoryPrev").disabled=p.current===1;
      $("theoryHistoryNext").disabled=p.current===p.pages;
      const wrap=$("theoryExamHistory").closest(".theory-history-wrap");if(wrap)wrap.scrollTop=0;
    }
    $("theoryHistoryPrev").onclick=()=>{page--;renderPage()};
    $("theoryHistoryNext").onclick=()=>{page++;renderPage()};
    renderPage();
  }catch(error){
    if(request!==theoryDetailRequest)return;
    $("theoryDetailMetrics").innerHTML="";
    $("theoryHistoryCaption").textContent="Không tải được lịch sử thi.";
    $("theoryDetailError").textContent=errText(error);
  }
}
function suggestedStudentUsername(student){
  const source=student.student_code||student.phone||student.name||"hocvien";
  const cleaned=normalize(source).replace(/[^a-z0-9]+/g,".").replace(/^\.+|\.+$/g,"").slice(0,35);
  return `hv.${cleaned||"hocvien"}`;
}
function openStudentAccount(student){
  if(me?.role!=="admin"||!studentAccountsReady)return;
  selectedStudentAccount={student,account:studentAccounts.find(item=>item.student_id===String(student.id))||null};
  const {account}=selectedStudentAccount;
  $("studentAccountError").textContent="";
  $("studentAccountSummary").innerHTML=`<div class="student-account-avatar">${student.photo_data?`<img src="${student.photo_data}" alt="">`:"HV"}</div><div><strong>${esc(student.name)}</strong><span>${esc(student.student_code||"Chưa có mã")} · ${esc(student.course||"Chưa có khóa")}</span></div>`;
  $("studentAccountStudentId").value=student.id;
  $("studentAccountForm").classList.toggle("hidden",Boolean(account));
  $("studentAccountActions").classList.toggle("hidden",!account);
  if(account){
    $("studentAccountStatus").innerHTML=`Tên đăng nhập: <strong>${esc(account.username)}</strong><span class="student-login-state ${account.active?"active":"locked"}">${account.active?"Đang hoạt động":"Đã khóa"}</span>${account.force_change_password?"<small>Học viên cần đổi mật khẩu ở lần đăng nhập tiếp theo.</small>":""}`;
    $("toggleStudentAccountBtn").textContent=account.active?"Khóa tài khoản":"Mở khóa tài khoản";
    $("toggleStudentAccountBtn").classList.toggle("danger",account.active);
  }else{
    $("studentAccountUsername").value=suggestedStudentUsername(student);
    $("studentAccountPassword").value="";
  }
  $("studentAccountDialog").showModal();
  if(!account)setTimeout(()=>$("studentAccountUsername").focus(),50);
}
$("studentAccountForm").onsubmit=async event=>{
  event.preventDefault();$("studentAccountError").textContent="";
  const username=$("studentAccountUsername").value.trim().toLowerCase();
  $("createStudentAccountBtn").disabled=true;
  try{
    await rpc("app_create_student_account",{p_token:token,p_student_id:$("studentAccountStudentId").value,p_username:username,p_password:$("studentAccountPassword").value});
    await recordAudit("student_account_created","student",selectedStudentAccount?.student?.id,selectedStudentAccount?.student?.name||"",{username});
    await loadStudentAccounts();renderStudents();$("studentAccountDialog").close();
    toast(`Đã tạo tài khoản học viên ${username}`);
  }catch(error){$("studentAccountError").textContent=errText(error)}
  finally{$("createStudentAccountBtn").disabled=false}
};
$("resetStudentPasswordBtn").onclick=async()=>{
  const account=selectedStudentAccount?.account;if(!account)return;
  const password=prompt(`Nhập mật khẩu tạm mới cho ${account.username} (ít nhất 8 ký tự):`);
  if(!password)return;
  try{
    await rpc("app_admin_reset_student_password",{p_token:token,p_account_id:account.id,p_password:password});
    await recordAudit("student_password_reset","student_account",account.id,selectedStudentAccount?.student?.name||account.username);
    await loadStudentAccounts();renderStudents();$("studentAccountDialog").close();toast("Đã đặt lại mật khẩu học viên");
  }catch(error){$("studentAccountError").textContent=errText(error)}
};
$("toggleStudentAccountBtn").onclick=async()=>{
  const account=selectedStudentAccount?.account;if(!account)return;
  try{
    await rpc("app_set_student_account_active",{p_token:token,p_account_id:account.id,p_active:!account.active});
    await recordAudit("student_account_status_changed","student_account",account.id,selectedStudentAccount?.student?.name||account.username,{active:!account.active});
    await loadStudentAccounts();renderStudents();$("studentAccountDialog").close();toast(account.active?"Đã khóa tài khoản học viên":"Đã mở khóa tài khoản học viên");
  }catch(error){$("studentAccountError").textContent=errText(error)}
};
// Admin-controlled handover: server checks rights, ownership and the exact moved count.
let handoverSourceStudents=[];
let handoverPickedIds=new Set();
let handoverFetchSeq=0;
function handoverSource(){
  return users.find(item=>String(item.id)===String($("handoverFrom").value));
}
function handoverMode(){
  return $("handoverForm").querySelector('input[name="handoverMode"]:checked')?.value||"all";
}
function handoverStats(){
  const source=handoverSource();
  const total=Number(source?.student_count)||0;
  const active=Number(source?.active_student_count)||0;
  const archived=Math.max(0,total-active);
  $("handoverScopeHint").textContent=source
    ?(total+" hồ sơ do "+source.username+" phụ trách: "+active+" đang hoạt động, "+archived+" trong Thùng rác.")
    :"Không có tài khoản nào đang phụ trách học viên.";
}
function handoverFillReceivers(){
  const sourceId=$("handoverFrom").value,previous=$("handoverTo").value;
  const recipients=users.filter(u=>u.active&&!u.deleted_at&&String(u.id)!==String(sourceId));
  $("handoverTo").innerHTML=recipients.map(u=>'<option value="'+u.id+'">'+esc(u.username)+' · '+(u.role==="admin"?"Quản trị viên":"Nhân viên")+'</option>').join("");
  if(recipients.some(u=>String(u.id)===String(previous)))$("handoverTo").value=previous;
  else if(recipients.some(u=>String(u.id)===String(me?.id)))$("handoverTo").value=me.id;
  $("handoverSubmit").disabled=!handoverSource()||!recipients.length;
}
function handoverVisibleStudents(){
  const query=normalize($("handoverSearch").value||"");
  return handoverSourceStudents.filter(s=>!query||normalize([s.name,s.student_code,s.phone].join(" ")).includes(query));
}
function handoverRenderStudents(){
  const filtered=handoverVisibleStudents();
  $("handoverStudents").innerHTML=filtered.length?filtered.map(s=>{
    const isSelected=handoverPickedIds.has(String(s.id));
    return '<label><input type="checkbox" data-handover-student="'+s.id+'" '+(isSelected?'checked':'')+'><span><strong>'+esc(s.name||"Học viên")+'</strong><small>'+esc(s.student_code||"")+' · '+esc(s.license_class||"")+' · '+esc(s.course||"Chưa có khóa")+'</small></span></label>';
  }).join(""):"<p>Không tìm thấy hồ sơ đang hoạt động phù hợp.</p>";
  $("handoverSelectAll").checked=filtered.length>0&&filtered.every(s=>handoverPickedIds.has(String(s.id)));
  $("handoverSelectAll").indeterminate=filtered.some(s=>handoverPickedIds.has(String(s.id)))&&!$("handoverSelectAll").checked;
  $("handoverSelectedCount").textContent=handoverPickedIds.size+" học viên được chọn (tối đa 500 mỗi lần)";
}
async function handoverLoadSourceStudents(){
  const seq=++handoverFetchSeq,sourceId=$("handoverFrom").value;
  handoverSourceStudents=[];
  $("handoverStudents").innerHTML="<p>Đang tải danh sách hồ sơ…</p>";
  if(!sourceId)return handoverRenderStudents();
  try{
    const data=await rpc("app_list_students",{p_token:token,p_owner_id:sourceId});
    if(seq!==handoverFetchSeq)return;
    handoverSourceStudents=Array.isArray(data)?data.filter(s=>!s.deleted_at):[];
    handoverRenderStudents();
  }catch(error){
    if(seq!==handoverFetchSeq)return;
    $("handoverStudents").textContent="Không tải được danh sách học viên: "+errText(error);
    $("handoverError").textContent=errText(error);
  }
}
function handoverSwitchMode(){
  $("handoverStudentsWrap").hidden=handoverMode()!=="selected";
  $("handoverError").textContent="";
  if(handoverMode()==="selected")handoverRenderStudents();
}
function handoverRenderHistory(history){
  $("handoverHistoryList").innerHTML=history.length?history.map(item=>{
    const d=item.details||{};
    const when=item.created_at?new Date(item.created_at).toLocaleString("vi-VN"):"";
    const oldName=d.from_username||"Tài khoản trước";
    const newName=d.to_username||"Tài khoản mới";
    const detail=d.note?' · Ghi chú: '+esc(d.note):"";
    return '<article class="handover-history-item"><strong>'+esc(item.student_name||d.student_code||"Học viên")+' · '+esc(d.student_code||"")+'</strong><span>'+esc(oldName)+' → '+esc(newName)+'</span><small>'+esc(when)+' · Thực hiện: '+esc(item.actor_username||"Quản trị viên")+(d.was_deleted?" · Hồ sơ lưu trữ":"")+detail+'</small></article>';
  }).join(""):"<p>Chưa có lịch sử bàn giao.</p>";
}
async function handoverLoadHistory(){
  $("handoverHistoryList").textContent="Đang tải lịch sử…";
  try{
    const history=await rpc("app_admin_list_student_transfers",{p_token:token,p_limit:60});
    handoverRenderHistory(Array.isArray(history)?history:[]);
  }catch(error){$("handoverHistoryList").textContent="Chưa tải được lịch sử: "+errText(error)}
}
async function openHandoverDialog(preferredFrom="",preferredStudent=""){
  if(me?.role!=="admin")return;
  $("handoverError").textContent="";
  $("handoverConfirm").value="";
  $("handoverNote").value="";
  $("handoverSearch").value="";
  handoverPickedIds=new Set(preferredStudent?[String(preferredStudent)]:[]);
  for(const input of $("handoverForm").querySelectorAll('input[name="handoverMode"]')){
    input.checked=input.value===(preferredStudent?"selected":"all");
  }
  try{await loadUsers()}
  catch(error){$("userError").textContent=errText(error);return}
  const withStudents=users.filter(u=>(Number(u.student_count)||0)>0);
  $("handoverFrom").innerHTML=withStudents.map(u=>'<option value="'+u.id+'">'+esc(u.username)+(u.deleted_at?" (Đã xóa)":"")+' · '+(Number(u.student_count)||0)+' hồ sơ</option>').join("");
  if(withStudents.some(u=>String(u.id)===String(preferredFrom)))$("handoverFrom").value=preferredFrom;
  if(!$("handoverFrom").value){
    $("userError").textContent="Hiện không có hồ sơ nào cần bàn giao.";
    return;
  }
  handoverStats();
  handoverFillReceivers();
  handoverSwitchMode();
  $("handoverDialog").showModal();
  await Promise.allSettled([handoverLoadSourceStudents(),handoverLoadHistory()]);
}
$("openHandoverBtn").onclick=()=>void openHandoverDialog();
$("handoverFrom").onchange=()=>{
  handoverPickedIds=new Set();
  $("handoverSearch").value="";
  $("handoverConfirm").value="";
  handoverStats();
  handoverFillReceivers();
  void handoverLoadSourceStudents();
};
$("handoverSearch").oninput=handoverRenderStudents;
for(const radio of $("handoverForm").querySelectorAll('input[name="handoverMode"]'))radio.onchange=handoverSwitchMode;
$("handoverStudents").onchange=event=>{
  const id=event.target.dataset.handoverStudent;
  if(!id)return;
  if(event.target.checked)handoverPickedIds.add(String(id));
  else handoverPickedIds.delete(String(id));
  handoverRenderStudents();
};
$("handoverSelectAll").onchange=event=>{
  for(const student of handoverVisibleStudents()){
    if(event.target.checked)handoverPickedIds.add(String(student.id));
    else handoverPickedIds.delete(String(student.id));
  }
  handoverRenderStudents();
};
$("handoverReloadHistory").onclick=()=>void handoverLoadHistory();
$("handoverForm").onsubmit=async event=>{
  event.preventDefault();
  $("handoverError").textContent="";
  const source=handoverSource(),to=users.find(u=>String(u.id)===String($("handoverTo").value));
  if(!source||!to||!to.active||to.deleted_at)return $("handoverError").textContent="Vui lòng chọn tài khoản bàn giao và người tiếp nhận còn hoạt động.";
  if(String(source.id)===String(to.id))return $("handoverError").textContent="Người bàn giao và người tiếp nhận không được trùng nhau.";
  if($("handoverConfirm").value.trim().toLowerCase()!==source.username.toLowerCase())
    return $("handoverError").textContent="Tên đăng nhập xác nhận chưa đúng.";
  const selected=handoverMode()==="selected"?[...handoverPickedIds]:null;
  if(selected&&(!selected.length||selected.length>500))return $("handoverError").textContent="Hãy chọn từ 1 đến 500 học viên đang hoạt động.";
  const amount=selected?selected.length:Number(source.student_count)||0;
  if(!amount)return $("handoverError").textContent="Tài khoản này không có hồ sơ để chuyển.";
  const archived=selected?0:Math.max(0,amount-(Number(source.active_student_count)||0));
  const message="BÀN GIAO "+amount+" HỒ SƠ\n\nTừ: "+source.username+"\nĐến: "+to.username+"\n"+(archived?"Bao gồm "+archived+" hồ sơ trong Thùng rác.\n":"")+"\nChỉ chuyển quyền phụ trách. Học phí, mã học viên, lịch và lịch sử giữ nguyên.\n\nBạn xác nhận thực hiện?";
  if(!confirm(message))return;
  $("handoverSubmit").disabled=true;
  try{
    const result=await rpc("app_admin_transfer_students",{
      p_token:token,p_from_user_id:source.id,p_to_user_id:to.id,
      p_student_ids:selected,p_note:$("handoverNote").value.trim()
    });
    await Promise.all([loadUsers(),loadStudents()]);
    $("handoverDialog").close();
    toast("Đã bàn giao "+(result?.moved||amount)+" hồ sơ từ "+source.username+" sang "+to.username+".");
  }catch(error){$("handoverError").textContent=errText(error)}
  finally{$("handoverSubmit").disabled=false}
};

$("usersBtn").onclick=()=>{$("userError").textContent="";$("usersDialog").showModal()};
$("userForm").onsubmit=async event=>{
  event.preventDefault();$("userError").textContent="";$("createUserBtn").disabled=true;
  const username=$("newUsername").value.trim().toLowerCase(),role=$("newUserRole").value;
  try{
    const created=await rpc("app_admin_create_manager",{p_token:token,p_username:username,p_password:$("newPassword").value,p_role:role});
    event.target.reset();
    toast("Đã tạo "+(created.role==="admin"?"quản trị viên":"nhân viên"));
    await loadUsers();
  }
  catch(error){$("userError").textContent=errText(error)}finally{$("createUserBtn").disabled=false}
};
function openManagerEdit(userId){
  const user=users.find(item=>String(item.id)===String(userId));
  if(!user)return;
  $("editManagerError").textContent="";
  $("editManagerId").value=user.id;
  $("editManagerUsername").value=user.username;
  $("editManagerRole").value=user.role;
  $("editManagerRole").disabled=String(user.id)===String(me?.id);
  $("editManagerPassword").value="";
  $("editManagerPassword").disabled=user.role==="admin";
  $("editManagerHelp").textContent=user.role==="admin"
    ?"Mật khẩu quản trị viên được đổi tại mục Đổi mật khẩu của chính tài khoản. Để tránh mất quyền truy cập, bạn không thể tự hạ quyền quản trị."
    :"Để trống mật khẩu nếu không đổi. Khi thay đổi quyền hoặc mật khẩu, tài khoản này sẽ phải đăng nhập lại.";
  $("editManagerDialog").showModal();
}
$("editManagerForm").onsubmit=async event=>{
  event.preventDefault();
  $("editManagerError").textContent="";
  const id=$("editManagerId").value;
  const user=users.find(item=>String(item.id)===String(id));
  if(!user)return $("editManagerError").textContent="Không tìm thấy tài khoản.";
  const username=$("editManagerUsername").value.trim().toLowerCase();
  const role=$("editManagerRole").value;
  const password=$("editManagerPassword").value;
  if(!/^[a-z0-9._-]{4,40}$/.test(username))return $("editManagerError").textContent="Tên đăng nhập gồm 4–40 ký tự không dấu, chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang.";
  if(password&&password.length<8)return $("editManagerError").textContent="Mật khẩu mới phải có ít nhất 8 ký tự.";
  if(username===user.username&&role===user.role&&!password)return $("editManagerDialog").close();
  const updatingSelf=String(id)===String(me?.id);
  if(updatingSelf&&role!==user.role)return $("editManagerError").textContent="Không thể tự thay đổi quyền đang đăng nhập.";
  $("saveManagerEditBtn").disabled=true;
  try{
    const saved=await rpc("app_admin_update_manager",{
      p_token:token,p_user_id:id,p_username:username,p_role:role,p_password:password||null
    });
    if(updatingSelf){
      me.username=saved.username;
      $("accountName").textContent=me.username+" · Admin";
      if(localStorage.getItem("hv_saved_user")===user.username)localStorage.setItem("hv_saved_user",saved.username);
    }
    $("editManagerDialog").close();
    await loadUsers();
    toast("Đã cập nhật tài khoản quản lý");
  }catch(error){$("editManagerError").textContent=errText(error)}
  finally{$("saveManagerEditBtn").disabled=false}
};
$("userList").onclick=async event=>{
  const button=event.target.closest("button");if(!button)return;
  try{
    if(button.dataset.managerEdit){openManagerEdit(button.dataset.managerEdit);return}
    if(button.dataset.managerTransfer){await openHandoverDialog(button.dataset.managerTransfer);return}
    if(button.dataset.managerDelete){
      const user=users.find(item=>String(item.id)===String(button.dataset.managerDelete));
      if(!user||user.deleted_at)return;
      if(String(user.id)===String(me?.id))throw new Error("Không thể xóa tài khoản đang đăng nhập.");
      if((Number(user.student_count)||0)>0){
        await openHandoverDialog(user.id);
        $("handoverError").textContent="Tài khoản này vẫn còn "+Number(user.student_count)+" hồ sơ. Hãy bàn giao tất cả (kể cả Thùng rác) trước khi xóa tài khoản.";
        return;
      }
      const confirmText=prompt(`XÓA ${user.role==="admin"?"QUẢN TRỊ VIÊN":"NHÂN VIÊN"}: ${user.username}\n\nTài khoản này sẽ bị ngừng truy cập ngay. Dữ liệu học viên và lịch sử sẽ được giữ nguyên.\n\nNhập chính xác tên đăng nhập để xác nhận xóa:`);
      if(confirmText===null)return;
      if(confirmText.trim().toLowerCase()!==user.username)throw new Error("Tên đăng nhập xác nhận không đúng. Chưa xóa tài khoản.");
      if(!confirm(`Xác nhận xóa tài khoản "${user.username}"? Thao tác sẽ thu hồi quyền truy cập ngay.`))return;
      button.disabled=true;
      try{
        await rpc("app_admin_delete_manager",{p_token:token,p_user_id:user.id,p_confirm_username:user.username});
        await loadUsers();
        toast("Đã xóa quyền truy cập tài khoản "+user.username);
      }finally{button.disabled=false}
      return;
    }
    if(button.dataset.toggle){const active=button.dataset.active!=="true",user=users.find(item=>String(item.id)===String(button.dataset.toggle));await rpc("app_set_user_active",{p_token:token,p_user_id:button.dataset.toggle,p_active:active});await recordAudit("manager_status_changed","manager",button.dataset.toggle,user?.username||"",{active});await loadUsers();toast("Đã cập nhật tài khoản")}
    if(button.dataset.reset){const password=prompt("Nhập mật khẩu tạm mới (ít nhất 8 ký tự):");if(password){const user=users.find(item=>String(item.id)===String(button.dataset.reset));await rpc("app_admin_reset_password",{p_token:token,p_user_id:button.dataset.reset,p_password:password});await recordAudit("manager_password_reset","manager",button.dataset.reset,user?.username||"");toast("Đã đặt lại mật khẩu")}}
  }catch(error){$("userError").textContent=errText(error)}
};

function openForcedPassword(){forcePasswordChange=true;$("passwordNotice").textContent="Đây là lần đăng nhập đầu tiên. Anh cần đổi mật khẩu trước khi tiếp tục.";$("passwordClose").classList.add("hidden");$("passwordCancel").classList.add("hidden");$("passwordDialog").showModal()}
$("changePasswordBtn").onclick=()=>{forcePasswordChange=false;$("passwordNotice").textContent="Mật khẩu mới phải có ít nhất 8 ký tự.";$("passwordClose").classList.remove("hidden");$("passwordCancel").classList.remove("hidden");$("passwordError").textContent="";$("passwordDialog").showModal()};
$("passwordForm").onsubmit=async e=>{e.preventDefault();$("passwordError").textContent="";if($("newOwnPassword").value!==$("confirmOwnPassword").value)return $("passwordError").textContent="Hai lần nhập mật khẩu mới không giống nhau.";$("savePasswordBtn").disabled=true;try{await rpc("app_change_password",{p_token:token,p_old_password:$("oldPassword").value,p_new_password:$("newOwnPassword").value});forcePasswordChange=false;me.force_change_password=false;$("passwordDialog").close();e.target.reset();toast("Đã đổi mật khẩu thành công");void openRequestedManagerNotice()}catch(err){$("passwordError").textContent=errText(err)}finally{$("savePasswordBtn").disabled=false}};
document.querySelectorAll("dialog .close").forEach(b=>b.onclick=()=>{const d=b.closest("dialog");if(d===$("passwordDialog")&&forcePasswordChange)return;d.close()});
document.querySelectorAll("dialog").forEach(d=>d.addEventListener("cancel",e=>{if(d===$("passwordDialog")&&forcePasswordChange)e.preventDefault()}));

function dataDate(v){if(v instanceof Date&&!Number.isNaN(v.valueOf()))return v.toISOString().slice(0,10);const s=String(v||"").trim();const m=s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);return m?`${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`:s}
function findCol(headers,names){return headers.findIndex(h=>names.some(n=>h===n||h.includes(n)))}
let excelModulePromise=null;
async function getExcelJS(){
  try{
    excelModulePromise||=import("exceljs");
    const module=await excelModulePromise;
    return module.default||module;
  }catch{
    excelModulePromise=null;
    throw new Error("Không tải được bộ xử lý Excel. Vui lòng kiểm tra kết nối và thử lại.");
  }
}
function excelDate(){return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Ho_Chi_Minh"}).format(new Date())}
function localDatetime(value){
  if(!value)return"";
  const date=value instanceof Date?value:new Date(value);
  if(Number.isNaN(date.valueOf()))return String(value);
  return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
function excelDatetime(value){
  if(!value)return"";
  const local=localDatetime(value),match=local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  return match?`${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}`:String(value);
}
function excelDateOnly(value){return dateOnly(value)}
function dataDatetime(value){
  if(value instanceof Date&&!Number.isNaN(value.valueOf()))return localDatetime(value);
  const text=String(value||"").trim();
  if(!text)return"";
  const match=text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if(match)return `${match[3]}-${match[2].padStart(2,"0")}-${match[1].padStart(2,"0")}T${(match[4]||"00").padStart(2,"0")}:${match[5]||"00"}`;
  const parsed=new Date(text);
  return Number.isNaN(parsed.valueOf())?"":localDatetime(parsed);
}
async function buildExcelFile(workbook,filename){
  const bytes=await workbook.xlsx.writeBuffer();
  return new File([bytes],filename,{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
function excelCellValue(value){
  if(value==null)return"";
  if(value instanceof Date)return value;
  if(typeof value!=="object")return value;
  if("result" in value)return excelCellValue(value.result);
  if("text" in value)return value.text;
  if(Array.isArray(value.richText))return value.richText.map(part=>part.text||"").join("");
  return String(value);
}
function releaseExcelPreview(){
  if(excelPreviewUrl)URL.revokeObjectURL(excelPreviewUrl);
  excelPreviewUrl="";excelPreviewFile=null;
}
function renderExcelPreview({title,file,headers,rows,note,mode,duplicateSummary=null}){
  releaseExcelPreview();
  excelPreviewFile=file||null;
  if(file)excelPreviewUrl=URL.createObjectURL(file);
  $("excelPreviewTitle").textContent=title;
  $("excelPreviewMeta").innerHTML=[
    file?.name&&`<span>${esc(file.name)}</span>`,
    file&&`<span>${new Intl.NumberFormat("vi-VN").format(Math.max(1,Math.ceil(file.size/1024)))} KB</span>`,
    `<span>${rows.length} dòng xem trước</span>`
  ].filter(Boolean).join("");
  $("excelPreviewHead").innerHTML=`<tr>${headers.map(h=>`<th>${esc(h)}</th>`).join("")}</tr>`;
  $("excelPreviewBody").innerHTML=rows.length?rows.map(row=>`<tr>${row.map(value=>`<td>${esc(value)}</td>`).join("")}</tr>`).join(""):`<tr><td colspan="${headers.length}">Không có dữ liệu để xem trước</td></tr>`;
  $("excelPreviewNote").textContent=note||"";
  const exporting=mode==="export";
  $("excelConflictOptions").classList.toggle("hidden",exporting);
  $("excelDuplicateSummary").classList.toggle("hidden",exporting||!duplicateSummary);
  if(duplicateSummary)$("excelDuplicateSummary").innerHTML=`<span class="is-new"><b>${duplicateSummary.new}</b> hồ sơ mới</span><span class="is-existing"><b>${duplicateSummary.existing}</b> trùng dữ liệu</span><span class="is-review"><b>${duplicateSummary.review}</b> cần kiểm tra</span><span class="is-blocked"><b>${duplicateSummary.deleted+duplicateSummary.duplicate_file}</b> sẽ bỏ qua</span>`;
  $("excelOpenBtn").classList.toggle("hidden",!exporting);
  $("excelDownloadBtn").classList.toggle("hidden",!exporting);
  $("excelShareBtn").classList.toggle("hidden",!exporting);
  $("excelImportConfirmBtn").classList.toggle("hidden",exporting);
  if(exporting){
    $("excelOpenBtn").href=excelPreviewUrl;$("excelOpenBtn").download="";
    $("excelDownloadBtn").href=excelPreviewUrl;$("excelDownloadBtn").download=file.name;
  }else{
    $("excelOpenBtn").removeAttribute("href");$("excelDownloadBtn").removeAttribute("href");
  }
  $("excelPreviewDialog").showModal();
}
function closeExcelPreview(accepted=false){
  if(excelImportResolve){const resolve=excelImportResolve;excelImportResolve=null;resolve(accepted?$("excelDuplicateMode").value:false)}
  if($("excelPreviewDialog").open)$("excelPreviewDialog").close();
  releaseExcelPreview();
}
function previewExportFile(file,list){
  const headers=["Họ và tên","Hạng","Lý thuyết online","BĐ Online","KT Online","DAT","BĐ DAT tự động","KT DAT tự động","BĐ DAT cơ khí","KT DAT cơ khí","Tổng học phí","Đã thu"];
  const rows=list.slice(0,20).map(s=>{
    const dates=(parseScheduleFromNotes(s.notes)||{}).dates||{};
    return[s.name,s.license_class,s.online_status,excelDateOnly(dates.online_start),excelDateOnly(dates.online_end),s.dat_status,excelDatetime(dates.dat_auto_start),excelDatetime(dates.dat_auto_end),excelDatetime(dates.dat_manual_start),excelDatetime(dates.dat_manual_end),money(s.tuition_total),money(s.paid)];
  });
  renderExcelPreview({title:"File xuất đã sẵn sàng",file,headers,rows,note:`File có ${list.length} học viên và 25 cột dữ liệu. Bảng đang hiển thị tối đa 20 học viên để kiểm tra nhanh.`,mode:"export"});
}
function importStatusLabel(item){
  const status=item._import?.status;
  return status==="new"?"Mới":status==="existing"?"Sẽ cập nhật":status==="deleted"?"Trong Thùng rác":status==="duplicate_file"?"Trùng trong file":"Cần kiểm tra";
}
function confirmExcelImport(file,analysis,summary){
  $("excelDuplicateMode").value="update";
  renderExcelPreview({
    title:"Kiểm tra trùng trước khi nhập",
    file,
    headers:["Dòng","Trạng thái","Họ và tên","Mã học viên","CCCD","Điện thoại","Lý do đối chiếu"],
    rows:analysis.slice(0,40).map(item=>[item._import.rowNumber,importStatusLabel(item),item.name,item.student_code||"—",item.cccd||"—",item.phone||"—",item._import.reason]),
    note:`Đã kiểm tra ${analysis.length} dòng theo mã học viên, CCCD và số điện thoại. Bảng hiển thị tối đa 40 dòng; hồ sơ cần kiểm tra sẽ được bỏ qua để Admin đối chiếu thủ công.${paymentsReady?" Số tiền đã thu của hồ sơ hiện có chỉ được cập nhật qua Sổ thu & Phiếu thu.":""}`,
    mode:"import",duplicateSummary:summary
  });
  return new Promise(resolve=>{excelImportResolve=resolve});
}
const importFields=["name","date_of_birth","cccd","phone","address","license_class","course","profile_status","online_status","cabin_status","dat_status","graduation_status","exam_status","tuition_total","paid"];
function studentDataForSave(student){
  return Object.fromEntries(importFields.map(field=>[field,student?.[field]??(field==="tuition_total"||field==="paid"?0:"")]).concat([["notes",student?.notes||""],["photo_data",student?.photo_data||""]]));
}
function importDataForSave(item){
  const existing=item._import?.status==="existing"?item._import.match:null;
  if(!existing){const data=studentDataForSave(item);data.notes=item.notes||"";data.photo_data="";return data}
  const data=studentDataForSave(existing);
  for(const field of importFields)if(item._present?.[field]&&!(paymentsReady&&existing&&field==="paid"))data[field]=item[field];
  const touched=item._scheduleTouched||[],notesTouched=Boolean(item._present?.notes);
  if(touched.length||notesTouched){
    const schedule=parseScheduleFromNotes(existing.notes)||{version:1,dates:{},locations:{},note:""};
    schedule.dates=schedule.dates||{};schedule.locations=schedule.locations||{};
    for(const key of touched){if(item._scheduleDates?.[key])schedule.dates[key]=item._scheduleDates[key];else{delete schedule.dates[key];delete schedule.locations[key]}}
    schedule.updatedAt=new Date().toISOString();
    const plainNotes=notesTouched?item._noteText:stripScheduleFromNotes(existing.notes||""),hasSchedule=Object.keys(schedule.dates).length||Object.keys(schedule.locations).length||schedule.note;
    data.notes=embedScheduleInNotes(plainNotes,hasSchedule?schedule:null);
  }
  return data;
}
function financialSummary(list){
  const total=list.reduce((sum,s)=>sum+Math.max(0,Number(s.tuition_total)||0),0);
  const paid=list.reduce((sum,s)=>sum+Math.max(0,Number(s.paid)||0),0);
  return{total,paid,debt:list.reduce((sum,s)=>sum+Math.max(0,(Number(s.tuition_total)||0)-(Number(s.paid)||0)),0),debtCount:list.filter(s=>(Number(s.tuition_total)||0)>(Number(s.paid)||0)).length};
}
$("exportBtn").onclick=async()=>{
  $("exportBtn").disabled=true;
  try{
    const ExcelJS=await getExcelJS(),head=["Mã học viên","Họ và tên","Ngày sinh","CCCD","Điện thoại","Địa chỉ","Hạng","Khóa","Hồ sơ","Lý thuyết online","Bắt đầu lý thuyết online","Kết thúc lý thuyết online","Cabin","DAT","Bắt đầu DAT số tự động","Kết thúc DAT số tự động","Bắt đầu DAT số cơ khí","Kết thúc DAT số cơ khí","Thi tốt nghiệp","Thi sát hạch","Tổng học phí","Đã thu","Còn lại","Tài khoản","Ghi chú"];
    const rows=[head,...students.map(s=>{
      const schedule=parseScheduleFromNotes(s.notes)||{dates:{}};
      return[s.student_code,s.name,s.date_of_birth,s.cccd,s.phone,s.address,s.license_class,s.course,s.profile_status,s.online_status,excelDateOnly(schedule.dates?.online_start),excelDateOnly(schedule.dates?.online_end),s.cabin_status,s.dat_status,excelDatetime(schedule.dates?.dat_auto_start),excelDatetime(schedule.dates?.dat_auto_end),excelDatetime(schedule.dates?.dat_manual_start),excelDatetime(schedule.dates?.dat_manual_end),s.graduation_status,s.exam_status,Math.max(0,Number(s.tuition_total)||0),Math.max(0,Number(s.paid)||0),Math.max(0,Number(s.tuition_total||0)-Number(s.paid||0)),s.owner_username,stripScheduleFromNotes(s.notes)];
    })];
    const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet("DATA HỌC VIÊN",{views:[{state:"frozen",ySplit:1,activeCell:"A2"}]});
    ws.addRows(rows);
    [14,24,13,16,15,28,16,16,18,20,22,22,18,18,22,22,22,22,20,22,16,16,16,16,28].forEach((width,index)=>ws.getColumn(index+1).width=width);
    ws.autoFilter={from:"A1",to:`Y${Math.max(1,rows.length)}`};
    const headerRow=ws.getRow(1);
    headerRow.height=25;
    headerRow.font={bold:true,color:{argb:"FFFFFFFF"}};
    headerRow.alignment={vertical:"middle",horizontal:"center"};
    headerRow.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF155FAF"}};
    for(let r=2;r<=rows.length;r++){
      ws.getCell(`C${r}`).numFmt="dd/mm/yyyy";
      for(const c of ["K","L"])ws.getCell(`${c}${r}`).numFmt="dd/mm/yyyy";
      for(const c of ["O","P","Q","R"])ws.getCell(`${c}${r}`).numFmt="dd/mm/yyyy hh:mm";
      for(const c of ["U","V","W"])ws.getCell(`${c}${r}`).numFmt="#,##0 [$₫-vi-VN]";
    }
    const summary=financialSummary(students),summaryRows=[
      ["TỔNG HỢP TÀI CHÍNH","GIÁ TRỊ"],
      ["Phạm vi",$("ownerFilter")?.value?$("ownerFilter").selectedOptions[0]?.textContent:"Toàn bộ học viên"],
      ["Số học viên",students.length],
      ["Tổng tiền học phí",summary.total],
      ["Số tiền đã đóng",summary.paid],
      ["Số tiền học phí còn nợ",summary.debt],
      ["Số học viên còn nợ",summary.debtCount],
      ["Ngày xuất dữ liệu",excelDate()]
    ];
    const summarySheet=wb.addWorksheet("TỔNG HỢP");
    summarySheet.addRows(summaryRows);
    summarySheet.getColumn(1).width=30;summarySheet.getColumn(2).width=24;
    summarySheet.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};
    summarySheet.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF155FAF"}};
    for(const r of [4,5,6])summarySheet.getCell(`B${r}`).numFmt="#,##0 [$₫-vi-VN]";
    wb.creator="Hệ thống quản lý học viên HỌC LÁI XE CÙNG ĐẠT";
    wb.title="DATA học viên HỌC LÁI XE CÙNG ĐẠT";
    wb.subject="Dữ liệu quản lý học viên lái xe";
    wb.created=new Date();
    const file=await buildExcelFile(wb,`DATA-hoc-vien-${excelDate()}.xlsx`);
    previewExportFile(file,students);
    await recordAudit("excel_export","student_data","",`${students.length} học viên`,{student_count:students.length});
    toast(`Đã tạo file .xlsx gồm ${students.length} học viên`);
  }catch(err){alert(errText(err))}
  finally{$("exportBtn").disabled=false}
};
$("importBtn").onclick=()=>{if(startupHydrating)return toast("Đang đồng bộ dữ liệu. Vui lòng chờ giây lát trước khi nhập Excel.");$("dataFile").value="";$("dataFile").click()};
$("dataFile").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;busy(true);
  try{
    if(me?.role!=="admin")throw new Error("Chỉ tài khoản admin được phép nhập dữ liệu.");
    if(!file.name.toLowerCase().endsWith(".xlsx"))throw new Error("Chỉ chấp nhận file Excel định dạng .xlsx. Không nhận .xls hoặc .csv.");
    if(file.size>20*1024*1024)throw new Error("File Excel .xlsx không được lớn hơn 20 MB.");
    const buffer=await file.arrayBuffer(),signature=new Uint8Array(buffer,0,Math.min(4,buffer.byteLength));
    if(signature[0]!==0x50||signature[1]!==0x4b)throw new Error("File không phải Excel .xlsx hợp lệ hoặc đã bị đổi đuôi.");
    const ExcelJS=await getExcelJS(),workbook=new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const sheet=workbook.getWorksheet("DATA HỌC VIÊN")||workbook.worksheets[0];
    if(!sheet)throw new Error("File Excel không có trang tính.");
    const columnCount=Math.max(1,sheet.columnCount),rows=[];
    sheet.eachRow({includeEmpty:true},row=>rows.push(Array.from({length:columnCount},(_,index)=>excelCellValue(row.getCell(index+1).value))));
    if(rows.length<2)throw new Error("File Excel không có dữ liệu.");
    const h=rows[0].map(normalize),idx={code:findCol(h,["ma hoc vien","ma hv"]),name:findCol(h,["ho va ten","ho ten","hoc vien"]),dob:findCol(h,["ngay sinh"]),cccd:findCol(h,["cccd","cmnd"]),phone:findCol(h,["dien thoai","so dien thoai","sdt"]),address:findCol(h,["dia chi"]),license:findCol(h,["hang dao tao","hang lai xe","hang"]),course:findCol(h,["khoa hoc","khoa"]),profile:findCol(h,["trang thai ho so","ho so"]),online:findCol(h,["ly thuyet online","online"]),onlineStart:findCol(h,["bat dau ly thuyet online","ngay bat dau ly thuyet online","bat dau online"]),onlineEnd:findCol(h,["ket thuc ly thuyet online","ngay ket thuc ly thuyet online","ket thuc online"]),cabin:findCol(h,["cabin"]),dat:findCol(h,["dat"]),datAutoStart:findCol(h,["bat dau dat so tu dong"]),datAutoEnd:findCol(h,["ket thuc dat so tu dong"]),datManualStart:findCol(h,["bat dau dat so co khi"]),datManualEnd:findCol(h,["ket thuc dat so co khi"]),graduation:findCol(h,["thi tot nghiep","tot nghiep"]),exam:findCol(h,["thi sat hach","sat hach"]),total:findCol(h,["tong hoc phi"]),paid:findCol(h,["da thu"]),paid1:findCol(h,["hoc phi lan 1"]),paid2:findCol(h,["hoc phi lan 2"]),paid3:findCol(h,["hoc phi lan 3"]),notes:findCol(h,["ghi chu"])};
    if(idx.name<0)throw new Error("Không tìm thấy cột HỌ VÀ TÊN trong file Excel.");
    if(idx.total<0)throw new Error("Không tìm thấy cột TỔNG HỌC PHÍ trong file Excel.");
    if(idx.paid<0&&idx.paid1<0&&idx.paid2<0&&idx.paid3<0)throw new Error("Không tìm thấy cột ĐÃ THU hoặc các cột HỌC PHÍ LẦN 1, 2, 3.");
    const validRows=rows.slice(1).map((r,i)=>({r,rowNumber:i+2})).filter(({r})=>String(r[idx.name]||"").trim());
    if(!validRows.length)throw new Error("File Excel không có dòng học viên hợp lệ.");
    const records=validRows.map(({r,rowNumber})=>{
      const get=k=>idx[k]>=0?String(r[idx[k]]??"").trim():"",total=toNumber(get("total")),paid=get("paid")?toNumber(get("paid")):toNumber(get("paid1"))+toNumber(get("paid2"))+toNumber(get("paid3"));
      if(total<0||paid<0)throw new Error(`Dòng ${rowNumber}: Học phí không được là số âm.`);
      if(paid>total)throw new Error(`Dòng ${rowNumber}: Số tiền đã thu lớn hơn tổng học phí.`);
      const dates={
        online_start:dataDate(get("onlineStart")),online_end:dataDate(get("onlineEnd")),
        dat_auto_start:dataDatetime(get("datAutoStart")),dat_auto_end:dataDatetime(get("datAutoEnd")),
        dat_manual_start:dataDatetime(get("datManualStart")),dat_manual_end:dataDatetime(get("datManualEnd"))
      };
      for(const [startKey,endKey,label] of [["online_start","online_end","lý thuyết online"],["dat_auto_start","dat_auto_end","DAT số tự động"],["dat_manual_start","dat_manual_end","DAT số cơ khí"]]){
        if(Boolean(dates[startKey])!==Boolean(dates[endKey]))throw new Error(`Dòng ${rowNumber}: Vui lòng nhập đủ ngày bắt đầu và kết thúc ${label}.`);
        if(dates[startKey]&&new Date(dates[endKey])<new Date(dates[startKey]))throw new Error(`Dòng ${rowNumber}: Ngày kết thúc ${label} không được trước ngày bắt đầu.`);
      }
      const scheduleDates=Object.fromEntries(Object.entries(dates).filter(([,value])=>value)),scheduleTouched=[["onlineStart","online_start"],["onlineEnd","online_end"],["datAutoStart","dat_auto_start"],["datAutoEnd","dat_auto_end"],["datManualStart","dat_manual_start"],["datManualEnd","dat_manual_end"]].filter(([column])=>idx[column]>=0).map(([,key])=>key);
      const noteText=get("notes"),notes=embedScheduleInNotes(noteText,Object.keys(scheduleDates).length?{version:1,dates:scheduleDates,locations:{},note:"",updatedAt:new Date().toISOString()}:null);
      return{_rowNumber:rowNumber,student_code:get("code"),name:get("name"),date_of_birth:dataDate(get("dob"))||null,cccd:get("cccd"),phone:get("phone"),address:get("address"),license_class:get("license")||"B số tự động",course:get("course"),profile_status:get("profile")||"Đã ghi nhận",online_status:get("online")||"Chưa hoàn thành",cabin_status:get("cabin")||"Chưa hoàn thành",dat_status:get("dat")||"Chưa thực hiện",graduation_status:get("graduation")||"Chưa hoàn thành",exam_status:get("exam")||"Chưa thi sát hạch",tuition_total:total,paid,notes,_noteText:noteText,_scheduleDates:scheduleDates,_scheduleTouched:scheduleTouched,_present:{name:idx.name>=0,date_of_birth:idx.dob>=0,cccd:idx.cccd>=0,phone:idx.phone>=0,address:idx.address>=0,license_class:idx.license>=0,course:idx.course>=0,profile_status:idx.profile>=0,online_status:idx.online>=0,cabin_status:idx.cabin>=0,dat_status:idx.dat>=0,graduation_status:idx.graduation>=0,exam_status:idx.exam>=0,tuition_total:idx.total>=0,paid:idx.paid>=0||idx.paid1>=0||idx.paid2>=0||idx.paid3>=0,notes:idx.notes>=0}};
    });
    const allStudents=$("ownerFilter").value?await rpc("app_list_students",{p_token:token,p_owner_id:null}):students;
    if(!operationsReady)await loadOperations();
    const analysis=analyzeStudentImport(records,allStudents,deletedStudents),summary=importSummary(analysis);
    busy(false);
    const duplicateMode=await confirmExcelImport(file,analysis,summary);if(!duplicateMode)return;
    const conflictCount=summary.existing+summary.deleted+summary.duplicate_file+summary.review;
    if(duplicateMode==="stop"&&conflictCount)throw new Error(`Đã dừng nhập vì phát hiện ${conflictCount} hồ sơ trùng hoặc cần kiểm tra.`);
    busy(true);
    let created=0,updated=0,skipped=0;
    for(const item of analysis){
      const status=item._import.status;
      if(status==="deleted"||status==="duplicate_file"||status==="review"||(status==="existing"&&duplicateMode==="skip")){skipped++;continue}
      const existing=status==="existing"?item._import.match:null,data=importDataForSave(item);
      const savedId=await rpc("app_save_student",{p_token:token,p_student_id:existing?.id||null,p_data:data,p_owner_id:$("ownerFilter").value||me.id});
      if(paymentsReady)await rpc("app_sync_student_payment_balance",{p_token:token,p_student_id:savedId,p_source:`Số dư từ file Excel ${file.name}`});
      if(existing)updated++;else created++;
    }
    await recordAudit("excel_import","student_data","",file.name,{created,updated,skipped,duplicate_mode:duplicateMode});
    await loadStudents();toast(`Excel hoàn tất: thêm ${created}, cập nhật ${updated}, bỏ qua ${skipped}`);
  }catch(err){alert(errText(err))}finally{busy(false);e.target.value=""}
};

$("excelPreviewClose").onclick=()=>closeExcelPreview(false);
$("excelPreviewCancel").onclick=()=>closeExcelPreview(false);
$("excelImportConfirmBtn").onclick=()=>closeExcelPreview(true);
$("excelPreviewDialog").addEventListener("cancel",e=>{e.preventDefault();closeExcelPreview(false)});
$("excelShareBtn").onclick=async()=>{
  if(!excelPreviewFile)return;
  if(navigator.share&&navigator.canShare?.({files:[excelPreviewFile]})){
    try{await navigator.share({files:[excelPreviewFile],title:"DATA học viên HỌC LÁI XE CÙNG ĐẠT"});toast("Đã mở tùy chọn chia sẻ / lưu file");return}
    catch(error){if(error?.name==="AbortError")return}
  }
  $("excelDownloadBtn").click();toast("Đã lưu file .xlsx vào thiết bị");
};

const savedUsername=localStorage.getItem("hv_saved_user")||"";
if(savedUsername)$("username").value=savedUsername;
$("rememberLogin").checked=defaultRemember({savedUser:savedUsername,preference:localStorage.getItem("hv_remember_preference")||"",installed:installedAppContext()});
$("togglePassword").onclick=()=>{
  const show=$("password").type==="password";
  $("password").type=show?"text":"password";
  $("togglePassword").setAttribute("aria-pressed",String(show));
  $("togglePassword").setAttribute("aria-label",show?"Ẩn mật khẩu":"Hiện mật khẩu");
};

boot();

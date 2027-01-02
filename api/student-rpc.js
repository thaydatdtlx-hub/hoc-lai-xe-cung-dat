const SUPABASE_URL="https://pkzxkvcncipfszeukpwu.supabase.co";
const SUPABASE_KEY="sb_publishable_rrQ2fAG7ZpIKizN3-tss1w_4xPxq3Vo";
const DEFAULT_MAX_BODY_CHARS=20000;
const LARGE_BODY_LIMITS=new Map([
  ["app_save_student",1200000],
  ["app_student_update_profile",1000000],
  ["app_admin_save_training_slot_audience",200000],
  ["app_admin_save_training_slot_pauses",200000],
  ["app_save_exam_results_batch",100000]
]);
const ALLOWED=new Set([
  "app_unified_login","app_public_site_config","app_student_login","app_login","app_me","app_list_students","app_list_users","app_list_student_accounts",
  "app_admin_list_public_theory_accounts","app_admin_list_course_schedules","app_admin_save_course_schedule","app_admin_delete_course_schedule",
  "app_list_deleted_students","app_list_audit_logs","app_list_student_payments","app_list_attendance_records","app_admin_list_theory_progress",
  "app_list_training_hour_targets","app_student_portal","app_student_me","app_student_update_profile","app_student_logout","app_logout",
  "app_student_list_attendance","app_student_list_payments","app_list_training_sessions","app_list_training_requests","app_list_training_slots",
  "app_list_exam_schedule_attempts","app_list_exam_profile_statuses","app_save_exam_schedule_attempt","app_save_exam_results_batch","app_course_exam","app_course_exam_print_record","app_course_exam_student_stats_v1",
  "app_list_notifications","app_mark_notifications_read","app_notice_v5","app_student_get_theory_progress",
  "app_student_save_exam_attempt_v2","app_public_theory_save_exam_attempt_v2",
  "app_save_push_subscription","app_disable_push_subscription","app_create_push_test_notification","app_get_push_subscription_status","app_get_push_test_status",
  "app_student_cancel_training_request","app_student_create_training_request","app_student_create_training_request_slot","app_student_create_training_request_segment","app_student_change_password",
  "app_record_audit","app_save_student","app_admin_set_student_tuition_total","app_admin_save_student_schedule","app_admin_save_training_session",
  "app_admin_delete_training_session","app_admin_save_training_slot","app_admin_save_training_slot_audience","app_admin_save_training_slot_pauses","app_admin_delete_training_slot","app_admin_remove_training_slot","app_admin_review_training_request","app_admin_review_training_request_slot"
]);
async function upstream(fn,serializedBody,timeoutMs=8000){
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{return await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`,{method:"POST",signal:controller.signal,headers:{apikey:SUPABASE_KEY,"Content-Type":"application/json"},body:serializedBody})}
  finally{clearTimeout(timer)}
}
function parsedBody(req){if(req.body&&typeof req.body==="object")return req.body;if(typeof req.body==="string"){try{return JSON.parse(req.body)}catch{return {}}}return {}}
function bodyLimit(fn){return LARGE_BODY_LIMITS.get(fn)||DEFAULT_MAX_BODY_CHARS}
function largeRequestMessage(fn){return fn==="app_save_exam_results_batch"?"Danh sách kết quả quá lớn. Vui lòng lọc theo khóa hoặc ngày thi.":LARGE_BODY_LIMITS.has(fn)?"Ảnh sau khi nén vẫn quá lớn. Vui lòng chọn ảnh khác hoặc giảm kích thước ảnh.":"Dữ liệu gửi lên quá lớn."}
async function pushConfig(res){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
  try{
    const response=await fetch(SUPABASE_URL+"/functions/v1/web-push",{method:"GET",signal:controller.signal,headers:{Accept:"application/json"}});
    const data=await response.json().catch(()=>null),valid=response.ok&&data?.configured===true&&/^[A-Za-z0-9_-]{87}$/.test(data?.publicKey||"");
    return res.status(valid?200:503).json({configured:valid,publicKey:valid?data.publicKey:""});
  }catch{return res.status(503).json({configured:false,publicKey:""})}
  finally{clearTimeout(timer)}
}
// Single browser round trip for the shared login form. Keep the original
// manager-first precedence and use the student RPC only on a definitive
// credential rejection, never after a timeout or an ambiguous response.
async function loginRpc(fn,body){
  const response=await upstream(fn,JSON.stringify(body));
  const data=await response.json().catch(()=>null);
  return {ok:response.ok,status:response.status,data};
}
function credentialRejected(result){
  return result.status===400&&result.data?.code==="P0001"&&
    result.data?.message==="Tên đăng nhập hoặc mật khẩu không đúng.";
}
function sendLoginResult(res,result,kind){
  if(!result.ok)return res.status(result.status).json(result.data||{message:"Không thể đăng nhập."});
  if(typeof result.data?.token!=="string"||!result.data.token)return res.status(502).json({message:"Máy chủ chưa trả phiên đăng nhập. Vui lòng thử lại."});
  return res.status(200).json({...result.data,kind});
}
async function unifiedLogin(body,res){
  const {p_username,p_password}=body;
  if(typeof p_username!=="string"||typeof p_password!=="string"||!p_username.trim()||!p_password)return res.status(400).json({message:"Vui lòng nhập tên đăng nhập và mật khẩu."});
  const params={p_username,p_password};
  const manager=await loginRpc("app_login",params);
  if(manager.ok)return sendLoginResult(res,manager,"manager");
  if(!credentialRejected(manager))return sendLoginResult(res,manager,"manager");
  const learner=await loginRpc("app_student_login",params);
  if(learner.ok&&!["student","public_theory"].includes(learner.data?.role))return res.status(502).json({message:"Máy chủ chưa trả loại tài khoản hợp lệ. Vui lòng thử lại."});
  return sendLoginResult(res,learner,learner.data?.role==="public_theory"?"public_theory":"student");
}
export default async function handler(req,res){
  res.setHeader("Cache-Control","no-store, no-cache, must-revalidate, max-age=0");res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("X-Student-RPC","same-origin-v4");
  if(req.method==="GET"&&String(req.query?.push||"")==="1")return pushConfig(res);
  if(req.method==="GET"){try{const response=await upstream("app_public_site_config","{}",5000);return res.status(response.ok?200:502).json({ok:response.ok,upstreamStatus:response.status})}catch(error){console.error("[student-rpc] health failed",{timeout:error?.name==="AbortError"});return res.status(error?.name==="AbortError"?504:502).json({ok:false})}}
  if(req.method!=="POST")return res.status(405).json({error:"Method not allowed"});
  const incoming=parsedBody(req),fn=String(incoming.fn||"");if(!ALLOWED.has(fn))return res.status(400).json({error:"RPC not allowed"});
  const body=incoming.body&&typeof incoming.body==="object"?incoming.body:{},serializedBody=JSON.stringify(body),limit=bodyLimit(fn);
  if(serializedBody.length>limit)return res.status(413).json({error:"Request too large",message:largeRequestMessage(fn),maxChars:limit});
  try{if(fn==="app_unified_login")return await unifiedLogin(body,res);const timeoutMs=serializedBody.length>DEFAULT_MAX_BODY_CHARS?15000:8000,response=await upstream(fn,serializedBody,timeoutMs),text=await response.text();if(!response.ok)console.warn("[student-rpc] upstream rejected",{fn,status:response.status});res.status(response.status);try{return res.json(text?JSON.parse(text):null)}catch{return res.send(text)}}
  catch(error){const timeout=error?.name==="AbortError";console.error("[student-rpc] upstream unavailable",{fn,timeout});return res.status(timeout?504:502).json({error:timeout?"Upstream timeout":"Upstream unavailable"})}
}


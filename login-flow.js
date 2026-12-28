// Login is a session-creating operation: never retry a request with an
// ambiguous outcome. Fall back only when the deployed proxy cannot support
// the unified operation (for example, an older service worker or local dev).
const LOGIN_TIMEOUT_MS=18000;
const KINDS=new Set(["manager","student","public_theory"]);
const errorMessage=(data,fallback)=>data?.message||data?.details||data?.error||fallback;
function validated(result,kind){
  if(!KINDS.has(kind)||typeof result?.token!=="string"||!result.token)throw new Error("Máy chủ chưa trả phiên đăng nhập. Vui lòng thử lại.");
  return {...result,kind};
}
export function managerLoginIdentity(result){
  if(result?.kind!=="manager"||!result.id||typeof result.username!=="string"||!result.username||
     !["admin","user"].includes(result.role)||result.active!==true||typeof result.force_change_password!=="boolean")return null;
  return {id:result.id,username:result.username,role:result.role,active:result.active,force_change_password:result.force_change_password};
}
export function loginDestination(kind){
  return kind==="student"?"/hoc-vien.html":kind==="public_theory"?"/600-cau-hoi.html":null;
}
async function legacyLogin(body,rpc){
  let manager,managerError;
  try{manager=await rpc("app_login",body)}catch(error){managerError=error}
  if(!managerError)return validated(manager,"manager");
  let student;
  try{student=await rpc("app_student_login",body)}catch(error){
    if(/app_student_login|schema cache|PGRST202/i.test(error?.message||""))throw managerError;
    throw error;
  }
  return validated(student,student?.role==="public_theory"?"public_theory":"student");
}
export async function authenticateUnified(username,password,rpc,fetcher=globalThis.fetch){
  const body={p_username:username,p_password:password};
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),LOGIN_TIMEOUT_MS);
  let response,data;
  try{
    response=await fetcher("/api/student-rpc",{method:"POST",cache:"no-store",
      headers:{"Content-Type":"application/json"},body:JSON.stringify({fn:"app_unified_login",body}),signal:controller.signal});
    data=await response.json().catch(()=>null);
  }catch(error){
    if(error?.name==="AbortError")throw new Error("Kết nối đăng nhập đang chậm. Vui lòng kiểm tra mạng rồi thử lại.");
    throw new Error("Không thể kết nối máy chủ đăng nhập. Vui lòng kiểm tra mạng rồi thử lại.");
  }finally{clearTimeout(timer)}
  // A known missing operation never created a session. Do not silently retry
  // server failures/timeouts; the original login may already have succeeded.
  const unsupported=response.status===404||response.status===405||
    (response.status===400&&data?.error==="RPC not allowed")||
    (response.ok&&!data&&response.headers.get("Content-Type")?.includes("text/html"));
  if(unsupported)return legacyLogin(body,rpc);
  if(!response.ok)throw new Error(errorMessage(data,"Đăng nhập chưa thành công. Vui lòng thử lại."));
  return validated(data,data?.kind);
}

// The prefix and stored kind are routing hints, never permission checks.
// All protected destination pages still validate the token on the server.
export function restoredLearnerDestination(kind,token){
  return typeof token==="string"&&token.startsWith("hvstu_")?loginDestination(kind):null;
}
export function isStoredManager(kind,token){
  return kind==="manager"&&typeof token==="string"&&token.startsWith("hvmgr_");
}
export function isDefinitiveSessionError(error){
  return /phiên (?:đăng nhập|quản trị|học viên).*(?:không hợp lệ|hết hạn)|invalid.*session|session.*expired|không phải tài khoản học viên/i.test(String(error?.message||""));
}

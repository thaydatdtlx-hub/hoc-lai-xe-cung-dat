import {createHash,randomBytes,timingSafeEqual} from "node:crypto";
const DB="https://pkzxkvcncipfszeukpwu.supabase.co";
// Publishable key, already used by the website to authenticate its own session token.
const PUBLIC_KEY="sb_publishable_rrQ2fAG7ZpIKizN3-tss1w_4xPxq3Vo";
export const SITE="https://www.hoclaixecungdat.com";
export const live=()=>process.env.VERCEL_ENV==="production";
const botToken=()=>String(process.env.TELEGRAM_BOT_TOKEN||"").trim();
const dbKey=()=>String(process.env.SUPABASE_SECRET_KEY||"").trim();
export const configured=()=>!!(botToken()&&dbKey());
export const webhookSecret=()=>createHash("sha256").update(botToken()).digest("hex");
export const hashCode=code=>createHash("sha256").update(code).digest("hex");
export const createCode=()=>randomBytes(24).toString("base64url");
export function equalSecret(received,expected){const a=Buffer.from(String(received||"")),b=Buffer.from(String(expected||""));return b.length>0&&a.length===b.length&&timingSafeEqual(a,b);}
export function validChat(message){const chat=message?.chat,from=message?.from;return chat?.type==="private"&&Number.isSafeInteger(chat.id)&&chat.id>0&&from?.id===chat.id&&!from.is_bot;}
const headers=key=>({apikey:key,"Content-Type":"application/json",...(key.startsWith("eyJ")?{Authorization:"Bearer "+key}:{})});
export async function rpc(name,body,{publicAccess=false}={}){
  const key=publicAccess?PUBLIC_KEY:dbKey();if(!key)throw new Error("Database not configured");
  const response=await fetch(`${DB}/rest/v1/rpc/${name}`,{method:"POST",headers:headers(key),body:JSON.stringify(body),signal:AbortSignal.timeout(9000)});
  if(!response.ok)throw new Error("Database request failed");return response.json();
}
export async function validateWebsite(token,kind){
  if(typeof token!=="string"||!token||token.length>500||!["admin","student"].includes(kind))return null;
  try{const raw=await rpc(kind==="admin"?"app_me":"app_student_me",{p_token:token},{publicAccess:true});const a=Array.isArray(raw)?raw[0]:raw;
    if(!a?.id||a.role!==kind||a.force_change_password)return null;
    if(!await rpc("app_telegram_account_valid_v2",{p_role:kind,p_account:a.id}))return null;
    return {role:kind,id:a.id};
  }catch{return null;}
}
export async function getLink(account){
  const key=dbKey();const u=new URL(`${DB}/rest/v1/app_telegram_links_v2`);u.searchParams.set("select","linked_at");u.searchParams.set("role","eq."+account.role);u.searchParams.set("account_id","eq."+account.id);u.searchParams.set("limit","1");
  const r=await fetch(u,{headers:headers(key),signal:AbortSignal.timeout(9000)});if(!r.ok)throw new Error("Link lookup failed");const data=await r.json();return Array.isArray(data)&&data.length>0;
}
export async function telegram(method,body={}){
  const token=botToken();if(!token)throw new Error("Telegram not configured");
  // Never log the URL, token or provider response, which may contain user data.
  let response;try{response=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)})}catch{throw Object.assign(new Error("Telegram unavailable"),{telegramStatus:"network"})}
  const data=await response.json().catch(()=>null);if(!response.ok||!data?.ok)throw Object.assign(new Error("Telegram request failed"),{telegramStatus:Number.isInteger(data?.error_code)?data.error_code:response.status});return data.result;
}
const normalize=v=>String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").trim();
const clean=(v,n=300)=>String(v??"").trim().slice(0,n);
const money=v=>new Intl.NumberFormat("vi-VN").format(Number(v)||0)+" ₫";
const date=v=>{const d=new Date(v);return Number.isFinite(+d)?new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(d):"Chưa cập nhật";};
const label=t=>({exam:"Thi sát hạch",graduation:"Thi tốt nghiệp",cabin:"Học cabin",practice:"Thực hành",familiar:"Làm quen xe",dat_practice:"Thực hành DAT"}[t]||"Lịch đào tạo");
const periodText=p=>p==="today"?"hôm nay":p==="tomorrow"?"ngày mai":"7 ngày tới";
export function classify(message,role){
  const raw=clean(message,240),q=normalize(raw),command=q.replace(/@\w+/g,"");
  const period=/\b(?:ngay mai|tomorrow)\b/.test(q)?"tomorrow":/\b(?:hom nay|today)\b/.test(q)||q==="/today"?"today":"next7";
  if(/^\/(?:start|help)(?:\s|$)/.test(command))return {intent:"help",period};
  if(/^\/disconnect(?:\s|$)/.test(command))return {intent:"disconnect",period};
  let intent="unknown",lookup="";
  if(q==="/notifications"||/thong bao|tin moi/.test(q))intent="notifications";
  else if(q==="/fee"||/hoc phi|con no|cong no|dong tien/.test(q))intent="fee";
  else if(q==="/result"||/ket qua.*thi|thi thu|bao nhieu.*dat|diem thi/.test(q))intent="result";
  else if(q==="/exams"||/lich thi|thi sat hach|sap thi|thi tot nghiep/.test(q))intent="exams";
  else if(q==="/study"||/lich hoc|lich dao tao|hoc thuc hanh|ca hoc|buoi hoc/.test(q))intent="study";
  else if(role==="admin"&&(q==="/registrations"||/dang ky moi|dang ky hoc|hoc vien moi/.test(q)))intent="registrations";
  else if(role==="admin"&&(q==="/today"||q==="/overview"||/bao cao|tong quan|thong ke|bao nhieu hoc vien/.test(q)))intent="overview";
  else if(role==="admin"){
    const m=raw.match(/^(?:\/lookup|tra\s*cứu(?:\s*học\s*viên)?|tìm(?:\s*học\s*viên)?)\s+(.+)$/iu);
    if(m?.[1]?.trim().length>=2){intent="lookup";lookup=clean(m[1],100)}
  }
  // A generic registration question defaults to today, not seven days of past/future data.
  return {intent,period:intent==="registrations"&&period==="next7"?"today":period,lookup};
}
export function helpText(role){
  const common="• Lịch học hôm nay\n• Lịch thi 7 ngày tới\n• Học phí\n• Kết quả thi thử\n• Thông báo mới";
  return `🤖 TRỢ LÝ HỌC LÁI XE CÙNG ĐẠT\n\n${role==="admin"?"Tài khoản quản trị viên đã xác minh.\n• Báo cáo hôm nay\n• Đăng ký học mới\n• Tra cứu học viên [tên hoặc mã]\n":"Tài khoản học viên đã xác minh. Chỉ tra cứu hồ sơ của chính bạn.\n"}${common}\n\n/help: Hướng dẫn\n/disconnect: Hủy liên kết\n\nDữ liệu lấy từ website, không tự suy đoán.`;
}
export function formatResult(result){
  if(!result?.ok)return result?.reason==="unlinked"?"Tài khoản chưa liên kết hoặc đã hết quyền. Hãy kết nối lại từ website.":"Chưa hỗ trợ yêu cầu này. Gõ /help để xem cách sử dụng.";
  const r=result.data,role=result.role,intent=result.intent,p=periodText(result.period);if(r==null)return "Chưa có dữ liệu được ghi nhận cho yêu cầu này.";
  const rows=Array.isArray(r.rows)?r.rows:[];let lines=[];
  switch(intent){
   case "overview": lines=["📊 TỔNG QUAN HÔM NAY",`Học viên trong hồ sơ: ${r.students||0}`,`Đăng ký mới hôm nay: ${r.registrations||0}`,`Còn nợ học phí: ${r.owing||0} học viên`, `Tổng công nợ: ${money(r.debt)}`];break;
   case "registrations":lines=[`📥 ĐĂNG KÝ MỚI ${p.toUpperCase()}`,`${r.count||0} hồ sơ`,...rows.map(x=>`${clean(x.full_name,80)} · ${clean(x.license_class,30)} · ${clean(x.registration_code,35)}`)];break;
   case "fee":lines=role==="admin"?["💳 CÔNG NỢ HIỆN TẠI",`Còn nợ: ${r.count||0} học viên`, `Tổng: ${money(r.debt)}`]:["💳 HỌC PHÍ CỦA BẠN",`Tổng: ${money(r.tuition)}`,`Đã đóng: ${money(r.paid)}`,`Còn lại: ${money(r.debt)}`];break;
   case "study":case "exams":lines=[`📅 ${intent==="study"?"LỊCH HỌC":"LỊCH THI"} ${p.toUpperCase()}`,`${r.count||0} lượt đã ghi nhận trong lịch đào tạo.`,...rows.map(x=>`${x.student?clean(x.student,65)+" · ":""}${label(x.type)}${x.attempt_no?` lần ${x.attempt_no}`:""}\n${date(x.starts_at)} · ${clean(x.location,100)||"Chưa có địa điểm"}`),"Kiểm tra website để đối chiếu lịch và thay đổi mới nhất."];break;
   case "result":lines=role==="student"?["📝 KẾT QUẢ THI THỬ GẦN NHẤT",`${r.score}/${r.total} câu · ${r.passed?"Đạt":"Chưa đạt"}`,date(r.submitted_at)]:[`📝 KẾT QUẢ THI THỬ ${p.toUpperCase()}`,`${r.count||0} lượt · Đạt ${r.passed||0} · Chưa đạt ${r.not_passed||0}`];break;
   case "lookup":lines=["🔎 KẾT QUẢ TRA CỨU",...(rows.length?rows.map(x=>`${clean(x.name,80)} · ${clean(x.student_code,30)} · Hạng ${clean(x.license_class,25)}\nKhóa ${clean(x.course,80)||"Chưa cập nhật"} · ${clean(x.exam_status,60)||"Chưa cập nhật"}`):["Không tìm thấy hồ sơ phù hợp."])];break;
   case "notifications":lines=["🔔 THÔNG BÁO CHƯA ĐỌC",...(rows.length?rows.map(x=>`${clean(x.title,150)} · ${date(x.created_at)}`):["Chưa có thông báo mới."])];break;
   default:return "Chưa hỗ trợ yêu cầu này. Gõ /help.";
  }
  if(Number(r.count)>rows.length&&["registrations","study","exams"].includes(intent))lines.push(`Đang hiển thị ${rows.length}/${r.count} lượt.`);
  return lines.join("\n\n").slice(0,3500);
}
export async function sendMessage(chat,text,role){return telegram("sendMessage",{chat_id:chat,text:clean(text,3800),protect_content:true,link_preview_options:{is_disabled:true},...(role?{reply_markup:{inline_keyboard:[[{text:"Mở website",url:SITE+(role==="student"?"/hoc-vien.html":"/?login=1")}]]}}:{})});}
export function safePushTitle(value){return clean(value,150).replace(/(?:\+?84|0)[\s.-]*\d(?:[\s.-]*\d){8,11}/g,"[đã ẩn số]").replace(/\b\d{9,13}\b/g,"[đã ẩn số]")||"Có thông báo mới";}

import {randomBytes,createHash,createCipheriv,createDecipheriv,timingSafeEqual} from "node:crypto";
import {saveVerifiedTest} from "../lib/google-drive-test-backup.js";
import {saveVerifiedSheet} from "../lib/google-drive-sheets-backup.js";
import {saveWebDataSheet} from "../lib/google-drive-web-data.js";
import {checkActivation,syncAutoData,cleanupAutoData} from "../lib/google-drive-auto.js";
const SITE="https://www.hoclaixecungdat.com", CALLBACK=SITE+"/api/google-drive/callback";
const DB="https://pkzxkvcncipfszeukpwu.supabase.co";
const PUBLIC_KEY="sb_publishable_rrQ2fAG7ZpIKizN3-tss1w_4xPxq3Vo";
const SCOPE="https://www.googleapis.com/auth/drive.file", COOKIE="__Host-hv-drive-state", TABLE="app_drive_backup_connection";
const cid=()=>process.env.GOOGLE_CLIENT_ID||"", secret=()=>process.env.GOOGLE_CLIENT_SECRET||"", dbkey=()=>String(process.env.GOOGLE_DRIVE_SUPABASE_SECRET_KEY||"").trim();
const allowedEmail=()=>String(process.env.GOOGLE_DRIVE_ACCOUNT_EMAIL||"").trim().toLowerCase();
const ready=()=>Boolean(cid()&&secret()&&dbkey()&&allowedEmail());
const production=req=>process.env.VERCEL_ENV==="production"&&req.headers.host==="www.hoclaixecungdat.com";
const protect=res=>{res.setHeader("Cache-Control","no-store, private");res.setHeader("Referrer-Policy","no-referrer")};
const reply=(res,status,data)=>{protect(res);return res.status(status).json(data)};
const key=()=>createHash("sha256").update("hv-drive-v1:"+secret()).digest();
function seal(value,purpose){
 const iv=randomBytes(12),c=createCipheriv("aes-256-gcm",key(),iv);c.setAAD(Buffer.from(purpose));
 const bytes=Buffer.concat([c.update(JSON.stringify(value),"utf8"),c.final()]);
 return [iv,c.getAuthTag(),bytes].map(x=>x.toString("base64url")).join(".");
}
function open(value,purpose){
 const p=String(value).split(".");if(p.length!==3)throw Error("invalid");
 const [iv,tag,bytes]=p.map(x=>Buffer.from(x,"base64url")),d=createDecipheriv("aes-256-gcm",key(),iv);
 d.setAAD(Buffer.from(purpose));d.setAuthTag(tag);return JSON.parse(Buffer.concat([d.update(bytes),d.final()]).toString("utf8"));
}
function same(a,b){const x=Buffer.from(String(a||"")),y=Buffer.from(String(b||""));return x.length===y.length&&timingSafeEqual(x,y)}
function cookie(v,age){return COOKIE+"="+v+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age}
function readCookie(req){return String(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1)||""}
async function request(url,opts={}){
 const r=await fetch(url,{...opts,signal:AbortSignal.timeout(12000)});
 if(!r.ok){const e=new Error("upstream "+r.status);e.upstreamStatus=r.status;throw e;}
 return r.status===204?null:await r.json();
}
async function admin(token){
 if(typeof token!=="string"||token.length<8||token.length>500)return false;
 try{
 const a=await request(DB+"/rest/v1/rpc/app_me",{method:"POST",headers:{apikey:PUBLIC_KEY,"Content-Type":"application/json"},body:JSON.stringify({p_token:token})});
 return Boolean(a?.role==="admin"&&a?.id);
 }catch{return false}
}
const headers=()=>({apikey:dbkey(),"Content-Type":"application/json",...(dbkey().startsWith("eyJ")?{Authorization:"Bearer "+dbkey()}: {})});
async function existing(){const r=await request(DB+"/rest/v1/"+TABLE+"?id=eq.1&select=id,email,root_id,connected_at",{headers:headers()});return r?.[0]||null}
async function save(data){return request(DB+"/rest/v1/"+TABLE,{method:"POST",headers:{...headers(),Prefer:"return=representation"},body:JSON.stringify({id:1,...data})})}
async function exchange(params){return request("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:cid(),client_secret:secret(),...params})})}
async function drive(access,path,options={}){
 return request("https://www.googleapis.com/drive/v3/"+path,{...options,headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"}});
}
async function folder(access,label,tag,parent){
 const q=["trashed = false","mimeType = 'application/vnd.google-apps.folder'","appProperties has { key='hv_backup_role' and value='"+tag+"' }",parent?"'"+parent+"' in parents":"'root' in parents"].join(" and ");
 const r=await drive(access,"files?"+new URLSearchParams({q,fields:"files(id),nextPageToken",pageSize:"100"}));
 if(r.files?.length===1&&!r.nextPageToken)return r.files[0].id;
 if(r.files?.length||r.nextPageToken)throw Error("ambiguous folder");
 const f=await drive(access,"files?fields=id",{method:"POST",body:JSON.stringify({name:label,mimeType:"application/vnd.google-apps.folder",appProperties:{hv_backup_role:tag},...(parent?{parents:[parent]}:{})})});
 if(!f.id)throw Error("missing folder id");return f.id;
}
function redirect(res,result){protect(res);res.setHeader("Location",SITE+"/google-drive-backup.html?result="+result);return res.status(303).end()}
export async function callbackHandler(req,res){
 protect(res);res.setHeader("Set-Cookie",cookie("",0));
 if(req.method!=="GET"||!production(req)||!ready())return reply(res,403,{ok:false});
 try{
 const s=open(readCookie(req),"oauth-state"),q=req.query||{};
 if(q.error||typeof q.code!=="string"||typeof q.state!=="string"||!same(s.state,q.state)||Date.now()>s.expires||!await admin(s.token))return redirect(res,"denied");
 if(await existing())return redirect(res,"already-connected");
 const a=await exchange({code:q.code,redirect_uri:CALLBACK,grant_type:"authorization_code",code_verifier:s.verifier});
 if(!a.refresh_token||!a.access_token||!String(a.scope||"").split(" ").includes(SCOPE))return redirect(res,"denied");
 const user=await drive(a.access_token,"about?fields=user(emailAddress)");
 const email=String(user?.user?.emailAddress||"").toLowerCase();
 if(!email||email!==s.email||email!==allowedEmail())return redirect(res,"wrong-account");
 const refreshed=await exchange({grant_type:"refresh_token",refresh_token:a.refresh_token});
 if(!refreshed.access_token)throw Error("refresh failed");
 const root=await folder(refreshed.access_token,"HỌC LÁI XE CÙNG ĐẠT - SAO LƯU TỰ ĐỘNG","root-v1");
 const latest=await folder(refreshed.access_token,"LATEST - Dữ liệu mới nhất","latest-v1",root);
 const history=await folder(refreshed.access_token,"BACKUP - Lịch sử 365 ngày","history-v1",root);
 const logs=await folder(refreshed.access_token,"LOGS - Nhật ký sao lưu","logs-v1",root);
 await save({email,refresh_cipher:seal({refresh_token:refreshed.refresh_token||a.refresh_token},"refresh-token"),root_id:root,latest_id:latest,history_id:history,logs_id:logs,connected_at:new Date().toISOString()});
 if((await existing())?.root_id!==root)throw Error("readback failed");
 return redirect(res,"connected");
 }catch{return redirect(res,"failed")}
}
const autoRpc=(fn,body={})=>request(DB+"/rest/v1/rpc/"+fn,{method:"POST",headers:headers(),body:JSON.stringify(body)});
async function autoConnection(){
 const rows=await request(DB+"/rest/v1/"+TABLE+"?id=eq.1&select=email,refresh_cipher,latest_id,history_id",{headers:headers()});
 const connection=rows?.[0];if(!connection||connection.email!==allowedEmail())throw Error("connection mismatch");
 const auth=await exchange({grant_type:"refresh_token",refresh_token:open(connection.refresh_cipher,"refresh-token").refresh_token});
 if(!auth.access_token)throw Error("refresh failed");
 const account=await drive(auth.access_token,"about?fields=user(emailAddress)");
 if(String(account?.user?.emailAddress||"").toLowerCase()!==allowedEmail())throw Error("account mismatch");
 return {connection,access:auth.access_token};
}
async function runScheduled(req,res,b){
 if(!production(req)||!ready()||typeof b.nonce!=="string"||!/^[a-f0-9]{64}$/.test(b.nonce))return reply(res,403,{ok:false});
 let claim;
 try{
 claim=await autoRpc("app_drive_auto_claim_v1",{p_nonce:b.nonce});
 if(!claim?.run_id)return reply(res,403,{ok:false});
 const {connection,access}=await autoConnection(),snapshot=await autoRpc("app_drive_auto_snapshot_v1");
 const result=await syncAutoData({snapshot,claim,access,connection});
 if(await autoRpc("app_drive_auto_finish_v1",{p_run:claim.run_id,p_result:result,p_error:null})!==true)throw Error("completion lease expired");
 try{await cleanupAutoData({result,claim,access,connection})}catch(e){console.warn("[google-drive] auto cleanup failed",{status:Number(e?.upstreamStatus)||0})}
 return reply(res,200,{ok:true});
 }catch(e){
 if(claim?.run_id)try{await autoRpc("app_drive_auto_finish_v1",{p_run:claim.run_id,p_result:null,p_error:"BACKUP_FAILED"})}catch{}
 console.warn("[google-drive] scheduled backup failed",{status:Number(e?.upstreamStatus)||0});
 return reply(res,503,{ok:false});
 }
}
export default async function handler(req,res){
 if(req.method!=="POST")return reply(res,405,{ok:false});
 let b;try{b=typeof req.body==="string"?JSON.parse(req.body):req.body||{}}catch{return reply(res,400,{ok:false})}
 if(b.action==="scheduled-backup")return runScheduled(req,res,b);
 if(!await admin(b.token))return reply(res,403,{ok:false,message:"Chỉ quản trị viên được sử dụng chức năng này."});
 if(!production(req))return reply(res,200,{ok:true,configured:false,connected:false});
 if(!ready())return reply(res,200,{ok:true,configured:false,connected:false,message:!dbkey()?"Chưa cấu hình khóa Supabase riêng cho sao lưu Google Drive.":"Chưa hoàn tất cấu hình máy chủ."});
 if(req.headers.origin!==SITE)return reply(res,403,{ok:false});
 try{
 const saved=await existing();
 if(b.action==="auto-status"){
 const rows=await request(DB+"/rest/v1/app_drive_auto_state?id=eq.1&select=enabled,retention_enabled,last_checked,last_success,last_error,latest_file_id,last_daily_date,daily_file_id,student_count",{headers:headers()});return reply(res,200,{ok:true,auto:rows?.[0]||null});
 }
 if(b.action==="auto-config"){
 if(!saved||typeof b.enabled!=="boolean")return reply(res,400,{ok:false});
 if(b.enabled){if(b.confirmFullProfile!==true)return reply(res,400,{ok:false,message:"Cần xác nhận lưu DATA đầy đủ tự động."});await checkActivation(await autoConnection())}
 const enabled=await autoRpc("app_drive_auto_config",{p_enabled:b.enabled,p_retention:b.enabled&&b.confirmRetention===true});return reply(res,200,{ok:true,enabled});
 }
 if(b.action==="status")return reply(res,200,{ok:true,configured:true,connected:!!saved,connection:saved,allowedEmail:allowedEmail(),backupActive:false,retentionDays:365});
 if(b.action==="backup-test"||b.action==="backup-sheet"||b.action==="backup-web-data"){
  if(!saved)return reply(res,409,{ok:false,message:"Cần liên kết Google Drive trước."});
  const password=b.password;
  if((b.action==="backup-sheet"||b.action==="backup-web-data")&&b.confirmPrivate!==true)return reply(res,400,{ok:false,message:"Xác nhận lưu Google Sheets riêng tư trước khi xuất."});
  if(b.action==="backup-test"&&(typeof password!=="string"||password.length<16||password.length>128))return reply(res,400,{ok:false,message:"Mật khẩu khôi phục phải dài từ 16 đến 128 ký tự."});
  try{
   const rows=await request(DB+"/rest/v1/"+TABLE+"?id=eq.1&select=email,refresh_cipher,history_id",{headers:headers()});
   const connection=rows?.[0];if(!connection||connection.email!==allowedEmail())throw Error("connection mismatch");
   const refresh=open(connection.refresh_cipher,"refresh-token").refresh_token;
   const auth=await exchange({grant_type:"refresh_token",refresh_token:refresh});
   if(!auth.access_token)throw Error("refresh failed");
   const account=await drive(auth.access_token,"about?fields=user(emailAddress)");
   if(String(account?.user?.emailAddress||"").toLowerCase()!==allowedEmail())throw Error("account mismatch");
   if(b.action==="backup-web-data"){
    if(b.confirmFullProfile!==true)return reply(res,400,{ok:false,message:"Xác nhận riêng cho CCCD, địa chỉ và ghi chú trước khi xuất DATA."});
    const students=await request(DB+"/rest/v1/rpc/app_list_students",{method:"POST",headers:{apikey:PUBLIC_KEY,"Content-Type":"application/json"},body:JSON.stringify({p_token:b.token,p_owner_id:null})});
    const backup=await saveWebDataSheet({students,access:auth.access_token,folderId:connection.history_id});
    return reply(res,200,{ok:true,backup});
   }
   const snapshot=await request(DB+"/rest/v1/rpc/app_drive_test_snapshot_v2",{method:"POST",headers:headers(),body:"{}"});
   const backup=b.action==="backup-sheet"?await saveVerifiedSheet({snapshot,access:auth.access_token,folderId:connection.history_id}):await saveVerifiedTest({snapshot,password,access:auth.access_token,folderId:connection.history_id});
   return reply(res,200,{ok:true,backup});
  }catch(e){console.warn("[google-drive] manual test failed",{status:Number(e?.upstreamStatus)||0});return reply(res,503,{ok:false,message:"Sao lưu thử chưa được xác minh. Không thay đổi dữ liệu gốc. Kiểm tra kết nối hoặc thử lại."})}
 }
 if(b.action!=="connect")return reply(res,400,{ok:false});
 if(saved)return reply(res,409,{ok:false,message:"Đã liên kết, không ghi đè kết nối."});
 const email=String(b.email||"").trim().toLowerCase();
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return reply(res,400,{ok:false,message:"Nhập đúng email Google Drive."});
 if(email!==allowedEmail())return reply(res,403,{ok:false,message:"Tài khoản Google Drive không được phép liên kết."});
 const state=randomBytes(32).toString("base64url"),verifier=randomBytes(48).toString("base64url");
 const challenge=createHash("sha256").update(verifier).digest("base64url");
 res.setHeader("Set-Cookie",cookie(seal({state,verifier,email,token:b.token,expires:Date.now()+600000},"oauth-state"),600));
 const params=new URLSearchParams({client_id:cid(),redirect_uri:CALLBACK,response_type:"code",scope:SCOPE,access_type:"offline",prompt:"consent select_account",login_hint:email,state,code_challenge:challenge,code_challenge_method:"S256"});
 return reply(res,200,{ok:true,url:"https://accounts.google.com/o/oauth2/v2/auth?"+params});
 }catch(e){const status=Number(e?.upstreamStatus)||0;console.warn("[google-drive] storage unavailable",{status});return reply(res,503,{ok:false,message:status===401?"Khóa Supabase dành cho sao lưu không hợp lệ. Kiểm tra cấu hình máy chủ.":"Chưa hoàn tất cấu hình lưu trữ bảo mật hoặc dịch vụ đang gián đoạn."})}
}

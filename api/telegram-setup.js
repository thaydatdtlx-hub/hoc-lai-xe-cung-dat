import {SITE,live,configured,createCode,hashCode,rpc,validateWebsite,getLink,telegram,webhookSecret} from "../lib/telegram-assistant.js";
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="POST")return res.status(405).json({ok:false});
 if(!live())return res.status(503).json({ok:false,preview:true,error:"Bản Preview chưa kết nối Telegram thật. Dữ liệu không được gửi ra ngoài."});
 if(!configured())return res.status(503).json({ok:false,error:"Telegram chưa được cấu hình."});
 const body=typeof req.body==="object"&&req.body?req.body:{};
 try{
  const account=await validateWebsite(body.token,body.kind);if(!account)return res.status(401).json({ok:false,error:"Vui lòng đăng nhập tài khoản hợp lệ."});
  if(body.action==="disconnect"){await rpc("app_telegram_unlink_v2",{p_role:account.role,p_account:account.id});return res.status(200).json({ok:true,linked:false});}
  if(body.action==="configure"){
   if(account.role!=="admin")return res.status(403).json({ok:false,error:"Chỉ quản trị viên được cấu hình bot."});
   await telegram("setWebhook",{url:SITE+"/api/telegram-webhook",secret_token:webhookSecret(),allowed_updates:["message"],drop_pending_updates:false});return res.status(200).json({ok:true});
  }
  if(!["status","link"].includes(body.action))return res.status(400).json({ok:false,error:"Yêu cầu không hợp lệ."});
  const bot=await telegram("getMe"),username=String(bot?.username||"");if(!/^[A-Za-z0-9_]{5,64}$/.test(username))throw new Error("Bot username unavailable");
  const linked=await getLink(account),botUrl="https://t.me/"+username;
  const info=await telegram("getWebhookInfo"),webhookReady=info?.url===SITE+"/api/telegram-webhook";
  if(body.action==="status")return res.status(200).json({ok:true,linked,botUrl,webhookReady});
  if(!webhookReady)return res.status(409).json({ok:false,needsWebhook:true,error:"Bot chưa được kích hoạt. Vui lòng liên hệ quản trị viên."});
  const code=createCode();if(!await rpc("app_telegram_issue_v2",{p_role:account.role,p_account:account.id,p_hash:hashCode(code)}))return res.status(403).json({ok:false,error:"Tài khoản chưa đủ điều kiện liên kết."});
  return res.status(200).json({ok:true,linked,url:botUrl+"?start="+code,expiresIn:300});
 }catch{return res.status(503).json({ok:false,error:"Chưa thể kết nối Telegram. Vui lòng thử lại sau."});}
}

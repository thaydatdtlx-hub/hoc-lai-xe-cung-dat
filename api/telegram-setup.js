import {SITE,live,configured,createCode,hashCode,rpc,validateWebsite,getLink,telegram,webhookSecret,equalSecret} from "../lib/telegram-assistant.js";
async function publicBotInfo(){
 const bot=await telegram("getMe"),username=String(bot?.username||"");
 if(!/^[A-Za-z0-9_]{5,64}$/.test(username))throw new Error("Bot username unavailable");
 const info=await telegram("getWebhookInfo");
 return {botUrl:"https://t.me/"+username,webhookReady:info?.url===SITE+"/api/telegram-webhook"};
}
async function configureWebhook(){await telegram("setWebhook",{url:SITE+"/api/telegram-webhook",secret_token:webhookSecret(),allowed_updates:["message"],drop_pending_updates:false});}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 const publicInfo=req.method==="GET"&&req.query?.public==="1";
 if(req.method!=="POST"&&!publicInfo)return res.status(405).json({ok:false});
 if(!live())return res.status(503).json({ok:false,preview:true,error:"Bản Preview chưa kết nối Telegram thật. Dữ liệu không được gửi ra ngoài."});
 if(!configured())return res.status(503).json({ok:false,error:"Telegram chưa được cấu hình."});
 const body=typeof req.body==="object"&&req.body?req.body:{};
 try{
  if(publicInfo){
   const {botUrl,webhookReady}=await publicBotInfo();
   // Only the public bot profile is exposed; no account, token or pairing code.
   if(!webhookReady)return res.status(503).json({ok:false,ready:false});
   res.setHeader("Cache-Control","public, s-maxage=900, stale-while-revalidate=60");return res.status(200).json({ok:true,ready:true,botUrl});
  }
  if(body.action==="configure_server"||body.action==="diagnose_server"){
   const secret=String(process.env.TELEGRAM_DISPATCH_SECRET||"");
   if(secret.length<32||!equalSecret(req.headers.authorization,"Bearer "+secret))return res.status(401).json({ok:false});
   let stage="getMe";
   try{await telegram("getMe");stage="getWebhookInfo";const info=await telegram("getWebhookInfo");if(body.action==="diagnose_server")return res.status(200).json({ok:true,webhookReady:info?.url===SITE+"/api/telegram-webhook"});stage="setWebhook";await configureWebhook();return res.status(200).json({ok:true});}catch(error){const status=error?.telegramStatus;return res.status(503).json({ok:false,stage,telegramStatus:status==="network"||Number.isInteger(status)?status:"unknown"});}
  }
  const account=await validateWebsite(body.token,body.kind);if(!account)return res.status(401).json({ok:false,error:"Vui lòng đăng nhập tài khoản hợp lệ."});
  if(body.action==="disconnect"){await rpc("app_telegram_unlink_v2",{p_role:account.role,p_account:account.id});return res.status(200).json({ok:true,linked:false});}
  if(body.action==="configure"){
   if(account.role!=="admin")return res.status(403).json({ok:false,error:"Chỉ quản trị viên được cấu hình bot."});
   await configureWebhook();return res.status(200).json({ok:true});
  }
  if(!["status","link"].includes(body.action))return res.status(400).json({ok:false,error:"Yêu cầu không hợp lệ."});
  const {botUrl,webhookReady}=await publicBotInfo(),linked=await getLink(account);
  if(body.action==="status")return res.status(200).json({ok:true,linked,botUrl,webhookReady});
  if(!webhookReady)return res.status(409).json({ok:false,needsWebhook:true,error:"Bot chưa được kích hoạt. Vui lòng liên hệ quản trị viên."});
  const code=createCode();if(!await rpc("app_telegram_issue_v2",{p_role:account.role,p_account:account.id,p_hash:hashCode(code)}))return res.status(403).json({ok:false,error:"Tài khoản chưa đủ điều kiện liên kết."});
  return res.status(200).json({ok:true,linked,url:botUrl+"?start="+code,botUrl,expiresIn:300});
 }catch{return res.status(503).json({ok:false,error:"Chưa thể kết nối Telegram. Vui lòng thử lại sau."});}
}

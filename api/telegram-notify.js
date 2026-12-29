import {live,configured,equalSecret,rpc,sendMessage,safePushTitle} from "../lib/telegram-assistant.js";
export default async function handler(req,res){
 if(req.method!=="POST")return res.status(405).json({ok:false});
 if(!live()||!configured())return res.status(503).json({ok:false});
 const secret=String(process.env.TELEGRAM_DISPATCH_SECRET||"");
 if(secret.length<32||!equalSecret(req.headers.authorization,"Bearer "+secret))return res.status(401).json({ok:false});
 let items;try{items=await rpc("app_telegram_claim_v2",{p_limit:20});}catch{return res.status(503).json({ok:false});}
 if(!Array.isArray(items))return res.status(503).json({ok:false});
 let sent=0,failed=0;
 // Never send to an old binding after a re-link. Claims prevent concurrent duplicates.
 // On an ambiguous Telegram failure we record failure rather than automatically resend.
 for(let i=0;i<items.length;i+=5){await Promise.all(items.slice(i,i+5).map(async item=>{
  let ok=false;
  try{const identity=await rpc("app_telegram_identity_v2",{p_chat:item.chat_id});if(identity?.role===item.role&&identity?.account_id===item.account_id){await sendMessage(item.chat_id,"🔔 HỌC LÁI XE CÙNG ĐẠT\n\n"+safePushTitle(item.title)+"\n\nMở website hoặc nhắn «Thông báo mới» để xem chi tiết.",item.role);ok=true;}}catch{}
  try{await rpc("app_telegram_finish_v2",{p_chat:item.chat_id,p_key:item.notification_key,p_ok:ok})}catch{}
  if(ok)sent++;else failed++;
 }));}
 return res.status(200).json({ok:true,sent,failed});
}

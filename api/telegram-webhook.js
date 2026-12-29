import {SITE,live,configured,equalSecret,webhookSecret,validChat,hashCode,rpc,sendMessage,classify,helpText,formatResult} from "../lib/telegram-assistant.js";
export default async function handler(req,res){
 if(req.method!=="POST")return res.status(405).json({ok:false});
 if(!live()||!configured())return res.status(503).json({ok:false});
 if(!equalSecret(req.headers["x-telegram-bot-api-secret-token"],webhookSecret()))return res.status(401).json({ok:false});
 const m=req.body?.message;if(!validChat(m)||typeof m.text!=="string")return res.status(200).json({ok:true});
 const chat=m.chat.id,text=m.text.trim().slice(0,240),match=text.match(/^\/start(?:@\w+)?\s+([A-Za-z0-9_-]{32})$/);
 try{
  if(match){const result=await rpc("app_telegram_bind_v2",{p_hash:hashCode(match[1]),p_chat:chat});if(result?.ok)await sendMessage(chat,"✅ Đã liên kết thành công.\n\n"+helpText(result.role),result.role);else await sendMessage(chat,result?.reason==="already_linked"?"Telegram này đang liên kết với một tài khoản khác. Hãy hủy liên kết trước.":"Mã không hợp lệ hoặc đã hết hạn. Hãy mở website và tạo liên kết mới.");return res.status(200).json({ok:true});}
  const identity=await rpc("app_telegram_identity_v2",{p_chat:chat});
  if(!identity?.role){await sendMessage(chat,"Chào bạn! Để bảo mật, hãy đăng nhập website, mở Thông báo → Kết nối Telegram, sau đó nhấn Start từ liên kết xác minh.\n\n"+SITE+"/?login=1");return res.status(200).json({ok:true});}
  const q=classify(text,identity.role);
  if(q.intent==="disconnect"){await rpc("app_telegram_unlink_v2",{p_role:identity.role,p_account:identity.account_id});await sendMessage(chat,"✅ Đã hủy liên kết Telegram. Bot sẽ không còn tra cứu hoặc gửi thông báo cho tài khoản này.");}
  else if(q.intent==="help"||q.intent==="unknown")await sendMessage(chat,helpText(identity.role),identity.role);
  else{const result=await rpc("app_telegram_query_v2",{p_chat:chat,p_intent:q.intent,p_period:q.period,p_lookup:q.lookup||""});const current=await rpc("app_telegram_identity_v2",{p_chat:chat});if(current?.role===identity.role&&current?.account_id===identity.account_id&&result?.role===identity.role)await sendMessage(chat,formatResult(result),identity.role);else await sendMessage(chat,"Phiên liên kết đã thay đổi. Hãy gửi lại câu hỏi.");}
  return res.status(200).json({ok:true});
 }catch{try{await sendMessage(chat,"Chưa thể tải dữ liệu lúc này. Vui lòng thử lại sau.")}catch{}return res.status(200).json({ok:true});}
}

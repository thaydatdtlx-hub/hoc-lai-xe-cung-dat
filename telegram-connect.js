import "./telegram-connect.css";
export function isPublicBotUrl(url){return typeof url==="string"&&/^https:\/\/t\.me\/[A-Za-z0-9_]{5,64}$/.test(url);}
// No work at boot except inserting a small panel; no network until user clicks.
export function mountTelegramConnect({kind,getToken,allowed,anchorId}){
 const anchor=document.getElementById(anchorId)?.closest(".push-notification-panel");if(!anchor||!allowed()||document.querySelector(".telegram-connect"))return;
 const section=document.createElement("section");section.className="telegram-connect";section.setAttribute("aria-label","Kết nối Telegram");
 section.innerHTML=`<div class="telegram-connect-main"><span class="telegram-connect-icon" aria-hidden="true">➤</span><div><strong>Trợ lý AI trên Telegram</strong><small>Nhận thông báo và tra cứu bằng tin nhắn</small></div><button type="button" data-tg-action="open">Kết nối</button></div><div class="telegram-connect-detail" data-tg-detail hidden><p>Liên kết một lần để Telegram nhận đúng thông báo theo tài khoản website. Không chia sẻ mã hoặc đường dẫn xác minh.</p><div class="telegram-connect-controls"><button type="button" data-tg-action="link">Tạo liên kết xác minh</button><button type="button" data-tg-action="status">Kiểm tra kết nối</button><button type="button" data-tg-action="configure" hidden>Kích hoạt bot</button><button type="button" data-tg-action="disconnect" hidden>Hủy liên kết</button><a data-tg-url hidden target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Mở Telegram</a><button type="button" data-tg-action="share" hidden>Chia sẻ link qua Zalo</button><a data-tg-zalo hidden href="https://chat.zalo.me/" target="_blank" rel="noopener noreferrer">Mở Zalo</a></div><p data-tg-status role="status" aria-live="polite">Chưa kiểm tra kết nối.</p></div>`;
 anchor.after(section);
 const $=sel=>section.querySelector(sel),detail=$("[data-tg-detail]"),status=$("[data-tg-status]"),link=$("[data-tg-url]"),disconnect=$("[data-tg-action=disconnect]"),configure=$("[data-tg-action=configure]");const share=$("[data-tg-action=share]"),zalo=$("[data-tg-zalo]");let busy=false,expiryTimer,publicBotUrl="";
 function showPublic(url){publicBotUrl=isPublicBotUrl(url)?url:"";share.hidden=!publicBotUrl;zalo.hidden=!publicBotUrl;}
 async function sharePublic(){
  if(!allowed()||!isPublicBotUrl(publicBotUrl))return;const url=publicBotUrl;
  if(typeof navigator.share==="function"){try{await navigator.share({title:"Trợ lý AI HỌC LÁI XE CÙNG ĐẠT",url});status.textContent="Đã mở chia sẻ link công khai.";return;}catch(error){if(error?.name==="AbortError"){status.textContent="Đã hủy chia sẻ.";return;}}}
  try{await navigator.clipboard.writeText(url);status.textContent="Đã sao chép link công khai. Mở Zalo để dán và gửi.";}catch{status.textContent="Sao chép link công khai này và dán vào Zalo: "+url;}
 }
 function clearLink(){clearTimeout(expiryTimer);link.hidden=true;link.removeAttribute("href");}
 function validBotUrl(url){return typeof url==="string"&&/^https:\/\/t\.me\/[A-Za-z0-9_]{5,64}(?:\?start=[A-Za-z0-9_-]{32})?$/.test(url);}
 async function call(action){
  if(busy||!allowed()||!getToken())return;
  if(action==="disconnect"&&!confirm("Ngừng nhận thông báo và tra cứu trên Telegram?"))return;
  if(action==="configure"&&!confirm("Kích hoạt Bot Telegram này cho website chính thức?"))return;
  busy=true;section.querySelectorAll("button").forEach(b=>b.disabled=true);status.textContent="Đang kiểm tra...";clearLink();
  try{
   const token=getToken();const r=await fetch("/api/telegram-setup",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({token,kind,action}),signal:AbortSignal.timeout(20000)});const data=await r.json().catch(()=>null);
   if(!allowed()||token!==getToken()){status.textContent="Phiên đăng nhập đã thay đổi.";return;}
   if(!r.ok||!data?.ok){showPublic("");status.textContent=data?.error||"Chưa kết nối được Telegram.";configure.hidden=kind!=="admin"||!data?.needsWebhook;return;}
   configure.hidden=kind!=="admin"||data.webhookReady!==false;
   if(data.webhookReady!==false&&isPublicBotUrl(data.botUrl))showPublic(data.botUrl);else if(data.webhookReady===false)showPublic("");
   if(action==="link"&&validBotUrl(data.url)){
    link.href=data.url;link.textContent="Mở Telegram và nhấn Start";link.hidden=false;status.textContent="Liên kết có hiệu lực 5 phút và chỉ dùng một lần. Sau khi nhấn Start, quay lại kiểm tra kết nối.";expiryTimer=setTimeout(()=>{clearLink();status.textContent="Liên kết đã hết hạn; hãy tạo liên kết mới.";},300000);
   }else if(action==="disconnect"){
    disconnect.hidden=true;status.textContent="Đã hủy liên kết.";
   }else if(action==="configure")status.textContent="Đã cấu hình webhook. Hãy tạo liên kết xác minh.";
   else{
    disconnect.hidden=!data.linked;status.textContent=data.linked?"Đã liên kết Telegram.":"Chưa liên kết. Hãy tạo liên kết xác minh.";
    if(data.webhookReady===false)status.textContent="Webhook chưa sẵn sàng. "+(kind==="admin"?"Nhấn Kích hoạt bot.":"Liên hệ quản trị viên.");
    if(data.linked&&data.webhookReady&&validBotUrl(data.botUrl)){link.href=data.botUrl;link.textContent="Mở Trợ lý trong Telegram";link.hidden=false;}
   }
  }catch{status.textContent="Không thể kết nối máy chủ. Vui lòng thử lại.";}
  finally{busy=false;section.querySelectorAll("button").forEach(b=>b.disabled=false);}
 }
 section.addEventListener("click",e=>{const b=e.target.closest("[data-tg-action]");if(!b||!allowed())return;const action=b.dataset.tgAction;if(action==="open"){detail.hidden=!detail.hidden;b.textContent=detail.hidden?"Kết nối":"Thu gọn";if(!detail.hidden)void call("status");else clearLink();}else if(action==="share")void sharePublic();else void call(action);});
}

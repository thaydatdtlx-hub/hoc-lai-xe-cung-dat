import "./course-exam-home-notice.css";
export function createCourseExamHomeNotice({rpc,getToken,getMe,getStudentName,root=document.getElementById("studentPortal")}){
 const storeKey="hv_course_exam_home_notice_v1";
 const dateFmt=new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const format=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?dateFmt.format(d):"Chưa cập nhật"};
 const el=(tag,cls="",value="")=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value)n.textContent=value;return n};
 const statuses={scheduled:"CHƯA MỞ",open:"ĐANG MỞ",started:"ĐANG LÀM BÀI"};
 let rows=[],seen=new Set(),seenSession="",fetching=null,enabled=false,dialog=null,banner=null,queue=false,received=0,serverTime=0;
 const allowed=()=>!!root&&getMe()?.role==="student"&&!getMe()?.force_change_password&&!!getToken();
 function clock(){return serverTime+Math.max(0,performance.now()-received)}
 function currentRows(){
   const t=clock();
   return rows.filter(r=>statuses[r.status]&&Number.isFinite(Date.parse(r.closes_at))&&Date.parse(r.closes_at)>t&&(!r.deadline||Date.parse(r.deadline)>t))
     .map(r=>r.status==="scheduled"&&Date.parse(r.opens_at)<=t?{...r,status:"open"}:r)
     .sort((a,b)=>Number(b.status==="started")-Number(a.status==="started")||Number(b.status==="open")-Number(a.status==="open")||Date.parse(a.opens_at)-Date.parse(b.opens_at));
 }
 async function sessionFingerprint(token,account){
   try{const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));return String(account)+":"+Array.from(new Uint8Array(hash).slice(0,16),b=>b.toString(16).padStart(2,"0")).join("")}
   catch{return ""} // If storage/crypto is unavailable, use only in-page deduplication.
 }
 function restoreSeen(session){
   if(session===seenSession)return;
   seenSession=session;seen=new Set();
   if(!session)return;
   try{const saved=JSON.parse(sessionStorage.getItem(storeKey)||"null");if(saved?.session===session&&Array.isArray(saved.ids))seen=new Set(saved.ids.filter(x=>typeof x==="string"))}catch{}
 }
 function markShown(items){
   for(const r of items)seen.add(String(r.id));
   if(seenSession)try{sessionStorage.setItem(storeKey,JSON.stringify({session:seenSession,ids:[...seen]}))}catch{}
 }
 function hrefFor(r){
   return "/dot-kiem-tra.html"+(r?.id?"#round-"+encodeURIComponent(String(r.id)):"");
 }
 function cta(r){return r.status==="started"?"Tiếp tục làm bài":r.status==="open"?"Vào kiểm tra":"Xem lịch kiểm tra"}
 function badge(r){const b=el("span","ceh-badge ceh-"+r.status,statuses[r.status]);return b}
 function link(r,cls="ceh-primary"){const a=el("a",cls,cta(r));a.href=hrefFor(r);return a}
 function bannerRender(){
   const items=allowed()?currentRows():[];
   if(!banner){
     banner=el("section","ceh-banner");banner.id="courseExamHomeBanner";banner.hidden=true;banner.setAttribute("aria-label","Đợt kiểm tra được giao");root?.prepend(banner);
   }
   banner.hidden=!items.length;
   if(!items.length){banner.replaceChildren();return}
   const first=items[0],bell=el("span","ceh-banner-icon","▣");bell.setAttribute("aria-hidden","true");
   const content=el("div","ceh-banner-content"),heading=el("div","ceh-banner-heading");
   heading.append(el("strong","","ĐỢT KIỂM TRA KHÓA HỌC"),badge(first));
   content.append(heading,el("h2","",first.title),el("p","",`Mở: ${format(first.opens_at)} · Đóng: ${format(first.closes_at)}`));
   if(items.length>1)content.append(el("small","",`Còn ${items.length-1} đợt được giao`));
   const actions=el("div","ceh-banner-actions"),view=el("button","ceh-secondary","Xem thông báo");view.type="button";view.onclick=()=>openPopup(true);
   actions.append(link(first),view);banner.replaceChildren(bell,content,actions);
 }
 function rowCard(r){
   const card=el("article","ceh-card"),head=el("div","ceh-card-head");head.append(el("h3","",r.title),badge(r));card.append(head);
   const times=el("div","ceh-times");
   for(const [label,value] of [["Mở đề",r.opens_at],["Đóng đề",r.closes_at]]){
     const field=el("div","ceh-time");field.append(el("span","",label),el("strong","",format(value)));times.append(field);
   }
   card.append(times);
   if(r.status==="started"&&r.deadline)card.append(el("p","ceh-rule","Hạn làm bài: "+format(r.deadline)));
   if(r.license&&r.rules)card.append(el("p","ceh-rule",`Hạng ${r.license} · ${r.rules.count} câu · ${r.rules.minutes} phút · Đạt từ ${r.rules.pass} điểm`));
   card.append(link(r));return card;
 }
 function makePopup(){
   const d=el("dialog","ceh-dialog");d.id="courseExamHomeDialog";d.setAttribute("aria-labelledby","cehTitle");
   const hero=el("div","ceh-hero"),mark=el("span","ceh-mark","▣");mark.setAttribute("aria-hidden","true");
   const close=el("button","ceh-close","×");close.type="button";close.setAttribute("aria-label","Đóng thông báo");close.onclick=()=>d.close();
   hero.append(mark,close);
   const h=el("h2","","THÔNG BÁO KIỂM TRA");h.id="cehTitle";
   const name=el("div","ceh-name");name.id="cehRecipient";
   const desc=el("p","ceh-description","Bạn được chỉ định tham gia đợt kiểm tra khóa học.");
   const list=el("div","ceh-list");list.id="cehAssignedList";
   const actions=el("div","ceh-footer-actions"),later=el("button","ceh-secondary","Để sau");later.type="button";later.onclick=()=>d.close();actions.append(later);
   const brand=el("footer","ceh-brand"),img=el("img");img.src="/logo-thay-dat-compact.webp?v=15";img.alt="";img.width=42;img.height=32;brand.append(img,el("strong","","HỌC LÁI XE CÙNG ĐẠT"));
   d.append(hero,h,name,desc,list,actions,brand);document.body.append(d);return d;
 }
 function populatePopup(items){
   if(!dialog)dialog=makePopup();
   const name=String(getStudentName?.()||"").trim().replace(/\s+/g," ").toLocaleUpperCase("vi-VN");
   const nameNode=dialog.querySelector("#cehRecipient");nameNode.textContent=name;nameNode.hidden=!name;
   dialog.querySelector("#cehAssignedList").replaceChildren(...items.map(rowCard));
 }
 function openPopup(manual=false){
   if(!allowed()||(!manual&&!enabled)||document.visibilityState==="hidden")return;
   const items=currentRows();
   if(!items.length||(!manual&&!items.some(r=>!seen.has(String(r.id)))))return;
   if(dialog?.open){populatePopup(items);markShown(items);return}
   if(document.querySelector("dialog[open]")){schedule(manual);return}
   populatePopup(items);
   try{dialog.showModal();markShown(items)}catch{} // Never obstruct profile rendering.
 }
 function schedule(manual=false){
   if(queue)return;const blockers=[...document.querySelectorAll("dialog[open]")].filter(d=>d!==dialog);
   if(!blockers.length){openPopup(manual);return}
   queue=true;let done=false;
   const retry=()=>{if(done)return;done=true;queue=false;blockers.forEach(d=>d.removeEventListener("close",retry));openPopup(manual)};
   blockers.forEach(d=>d.addEventListener("close",retry,{once:true}));
 }
 function announce(){enabled=true;schedule()}
 async function refresh(){
   if(!allowed()){bannerRender();return}
   if(fetching)return fetching;
   const token=getToken(),account=getMe().id;
   fetching=(async()=>{
     try{
       const [data,session]=await Promise.all([rpc("app_course_exam",{p_token:token,p_action:"student_list",p_data:{}}),sessionFingerprint(token,account)]);
       if(!allowed()||token!==getToken()||account!==getMe()?.id)return;
       if(!Number.isFinite(Date.parse(data?.now))||!Array.isArray(data?.rounds))return;
       restoreSeen(session);serverTime=Date.parse(data.now);received=performance.now();
       rows=data.rounds.filter(r=>r?.id&&typeof r.title==="string");
       bannerRender();
       if(dialog?.open){const items=currentRows();if(items.length){populatePopup(items);markShown(items)}else dialog.close()}
       else if(enabled)schedule();
     }catch(e){console.warn("[course-exam-home] notice unavailable",e?.status||"")}
     finally{fetching=null}
   })();return fetching;
 }
 function clear(){rows=[];seen.clear();seenSession="";enabled=false;banner?.remove();banner=null;if(dialog?.open)dialog.close();dialog?.remove();dialog=null;try{sessionStorage.removeItem(storeKey)}catch{}}
 return {refresh,announce,clear};
}

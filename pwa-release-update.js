/* Network recovery is never an automatic reload: preserve unsaved forms. */
function mountNetworkStatus(){
  if(globalThis.__hvNetworkStatusMounted)return;
  globalThis.__hvNetworkStatusMounted=true;
  let panel=null,wasOffline=false;
  const show=(online)=>{
    if(!document.body)return;
    if(online&&!wasOffline)return;
    if(!online)wasOffline=true;
    if(!panel){
      panel=document.createElement("aside");
      panel.id="hvNetworkStatus";panel.setAttribute("role","status");panel.setAttribute("aria-live","polite");
      panel.style.cssText="position:fixed;z-index:1850;top:calc(10px + env(safe-area-inset-top,0px));left:12px;right:12px;max-width:480px;margin:auto;display:flex;align-items:center;gap:10px;padding:11px 12px;border-radius:12px;box-shadow:0 6px 22px #142a4333;font:600 13px/1.4 system-ui,sans-serif";
      const label=document.createElement("span");label.id="hvNetworkLabel";label.style.flex="1";
      const retry=document.createElement("button");retry.type="button";retry.textContent="Thử lại";retry.style.cssText="padding:10px 12px;border:1px solid #7c9fc3;background:#fff;border-radius:8px;color:#154f87;font:700 13px system-ui";
      retry.onclick=()=>{if(navigator.onLine===false){label.textContent="Vẫn chưa có mạng. Kiểm tra Wi-Fi hoặc 4G/5G.";return}location.reload()};
      const close=document.createElement("button");close.type="button";close.textContent="×";close.setAttribute("aria-label","Đóng");close.style.cssText="border:0;background:transparent;color:inherit;font-size:22px;padding:5px";close.onclick=()=>{panel.remove();panel=null;};
      panel.append(label,retry,close);document.body.append(panel);
    }
    panel.style.background=online?"#eaf7ed":"#fff2df";panel.style.color=online?"#20532b":"#714314";panel.style.border=online?"1px solid #a7d3ac":"1px solid #e8c893";
    panel.querySelector("#hvNetworkLabel").textContent=online?"Đã có mạng. Tải lại khi sẵn sàng để đồng bộ.":"Đang mất mạng. Dữ liệu mới chưa được đồng bộ.";
    panel.querySelector("button").textContent=online?"Đồng bộ lại":"Thử lại";
    if(online)wasOffline=false;
  };
  const sync=()=>show(navigator.onLine!==false);
  window.addEventListener("offline",()=>show(false));window.addEventListener("online",()=>show(true));
  window.addEventListener("pageshow",sync);
  if(document.body)sync();else document.addEventListener("DOMContentLoaded",sync,{once:true});
}
/* Origin-wide PWA version checks. Preserve login, theme settings, and ongoing work. */
export function startPwaReleaseUpdates({
  refreshKey="hoclaixecungdat_sw_refresh_v52",
  controllerEvent="controllerchange",
  updateRegistration=registration=>registration.update(),
  activateWorker=worker=>worker?.postMessage({type:"SKIP_WAITING"})
}={}){
mountNetworkStatus();
const supported="serviceWorker" in navigator&&(location.protocol==="https:"||location.hostname==="localhost");
const CHECK_INTERVAL=60_000;
let registration=null,lastCheck=-Infinity,inFlight=false,notice=null,pending=false;
function rememberRefresh(state){
  try{sessionStorage.setItem(refreshKey,state)}catch{}
}
// A newly loaded document has already loaded the latest available shell.
rememberRefresh("current");
function markPending(){pending=true;rememberRefresh("pending");}
function hasPending(){
  try{return pending||sessionStorage.getItem(refreshKey)==="pending"}catch{return pending;}
}
function presentUpdate(){
  if(notice||!document.body)return;
  markPending();
  notice=document.createElement("aside");
  notice.setAttribute("role","status");
  notice.setAttribute("aria-live","polite");
  notice.style.cssText="position:fixed;z-index:1800;left:12px;right:12px;bottom:calc(76px + env(safe-area-inset-bottom,0px));max-width:400px;margin:auto;padding:10px 12px;background:#153351;color:#fff;border:1px solid #7b9bb6;border-radius:12px;box-shadow:0 4px 18px #0003;display:flex;align-items:center;gap:8px;font:500 13px/1.4 system-ui,sans-serif";
  const text=document.createElement("span");text.textContent="Có phiên bản giao diện mới. Cập nhật sau khi hoàn tất công việc đang làm.";text.style.flex="1";
  const button=document.createElement("button");button.type="button";button.textContent="Cập nhật";button.style.cssText="border:0;border-radius:7px;padding:9px;background:#fff;color:#153351;font-weight:700;cursor:pointer;white-space:nowrap";
  button.addEventListener("click",()=>{pending=false;rememberRefresh("current");location.reload();});
  const dismiss=document.createElement("button");dismiss.type="button";dismiss.textContent="×";dismiss.setAttribute("aria-label","Để sau");dismiss.style.cssText="border:0;background:transparent;color:#fff;font-size:21px;cursor:pointer";
  dismiss.addEventListener("click",()=>{pending=false;rememberRefresh("deferred");notice.remove();notice=null;});
  notice.append(text,button,dismiss);document.body.append(notice);
}
function watch(reg){
  if(registration===reg)return;
  registration=reg;
  activateWorker(reg.waiting);
  reg.addEventListener("updatefound",()=>{
    const worker=reg.installing;
    if(!worker)return;
    worker.addEventListener("statechange",()=>{
      if(worker.state==="installed"&&navigator.serviceWorker.controller)activateWorker(worker);
    });
  });
}
function publicLanding(){return location.pathname==="/dang-ky-hoc-lai-xe.html"||(location.pathname==="/"&&Boolean(document.getElementById("registrationForm")));}
async function check(){
  if(document.visibilityState==="hidden"||navigator.onLine===false||Date.now()-lastCheck<CHECK_INTERVAL||inFlight)return;
  lastCheck=Date.now();inFlight=true;
  try{
    let reg=await navigator.serviceWorker.getRegistration("/");
    if(!reg&&!publicLanding())reg=await navigator.serviceWorker.register("/sw.js",{scope:"/",updateViaCache:"none"});
    if(reg){watch(reg);await updateRegistration(reg);}
  }catch{/* Offline, private mode and unavailable workers remain non-blocking. */}
  finally{inFlight=false;}
}
if(supported){
  let previouslyControlled=Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener(controllerEvent,()=>{
    if(previouslyControlled){markPending();presentUpdate();}
    previouslyControlled=Boolean(navigator.serviceWorker.controller);
  });
  window.addEventListener("pageshow",()=>{if(hasPending())presentUpdate();void check();});
  window.addEventListener("online",()=>void check());
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){if(hasPending())presentUpdate();void check();}});
  if(document.readyState==="complete")void check();
  else window.addEventListener("load",()=>void check(),{once:true});
}

}

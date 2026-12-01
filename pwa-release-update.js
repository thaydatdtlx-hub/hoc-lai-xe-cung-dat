/* Origin-wide PWA version checks. Preserve login, theme settings, and ongoing work. */
const supported="serviceWorker" in navigator&&(location.protocol==="https:"||location.hostname==="localhost");
const CHECK_INTERVAL=60_000;
let registration=null,lastCheck=-Infinity,inFlight=false,notice=null;
function presentUpdate(){
  if(notice||!document.body)return;
  notice=document.createElement("aside");
  notice.setAttribute("role","status");
  notice.setAttribute("aria-live","polite");
  notice.style.cssText="position:fixed;z-index:1800;left:12px;right:12px;bottom:calc(76px + env(safe-area-inset-bottom,0px));max-width:400px;margin:auto;padding:10px 12px;background:#153351;color:#fff;border:1px solid #7b9bb6;border-radius:12px;box-shadow:0 4px 18px #0003;display:flex;align-items:center;gap:8px;font:500 13px/1.4 system-ui,sans-serif";
  const text=document.createElement("span");text.textContent="Có phiên bản giao diện mới. Cập nhật sau khi hoàn tất công việc đang làm.";text.style.flex="1";
  const button=document.createElement("button");button.type="button";button.textContent="Cập nhật";button.style.cssText="border:0;border-radius:7px;padding:9px;background:#fff;color:#153351;font-weight:700;cursor:pointer;white-space:nowrap";
  button.addEventListener("click",()=>location.reload());
  const dismiss=document.createElement("button");dismiss.type="button";dismiss.textContent="×";dismiss.setAttribute("aria-label","Để sau");dismiss.style.cssText="border:0;background:transparent;color:#fff;font-size:21px;cursor:pointer";
  dismiss.addEventListener("click",()=>{notice.remove();notice=null;});
  notice.append(text,button,dismiss);document.body.append(notice);
}
function watch(reg){
  if(registration===reg)return;
  registration=reg;
  reg.waiting?.postMessage({type:"SKIP_WAITING"});
  reg.addEventListener("updatefound",()=>{
    const worker=reg.installing;
    if(!worker)return;
    worker.addEventListener("statechange",()=>{
      if(worker.state==="installed"&&navigator.serviceWorker.controller)worker.postMessage({type:"SKIP_WAITING"});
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
    if(reg){watch(reg);await reg.update();}
  }catch{/* Offline, private mode and unavailable workers remain non-blocking. */}
  finally{inFlight=false;}
}
if(supported){
  let previouslyControlled=Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange",()=>{
    if(previouslyControlled)presentUpdate();
    previouslyControlled=Boolean(navigator.serviceWorker.controller);
  });
  window.addEventListener("pageshow",()=>void check());
  window.addEventListener("online",()=>void check());
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void check();});
  if(document.readyState==="complete")void check();
  else window.addEventListener("load",()=>void check(),{once:true});
}

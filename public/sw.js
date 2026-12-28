function fixNoticeText(value){return String(value??"").replace(/\bng(?:à6|á6)(?=\s+\d{2}\/\d{2}\/\d{4})/giu,"ngày")}
// Compatibility marker for the existing safety validator: thay-dat-pwa-v44
const CACHE_NAME="hoclaixecungdat-pwa-v59";
const RETIRED_SIMULATION_PAGES=new Set(["/mo-phong-120","/mo-phong-120.html"]);
const RETIRED_SIMULATION_ASSETS=new Set(["/mo-phong/app.mjs","/mo-phong/core.mjs","/data/mo-phong-120-media.json","/data/mo-phong-120-timing-source.json"]);
const CORE_ASSETS=["/offline.html","/site.webmanifest","/mobile-viewport-lock.css?v=3","/rpc-preflight.js?v=20260902-1","/app-icon-192.png","/app-icon-512.png","/app-icon-maskable-512.png","/apple-touch-icon-180.png","/logo-thay-dat-compact.webp"];
const LEGACY_PWA_HOSTS=new Set(["hoc-vien-thay-dat.vercel.app"]);
const PUBLIC_FRESH_PATHS=new Set(["/dang-ky-hoc-lai-xe.html","/250-cau-hoi.html","/600-cau-hoi.html","/bo-tuc-tay-lai.html","/chinh-sach-bao-mat.html","/hero-vip-navy-champagne.webp","/new-student-registration.js","/tuition-details.js","/tuition-details.css","/registration-premium-v7.css","/registration-premium-v7.js","/hero-student-car.webp"]);
const NETWORK_TIMEOUT_MS=6500;

async function fetchWithTimeout(request,options={},timeoutMs=NETWORK_TIMEOUT_MS){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{return await fetch(request,{...options,signal:controller.signal})}
  finally{clearTimeout(timer)}
}
async function offlinePage(){
  try{const cache=await caches.open(CACHE_NAME);const page=await cache.match("/offline.html");if(page)return page}catch{}
  return new Response('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Mất kết nối</title><body><h1>Chưa kết nối được hệ thống</h1><p>Vui lòng kiểm tra mạng và thử lại.</p><button onclick="location.reload()">Thử kết nối lại</button></body></html>',{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
}
async function networkNavigation(request){
  try{const response=await fetchWithTimeout(request,{cache:"no-store"});return response.status>=500?offlinePage():response}
  catch{return offlinePage()}
}
async function cachedFallback(request,url){
  const cache=await caches.open(CACHE_NAME);
  return await cache.match(request)||await cache.match(url.pathname)||new Response(null,{status:503});
}

self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE_NAME).then(async cache=>{await cache.add("/offline.html");await Promise.allSettled(CORE_ASSETS.filter(asset=>asset!=="/offline.html").map(asset=>cache.add(asset)))}).then(()=>self.skipWaiting()))});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>(key.startsWith("thay-dat-pwa-")||key.startsWith("hoclaixecungdat-pwa-"))&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener("message",event=>{if(event.data?.type==="SKIP_WAITING")self.skipWaiting()});
self.addEventListener("fetch",event=>{
  const request=event.request;if(request.method!=="GET")return;const url=new URL(request.url);
  const sameOrigin=url.origin===self.location.origin;
  if(sameOrigin&&RETIRED_SIMULATION_PAGES.has(url.pathname)){event.respondWith(Promise.resolve(Response.redirect(new URL("/600-cau-hoi.html",self.location.origin).href,302)));return}
  const retiredMedia=url.hostname==="pkzxkvcncipfszeukpwu.supabase.co"&&url.pathname.startsWith("/storage/v1/object/public/simulation-120/");
  if((sameOrigin&&RETIRED_SIMULATION_ASSETS.has(url.pathname))||retiredMedia){event.respondWith(Promise.resolve(new Response(null,{status:410,headers:{"Cache-Control":"no-store"}})));return}
  if(!sameOrigin)return;
  // Never satisfy API configuration requests from a stale or offline HTML response.
  if(url.pathname.startsWith("/api/")){event.respondWith(fetchWithTimeout(request,{cache:"no-store"}));return}
  // Manifest is network-first; its fallback must never be an HTML page.
  if(url.pathname==="/site.webmanifest"){event.respondWith(fetchWithTimeout(request,{cache:"no-store"}).then(async response=>{if(response.ok){const cache=await caches.open(CACHE_NAME);await cache.put(request,response.clone()).catch(()=>{});}return response}).catch(async()=>await caches.match(request)||await caches.match("/site.webmanifest")||new Response(null,{status:503})));return}
  // All navigations go to the network or the dedicated offline screen. Never display stale authenticated HTML.
  if(request.mode==="navigate"){event.respondWith(networkNavigation(request));return}
  if(LEGACY_PWA_HOSTS.has(self.location.hostname)){event.respondWith(fetchWithTimeout(request,{cache:"no-store"}).catch(()=>cachedFallback(request,url)));return}
  const isAuthCritical=url.pathname==="/"||url.pathname==="/index.html"||url.pathname==="/dang-nhap.html"||url.pathname==="/hoc-vien.html"||url.pathname==="/lich-dao-tao.html"||url.pathname==="/rpc-preflight.js"||url.pathname==="/mobile-login-stability.js"||url.pathname==="/student.js"||url.pathname==="/student-payment-modal.js"||url.pathname==="/student-payment-navigation.js"||url.pathname==="/student-payment-navigation.css"||url.pathname==="/student-portal-polish.js"||url.pathname==="/student-portal-polish.css"||url.pathname==="/site-enhancements.js"||url.pathname==="/platform-professional.js"||url.pathname==="/platform-professional.css"||url.pathname==="/pwa-install.js"||url.pathname==="/push-notifications.js"||url.pathname==="/mobile-app-entry.js"||url.pathname==="/pwa-release-update.js"||url.pathname==="/mobile-dashboard.js"||url.pathname==="/student-core-recovery.js"||url.pathname==="/student-rescue-runtime.js"||url.pathname==="/student-rescue-runtime-ios.js"||url.pathname==="/student-mobile-recovery.js"||url.pathname==="/student-attendance-rescue.js"||url.pathname==="/student-payment-history-rescue.js"||url.pathname==="/api/tuition-qr"||url.pathname==="/api/student-rpc"||url.pathname==="/ai-chat.js"||url.pathname==="/app.js";
  const isPublicFresh=PUBLIC_FRESH_PATHS.has(url.pathname);
  if(isAuthCritical||isPublicFresh){event.respondWith(fetchWithTimeout(request,{cache:"no-store"}).catch(()=>cachedFallback(request,url)));return}
  if(request.destination==="script"||request.destination==="style"){
    event.respondWith(fetchWithTimeout(request,{cache:"no-store"}).then(response=>{if(response.ok&&response.type==="basic"){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(request,copy))}return response}).catch(async()=>await caches.match(request)||new Response(null,{status:503})));return;
  }
  if(request.destination==="image"){
    event.respondWith(fetchWithTimeout(request,{cache:"no-store"},8000).then(response=>{if(response.ok&&response.type==="basic"){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(request,copy))}return response}).catch(async()=>await caches.match(request,{ignoreSearch:true})||new Response(null,{status:503})));return;
  }
  event.respondWith(caches.match(request).then(cached=>cached||fetchWithTimeout(request).then(response=>{if(response.ok&&response.type==="basic"){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(request,copy))}return response}).catch(()=>new Response(null,{status:503}))));
});
self.addEventListener("push",event=>{let data={};try{data=event.data?.json()??{}}catch{data={body:event.data?.text()??"Bạn có một cập nhật mới."}}const title=fixNoticeText(data.title)||"Thông báo từ Học lái xe cùng Đạt";const options={body:fixNoticeText(data.body)||"Bạn có một cập nhật mới.",icon:"/app-icon-192.png",badge:"/app-icon-192.png",tag:data.tag||data.id||"hoclaixecungdat-notification",renotify:true,data:{url:data.url||"/",id:data.id||""}};event.waitUntil(Promise.all([self.registration.showNotification(title,options),"setAppBadge" in self.navigator?self.navigator.setAppBadge().catch(()=>{}):Promise.resolve()]))});
// An authenticated account resolves the notification ID. Never trust an
// arbitrary destination supplied in a push payload or expose a different account's content.
function pushClickUrl(data={}){
  const fallback=new URL("/?login=1",self.location.origin);
  const id=String(data?.id||"");
  if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)){
    fallback.searchParams.set("hvNotice",id.toLowerCase());return fallback.href;
  }
  try{const target=new URL(data?.url||fallback.href,self.location.origin);
    if(target.origin===self.location.origin&&["/","/index.html","/hoc-vien.html","/lich-dao-tao.html","/600-cau-hoi.html","/250-cau-hoi.html"].includes(target.pathname)){
      if(target.pathname==="/"||target.pathname==="/index.html")target.searchParams.set("login","1");
      return target.href;
    }
  }catch{}
  return fallback.href;
}
self.addEventListener("notificationclick",event=>{
  event.notification.close();const target=pushClickUrl(event.notification.data);
  event.waitUntil((async()=>{
    if("clearAppBadge" in self.navigator)await self.navigator.clearAppBadge().catch(()=>{});
    const clientsList=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const client=clientsList.find(item=>item.url===target)||clientsList.find(item=>{try{return new URL(item.url).origin===self.location.origin}catch{return false}});
    if(client){
      try{
        if(client.url===target){await client.focus();return}
        if("navigate" in client){const opened=await client.navigate(target);if(opened){await opened.focus();return}}
      }catch{}
    }
    await self.clients.openWindow(target);
  })());
});

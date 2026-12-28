import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {requestedNoticeId,withNoticeDestination,findOwnedNotice,defaultRemember,installedAppContext} from "../mobile-app-entry.js";
import {isDefinitiveSessionError} from "../login-flow.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const origin="https://www.hoclaixecungdat.com";
const id="9a025f2b-4357-4091-889b-2abe68879e11";
const other="7ca8a22b-aa2a-4a84-8f64-fc8a7ed1c554";
const entry=origin+"/?login=1&hvNotice="+id;
assert.equal(requestedNoticeId(entry),id);
assert.equal(requestedNoticeId(origin+"/?hvNotice=javascript%3Aalert(1)"),"");
assert.equal(withNoticeDestination("/hoc-vien.html",entry),"/hoc-vien.html?hvNotice="+id);
assert.equal(withNoticeDestination("/?login=1",origin+"/hoc-vien.html?hvNotice="+id),"/?login=1&hvNotice="+id);
assert.equal(withNoticeDestination("/hoc-vien.html",origin+"/?login=1"),"/hoc-vien.html");
assert.equal(findOwnedNotice([{server_id:other,title:"Other"}],id),null);
assert.equal(findOwnedNotice([{server_id:id,title:"Own"}],id).title,"Own");
assert.equal(defaultRemember({installed:true}),true);
assert.equal(defaultRemember({installed:true,preference:"no"}),false);
assert.equal(defaultRemember({installed:false}),false);
assert.equal(installedAppContext({referrer:"android-app://com.hoclaixecungdat.app.test/",standalone:false}),true);
assert.equal(installedAppContext({referrer:"android-app://unrelated/",standalone:false}),false);
assert.equal(isDefinitiveSessionError(new Error("Kết nối dữ liệu quá thời gian.")),false);
assert.equal(isDefinitiveSessionError(new Error("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.")),true);
assert.equal(isDefinitiveSessionError(new Error("Phiên quản trị không hợp lệ.")),true);

// Execute the actual service worker in an isolated mocked browser environment.
const handlers={};let opened,focused=false,navigationMode="fail",clientsList=[];
let fetcher=async()=>{throw new TypeError("offline")};
const offline=new Response("<html>offline-retry</html>",{headers:{"Content-Type":"text/html"}});
const cache={match:async key=>key==="/offline.html"?offline.clone():undefined};
const context=vm.createContext({
  URL,Response,AbortController,setTimeout,clearTimeout,Promise,
  fetch:(...args)=>fetcher(...args),
  caches:{open:async()=>cache,match:async()=>undefined},
  self:{location:{origin,hostname:"www.hoclaixecungdat.com"},navigator:{},addEventListener:(name,handler)=>handlers[name]=handler,
    clients:{matchAll:async()=>clientsList,openWindow:async target=>{opened=target;return {focus:async()=>{focused=true}}}}}
});
vm.runInContext(read("public/sw.js"),context);
assert.equal(vm.runInContext('pushClickUrl({id:"'+id+'",url:"https://evil.invalid/"})',context),entry);
assert.equal(vm.runInContext('pushClickUrl({url:"https://evil.invalid/"})',context),origin+"/?login=1");
assert.equal(vm.runInContext('pushClickUrl({url:"https://www.hoclaixecungdat.com/lich-dao-tao.html"})',context),origin+"/lich-dao-tao.html");
async function navigate(url){
  let pending;handlers.fetch({request:{url,mode:"navigate",method:"GET"},respondWith:value=>{pending=value}});
  return await pending;
}
assert.match(await (await navigate(entry)).text(),/offline-retry/);
fetcher=async()=>new Response("server down",{status:503});
assert.match(await (await navigate(entry)).text(),/offline-retry/);
fetcher=async()=>new Response("fresh online",{status:200});
assert.equal(await (await navigate(entry)).text(),"fresh online");
let pending;
clientsList=[{url:origin+"/hoc-vien.html",navigate:async()=>null,focus:async()=>{focused=true}}];
handlers.notificationclick({notification:{data:{id,url:"https://evil.invalid/"},close(){}},waitUntil:p=>{pending=p}});
await pending;assert.equal(opened,entry);
clientsList=[{url:entry,focus:async()=>{focused=true}}];
handlers.notificationclick({notification:{data:{id},close(){}},waitUntil:p=>{pending=p}});await pending;assert.equal(focused,true);
// API calls never receive an offline HTML response.
fetcher=async()=>{throw new TypeError("offline")};let api;
handlers.fetch({request:{url:origin+"/api/student-rpc",mode:"cors",method:"GET"},respondWith:p=>{api=p}});
await assert.rejects(api,/offline/);

const app=read("app.js"),student=read("student.js"),push=read("push-notifications.js"),offlineHtml=read("public/offline.html"),updater=read("pwa-release-update.js");
assert.match(app,/if\(isDefinitiveSessionError\(err\)\)\{clearAuth\(\)/);
assert.match(app,/else \{showLogin\(\);showSessionRetry\(err\)\}/);
assert.ok(app.includes("findOwnedNotice(serverNotices,id)")&&student.includes("findOwnedNotice(serverNotices,id)"));
assert.ok(app.includes("if(me.force_change_password)openForcedPassword()")&&student.includes("if(me.force_change_password)openPassword(true)"));
assert.ok(student.includes('withNoticeDestination("/?login=1")')&&app.includes("withNoticeDestination(restoredDestination)"));
assert.ok(push.includes("hv-auth-ready")&&push.includes("app_get_push_subscription_status")&&push.includes("Notification.requestPermission"));
assert.ok(offlineHtml.includes("Thử kết nối lại")&&updater.includes('window.addEventListener("offline"'));
console.log("PASS: account-scoped push landing, validated ID, session recovery, explicit remember choice, service-worker navigation offline and API safety.");

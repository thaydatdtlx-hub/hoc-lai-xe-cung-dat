import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import handler from "../api/student-rpc.js";
import {authenticateUnified,managerLoginIdentity,loginDestination,restoredLearnerDestination,isStoredManager,isDefinitiveSessionError} from "../login-flow.js";
import {hydrateDashboard} from "../dashboard-startup.js";

const realFetch=globalThis.fetch;
const rejected={code:"P0001",message:"Tên đăng nhập hoặc mật khẩu không đúng."};
const admin={token:"test-manager-token",id:"manager-1",username:"demo-admin",role:"admin",active:true,force_change_password:true};
const staff={...admin,username:"demo-staff",role:"user",force_change_password:false};
const student={token:"test-learner-token",role:"student"};
const theory={...student,role:"public_theory"};

async function simulate(rows,credentials={p_username:"demo",p_password:"test-only"}){
  const calls=[];
  globalThis.fetch=async(url,options)=>{
    const fn=String(url).split("/").at(-1);
    calls.push(fn);
    assert.deepEqual(JSON.parse(options.body),credentials);
    const entry=rows.shift();
    assert.ok(entry,"Unexpected RPC: "+fn);
    assert.equal(fn,entry.fn);
    if(entry.error)throw entry.error;
    return Response.json(entry.data,{status:entry.status});
  };
  const output={statusCode:0,headers:{},data:null};
  const res={
    setHeader(k,v){output.headers[k]=v},
    status(v){output.statusCode=v;return this},
    json(v){output.data=v;return this}
  };
  try{
    await handler({method:"POST",body:{fn:"app_unified_login",body:credentials}},res);
    assert.equal(rows.length,0,"All expected RPCs must be consumed");
    assert.match(output.headers["Cache-Control"],/no-store/);
    return {...output,calls};
  }finally{globalThis.fetch=realFetch}
}
const row=(fn,status,data)=>({fn,status,data});
const managerError=row("app_login",400,rejected);
for(const entry of [admin,staff]){
  const r=await simulate([row("app_login",200,entry)]);
  assert.equal(r.statusCode,200);assert.equal(r.data.kind,"manager");
  assert.equal(r.calls.length,1);
  assert.deepEqual(managerLoginIdentity(r.data),{
    id:entry.id,username:entry.username,role:entry.role,active:entry.active,force_change_password:entry.force_change_password
  });
}
for(const entry of [student,theory]){
  const r=await simulate([managerError,row("app_student_login",200,entry)]);
  assert.equal(r.statusCode,200);assert.equal(r.data.kind,entry.role);
  assert.deepEqual(r.calls,["app_login","app_student_login"]);
}
const denied=await simulate([managerError,row("app_student_login",400,rejected)]);
assert.equal(denied.statusCode,400);assert.equal(denied.data.message,rejected.message);
const unavailable=await simulate([row("app_login",503,{message:"Unavailable"})]);
assert.equal(unavailable.statusCode,503);assert.deepEqual(unavailable.calls,["app_login"]);
const malformed=await simulate([row("app_login",200,{role:"admin"})]);
assert.equal(malformed.statusCode,502);
const invalid=await simulate([],{p_username:"",p_password:"test-only"});
assert.equal(invalid.statusCode,400);
assert.equal(managerLoginIdentity({kind:"manager",token:"old",role:"admin"}),null);
assert.equal(managerLoginIdentity({...admin,kind:"manager",active:false}),null);
assert.equal(loginDestination("manager"),null);
assert.equal(loginDestination("student"),"/hoc-vien.html");
assert.equal(loginDestination("public_theory"),"/600-cau-hoi.html");

// Exercise the browser helper with synthetic responses (no live credentials).
let browserCalls=0,legacyCalls=0;
const browserFetch=async(url,options)=>{
  browserCalls++;
  assert.equal(url,"/api/student-rpc");
  assert.equal(JSON.parse(options.body).fn,"app_unified_login");
  assert.equal(options.cache,"no-store");
  return Response.json({...admin,kind:"manager"});
};
const legacy=async()=>{legacyCalls++;return admin};
const result=await authenticateUnified("demo","secret-not-real",legacy,browserFetch);
assert.equal(result.kind,"manager");assert.equal(browserCalls,1);assert.equal(legacyCalls,0);
await assert.rejects(authenticateUnified("demo","secret-not-real",legacy,async()=>Response.json({message:"Unavailable"},{status:503})),/Unavailable/);
assert.equal(legacyCalls,0,"Do not retry after a potentially committed login");
await assert.rejects(authenticateUnified("demo","secret-not-real",legacy,async()=>{throw new TypeError("offline")}),/Không thể kết nối/);
assert.equal(legacyCalls,0);
const fallback=await authenticateUnified("demo","secret-not-real",legacy,async()=>Response.json({error:"RPC not allowed"},{status:400}));
assert.equal(fallback.kind,"manager");assert.equal(legacyCalls,1);

const app=await readFile(new URL("../app.js",import.meta.url),"utf8");
assert.ok(app.includes("await boot(managerLoginIdentity(result))"));
assert.ok(app.includes("if(destination)return location.replace(destination)"));
assert.ok(app.includes('else try{me=await rpc("app_me",{p_token:token})}'),"Saved sessions must still be checked");
assert.ok(app.includes("if(me.force_change_password)openForcedPassword()"),"Required password change must remain");
assert.ok(app.includes("const [requestsResult]=await Promise.allSettled(["));
console.log("Login performance: manager/staff/student/public theory, invalid credentials, forced password change, fallback and saved-session validation passed (mock RPC, no production accounts).");

// Stage 2: account type remains a routing hint, not authorization.
assert.equal(restoredLearnerDestination("student","hvstu_example"),"/hoc-vien.html");
assert.equal(restoredLearnerDestination("public_theory","hvstu_example"),"/600-cau-hoi.html");
assert.equal(restoredLearnerDestination("admin","hvstu_example"),null);
assert.equal(restoredLearnerDestination("student","legacy-session"),null);
assert.equal(restoredLearnerDestination("student","hvmgr_example"),null);
assert.equal(isStoredManager("manager","hvmgr_example"),true);
assert.equal(isStoredManager("manager","hvstu_example"),false);
assert.equal(isDefinitiveSessionError(new Error("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.")),true);
assert.equal(isDefinitiveSessionError(new Error("Kết nối dữ liệu quá thời gian.")),false);

const order=[];
let releaseCore,releaseCritical;
const coreGate=new Promise(resolve=>{releaseCore=resolve});
const criticalGate=new Promise(resolve=>{releaseCritical=resolve});
const startup=hydrateDashboard({
  loadCore:async()=>{order.push("core");await coreGate;return ["student"]},
  critical:[async()=>{order.push("critical");await criticalGate}],
  onPrimaryReady:results=>{assert.equal(results[0].status,"fulfilled");order.push("render-primary")},
  paint:()=>{order.push("paint")},
  extras:[()=>{order.push("secondary");throw new Error("optional unavailable")}]
});
await new Promise(setImmediate);
assert.deepEqual(order,["core","critical"],"Core and critical reads start together");
releaseCore();await new Promise(setImmediate);
assert.deepEqual(order,["core","critical"],"Do not enable actions before essential data");
releaseCritical();const phases=await startup;
assert.deepEqual(order,["core","critical","render-primary","paint","secondary"]);
assert.equal(phases.secondary[0].status,"rejected","Optional errors must not erase the first render");

// A public configuration RPC is already publicly accessible upstream. It now
// succeeds through the existing same-origin proxy in a single request.
const configCalls=[];
globalThis.fetch=async(url,options)=>{
  configCalls.push(String(url).split("/").at(-1));
  assert.deepEqual(JSON.parse(options.body),{});
  return Response.json({brand_name:"demo"},{status:200});
};
const configResponse={statusCode:0,data:null,headers:{}};
try{
  const res={setHeader(k,v){configResponse.headers[k]=v;},status(code){configResponse.statusCode=code;return this;},json(data){configResponse.data=data;return this;}};
  await handler({method:"POST",body:{fn:"app_public_site_config",body:{}}},res);
  assert.deepEqual(configCalls,["app_public_site_config"]);
  assert.equal(configResponse.statusCode,200);
  assert.equal(configResponse.data.brand_name,"demo");
  assert.match(configResponse.headers["Cache-Control"],/no-store/);
}finally{globalThis.fetch=realFetch}

const source=await readFile(new URL("../app.js",import.meta.url),"utf8");
const boot=source.slice(source.indexOf("async function boot("),source.indexOf("function clearAuth()"));
assert.ok(boot.includes("restoredLearnerDestination(authKind,token)"));
assert.ok(boot.includes('rpc("app_me",{p_token:token})'),"Manager restoration still validates the token");
const hydration=source.slice(source.indexOf("async function loadDashboardStartup("),source.indexOf("async function loadTheoryProgress("));
assert.ok(!hydration.includes("loadOperations()"),"Complete audit log is not on the startup path");
assert.ok(!hydration.includes("loadPublicTheoryAccounts()"),"External learner accounts load on demand");
assert.ok(hydration.includes("loadPaymentFeature"),"Preserve payment permissions before editing");
assert.ok(hydration.includes('renderStudents({searchOnly:true})'));
assert.ok(source.includes('loading="lazy" decoding="async"'));
const theorySource=await readFile(new URL("../questions.js",import.meta.url),"utf8");
const learnerSource=await readFile(new URL("../student.js",import.meta.url),"utf8");
assert.ok(theorySource.includes('rpc("app_student_me",{p_token:token})'));
assert.ok(learnerSource.includes('rpc("app_student_me",{p_token:token})'));
assert.ok(theorySource.includes('if(isDefinitiveSessionError(error))'));
console.log("Login phase 2: public-config proxy, verified session routing, prioritized dashboard hydration, safe optional failures and deferred audit reads passed.");

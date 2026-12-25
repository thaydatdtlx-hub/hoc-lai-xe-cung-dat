import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import handler from "../api/student-rpc.js";
import {authenticateUnified,managerLoginIdentity,loginDestination} from "../login-flow.js";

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

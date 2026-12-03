import assert from "node:assert/strict";
import handler,{callbackHandler} from "../api/google-drive.js";
const site="https://www.hoclaixecungdat.com",email="owner@example.test";
Object.assign(process.env,{VERCEL_ENV:"production",GOOGLE_CLIENT_ID:"test-id",GOOGLE_CLIENT_SECRET:"test-secret",GOOGLE_DRIVE_SUPABASE_SECRET_KEY:"test-db-key",GOOGLE_DRIVE_ACCOUNT_EMAIL:email});
let calls=[],saved=null,actualEmail=email,created=0;
const json=x=>new Response(JSON.stringify(x),{headers:{"Content-Type":"application/json"}});
globalThis.fetch=async(url,opts={})=>{
 calls.push({url:String(url),method:opts.method||"GET"});
 if(url.includes("/rpc/app_me"))return json(JSON.parse(opts.body).p_token==="admin-valid-token"?{role:"admin",id:1}:{role:"staff",id:2});
 if(url.includes("/rest/v1/app_drive_backup_connection")){
  if(opts.method==="POST"){saved=JSON.parse(opts.body);return json([saved])}
  return json(saved?[{id:1,email:saved.email,root_id:saved.root_id,connected_at:saved.connected_at}]:[]);
 }
 if(url==="https://oauth2.googleapis.com/token"){
  return json(opts.body.get("grant_type")==="authorization_code"?{access_token:"test-access",refresh_token:"test-refresh",scope:"https://www.googleapis.com/auth/drive.file"}:{access_token:"new-access"});
 }
 if(url.includes("/about?"))return json({user:{emailAddress:actualEmail}});
 if(url.includes("/files?")){
  if(opts.method==="POST")return json({id:"folder-"+(++created)});
  return json({files:[]});
 }
 throw Error("Unexpected upstream");
};
const res=()=>({headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(x){this.body=x;return this},end(){return this}});
const req=(action,token="admin-valid-token",extra={})=>({method:"POST",headers:{host:"www.hoclaixecungdat.com",origin:site},body:{action,token,...extra}});
async function run(r){const s=res();await handler(r,s);return s}
async function cb(s,query){const out=res();await callbackHandler({method:"GET",headers:{host:"www.hoclaixecungdat.com",cookie:s.headers["Set-Cookie"].split(";")[0]},query},out);return out}
assert.equal((await run({method:"GET"})).code,405);
assert.equal((await run(req("status","staff-valid-token"))).code,403);
assert.equal((await run(req("connect","admin-valid-token",{email:"other@example.test"}))).code,403);
let cross=req("connect","admin-valid-token",{email});cross.headers.origin="https://evil.example.test";assert.equal((await run(cross)).code,403);
process.env.VERCEL_ENV="preview";assert.equal((await run(req("status"))).body.configured,false);process.env.VERCEL_ENV="production";
delete process.env.GOOGLE_DRIVE_SUPABASE_SECRET_KEY;process.env.SUPABASE_SECRET_KEY="unrelated-existing-key";const missing=await run(req("status"));assert.equal(missing.body.configured,false);assert.match(missing.body.message,/khóa Supabase riêng/);process.env.GOOGLE_DRIVE_SUPABASE_SECRET_KEY="test-db-key";
const status=await run(req("status"));assert.equal(status.body.allowedEmail,email);assert.equal(status.body.connected,false);
let s=await run(req("connect","admin-valid-token",{email}));assert.equal(s.code,200);assert.match(s.headers["Set-Cookie"],/Secure; HttpOnly; SameSite=Lax/);
let u=new URL(s.body.url);assert.equal(u.origin,"https://accounts.google.com");assert.equal(u.searchParams.get("access_type"),"offline");assert.equal(u.searchParams.get("code_challenge_method"),"S256");
let n=calls.length;assert.match((await cb(s,{code:"test-code",state:"wrong"})).headers.Location,/result=denied/);assert.equal(calls.length,n);
actualEmail="other@example.test";assert.match((await cb(s,{code:"test-code",state:u.searchParams.get("state")})).headers.Location,/result=wrong-account/);assert.equal(saved,null);assert.equal(created,0);
actualEmail=email;s=await run(req("connect","admin-valid-token",{email}));u=new URL(s.body.url);
assert.match((await cb(s,{code:"test-code",state:u.searchParams.get("state")})).headers.Location,/result=connected/);
assert.equal(created,4);assert.equal(saved.email,email);assert.ok(saved.refresh_cipher);assert.ok(!saved.refresh_cipher.includes("test-refresh"));
const connected=await run(req("status"));assert.equal(connected.body.connected,true);assert.equal(connected.body.backupActive,false);assert.equal(connected.body.retentionDays,365);assert.equal(JSON.stringify(connected.body).includes("refresh_cipher"),false);
assert.equal((await run(req("connect","admin-valid-token",{email}))).code,409);
console.log("Google Drive OAuth: mock tests passed (admin, account allowlist, CSRF state, offline refresh, encrypted token, no overwrite). No live data accessed.");

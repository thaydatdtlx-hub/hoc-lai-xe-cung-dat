import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {classify,formatResult,validChat,safePushTitle,createCode,hashCode,webhookSecret} from "../lib/telegram-assistant.js";
import setup from "../api/telegram-setup.js";
import webhook from "../api/telegram-webhook.js";
import dispatch from "../api/telegram-notify.js";
const code=createCode();assert.match(code,/^[A-Za-z0-9_-]{32}$/);assert.equal(hashCode(code).length,64);
for(const [q,role,intent,period] of [["Hôm nay có học viên nào thi sát hạch?","admin","exams","today"],["Lịch học ngày mai","student","study","tomorrow"],["Học phí của tôi","student","fee","next7"],["Đăng ký học mới","admin","registrations","today"],["Tra cứu học viên Nguyễn Kiểm Thử","admin","lookup","next7"],["Tra cứu học viên Nguyễn Kiểm Thử","student","unknown","next7"],["Kết quả thi thử","student","result","next7"]]){const a=classify(q,role);assert.equal(a.intent,intent,q);assert.equal(a.period,period,q)}
assert.match(formatResult({ok:true,intent:"fee",role:"student",data:{tuition:10000000,paid:8000000,debt:2000000}}),/2\.000\.000/);
assert.match(formatResult({ok:true,intent:"exams",role:"student",period:"today",data:{count:0,rows:[]}}),/0 lượt/);
assert.doesNotMatch(safePushTitle("SĐT 0900000001 CCCD 123456789012"),/0900000001|123456789012/);
const adminId="11111111-1111-4111-8111-111111111111",studentId="22222222-2222-4222-8222-222222222222";
const privateMessage=(text,id=101)=>({message:{chat:{id,type:"private"},from:{id,is_bot:false},text}});
assert.equal(validChat(privateMessage("/help").message),true);assert.equal(validChat({chat:{id:-1,type:"group"},from:{id:101}}),false);
const calls=[];let identity={};let botWebhook="https://www.hoclaixecungdat.com/api/telegram-webhook";let botFailure=false;
const response=obj=>new Response(JSON.stringify(obj),{status:200,headers:{"Content-Type":"application/json"}});
globalThis.fetch=async(url,opts={})=>{const u=new URL(url),name=u.pathname.split("/").at(-1),b=opts.body?JSON.parse(opts.body):{};calls.push({name,b,host:u.hostname});
 if(u.hostname==="api.telegram.org"){
  if(name==="getMe"){if(botFailure)return new Response(JSON.stringify({ok:false,error_code:401,description:"private provider detail"}),{status:401});return response({ok:true,result:{username:"HocLaiXeMockBot"}});}
  if(name==="getWebhookInfo")return response({ok:true,result:{url:botWebhook}});
  if(["sendMessage","setWebhook"].includes(name))return response({ok:true,result:{}});
 }
 if(u.hostname==="pkzxkvcncipfszeukpwu.supabase.co"){
  if(name==="app_me")return response(b.p_token==="admin-token"?{id:adminId,role:"admin"}:{id:studentId,role:"user"});
  if(name==="app_student_me")return response({id:studentId,role:"student"});
  if(name==="app_telegram_account_valid_v2"||name==="app_telegram_issue_v2"||name==="app_telegram_unlink_v2")return response(true);
  if(name==="app_telegram_links_v2")return response([]);
  if(name==="app_telegram_identity_v2")return response(b.p_chat===102?{role:"student",account_id:studentId}:identity);
  if(name==="app_telegram_bind_v2")return response({ok:true,role:"student"});
  if(name==="app_telegram_query_v2")return response({ok:true,role:"student",intent:b.p_intent,data:{tuition:10000000,paid:8000000,debt:2000000}});
  if(name==="app_telegram_claim_v2")return response([{chat_id:101,role:"admin",account_id:adminId,notification_key:"notice-1",title:"Thông báo mới"},{chat_id:102,role:"admin",account_id:adminId,notification_key:"notice-2",title:"Không gửi cho tài khoản khác"}]);
  if(name==="app_telegram_finish_v2")return response(null);
 }
 throw new Error("Unexpected request "+name);
};
async function run(fn,req){let state={};const res={setHeader(){},status(code){state.status=code;return this},json(body){state.body=body;return state}};await fn({method:"POST",headers:{},body:{},...req},res);return state;}
process.env.VERCEL_ENV="preview";process.env.TELEGRAM_BOT_TOKEN="test-token";process.env.SUPABASE_SECRET_KEY="test-key";process.env.TELEGRAM_DISPATCH_SECRET="x".repeat(64);
assert.equal((await run(setup,{body:{action:"link",token:"admin-token",kind:"admin"}})).body.preview,true);assert.equal((await run(setup,{method:"GET",query:{public:"1"}})).body.preview,true);assert.equal((await run(webhook,{})).status,503);assert.equal((await run(dispatch,{})).status,503);assert.equal(calls.length,0,"Preview must never send live requests");
process.env.VERCEL_ENV="production";
assert.equal((await run(setup,{method:"GET"})).status,405);
assert.equal((await run(setup,{body:{action:"link",token:"bad",kind:"admin"}})).status,401);
assert.equal((await run(setup,{body:{action:"configure",token:"student-token",kind:"student"}})).status,403);assert.ok(!calls.some(c=>c.name==="setWebhook"));
const publicInfo=await run(setup,{method:"GET",query:{public:"1"}});assert.deepEqual(publicInfo.body,{ok:true,ready:true,botUrl:"https://t.me/HocLaiXeMockBot"});assert.equal((await run(setup,{body:{action:"configure_server"},headers:{authorization:"Bearer bad"}})).status,401);assert.ok(!calls.some(c=>c.name==="setWebhook"));const serverConfigured=await run(setup,{body:{action:"configure_server"},headers:{authorization:"Bearer "+process.env.TELEGRAM_DISPATCH_SECRET}});assert.equal(serverConfigured.status,200);assert.equal(calls.findLast(c=>c.name==="setWebhook").b.url,"https://www.hoclaixecungdat.com/api/telegram-webhook");
assert.equal((await run(setup,{body:{action:"diagnose_server"},headers:{authorization:"Bearer bad"}})).status,401);botFailure=true;const diagnosis=await run(setup,{body:{action:"diagnose_server"},headers:{authorization:"Bearer "+process.env.TELEGRAM_DISPATCH_SECRET}});assert.deepEqual(diagnosis.body,{ok:false,stage:"getMe",telegramStatus:401});assert.doesNotMatch(JSON.stringify(diagnosis),/private provider detail|test-token/);botFailure=false;
const linked=await run(setup,{body:{action:"link",token:"admin-token",kind:"admin"}});assert.equal(linked.status,200);assert.match(linked.body.url,/^https:\/\/t\.me\/HocLaiXeMockBot\?start=[A-Za-z0-9_-]{32}$/);assert.equal(linked.body.expiresIn,300);assert.equal(linked.body.botUrl,"https://t.me/HocLaiXeMockBot");const issued=calls.findLast(c=>c.name==="app_telegram_issue_v2");assert.equal(issued.b.p_hash,hashCode(linked.body.url.split("=")[1]));assert.equal(issued.b.p_role,"admin");
botWebhook="https://wrong.invalid/";assert.equal((await run(setup,{body:{action:"link",token:"admin-token",kind:"admin"}})).status,409);botWebhook="https://www.hoclaixecungdat.com/api/telegram-webhook";
assert.equal((await run(webhook,{body:privateMessage("/start")})).status,401);let before=calls.length;assert.equal((await run(webhook,{headers:{"x-telegram-bot-api-secret-token":webhookSecret()},body:{message:{chat:{id:-1,type:"group"},from:{id:101},text:"/start"}}})).status,200);assert.equal(calls.length,before);
const wh={"x-telegram-bot-api-secret-token":webhookSecret()};await run(webhook,{headers:wh,body:privateMessage("/start")});assert.ok(!calls.some(c=>c.name==="app_telegram_bind_v2"));assert.match(calls.findLast(c=>c.name==="sendMessage").b.text,/đăng nhập website/);
await run(webhook,{headers:wh,body:privateMessage("/start "+code)});assert.equal(calls.findLast(c=>c.name==="app_telegram_bind_v2").b.p_hash,hashCode(code));
identity={role:"student",account_id:studentId};before=calls.length;await run(webhook,{headers:wh,body:privateMessage("/lookup Học viên khác")});assert.ok(!calls.slice(before).some(c=>c.name==="app_telegram_query_v2"));
await run(webhook,{headers:wh,body:privateMessage("Học phí của tôi")});assert.equal(calls.findLast(c=>c.name==="app_telegram_query_v2").b.p_intent,"fee");assert.match(calls.findLast(c=>c.name==="sendMessage").b.text,/2\.000\.000/);
identity={role:"admin",account_id:adminId};before=calls.length;assert.equal((await run(dispatch,{headers:{authorization:"wrong"}})).status,401);assert.equal(calls.length,before);
const d=await run(dispatch,{headers:{authorization:"Bearer "+process.env.TELEGRAM_DISPATCH_SECRET}});assert.equal(d.body.sent,1);assert.equal(d.body.failed,1);assert.equal(calls.filter(c=>c.name==="sendMessage"&&c.b.chat_id===102).length,0,"Relinked chat must not receive other account's alert");
const sql=await readFile(new URL("../CAP-NHAT-TRO-LY-AI-TELEGRAM.sql",import.meta.url),"utf8");assert.match(sql,/expires_at>now\(\) for update/);assert.match(sql,/on conflict do nothing returning/);assert.match(sql,/revoke all on function public\.app_telegram_account_valid_v2[\s\S]*from public,anon,authenticated/);assert.match(sql,/and \(v_role='admin' or s\.id=v_student\)/);assert.ok(!/cron\.schedule\(/.test(sql),"Cron must not be enabled by preview migration");
const shareSource=await readFile(new URL("../telegram-connect.js",import.meta.url),"utf8");
const {isPublicBotUrl}=await import("data:text/javascript;base64,"+Buffer.from(shareSource.replace(/^import.*\.css.*;\s*$/m,"")).toString("base64"));
assert.equal(isPublicBotUrl(linked.body.botUrl),true);assert.equal(isPublicBotUrl(linked.body.url),false);assert.equal(isPublicBotUrl("https://bad.invalid/TelegramMockBot"),false);
assert.match(shareSource,/const url=publicBotUrl/);
console.log("PASS: Telegram public sharing excludes pairing codes; Telegram preview isolation, expiring one-use link contract, role enforcement, webhook secret, private chat, no unverified dispatch, recipient revalidation and safe responses (mocked network).");

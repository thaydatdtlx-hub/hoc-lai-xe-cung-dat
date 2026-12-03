import {createHash} from "node:crypto";
import {buildWebDataWorkbook} from "./google-drive-web-data.js";
import {saveNativeWorkbook,verifyWorkbook} from "./google-drive-sheets-backup.js";
const DRIVE="https://www.googleapis.com/drive/v3",XLSX="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",NATIVE="application/vnd.google-apps.spreadsheet";
const FIELDS="id,name,mimeType,parents,trashed,shared,ownedByMe,permissions(type,role),appProperties,modifiedTime,createdTime";
export const VN_DAY=d=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(d));
export const cutoffDay=d=>{const day=new Date(VN_DAY(d)+"T00:00:00Z");day.setUTCDate(day.getUTCDate()-365);return day.toISOString().slice(0,10)};
const privateFile=f=>f?.trashed===false&&f.shared===false&&f.ownedByMe===true&&Array.isArray(f.permissions)&&f.permissions.length===1&&f.permissions[0].type==="user"&&f.permissions[0].role==="owner";
const safeId=s=>typeof s==="string"&&/^[a-zA-Z0-9_-]{1,150}$/.test(s);
const usable=(f,folder,role)=>safeId(f?.id)&&privateFile(f)&&f.mimeType===NATIVE&&f.parents?.length===1&&f.parents[0]===folder&&f.appProperties?.hv_backup_role===role&&f.appProperties?.hv_verified==="yes";
export function backupFingerprint(prepared){return createHash("sha256").update(JSON.stringify(prepared.sheets.map(s=>[s.title,s.values]))).digest("hex")}
function client(access,fetcher){
 const request=async(path,opts={})=>{const r=await fetcher(DRIVE+"/"+path,{...opts,signal:AbortSignal.timeout(12000),headers:{Authorization:"Bearer "+access,...opts.headers}});if(!r.ok){const e=new Error("drive "+r.status);e.upstreamStatus=r.status;throw e}return r};
 const json=async(path,opts)=>await (await request(path,opts)).json();
 return {json,request,meta:async id=>{if(!safeId(id))throw Error("invalid Drive id");return json("files/"+encodeURIComponent(id)+"?fields="+encodeURIComponent(FIELDS))}};
}
async function privateFolder(c,id){const f=await c.meta(id);if(f.id!==id||!privateFile(f)||f.mimeType!=="application/vnd.google-apps.folder")throw Error("not a private folder")}
async function findFiles(c,id,role,property,value,olderThan){
 if(!safeId(id)||!["auto-latest-v1","auto-daily-v1","web-data-v1"].includes(role))throw Error("invalid query");
 const parts=["trashed = false","'"+id+"' in parents","mimeType = '"+NATIVE+"'","appProperties has { key='hv_backup_role' and value='"+role+"' }","appProperties has { key='hv_verified' and value='yes' }"];
 if(property){if(!["hv_day","hv_hash"].includes(property)||!/^[a-f0-9-]+$/.test(value))throw Error("invalid property");parts.push("appProperties has { key='"+property+"' and value='"+value+"' }")}
 if(olderThan){if(!/^\d{4}-\d{2}-\d{2}$/.test(olderThan))throw Error("invalid cutoff");parts.push("createdTime < '"+olderThan+"T00:00:00Z'")}
 const out=await c.json("files?"+new URLSearchParams({q:parts.join(" and "),fields:"nextPageToken,files("+FIELDS+")",pageSize:"100",orderBy:olderThan?"createdTime asc":"createdTime desc"}));
 return {files:(out.files||[]).filter(f=>usable(f,id,role)),next:out.nextPageToken};
}
async function matches(c,f,prepared){
 const bytes=Buffer.from(await (await c.request("files/"+encodeURIComponent(f.id)+"/export?mimeType="+encodeURIComponent(XLSX))).arrayBuffer());if(bytes.length>10*1024*1024)throw Error("readback size");
 try{await verifyWorkbook(bytes,prepared.sheets);return true}catch{return false}
}
export async function checkActivation({access,connection,fetcher=fetch}){
 const c=client(access,fetcher);await privateFolder(c,connection.latest_id);await privateFolder(c,connection.history_id);
 const test=await findFiles(c,connection.history_id,"web-data-v1");if(!test.files.length)throw Error("verified manual DATA required");
 return true;
}
export async function syncAutoData({snapshot,claim,access,connection,fetcher=fetch,saveWorkbook=saveNativeWorkbook}){
 if(!Array.isArray(snapshot?.students)||snapshot.students.length!==snapshot.source_count||!snapshot.captured_at)throw Error("source count mismatch");
 if(!snapshot.students.length&&Number(claim.student_count)>0)throw Error("unexpected empty source");
 const prepared=await buildWebDataWorkbook(snapshot.students,snapshot.captured_at),hash=backupFingerprint(prepared),day=VN_DAY(snapshot.captured_at),c=client(access,fetcher),latestFolder=connection.latest_id,history=connection.history_id;
 if(latestFolder===history)throw Error("folder mismatch");
 await privateFolder(c,latestFolder);await privateFolder(c,history);
 async function create(role,folder,name,properties){
 const saved=await saveWorkbook({prepared,access,folderId:folder,capturedAt:snapshot.captured_at,fetcher,kind:role,exactName:name,properties});
 if(!saved?.verified)throw Error("not verified");
 const m=await c.meta(saved.id);
 if(!usable(m,folder,role)||Object.entries(properties).some(([k,v])=>m.appProperties?.[k]!==v))throw Error("new file metadata mismatch");
 return m;
 }
 let daily;
 if(claim.last_daily_date===day&&safeId(claim.daily_file_id)){
   daily=await c.meta(claim.daily_file_id);if(!usable(daily,history,"auto-daily-v1")||daily.appProperties.hv_day!==day)throw Error("daily file no longer private");
 }else{
   const old=await findFiles(c,history,"auto-daily-v1","hv_day",day);
   if(old.next||old.files.length>1)throw Error("ambiguous daily");
   daily=old.files[0]||await create("auto-daily-v1",history,"DATA-hoc-vien-"+day,{hv_day:day,hv_hash:hash});
 }
 let latest;
 if(claim.latest_hash===hash&&safeId(claim.latest_file_id)){
   let m;try{m=await c.meta(claim.latest_file_id)}catch(e){if(e?.upstreamStatus!==404)throw e}
   if(m&&usable(m,latestFolder,"auto-latest-v1")&&m.appProperties.hv_hash===hash){
    if((m.modifiedTime&&m.modifiedTime===claim.latest_modified)||await matches(c,m,prepared))latest=m;
   }
 }
 if(!latest){
   const found=await findFiles(c,latestFolder,"auto-latest-v1","hv_hash",hash);
   if(found.next||found.files.length>1)throw Error("ambiguous latest");
   const candidate=found.files[0];
   if(candidate&&await matches(c,candidate,prepared))latest=candidate;
   else latest=await create("auto-latest-v1",latestFolder,"DATA HỌC VIÊN",{hv_hash:hash,hv_day:day});
 }
 return {latest_file_id:latest.id,latest_hash:hash,latest_modified:latest.modifiedTime||null,last_daily_date:day,daily_file_id:daily.id,student_count:snapshot.students.length};
}
export async function cleanupAutoData({result,claim,access,connection,fetcher=fetch,now=new Date()}){
 const c=client(access,fetcher),history=connection.history_id,latestFolder=connection.latest_id;
 const current=await c.meta(result.latest_file_id),daily=await c.meta(result.daily_file_id);
 if(!usable(current,latestFolder,"auto-latest-v1")||current.appProperties.hv_hash!==result.latest_hash||!usable(daily,history,"auto-daily-v1")||daily.appProperties.hv_day!==result.last_daily_date)return;
 async function trash(f,folder,role){
 if(!usable(f,folder,role)||[result.latest_file_id,result.daily_file_id].includes(f.id))return;
 await c.json("files/"+encodeURIComponent(f.id)+"?fields=id,trashed",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({trashed:true})});
 }
 if(safeId(claim.latest_file_id)&&claim.latest_file_id!==result.latest_file_id){let old;try{old=await c.meta(claim.latest_file_id)}catch(e){if(e?.upstreamStatus!==404)throw e}if(old)await trash(old,latestFolder,"auto-latest-v1")}
 if(claim.retention_enabled===true&&claim.last_daily_date!==result.last_daily_date){
  const cutoff=cutoffDay(now),all=await findFiles(c,history,"auto-daily-v1",null,null,cutoff);
  for(const f of all.files.filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.appProperties.hv_day||"")&&x.appProperties.hv_day<cutoff).slice(0,10))await trash(f,history,"auto-daily-v1");
 }
}

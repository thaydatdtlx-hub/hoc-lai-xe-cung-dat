import assert from "node:assert/strict";
import {buildWebDataWorkbook} from "../lib/google-drive-web-data.js";
import {backupFingerprint,VN_DAY,cutoffDay,checkActivation,syncAutoData,cleanupAutoData} from "../lib/google-drive-auto.js";
const captured_at="2026-12-03T17:00:00.000Z",students=[{id:"mock",name:"Mock",cccd:"001",phone:"0900",address:"Mock",notes:"",owner_username:"admin",tuition_total:200,paid:100}],snapshot={captured_at,students,source_count:1};
assert.equal(VN_DAY(captured_at),"2026-12-04");assert.equal(cutoffDay(captured_at),"2025-12-04");
const prepared=await buildWebDataWorkbook(students,captured_at),hash=backupFingerprint(prepared),pf={trashed:false,shared:false,ownedByMe:true,permissions:[{type:"user",role:"owner"}]},native="application/vnd.google-apps.spreadsheet";
const folders={latest_id:"latest-folder",history_id:"history-folder"},map=new Map(),created=[],trashed=[];
for(const id of Object.values(folders))map.set(id,{...pf,id,mimeType:"application/vnd.google-apps.folder"});
map.set("manual",{...pf,id:"manual",mimeType:native,parents:["history-folder"],appProperties:{hv_backup_role:"web-data-v1",hv_verified:"yes"}});
const fetcher=async(url,opts={})=>{
 const u=new URL(url),path=u.pathname.split("/files")[1]||"";
 if(path===""){const q=u.searchParams.get("q"),role=q.match(/key='hv_backup_role' and value='([^']+)'/)[1],folder=q.match(/'([^']+)' in parents/)[1],prop=q.match(/key='(hv_day|hv_hash)' and value='([^']+)'/);
 return Response.json({files:[...map.values()].filter(x=>!x.trashed&&x.parents?.includes(folder)&&x.appProperties?.hv_backup_role===role&&(!prop||x.appProperties[prop[1]]===prop[2]))})}
 const id=path.slice(1).split("/")[0],f=map.get(id);if(!f)return new Response("",{status:404});
 if(opts.method==="PATCH"){f.trashed=true;trashed.push(id);return Response.json({id,trashed:true})}
 if(path.endsWith("/export"))return new Response(prepared.bytes);
 return Response.json(f);
};
const saveWorkbook=async args=>{
 const id="generated-"+created.length;created.push(id);
 map.set(id,{...pf,id,name:args.exactName,mimeType:native,parents:[args.folderId],appProperties:{...args.properties,hv_backup_role:args.kind,hv_verified:"yes"},modifiedTime:captured_at});
 return {id,verified:true};
};
assert.equal(await checkActivation({access:"mock",connection:folders,fetcher}),true);
const result=await syncAutoData({snapshot,claim:{},access:"mock",connection:folders,fetcher,saveWorkbook});
assert.equal(result.latest_hash,hash);assert.equal(result.last_daily_date,"2026-12-04");assert.equal(created.length,2);
const unchanged=await syncAutoData({snapshot,claim:result,access:"mock",connection:folders,fetcher,saveWorkbook});
assert.equal(unchanged.latest_file_id,result.latest_file_id);assert.equal(created.length,2);
await assert.rejects(syncAutoData({snapshot:{...snapshot,source_count:2},claim:result,access:"mock",connection:folders,fetcher,saveWorkbook}));
await assert.rejects(syncAutoData({snapshot:{...snapshot,students:[],source_count:0},claim:result,access:"mock",connection:folders,fetcher,saveWorkbook}));
map.set("old-latest",{...pf,id:"old-latest",mimeType:native,parents:["latest-folder"],appProperties:{hv_backup_role:"auto-latest-v1",hv_verified:"yes"}});
map.set("old-daily",{...pf,id:"old-daily",mimeType:native,parents:["history-folder"],appProperties:{hv_backup_role:"auto-daily-v1",hv_verified:"yes",hv_day:"2025-12-01"}});
await cleanupAutoData({result,claim:{latest_file_id:"old-latest",last_daily_date:"2026-12-03",retention_enabled:true},access:"mock",connection:folders,fetcher,now:new Date(captured_at)});
assert.deepEqual(trashed,["old-latest","old-daily"]);assert.equal(map.get("manual").trashed,false);
console.log("Automatic DATA mock: Vietnam midnight, verified latest and daily, skip unchanged, count guard, bounded retention, manual backup protection passed.");

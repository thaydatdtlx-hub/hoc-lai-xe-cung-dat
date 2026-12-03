import assert from "node:assert/strict";
import {SPECS,buildWorkbook,verifyWorkbook,saveVerifiedSheet} from "../lib/google-drive-sheets-backup.js";
const snapshot={version:1,scope:"business-v2",captured_at:"2026-12-03T12:30:00Z",tables:Object.fromEntries(SPECS.map(s=>[s.key,[]]))};
snapshot.tables.students=[{id:"mock-id",student_code:"001",name:"=1+1",phone:"0900000000",tuition_total:12300000}];
snapshot.tables.app_student_payments=[{id:"mock-pay",student_id:"mock-id",amount:1000,receipt_no:"0002"}];
const built=await buildWorkbook(snapshot);assert.equal(built.sheets.length,22);assert.equal(await verifyWorkbook(built.bytes,built.sheets),true);
let bytes,meta,renamed=false;
const pf={trashed:false,shared:false,ownedByMe:true,permissions:[{type:"user",role:"owner"}]};
const fetcher=async(url,opts)=>{
 assert.equal(opts.headers.Authorization,"Bearer mock-access");
 if(url.includes("uploadType=multipart")){
 const boundary=opts.headers["Content-Type"].split("boundary=")[1],start=opts.body.indexOf(Buffer.from("\r\n\r\n"))+4,sep=opts.body.indexOf(Buffer.from("\r\n--"+boundary),start);
 meta=JSON.parse(opts.body.subarray(start,sep).toString());
 const bs=opts.body.indexOf(Buffer.from("\r\n\r\n"),sep)+4,be=opts.body.indexOf(Buffer.from("\r\n--"+boundary+"--"),bs);bytes=opts.body.subarray(bs,be);
 assert.equal(meta.mimeType,"application/vnd.google-apps.spreadsheet");
 return Response.json({...pf,id:"mock-sheet",name:meta.name,parents:meta.parents,mimeType:meta.mimeType});
 }
 if(url.includes("/export?"))return new Response(bytes);
 if(opts.method==="PATCH"){const b=JSON.parse(opts.body);renamed=true;assert.equal(b.appProperties.hv_verified,"yes");return Response.json({...pf,id:"mock-sheet",name:b.name,parents:meta.parents,mimeType:meta.mimeType})}
 if(url.includes("/files/mock-folder"))return Response.json({...pf,id:"mock-folder",mimeType:"application/vnd.google-apps.folder"});
 throw Error("unexpected request");
};
const result=await saveVerifiedSheet({snapshot,access:"mock-access",folderId:"mock-folder",fetcher});
assert.equal(result.native,true);assert.equal(result.verified,true);assert.equal(result.counts["HỌC VIÊN"],1);assert.equal(renamed,true);
renamed=false;await assert.rejects(saveVerifiedSheet({snapshot,access:"mock-access",folderId:"mock-folder",fetcher:(u,o)=>u.includes("/export?")?new Response("bad"):fetcher(u,o)}));assert.equal(renamed,false);
let attempted=false;await assert.rejects(saveVerifiedSheet({snapshot,access:"mock-access",folderId:"mock-folder",fetcher:(u,o)=>{if(u.includes("uploadType"))attempted=true;return Promise.resolve(Response.json({...pf,id:"mock-folder",mimeType:"application/vnd.google-apps.folder",shared:true}))}}));assert.equal(attempted,false);
console.log("Google Sheets export mock: 22 tabs, private folder, conversion, cell readback and failure gate passed.");

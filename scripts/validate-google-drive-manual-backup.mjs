import assert from "node:assert/strict";
import {encryptSnapshot,decryptSnapshot,saveVerifiedTest} from "../lib/google-drive-test-backup.js";
const snapshot={version:1,captured_at:"2026-12-03T12:30:00Z",tables:{students:[{id:"synthetic",name:"Mock learner"}],app_student_payments:[{amount:123}]}};
const password="mock-test-password-not-live";
const a=encryptSnapshot(snapshot,password);
assert.deepEqual(decryptSnapshot(a,password),snapshot);
assert.ok(!a.toString().includes("Mock learner"));
assert.throws(()=>decryptSnapshot(a,"wrong-test-password"));
let stored,metadata;
const fetcher=async(url,opts)=>{
 assert.equal(opts.headers.Authorization,"Bearer mock-access");
 if(url.includes("fields=id,mimeType"))return Response.json({id:"private-folder",mimeType:"application/vnd.google-apps.folder",trashed:false,shared:false,ownedByMe:true,permissions:[{type:"user",role:"owner"}]});
 if(url.includes("uploadType=multipart")){
 const boundary=opts.headers["Content-Type"].split("boundary=")[1],parts=opts.body.toString().split("--"+boundary);metadata=JSON.parse(parts[1].split("\r\n\r\n")[1].trim());stored=Buffer.from(parts[2].split("\r\n\r\n")[1].trim());
 return Response.json({id:"mock-file",name:metadata.name,size:String(stored.length),parents:metadata.parents,shared:false});
 }
 if(url.endsWith("?alt=media"))return new Response(stored);
 throw Error("unexpected request");
};
const v=await saveVerifiedTest({snapshot,password,access:"mock-access",folderId:"private-folder",fetcher});
assert.equal(v.verified,true);assert.equal(v.counts.students,1);assert.equal(v.counts.app_student_payments,1);assert.match(v.name,/^TEST-/);assert.equal(v.sha256.length,64);
await assert.rejects(saveVerifiedTest({snapshot,password,access:"mock-access",folderId:"private-folder",fetcher:async(url,o)=>url.endsWith("?alt=media")?new Response("corrupt"):fetcher(url,o)}));
console.log("Manual Drive backup mock: encryption, private folder, upload, checksum, decrypt, corruption rejection passed.");

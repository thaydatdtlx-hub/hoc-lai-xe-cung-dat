import {randomBytes,createHash,createCipheriv,createDecipheriv,scryptSync} from "node:crypto";
import {gzipSync,gunzipSync} from "node:zlib";
const LIMIT=4*1024*1024;
const FORMAT="HV-DRIVE-TEST-v1";
const hash=b=>createHash("sha256").update(b).digest("hex");
const derive=(password,salt)=>scryptSync(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
export function encryptSnapshot(snapshot,password){
 const raw=Buffer.from(JSON.stringify(snapshot),"utf8");
 if(raw.length>LIMIT)throw Error("snapshot too large");
 const salt=randomBytes(16),iv=randomBytes(12),key=derive(password,salt),compressed=gzipSync(raw),cipher=createCipheriv("aes-256-gcm",key,iv);
 try{cipher.setAAD(Buffer.from(FORMAT));const bytes=Buffer.concat([cipher.update(compressed),cipher.final()]);
 return Buffer.from(JSON.stringify({format:FORMAT,kdf:"scrypt:N32768:r8:p1",compression:"gzip",cipher:"aes-256-gcm",salt:salt.toString("base64"),iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64"),data:bytes.toString("base64")}),"utf8");
 }finally{key.fill(0)}
}
export function decryptSnapshot(archive,password){
 if(archive.length>LIMIT*2)throw Error("archive too large");
 const a=JSON.parse(archive.toString("utf8"));if(a.format!==FORMAT)throw Error("bad archive");
 const key=derive(password,Buffer.from(a.salt,"base64"));
 try{const d=createDecipheriv("aes-256-gcm",key,Buffer.from(a.iv,"base64"));d.setAAD(Buffer.from(FORMAT));d.setAuthTag(Buffer.from(a.tag,"base64"));return JSON.parse(gunzipSync(Buffer.concat([d.update(Buffer.from(a.data,"base64")),d.final()]),{maxOutputLength:LIMIT}).toString("utf8"))}finally{key.fill(0)}
}
export async function saveVerifiedTest({snapshot,password,access,folderId,fetcher=fetch}){
 const tables=snapshot?.tables;if(snapshot?.version!==1||!tables||typeof tables!=="object"||!Array.isArray(tables.students)||!tables.students.length||Object.values(tables).some(rows=>!Array.isArray(rows)))throw Error("invalid snapshot");
 const archive=encryptSnapshot(snapshot,password),sha=hash(archive),counts=Object.fromEntries(Object.entries(tables).map(([k,v])=>[k,v.length]));
 const name="TEST-"+new Date().toISOString().replace(/[:.]/g,"-")+"-"+randomBytes(5).toString("hex")+".hvbackup";
 const get=async(url,opts={})=>{const resp=await fetcher(url,{...opts,signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+access,...opts.headers}});if(!resp.ok)throw Error("drive "+resp.status);return resp};
 const folder=await (await get("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(folderId)+"?fields=id,mimeType,trashed,shared,ownedByMe,permissions(type,role)")).json();
 if(folder.id!==folderId||folder.mimeType!=="application/vnd.google-apps.folder"||folder.trashed!==false||folder.shared!==false||folder.ownedByMe!==true||!Array.isArray(folder.permissions)||folder.permissions.some(p=>p.type!=="user"||p.role!=="owner"))throw Error("backup folder not private");
 const boundary="hv_"+randomBytes(18).toString("hex");
 const meta=JSON.stringify({name,parents:[folderId],mimeType:"application/octet-stream",appProperties:{hv_backup_role:"manual-test-v1"}});
 const body=Buffer.concat([Buffer.from("--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+meta+"\r\n--"+boundary+"\r\nContent-Type: application/octet-stream\r\n\r\n"),archive,Buffer.from("\r\n--"+boundary+"--\r\n")]);
 const created=await (await get("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,parents,shared,webViewLink",{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body})).json();
 if(!created.id||created.name!==name||created.shared!==false||!created.parents?.includes(folderId)||Number(created.size)!==archive.length)throw Error("drive metadata mismatch");
 const received=Buffer.from(await (await get("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(created.id)+"?alt=media")).arrayBuffer());
 if(hash(received)!==sha||!received.equals(archive))throw Error("readback integrity failure");
 const restored=decryptSnapshot(received,password);
 if(JSON.stringify(restored)!==JSON.stringify(snapshot))throw Error("decrypt verification failed");
 return {id:created.id,name,size:archive.length,sha256:sha,capturedAt:snapshot.captured_at,counts,verified:true};
}

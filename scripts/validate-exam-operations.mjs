import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {batchCandidates,buildBatchPayload,buildExamWorkItems,allowedFailedParts,examDay,examInstant,filterCandidates} from "../exam-operations-data.js";
const now=new Date("2026-12-28T09:00:00+07:00");
const student=(id,overrides={})=>({id,name:"QA "+id,student_code:"QA-"+id,course:"K20",license_class:"B số cơ khí",exam_status:"Chưa thi sát hạch",graduation_status:"Chưa hoàn thành",...overrides});
const record=(id,student_id,overrides={})=>({id,student_id,source:"saved",exam_type:"exam",attempt_no:1,starts_at:"2026-12-25T08:00:00+07:00",location:"QA",result:"scheduled",updated_at:"2026-12-24T00:00:00+00:00",...overrides});
const students=[student("a"),student("b",{license_class:"A1"}),student("c"),student("d",{exam_status:"Thi rớt: Sa hình"}),student("e",{exam_status:"Đã đậu"}),student("f",{exam_status:"Đã nhận bằng lái"}),student("g",{exam_status:"Đã đậu"}),student("h",{deleted_at:"2026-12-01"}),student("i"),student("j"),student("k")];
const records=[
 record("a1","a",{result:"failed",failed_parts:["road"],starts_at:"2026-12-10T08:00:00+07:00"}),record("a2","a",{attempt_no:2}),
 record("legacy:b:exam","b",{source:"legacy",starts_at:"2026-12-27T08:15",updated_at:null}),
 record("bike-grad","b",{exam_type:"graduation"}),
 record("c1","c",{starts_at:"2026-12-30T08:00:00+07:00"}),
 record("d1","d",{result:"failed",failed_parts:["yard"]}),
 record("e1","e",{result:"passed"}),
 record("f1","f",{result:"passed"}),
 record("g1","g",{result:"failed"}),
 record("h1","h"),
 record("i1","i",{source:"legacy",result_unverified:true}),
 record("j1","j",{source:"legacy",location:"",starts_at:"2026-12-25"}),
 record("k1","k",{starts_at:"2026-12-28T20:00:00+07:00"}),
 record("outside","not-visible")
];
assert.equal(examInstant("2026-12-27T08:15"),Date.parse("2026-12-27T08:15:00+07:00"));
assert.equal(examDay("2026-12-27T18:00:00Z"),"2026-12-28");
assert.equal(examDay(now),"2026-12-28");
assert(Number.isNaN(examInstant("2026-12-25")),"No fabricated time");
const candidates=batchCandidates(students,records,now);
assert.deepEqual(candidates.map(x=>x.key).sort(),["a2","legacy:b:exam"]);
assert.equal(filterCandidates(candidates,{course:"course:K20",date:"2026-12-27",type:"exam",query:"QA-B"}).length,1);
assert.deepEqual(allowedFailedParts(students[1],"exam"),["theory","yard"]);
assert.deepEqual(allowedFailedParts(students[0],"graduation"),[]);
const drafts=new Map([["a2",{result:"passed",parts:[]}],["legacy:b:exam",{result:"failed",parts:["yard"]}],["outside",{result:"passed",parts:[]}]]);
const payload=buildBatchPayload(candidates,drafts);
assert.equal(payload.length,2);
const a=payload.find(x=>x.student_id==="a"),b=payload.find(x=>x.student_id==="b");
assert.equal(a.attempt_no,2);assert.equal(a.expected_updated_at,records[1].updated_at);
assert.equal(b.expected_legacy_date,"2026-12-27T08:15");assert.equal(b.expected_legacy_location,"QA");assert.deepEqual(b.failed_parts,["yard"]);
assert.throws(()=>buildBatchPayload(candidates,new Map([["legacy:b:exam",{result:"failed",parts:["road"]}]])),/không hợp lệ/);
assert.equal(buildBatchPayload(candidates,new Map()).length,0);
assert.throws(()=>buildBatchPayload(Array(51).fill(candidates[0]),new Map([[candidates[0].key,{result:"passed",parts:[]}]])),/50/);
const groups=buildExamWorkItems(students,records,now);
assert.deepEqual(groups.retry.map(x=>x.student.id),["d"]);
assert.deepEqual(groups.upcoming.map(x=>x.student.id).sort(),["c","k"]);
assert.deepEqual(groups.license.map(x=>x.student.id),["e"]);
assert(groups.overdue.some(x=>x.student.id==="a"));assert(groups.overdue.some(x=>x.student.id==="b"));
assert(groups.review.some(x=>x.student.id==="g"));assert(groups.review.some(x=>x.student.id==="i"));assert(groups.review.some(x=>x.student.id==="j"));
assert(!Object.values(groups).flat().some(x=>x.student.id==="h"||x.student.id==="not-visible"||x.student.id==="b"&&x.type==="graduation"));
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const migration=read("supabase/migrations/20261228042000_atomic_exam_results_batch.sql"),ui=read("exam-operations-ui.js");
for(const regex of [/public\.app_me\(p_token\)/,/v_student\.owner_id::text is distinct from/,/for update/i,/expected_updated_at/,/expected_legacy_date/,/v_starts>now\(\)/,/private\.app_is_motorcycle_license/,/app_save_exam_schedule_attempt/,/app_record_audit/,/jsonb_array_length\(p_items\) not between 1 and 50/,/set search_path = ''/])assert.match(migration,regex);
assert.match(ui,/confirm\("Xác nhận lưu/);assert.match(ui,/needsReload=true/);assert.match(ui,/app_save_exam_results_batch/);
assert.match(read("api/student-rpc.js"),/"app_save_exam_results_batch"/);
assert.match(read("index.html"),/id="examWorkCenter"/);assert.match(read("app.js"),/mountExamWorkCenter/);
assert.match(read("lich-dao-tao.html"),/id="openBatchExamBtn"/);assert.match(read("schedule.js"),/mountBatchExamDialog/);
console.log("PASS: kết quả hàng loạt theo khóa/ngày, lần thi gần nhất, lịch cũ, múi giờ Việt Nam, A1/A, quyền và phiên, cảnh báo 5 nhóm, không ghi đè kết quả.");

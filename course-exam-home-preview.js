import {createCourseExamHomeNotice} from "./course-exam-home-notice.js";
const params=new URLSearchParams(location.search), inside=document.documentElement.dataset.previewFrame==="1", scenario=document.documentElement.dataset.previewCase||params.get("case")||"open";
if(!inside&&params.get("device")==="mobile"){
 const frame=document.createElement("iframe");frame.className="preview-device";frame.title="Giao diện điện thoại 390 × 844";const clone=document.documentElement.cloneNode(true);clone.dataset.previewFrame="1";clone.dataset.previewCase=scenario;const baseTag=document.createElement("base");baseTag.href=location.origin+"/";clone.querySelector("head").prepend(baseTag);frame.srcdoc="<!doctype html>"+clone.outerHTML;document.querySelector("main").replaceWith(frame);
}else{
 if(inside)document.querySelector("nav").remove();
 const now=Date.now(), date=n=>new Date(now+n*60000).toISOString();
 const base={id:"demo-round-1",title:"Kiểm tra lý thuyết – Khóa B",license:"B",status:"open",opens_at:date(-60),closes_at:date(120),rules:{count:30,minutes:20,pass:27}};
 let rounds=scenario==="none"?[]:scenario==="closed"?[{...base,status:"absent",closes_at:date(-1)}]:scenario==="scheduled"?[{...base,status:"scheduled",opens_at:date(60),closes_at:date(240)}]:scenario==="multiple"?[base,{...base,id:"demo-round-2",title:"Kiểm tra ôn tập cuối khóa",status:"scheduled",opens_at:date(1440),closes_at:date(1560)}]:[base];
 const api=createCourseExamHomeNotice({rpc:async(fn,body)=>{if(fn!=="app_course_exam"||body.p_action!=="student_list")throw Error("Preview only");return {now:new Date().toISOString(),rounds}},getToken:()=>"preview-"+scenario+(inside?"-mobile":"-desktop"),getMe:()=>({id:"demo-student",role:"student",force_change_password:false}),getStudentName:()=>"Nguyễn Minh Anh"});
 await api.refresh();api.announce();
 document.addEventListener("click",e=>{const a=e.target.closest('a[href^="/dot-kiem-tra.html"]');if(a){e.preventDefault();location.href=new URL("/course-exam-preview.html?role=student",document.baseURI).href}});
}

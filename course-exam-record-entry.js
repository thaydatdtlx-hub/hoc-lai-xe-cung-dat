import {studentRpc} from "./student-rpc-client.js";
import {renderCourseExamPrintSvg,renderCourseExamCanvas,makeCourseExamPdf,makeCourseExamPng} from "./course-exam-print.js";
const $=id=>document.getElementById(id);
const status=$("recordStatus"),view=$("recordView"),print=$("recordPrint"),download=$("recordDownload");
const params=new URLSearchParams(location.hash.slice(1));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const round=params.get("round")||"",student=params.get("student")||"";
let pdfUrl="",pngUrl="",pdfFile=null,pngFile=null;
const pngDownload=$("recordPng"),sharePdf=$("recordShare"),sharePng=$("recordSharePng");
print.onclick=()=>window.print();
function canShareFile(file){
  try{return typeof navigator.share==="function"&&navigator.canShare?.({files:[file]})===true;}catch{return false;}
}
function enableDownload(link,blob,filename){
  const url=URL.createObjectURL(blob);
  link.href=url;link.download=filename;link.removeAttribute("aria-disabled");return url;
}
function shareFile(file,format){
  if(!file||!canShareFile(file)){
    status.hidden=false;status.textContent="Thiết bị không hỗ trợ chia sẻ trực tiếp. Hãy tải "+format+" rồi chia sẻ từ máy.";
    return;
  }
  // Do not generate files or await anything before the native share call: iOS requires a user tap.
  try{
    navigator.share({files:[file]}).catch(e=>{if(e?.name!=="AbortError"){status.hidden=false;status.textContent="Chưa chia sẻ được "+format+". Hãy tải tệp rồi chia sẻ từ máy.";}})
  }catch{status.hidden=false;status.textContent="Chưa chia sẻ được "+format+". Hãy tải tệp rồi chia sẻ từ máy.";}
}
sharePdf.onclick=()=>shareFile(pdfFile,"PDF");
sharePng.onclick=()=>shareFile(pngFile,"ảnh PNG");
// Prepare both files locally before enabling the export buttons. Never upload learner reports.
async function show(record){
  const svg=renderCourseExamPrintSvg(record);
  view.innerHTML=svg;view.hidden=false;print.disabled=false;
  $("recordHint").hidden=false;status.textContent="Đang chuẩn bị PDF A4 và ảnh PNG…";
  const filename="Bien-ban-kiem-tra-"+String(record.student_code||"hoc-vien").replace(/[^a-zA-Z0-9_\-]/g,"_");
  const errors=[];let canvas;
  try{
    canvas=await renderCourseExamCanvas(svg);
    try{
      const pdf=await makeCourseExamPdf(canvas);
      pdfUrl=enableDownload(download,pdf,filename+".pdf");
      try{pdfFile=new File([pdf],filename+".pdf",{type:"application/pdf"});sharePdf.hidden=!canShareFile(pdfFile);}catch{}
    }catch{errors.push("PDF");}
    try{
      const png=await makeCourseExamPng(canvas);
      pngUrl=enableDownload(pngDownload,png,filename+".png");
      try{pngFile=new File([png],filename+".png",{type:"image/png"});sharePng.hidden=!canShareFile(pngFile);}catch{}
    }catch{errors.push("PNG");}
  }catch{errors.push("PDF và PNG");}
  finally{if(canvas){canvas.width=1;canvas.height=1;}}
  if(errors.length)status.textContent="Chưa tạo được "+errors.join(", ")+" trên thiết bị này. Thầy vẫn có thể dùng chức năng in hoặc tải tệp đã tạo.";
  else status.hidden=true;
}
window.addEventListener("pagehide",event=>{if(!event.persisted){if(pdfUrl)URL.revokeObjectURL(pdfUrl);if(pngUrl)URL.revokeObjectURL(pngUrl);}});
$("recordBack").onclick=e=>{try{const url=new URL(document.referrer);if(url.origin===location.origin&&url.pathname==="/dot-kiem-tra.html"){e.preventDefault();history.back();}}catch{}};
async function run(){
  try{
    // Preview only; production does not expose synthetic data.
    const example=new URLSearchParams(location.search).get("example");
    if(example==="B"||example==="C1"){
      const count=example==="B"?30:35,pass=example==="B"?27:32;
      const questions=Array.from({length:count},(_,i)=>({position:i+1,question_id:100+i,selected:i%3+1,correct:i%3+1,options:4,critical:i===6}));
      questions[19].selected=1;questions[19].correct=2;if(example==="C1")questions[31].selected=null;
      const score=questions.filter(q=>q.selected===q.correct).length;
      await show({license:example,rules:{count,pass},student_name:"HỌC VIÊN MẪU",student_code:"HV-MINH-HOA",title:"Đợt kiểm tra minh họa",course:"K-MAU",started_at:"2026-12-28T06:00:01Z",submitted_at:"2026-12-28T06:18:24Z",attempt_no:1,score,passed:score>=pass,critical_correct:true,questions});return;
    }
    const token=localStorage.getItem("hv_token")||sessionStorage.getItem("hv_token")||"",kind=localStorage.getItem("hv_auth_kind")||sessionStorage.getItem("hv_auth_kind")||"";
    if(!token||kind!=="manager")throw Error("Vui lòng đăng nhập tài khoản quản trị viên để xem biên bản.");
    if(!uuid.test(round)||!uuid.test(student))throw Error("Chọn một học viên đã nộp bài từ danh sách kết quả kiểm tra.");
    const record=await studentRpc("app_course_exam_print_record",{p_token:token,p_round_id:round,p_student_id:student});
    await show(record);
  }catch(e){status.textContent=e?.message||"Không thể tải biên bản. Vui lòng thử lại.";}
}
void run();

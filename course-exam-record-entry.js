import {studentRpc} from "./student-rpc-client.js";
import {renderCourseExamPrintSvg,makeCourseExamPdf} from "./course-exam-print.js";
const $=id=>document.getElementById(id);
const status=$("recordStatus"),view=$("recordView"),print=$("recordPrint"),download=$("recordDownload");
const params=new URLSearchParams(location.hash.slice(1));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const round=params.get("round")||"",student=params.get("student")||"";
let pdfUrl="",pdfFile=null;
print.onclick=()=>window.print();
// The file link is prepared in advance, so the actual tap remains user-initiated on iOS.
async function show(record){
  const svg=renderCourseExamPrintSvg(record);
  view.innerHTML=svg;view.hidden=false;print.disabled=false;
  $("recordHint").hidden=false;status.textContent="Đang chuẩn bị tệp PDF A4…";
  try{
    const pdf=await makeCourseExamPdf(svg);
    pdfUrl=URL.createObjectURL(pdf);
    download.href=pdfUrl;download.download="Bien-ban-kiem-tra-"+String(record.student_code||"hoc-vien").replace(/[^a-zA-Z0-9_\-]/g,"_")+".pdf";
    download.removeAttribute("aria-disabled");status.hidden=true;
    try{pdfFile=new File([pdf],download.download,{type:"application/pdf"});if(navigator.canShare?.({files:[pdfFile]}))$("recordShare").hidden=false;}catch{}
  }catch(e){status.textContent="Chưa tạo được PDF trên thiết bị này. Thầy có thể dùng nút In biên bản. "+(e?.message||"");}
}
$("recordShare").onclick=()=>{if(pdfFile&&navigator.share)navigator.share({files:[pdfFile]}).catch(e=>{if(e?.name!=="AbortError"){status.hidden=false;status.textContent="Chưa chia sẻ được PDF. Hãy chọn Tải PDF A4.";}});};
window.addEventListener("pagehide",event=>{if(!event.persisted&&pdfUrl)URL.revokeObjectURL(pdfUrl);});
$("recordBack").onclick=e=>{try{const url=new URL(document.referrer);if(url.origin===location.origin&&url.pathname==="/dot-kiem-tra.html"){e.preventDefault();history.back();}}catch{}};
async function run(){
  try{
    const token=localStorage.getItem("hv_token")||sessionStorage.getItem("hv_token")||"",kind=localStorage.getItem("hv_auth_kind")||sessionStorage.getItem("hv_auth_kind")||"";
    if(!token||kind!=="manager")throw Error("Vui lòng đăng nhập tài khoản quản trị viên để xem biên bản.");
    if(!uuid.test(round)||!uuid.test(student))throw Error("Chọn một học viên đã nộp bài từ danh sách kết quả kiểm tra.");
    const record=await studentRpc("app_course_exam_print_record",{p_token:token,p_round_id:round,p_student_id:student});
    await show(record);
  }catch(e){status.textContent=e?.message||"Không thể tải biên bản. Vui lòng thử lại.";}
}
void run();

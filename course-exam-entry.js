import {studentRpc} from "./student-rpc-client.js";
import {mountCourseExam} from "./course-exam.js";
import {mountCourseExamDemo} from "./course-exam-preview-demo.js";
const demoRole=new URLSearchParams(location.search).get("demo");
if(["admin","student"].includes(demoRole)){mountCourseExamDemo(demoRole);}else{
const token=localStorage.getItem("hv_token")||sessionStorage.getItem("hv_token")||"",kind=localStorage.getItem("hv_auth_kind")||sessionStorage.getItem("hv_auth_kind")||"";
if(!token||!["manager","student"].includes(kind)){
 document.getElementById("ceGateText").textContent="Vui lòng đăng nhập bằng tài khoản Admin hoặc học viên được giao.";
 document.getElementById("ceSubtitle").textContent="Đăng nhập để sử dụng chức năng kiểm tra khóa học.";
 document.getElementById("ceLogin").hidden=false;
}else mountCourseExam({call:(action,data)=>studentRpc("app_course_exam",{p_token:token,p_action:action,p_data:data}),role:kind==="manager"?"admin":"student",studentStats:kind==="manager"?(action,data)=>studentRpc("app_course_exam_student_stats_v1",{p_token:token,p_action:action,p_data:data}):null,printRecord:kind==="manager"?(roundId,studentId)=>studentRpc("app_course_exam_print_record",{p_token:token,p_round_id:roundId,p_student_id:studentId}):null});


}

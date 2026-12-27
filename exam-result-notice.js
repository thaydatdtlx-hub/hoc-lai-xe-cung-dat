import "./exam-result-notice.css";

// Display the existing computed result without changing the exam, scoring or sync.
export function renderExamResultNotice(dialog,result,exam,recipientName=""){
  const get=id=>dialog.querySelector("#"+id);
  const write=(id,value)=>{get(id).textContent=String(value)};
  const passed=result.passed===true;
  dialog.dataset.result=passed?"pass":"fail";
  write("resultKicker",`KẾT QUẢ THI THỬ HẠNG ${exam.label}`);
  write("resultIcon",passed?"✓":"!");
  get("resultIcon").classList.toggle("fail",!passed);
  write("resultTitle",passed?"CHÚC MỪNG BẠN ĐÃ ĐẠT!":"KHÔNG ĐẠT");
  const name=String(recipientName||"").trim().replace(/\s+/g," ");
  const nameBox=get("resultRecipient");
  nameBox.hidden=!name;
  write("resultRecipientName",name.toLocaleUpperCase("vi-VN"));
  write("resultSummary",passed?"Bạn đã hoàn thành bài thi thử đạt yêu cầu. Hãy tiếp tục luyện tập để tự tin khi thi sát hạch.":!result.criticalCorrect?"Bạn trả lời sai hoặc bỏ trống câu điểm liệt. Hãy xem lại bài và luyện tập thêm.":`Bạn cần đúng ít nhất ${exam.pass}/${exam.count} câu để đạt. Cố gắng thêm nhé!`);
  write("resultScore",`${result.correct}/${exam.count}`);
  write("resultRate",`${Math.round(result.correct/exam.count*100)}% chính xác`);
  write("resultThreshold",`Điểm đạt: ${exam.pass}/${exam.count}`);
  write("resultCritical",result.criticalCorrect?"Đúng câu điểm liệt":"Sai hoặc bỏ trống câu điểm liệt");
  get("resultCritical").dataset.correct=String(Boolean(result.criticalCorrect));
  write("resultCorrect",result.correct);
  write("resultWrong",result.wrong);
  write("resultTime",`${Math.floor(result.elapsed/60)}:${String(result.elapsed%60).padStart(2,"0")}`);
}

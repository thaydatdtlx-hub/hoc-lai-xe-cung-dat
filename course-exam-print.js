// Internal printable record. Only server-confirmed submitted results may be printed.
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateFormat=new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric"});
const timeFormat=new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
const formatDate=value=>{if(/^\d{4}-\d{2}-\d{2}$/.test(String(value??"")))return String(value).split("-").reverse().join("/");const d=new Date(value??"");return Number.isFinite(+d)?dateFormat.format(d):"—"};
const formatTimestamp=value=>{const d=new Date(value??"");return Number.isFinite(+d)?dateFormat.format(d)+" "+timeFormat.format(d):"—"};
const safePhoto=value=>typeof value==="string"&&value.length<=1500000&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)?value:"";
const internalRules={A1:{count:25,pass:21},A:{count:25,pass:23},B:{count:30,pass:27},C1:{count:35,pass:32}};
export function validatePrintRecord(r){
  const rule=internalRules[r?.license];
  if(!rule||!r.submitted_at||!r.started_at||!Number.isFinite(Date.parse(r.started_at))||!Number.isFinite(Date.parse(r.submitted_at))||Date.parse(r.submitted_at)<Date.parse(r.started_at)||
    r.rules?.count!==rule.count||r.rules?.pass!==rule.pass||!Array.isArray(r.questions)||r.questions.length!==rule.count||typeof r.passed!=="boolean"||typeof r.critical_correct!=="boolean")throw Error("Bài kiểm tra chưa đủ dữ liệu để in biên bản.");
  let score=0,criticalCount=0,criticalCorrect=false;const ids=new Set();
  r.questions.forEach((q,i)=>{
    if(q.position!==i+1||!Number.isInteger(q.question_id)||ids.has(q.question_id)||!Number.isInteger(q.options)||q.options<1||q.options>4||!Number.isInteger(q.correct)||q.correct<1||q.correct>q.options||
       q.selected!==null&&(!Number.isInteger(q.selected)||q.selected<1||q.selected>q.options)||typeof q.critical!=="boolean")throw Error("Bảng câu trả lời chưa hợp lệ.");
    ids.add(q.question_id);if(q.selected===q.correct)score++;
    if(q.critical){criticalCount++;criticalCorrect=q.selected===q.correct}
  });
  if(criticalCount!==1||score!==r.score||criticalCorrect!==r.critical_correct||(score>=rule.pass&&criticalCorrect)!==r.passed)throw Error("Dữ liệu câu trả lời chưa khớp kết quả đã lưu.");
  return r;
}
export function answerMark(q,option){
  if(q.selected===option)return q.selected===q.correct?"X":"S";
  if(q.correct===option)return "Đ";
  return "";
}
function answerTable(questions){
  const n=questions.length;
  const columns='<col style="width:18mm"><col style="width:10mm">'+questions.map(()=>'<col>').join("");
  const header='<tr><th colspan="2" scope="colgroup">Câu hỏi</th>'+questions.map(q=>'<th scope="col">'+q.position+(q.critical?'<sup>*</sup>':"")+'</th>').join("")+'</tr>';
  const rows=[1,2,3,4].map(option=>'<tr>'+(option===1?'<th rowspan="4" scope="rowgroup" class="answer-label">Trả lời</th>':"")+'<th scope="row">'+option+'</th>'+questions.map(q=>'<td>'+answerMark(q,option)+'</td>').join("")+'</tr>').join("");
  return '<table class="answer-grid" style="--grid-part:'+n+'"><colgroup>'+columns+'</colgroup><thead>'+header+'</thead><tbody>'+rows+'</tbody></table>';
}
const cell=(label,value,extra="")=>'<div class="field '+extra+'"><span>'+esc(label)+'</span><b>'+esc(value||"—")+'</b></div>';
const markBox=checked=>'<span class="checkbox" aria-label="'+(checked?"Có":"Không")+'">'+(checked?"X":"")+'</span>';
export function renderCourseExamPrintDocument(input){
  const r=validatePrintRecord(input),photo=safePhoto(r.photo_data);
  const unanswered=r.questions.filter(q=>q.selected===null).length,wrong=r.questions.length-r.score-unanswered;
  const grouped=[];for(let i=0;i<r.questions.length;i+=15)grouped.push(r.questions.slice(i,i+15));
  const title="Biên bản kiểm tra - "+String(r.student_name||r.student_code||"Học viên");
  return '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'+esc(title)+'</title><style>'+
`@page{size:A4 portrait;margin:10mm 12mm}
*{box-sizing:border-box}html,body{margin:0;padding:0}body{background:#e9eef4;color:#111;font:12pt/1.35 "Times New Roman","Liberation Serif",serif}
.print-tools{position:sticky;top:0;z-index:5;display:flex;justify-content:center;gap:12px;align-items:center;background:#14334d;color:white;padding:12px;font:14px/1.4 system-ui,sans-serif;flex-wrap:wrap}
.print-tools button{font:inherit;font-weight:700;background:white;color:#16324a;border:0;border-radius:8px;min-height:40px;padding:9px 18px;cursor:pointer}
.print-tools .primary{background:#1675c5;color:white}
.preview-scroll{overflow:auto;padding:20px 12px}
.sheet{width:210mm;min-height:297mm;background:white;margin:0 auto;padding:10mm 12mm;box-shadow:0 3px 18px #25334a31}
.report-header{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm;text-align:center;font-weight:bold;font-size:12pt;line-height:1.35}
.report-header>div{flex:1}.report-header small{display:block;font-size:11pt;font-weight:normal;margin-top:2mm}
.report-header .underline{font-weight:bold;text-decoration:underline;text-underline-offset:2px}
h1{font-size:18pt;line-height:1.26;text-align:center;margin:5mm 0 5mm;font-weight:bold}
.identity{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr) 30mm;gap:4mm;align-items:start;margin:0 0 6mm}
.info-column{display:grid;gap:2.25mm;min-width:0}.field{display:grid;grid-template-columns:minmax(24mm,.9fr) minmax(0,1.4fr);gap:2mm;align-items:start;font-size:11pt;line-height:1.28;overflow-wrap:anywhere}.field b{font-weight:bold}.field span{white-space:normal}.field.long{display:block}.field.long b{display:block;margin-top:1mm}
.photo{border:1px solid #666;width:30mm;height:40mm;display:grid;place-items:center;text-align:center;font-size:10pt;color:#555;align-self:start}
.photo img{width:100%;height:100%;object-fit:contain;display:block}
.grids{display:grid;gap:3mm;margin:0}.answer-grid{border-collapse:collapse;table-layout:fixed;width:100%;font-size:10.5pt;break-inside:avoid;page-break-inside:avoid}
.answer-grid th,.answer-grid td{border:1px solid #202020;text-align:center;vertical-align:middle;padding:0;height:6.1mm;font-weight:normal}
.answer-grid thead th,.answer-grid .answer-label{font-weight:bold}.answer-grid sup{font-size:8pt;vertical-align:super}
.answer-grid thead th:first-child{font-size:10pt}.answer-grid .answer-label{font-size:10pt}
.legend{font-size:10pt;margin:3mm 0 4mm;line-height:1.4}
.conclusion{margin:0 0 3mm;font-size:12pt;break-inside:avoid}.conclusion h2{font-size:12pt;margin:0 0 1.8mm}.score-line{display:flex;gap:5mm;align-items:center;flex-wrap:wrap;margin-bottom:1.5mm}
.score-line b{font-size:14pt}.outcome{display:flex;align-items:center;gap:8mm;font-weight:bold;margin-top:2.5mm}.outcome>span{display:flex;align-items:center;gap:3mm}
.checkbox{width:7mm;height:7mm;border:1px solid #111;display:inline-grid;place-items:center;font-size:12pt;line-height:1}
.signatures{display:grid;grid-template-columns:1fr 1fr;gap:10mm;text-align:center;margin:5mm 0 3mm;break-inside:avoid;page-break-inside:avoid}
.signatures strong{font-size:11.5pt;display:block}.signatures small{display:block;font-size:10pt;font-style:italic;margin:1mm 0 16mm}
.footer{font-size:9pt;text-align:center;border-top:1px solid #aaa;padding-top:2mm;color:#444}
@media print{html,body{background:#fff}.print-tools{display:none!important}.preview-scroll{overflow:visible;padding:0}.sheet{width:auto;min-height:0;margin:0;padding:0;box-shadow:none;zoom:1!important}.answer-grid,.identity,.conclusion,.signatures{break-inside:avoid}.footer{color:#111}}
@media screen and (max-width:850px){.preview-scroll{padding:8px}.sheet{margin:0 auto;zoom:var(--preview-scale,1)}.print-tools{justify-content:space-between}}
`+'</style></head><body><div class="print-tools"><span>Khổ giấy A4 · Biên bản kiểm tra nội bộ</span><button id="printRecordBtn" class="primary" type="button">In / Lưu PDF</button><button id="closeRecordBtn" type="button">Đóng</button></div><main class="preview-scroll"><article class="sheet"><header class="report-header"><div>HỌC LÁI XE CÙNG ĐẠT<small class="underline">BỘ PHẬN ĐÀO TẠO</small></div><div>ĐỢT KIỂM TRA KHÓA HỌC<small>Phiếu kết quả nội bộ</small></div></header><h1>BIÊN BẢN KIỂM TRA LÝ THUYẾT</h1><section class="identity"><div class="info-column">'+
    cell("Họ và tên:",String(r.student_name||"").toLocaleUpperCase("vi-VN"))+cell("Ngày sinh:",formatDate(r.date_of_birth))+cell("Số định danh:",r.cccd)+cell("Hạng:",r.license)+cell("Mã học viên:",r.student_code)+
    '</div><div class="info-column">'+cell("Khóa học:",r.course)+cell("Đợt kiểm tra:",r.title,"long")+cell("Ngày kiểm tra:",formatDate(r.started_at))+cell("Bắt đầu:",formatTimestamp(r.started_at))+cell("Kết thúc:",formatTimestamp(r.submitted_at))+cell("Lần kiểm tra:",String(r.attempt_no??1)+" (trong đợt)")+'</div><div class="photo">'+(photo?'<img src="'+esc(photo)+'" alt="Ảnh hồ sơ học viên">':"Chưa có ảnh<br>hồ sơ")+'</div></section><section class="grids" aria-label="Bảng câu trả lời">'+grouped.map(answerTable).join("")+
    '</section><p class="legend"><b>Chú thích:</b> X: trả lời đúng &nbsp;·&nbsp; S: lựa chọn sai &nbsp;·&nbsp; Đ: đáp án đúng của câu sai hoặc bỏ trống &nbsp;·&nbsp; *: câu điểm liệt.</p><section class="conclusion"><h2>Kết luận:</h2><div class="score-line">Số điểm đạt được: <b>'+r.score+'/'+r.rules.count+'</b> <span>(Đúng '+r.score+' · Sai '+wrong+' · Bỏ trống '+unanswered+')</span></div><div>Câu điểm liệt: <b>'+(r.critical_correct?"Đúng":"Sai hoặc bỏ trống")+'</b> &nbsp;·&nbsp; Ngưỡng đạt: '+r.rules.pass+'/'+r.rules.count+'</div><div class="outcome"><span>Đạt '+markBox(r.passed)+'</span><span>Không đạt '+markBox(!r.passed)+'</span></div></section><section class="signatures"><div><strong>Người coi kiểm tra ký xác nhận</strong><small>(Ký, ghi rõ họ tên)</small></div><div><strong>Học viên ký xác nhận kết quả</strong><small>(Ký, ghi rõ họ tên)</small></div></section><footer class="footer">Biên bản kiểm tra nội bộ của HỌC LÁI XE CÙNG ĐẠT — không phải biên bản sát hạch chính thức.</footer></article></main></body></html>';
}
function writeDocument(tab,html){tab.document.open();tab.document.write(html);tab.document.close()}
export async function openCourseExamPrint(loadRecord){
  const tab=window.open("about:blank","_blank");
  if(!tab)throw Error("Trình duyệt đang chặn tab in. Vui lòng cho phép cửa sổ bật lên rồi thử lại.");
  writeDocument(tab,'<!doctype html><html lang="vi"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Đang tải biên bản</title></head><body style="font:16px system-ui,sans-serif;padding:24px">Đang tải biên bản từ bài kiểm tra đã nộp…</body></html>');
  try{
    const record=await loadRecord();
    if(tab.closed)throw Error("Tab in đã được đóng. Vui lòng thử lại.");
    writeDocument(tab,renderCourseExamPrintDocument(record));
    const fit=()=>tab.document.querySelector(".sheet")?.style.setProperty("--preview-scale",String(Math.min(1,Math.max(.35,(tab.innerWidth-16)/(210*96/25.4)))));
    tab.addEventListener("resize",fit);fit();
    tab.document.getElementById("printRecordBtn").addEventListener("click",()=>tab.print());
    tab.document.getElementById("closeRecordBtn").addEventListener("click",()=>tab.close());
    try{tab.opener=null}catch{}
    tab.focus();
  }catch(error){
    if(!tab.closed)writeDocument(tab,'<!doctype html><html lang="vi"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chưa thể in</title></head><body style="font:16px system-ui,sans-serif;padding:24px"><h2>Chưa thể in biên bản</h2><p>'+esc(error?.message||"Vui lòng thử lại.")+'</p><p>Đóng tab và quay lại danh sách kết quả.</p></body></html>');
    throw error;
  }
}

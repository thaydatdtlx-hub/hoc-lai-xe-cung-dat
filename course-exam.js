import {renderExamResultNotice} from "./exam-result-notice.js";
import {openCourseExamPrint,validatePrintRecord} from "./course-exam-print.js";
import {summarizeStudentRounds,summarizeAdminRounds,filterExamRows,filterExamRounds,examPercent,examPercentLabel} from "./course-exam-stats.js";
export function mountCourseExam({call, role, printRecord=null, studentStats=null, demo=false, getQuestionBank=async()=>{const r=await fetch("/data/600-cau-hoi-2025.json");if(!r.ok)throw Error("Không tải được ngân hàng câu hỏi.");return r.json();}}){
 const $=id=>document.getElementById(id), esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const statusNames={scheduled:"Chưa mở",open:"Đang mở",closed:"Đã đóng",started:"Đang làm",passed:"Đạt",failed:"Không đạt",absent:"Vắng kiểm tra"};
 const fmt=new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",dateStyle:"short",timeStyle:"short",hourCycle:"h23"});
 const inputFmt=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const date=v=>v&&Number.isFinite(Date.parse(v))?fmt.format(new Date(v)):"—", toLocal=v=>inputFmt.format(new Date(v)).replace(" ","T"), toIso=v=>new Date(v+":00+07:00").toISOString();
 const pill=s=>`<span class="ce-pill ce-status-${esc(s)}">${esc(statusNames[s]||s)}</span>`;
 const metrics=(items)=>items.map(([s,n])=>`<article><span>${esc(s)}</span><strong>${esc(n)}</strong></article>`).join("");
 const normalize=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase();
 let reportRows=[],reportId="",reportPage=0,reviewRecord=null,reviewBank=null,reviewGeneration=0;
 let adminTab="stats",studentStatOffset=0,studentListGeneration=0,studentSearchTimer=null,studentHistoryId="",studentHistoryOffset=0,studentHistoryGeneration=0;const reportPageSize=20;
 let students=[],rounds=[],selected=new Set(),requestId=null,requestSignature="",loading=false,bank=null,active=null,questions=[],index=0,reviewing=false,busy=false,clock=null,serverAt=0,perfAt=0,autoRetryAt=0,focusedRound=false;
 const error=(message)=>{$("ceAlert").textContent=message||"";$("ceAlert").hidden=!message;};
 const show=(id,visible)=>{$(id).hidden=!visible};
 function setClock(v){serverAt=Date.parse(v);perfAt=performance.now();}
 function serverNow(){return serverAt+performance.now()-perfAt}
 function setGate(message,login=false){show("ceGate",true);$("ceGateText").textContent=message;show("ceLogin",login)}
 function filteredStudents(){const q=normalize($("ceSearch").value),c=$("ceCourse").value,l=$("ceLicense").value;return students.filter(s=>(!q||normalize(s.name+" "+s.code).includes(q))&&(!c||s.course===c)&&(!l||s.license===l));}
 function renderStudents(){
   const filtered=filteredStudents(),eligible=filtered.filter(s=>s.eligible);
   $("ceStudents").innerHTML=filtered.length?filtered.map(s=>`<label class="ce-student"><input type="checkbox" data-student="${esc(s.id)}" ${selected.has(s.id)?"checked":""} ${s.eligible?"":"disabled"}><span class="ce-student-info"><strong>${esc(s.name)}</strong><small>${esc(s.code)} · ${esc(s.course||"Chưa có khóa")}${s.eligible?"":" · Chưa có tài khoản hoạt động / hạng hợp lệ"}</small></span><span class="ce-pill">${esc(s.license||"—")}</span></label>`).join(""):`<div class="ce-empty">Không tìm thấy học viên.</div>`;
   $("ceSelected").textContent=`${selected.size} đã chọn`;
   const chosen=eligible.filter(s=>selected.has(s.id)).length;
   $("ceAll").disabled=!eligible.length;
   $("ceAll").checked=eligible.length>0&&chosen===eligible.length;
   $("ceAll").indeterminate=chosen>0&&chosen<eligible.length;
   $("ceSelectHelp").textContent=`${filtered.length} học viên · ${eligible.length} có thể tham gia. Lựa chọn được giữ khi đổi bộ lọc.`;
   $("ceCreateHint").textContent=selected.size?`${selected.size} học viên sẽ nhận thông báo khi thầy giao đề.`:"Chọn học viên để giao đề và gửi thông báo.";
 }
 function fillCourses(){
   const old=$("ceCourse").value;
   $("ceCourse").innerHTML='<option value="">Tất cả khóa</option>'+[...new Set(students.map(s=>s.course).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"vi")).map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join("");
   if([...$("ceCourse").options].some(o=>o.value===old))$("ceCourse").value=old;
 }
 function statCard(label,value,kind="",detail=""){return `<article class="ce-stat-card ${kind}"><span>${esc(label)}</span><strong>${esc(value)}</strong>${detail?`<small>${esc(detail)}</small>`:""}</article>`;}
 function statBreakdown(s){
   const other=Math.max(0,s.submitted-s.passed-s.failed),rows=[["Đạt","passed",s.passed],["Không đạt","failed",s.failed],["Chưa thực hiện / đang làm","pending",s.pending],["Vắng kiểm tra","absent",s.absent],...(other?[["Chưa xác định","other",other]]:[])];
   const bar=rows.filter(x=>x[2]>0).map(x=>`<i class="${x[1]}" style="flex:${x[2]}" aria-hidden="true"></i>`).join("");
   return `<div class="ce-stat-breakdown"><div class="ce-stat-bar" aria-hidden="true">${bar}</div><div class="ce-stat-legend">${rows.map(([label,key,n])=>`<span><i class="${key}"></i>${esc(label)} <b>${n}</b></span>`).join("")}</div></div>`;
 }
 function setAdminTab(tab){
   if(role!=="admin")return;
   adminTab=tab;show("ceAdminStatsPanel",tab==="stats");show("ceCreate",tab==="create");show("ceByStudent",tab==="students");
   for(const [id,value] of [["ceTabStats","stats"],["ceTabCreate","create"],["ceTabStudents","students"]])$(id).setAttribute("aria-selected",String(tab===value));
   if(tab==="students")void loadStudentStats(true);
 }
 function numerical(v){const n=Number(v);return Number.isFinite(n)&&n>=0?Math.floor(n):0;}
 function ratio(v){return v!==null&&v!==undefined&&Number.isFinite(Number(v))?examPercentLabel(Number(v)):"—";}
 function statPageLabel(offset,count,total,noun){return count?`${offset+1}–${offset+count} / ${total} ${noun}`:`0 / ${total} ${noun}`;}
 async function loadStudentStats(reset=false){
   if(role!=="admin"||!studentStats||adminTab!=="students")return;
   if(reset)studentStatOffset=0;
   clearTimeout(studentSearchTimer);const generation=++studentListGeneration;
   $("ceByStudentStatus").textContent="Đang tải thống kê…";$("ceByStudentPrev").disabled=true;$("ceByStudentNext").disabled=true;
   try{
     const result=await studentStats("list",{search:$("ceByStudentSearch").value.trim(),course:$("ceByStudentCourse").value,license:$("ceByStudentLicense").value,attendance:$("ceByStudentAttendance").value,offset:studentStatOffset});
     if(generation!==studentListGeneration||adminTab!=="students")return;
     const rows=Array.isArray(result.rows)?result.rows:[],total=numerical(result.total),course=$("ceByStudentCourse").value;
     $("ceByStudentCourse").innerHTML='<option value="">Tất cả khóa</option>'+(Array.isArray(result.courses)?result.courses:[]).map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join("");if([...$("ceByStudentCourse").options].some(o=>o.value===course))$("ceByStudentCourse").value=course;
     $("ceByStudentRows").innerHTML=rows.map(r=>`<article class="ce-student-stat-row"><div class="ce-student-stat-name"><strong>${esc(r.student_name)}</strong><small>${esc(r.student_code)} · ${esc(r.course||"Chưa có khóa")} · Hạng ${esc(r.license||"—")}</small><small>Nộp gần nhất: ${date(r.last_submitted_at)}</small></div><div class="ce-student-stat-counts"><div><small>Được giao</small><b>${numerical(r.assigned)}</b></div><div><small>Đã nộp</small><b>${numerical(r.submitted)}</b></div><div class="good"><small>Đạt</small><b>${numerical(r.passed)}</b></div><div class="bad"><small>Không đạt</small><b>${numerical(r.failed)}</b></div><div class="absence"><small>Vắng kiểm tra</small><b>${numerical(r.absent)}</b></div><div><small>Điểm TB</small><b>${ratio(r.average)}</b></div></div><div class="ce-student-stat-action"><small>Tỷ lệ đạt: <b>${ratio(r.rate)}</b></small><button type="button" data-student-history="${esc(r.student_id)}">Xem lịch sử →</button></div></article>`).join("")||'<div class="ce-empty">Không có học viên phù hợp hoặc chưa có bài kiểm tra được giao.</div>';
     $("ceByStudentStatus").textContent=`${total} học viên phù hợp · Điểm TB tính theo tỷ lệ câu đúng của bài đã nộp.`;
     $("ceByStudentPage").textContent=statPageLabel(studentStatOffset,rows.length,total,"học viên");$("ceByStudentPrev").disabled=studentStatOffset===0;$("ceByStudentNext").disabled=studentStatOffset+rows.length>=total||rows.length===0;
   }catch(e){if(generation===studentListGeneration){$("ceByStudentRows").innerHTML="";$("ceByStudentStatus").textContent="Không thể tải thống kê theo học viên. "+(e.message||"Vui lòng thử lại.");$("ceByStudentPage").textContent="—";}}
 }
 async function openStudentHistory(id,reset=true){
   if(role!=="admin"||!studentStats)return;
   if(reset){studentHistoryId=id;studentHistoryOffset=0;$("ceStudentHistoryFilter").value=$("ceByStudentAttendance").value==="absent"?"absent":"";$("ceStudentHistoryTitle").textContent="Lịch sử bài kiểm tra";$("ceStudentHistorySubtitle").textContent="";$("ceStudentHistoryStats").innerHTML="";$("ceStudentHistoryRows").innerHTML="";}
   const generation=++studentHistoryGeneration;
   $("ceStudentHistoryStatus").textContent="Đang tải lịch sử…";$("ceStudentHistoryPrev").disabled=true;$("ceStudentHistoryNext").disabled=true;if(!$("ceStudentHistory").open)$("ceStudentHistory").showModal();
   try{
     const result=await studentStats("history",{student_id:studentHistoryId,status:$("ceStudentHistoryFilter").value,offset:studentHistoryOffset});
     if(generation!==studentHistoryGeneration)return;
     const r=result.summary,rows=Array.isArray(result.rows)?result.rows:[],total=numerical(result.total);
     if(!r||r.student_id!==studentHistoryId||rows.some(x=>x.student_id!==studentHistoryId))throw Error("Dữ liệu trả về không đúng học viên.");
     $("ceStudentHistoryTitle").textContent=r.student_name;$("ceStudentHistorySubtitle").textContent=`${r.student_code} · ${r.course||"Chưa có khóa"} · Hạng ${r.license||"—"}`;
     $("ceStudentHistoryStats").innerHTML=`<div class="ce-stat-grid">${statCard("Được giao",numerical(r.assigned))}${statCard("Đã nộp",numerical(r.submitted))}${statCard("Đạt",numerical(r.passed),"good")}${statCard("Không đạt",numerical(r.failed),"bad")}${statCard("Vắng kiểm tra",numerical(r.absent),"absence")}${statCard("Chưa nộp",numerical(r.pending),"neutral")}${statCard("Tỷ lệ đạt",ratio(r.rate),"good","Trên bài đã nộp")}${statCard("Điểm trung bình",ratio(r.average),"","Tỷ lệ câu đúng trung bình")}</div>`;
     $("ceStudentHistoryRows").innerHTML=rows.map(x=>`<article class="ce-round"><div class="ce-round-top"><div><h3>${esc(x.title)}</h3><div class="ce-round-dates"><span>${date(x.opens_at)} – ${date(x.closes_at)}</span><span>Hạng ${esc(x.license)} · ${esc(x.course||"Chưa có khóa")}</span></div></div>${pill(x.status)}</div>${x.submitted_at?`<div class="ce-history-score"><strong>${esc(x.score)}/${esc(x.rules?.count)}</strong><small>${x.critical_correct?"Đúng":"Sai hoặc bỏ trống"} câu điểm liệt<br>Nộp: ${date(x.submitted_at)}</small></div>`:""}${x.submitted_at&&printRecord?`<div class="ce-round-actions"><button type="button" data-review-round="${esc(x.id)}" data-review-student="${esc(x.student_id)}">Xem bài</button><button type="button" data-print-round="${esc(x.id)}" data-print-student="${esc(x.student_id)}">In biên bản</button></div>`:""}</article>`).join("")||'<div class="ce-empty">Chưa có lịch sử phù hợp.</div>';
     $("ceStudentHistoryStatus").textContent=$("ceStudentHistoryFilter").value==="absent"?"Các bài đã đóng đề mà học viên chưa bắt đầu · Mới nhất trước.":"Lịch sử tất cả bài kiểm tra được giao · Mới nhất trước.";
     $("ceStudentHistoryPage").textContent=statPageLabel(studentHistoryOffset,rows.length,total,"bài");$("ceStudentHistoryPrev").disabled=studentHistoryOffset===0;$("ceStudentHistoryNext").disabled=studentHistoryOffset+rows.length>=total||rows.length===0;
   }catch(e){if(generation===studentHistoryGeneration){$("ceStudentHistoryRows").innerHTML="";$("ceStudentHistoryStatus").textContent=e.message||"Không thể tải lịch sử.";}}
 }
 function renderAdminRounds(){
   const s=summarizeAdminRounds(rounds);
   $("ceAdminStats").innerHTML=`<div class="ce-stat-header"><div><h2>Tổng hợp toàn bộ bài kiểm tra</h2><p>${s.rounds} đợt kiểm tra · ${rounds.filter(r=>r.status==="open").length} đang mở</p></div></div><div class="ce-stat-grid">${statCard("Lượt giao bài",s.assigned,"","Mỗi học viên × đợt kiểm tra")}${statCard("Đã nộp",s.submitted,"","Tỷ lệ nộp "+examPercentLabel(examPercent(s.submitted,s.assigned)))}${statCard("Đạt",s.passed,"good","Tỷ lệ đạt "+examPercentLabel(s.rate))}${statCard("Không đạt",s.failed,"bad","Chỉ tính bài đã nộp")}${statCard("Vắng kiểm tra",s.absent,"absence","Hết hạn, chưa bắt đầu")}${statCard("Chưa nộp",s.pending,"neutral")}</div>${statBreakdown(s)}`;
   const visible=filterExamRounds(rounds,{search:$("ceRoundSearch").value,status:$("ceRoundFilter").value});
   $("ceRounds").innerHTML=visible.length?visible.map(r=>`<article class="ce-round"><div class="ce-round-top"><div><h3>${esc(r.title)}</h3><div class="ce-round-dates"><span>Mở đề: ${date(r.opens_at)} · Đóng đề: ${date(r.closes_at)}</span></div></div>${pill(r.status)}</div><div class="ce-round-stat"><div><small>Được giao</small><b>${Number(r.total)||0}</b></div><div><small>Đã nộp</small><b>${Number(r.submitted)||0}</b></div><div class="good"><small>Đạt</small><b>${Number(r.passed)||0}</b></div><div class="bad"><small>Không đạt</small><b>${Number(r.failed)||0}</b></div><div class="absence"><small>Vắng kiểm tra</small><b>${Number(r.absent)||0}</b></div></div><div class="ce-stat-detail"><span>Tỷ lệ đạt: <b>${examPercentLabel(examPercent(Number(r.passed),Number(r.submitted)))}</b> trên bài đã nộp</span><button type="button" data-report="${esc(r.id)}">Xem kết quả →</button></div></article>`).join(""):'<div class="ce-empty">Chưa có đợt kiểm tra phù hợp.</div>';
 }
 function renderStudentRounds(){
   const s=summarizeStudentRounds(rounds);
   $("ceStudentStats").innerHTML=`<div class="ce-stat-header"><div><h2>Tổng hợp bài kiểm tra của tôi</h2><p>Kết quả kiểm tra do Admin giao, không gồm thi thử tự do.</p></div></div><div class="ce-stat-grid">${statCard("Được giao",s.assigned)}${statCard("Đã nộp",s.submitted)}${statCard("Đạt",s.passed,"good")}${statCard("Không đạt",s.failed,"bad")}${statCard("Vắng kiểm tra",s.absent,"absence")}${statCard("Chưa nộp",s.pending,"neutral","Chưa mở, đang mở hoặc đang làm")}${statCard("Tỷ lệ đạt",examPercentLabel(s.rate),"good","Trên số bài đã nộp")}${statCard("Điểm trung bình",examPercentLabel(s.average),"","Tỷ lệ câu đúng trung bình")}</div>${statBreakdown(s)}`;
   const visible=filterExamRounds(rounds,{search:$("ceStudentRoundSearch").value,status:$("ceStudentRoundFilter").value});
   $("ceStudentRounds").innerHTML=visible.length?visible.map(r=>{
     const can=["open","started","passed","failed"].includes(r.status), label=r.status==="started"?"Tiếp tục làm bài":r.submitted_at?"Xem lại bài":"Bắt đầu làm bài";
     return `<article class="ce-round" id="round-${esc(r.id)}"><div class="ce-round-top"><div><h3>${esc(r.title)}</h3><div class="ce-round-dates"><span>Mở đề: ${date(r.opens_at)}</span><span>Đóng đề: ${date(r.closes_at)}</span><span>Hạng ${esc(r.license)} · ${esc(r.rules.count)} câu · ${esc(r.rules.minutes)} phút · đạt từ ${esc(r.rules.pass)} điểm</span>${r.deadline&&!r.submitted_at?`<span>Hạn làm bài: ${date(r.deadline)}</span>`:""}</div></div>${pill(r.status)}</div>${r.submitted_at?`<div class="ce-history-score"><strong>${esc(r.score)}/${esc(r.rules.count)}</strong><small>${examPercentLabel(examPercent(Number(r.score),Number(r.rules.count)))} câu đúng · ${r.critical_correct?"Đúng":"Sai hoặc bỏ trống"} câu điểm liệt<br>Đã nộp: ${date(r.submitted_at)}</small></div>`:""}<div class="ce-round-actions"><button type="button" class="ce-primary" data-start="${esc(r.id)}" ${can?"":"disabled"}>${can?label:r.status==="scheduled"?"Chưa đến giờ mở đề":r.status==="absent"?"Đã vắng kiểm tra":"Đã hết thời gian"}</button></div></article>`;
   }).join(""):'<div class="ce-empty">'+(rounds.length?"Không có bài kiểm tra phù hợp.":"Bạn chưa được giao đợt kiểm tra nào.")+'</div>';
 }
 async function refresh(){
   if(loading||active)return;loading=true;$("ceRefresh").disabled=true;
   try{
     const data=await call(role==="admin"?"admin_list":"student_list",{});
     setClock(data.now);rounds=data.rounds||[];error("");show("ceGate",false);
     if(role==="admin"){students=data.students||[];const eligible=new Set(students.filter(s=>s.eligible).map(s=>s.id));selected=new Set([...selected].filter(id=>eligible.has(id)));fillCourses();renderStudents();renderAdminRounds();show("ceAdmin",true);}
     else{renderStudentRounds();show("ceStudent",true);if(!focusedRound){focusedRound=true;try{const target=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(target?.classList.contains("ce-round"))requestAnimationFrame(()=>target.scrollIntoView({block:"center",behavior:"instant"}))}catch{}}}
     show("ceRefresh",true);
   }catch(e){error(e.message||"Không thể tải đợt kiểm tra.");if($("ceAdmin").hidden&&$("ceStudent").hidden)setGate("Không thể xác thực quyền hoặc kết nối dữ liệu. Vui lòng đăng nhập tài khoản phù hợp.",!demo);show("ceRefresh",true);}
   finally{loading=false;$("ceRefresh").disabled=false;}
 }
 function renderReportRows(reset=false){
   if(reset)reportPage=0;
   const rows=filterExamRows(reportRows,{search:$("ceReportSearch").value,course:$("ceReportCourse").value,license:$("ceReportLicense").value,status:$("ceReportStatus").value}),s=summarizeStudentRounds(rows),pages=Math.max(1,Math.ceil(rows.length/reportPageSize));
   reportPage=Math.max(0,Math.min(reportPage,pages-1));
   $("ceReportStats").innerHTML=`<div class="ce-stat-grid">${statCard("Được giao",s.assigned)}${statCard("Đã nộp",s.submitted)}${statCard("Đạt",s.passed,"good","Tỷ lệ đạt "+examPercentLabel(s.rate))}${statCard("Không đạt",s.failed,"bad")}${statCard("Vắng kiểm tra",s.absent,"absence")}${statCard("Chưa nộp",s.pending,"neutral")}${statCard("Điểm trung bình",examPercentLabel(s.average),"","Tỷ lệ câu đúng trung bình")}</div>`;
   $("ceReportRows").innerHTML=rows.slice(reportPage*reportPageSize,(reportPage+1)*reportPageSize).map(r=>`<div class="ce-report-row"><div><strong>${esc(r.student_name)}</strong><small>${esc(r.student_code)} · ${esc(r.course||"Chưa có khóa")}</small></div><div class="ce-report-license">${esc(r.license)}</div><div><strong>${r.submitted_at?`${esc(r.score)}/${esc(r.rules.count)}`:"—"}</strong><small>${r.submitted_at?date(r.submitted_at):""}</small></div><div>${pill(r.status)}</div><div class="ce-report-print">${r.submitted_at&&printRecord?`<button type="button" class="ce-review-button" data-review-round="${esc(reportId)}" data-review-student="${esc(r.student_id)}">Xem bài</button><button type="button" class="ce-print-button" data-print-round="${esc(reportId)}" data-print-student="${esc(r.student_id)}">In biên bản</button>`:""}</div></div>`).join("")||'<div class="ce-empty">Không có học viên đáp ứng bộ lọc.</div>';
   $("ceReportPage").textContent=rows.length?`${reportPage*reportPageSize+1}–${Math.min((reportPage+1)*reportPageSize,rows.length)} / ${rows.length} lượt`:"0 lượt";$("ceReportPrev").disabled=reportPage===0;$("ceReportNext").disabled=reportPage>=pages-1;
 }
 async function report(id){
   error("");$("ceReportMessage").textContent="";
   try{
     const data=await call("report",{id});reportRows=data.rows||[];reportId=id;$("ceReportTitle").textContent=data.title||"Kết quả kiểm tra";
     $("ceReportSearch").value="";$("ceReportLicense").value="";$("ceReportStatus").value="";$("ceReportCourse").innerHTML='<option value="">Tất cả khóa</option>'+[...new Set(reportRows.map(r=>r.course).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"vi")).map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join("");
     renderReportRows(true);if(!$("ceReport").open)$("ceReport").showModal();
   }catch(e){error(e.message||"Không tải được kết quả.");}
 }
 function renderReview(){
   if(!reviewRecord)return;
   const r=reviewRecord,filter=$("ceReviewFilter").value,list=r.questions.filter(q=>!filter||(filter==="correct"&&q.selected===q.correct)||(filter==="wrong"&&q.selected!==null&&q.selected!==q.correct)||(filter==="blank"&&q.selected===null)||(filter==="critical"&&q.critical));
   $("ceReviewMessage").textContent=`${list.length}/${r.questions.length} câu · Đối chiếu đúng thứ tự và đáp án đã lưu.`;
   $("ceReviewQuestions").innerHTML=list.map(q=>{
     const current=reviewBank?.get(q.question_id),valid=current&&Number(current.answer)===q.correct&&Array.isArray(current.options)&&current.options.length===q.options&&current.options.every((o,i)=>Number(o.n)===i+1);
     const label=q.selected===q.correct?"Đúng":q.selected===null?"Bỏ trống":"Sai",state=q.selected===q.correct?"passed":q.selected===null?"absent":"failed";
     return `<article class="ce-review-question"><div class="ce-review-qhead"><b>Câu ${q.position} · Mã câu ${q.question_id} ${q.critical?'<span class="ce-review-critical">· Điểm liệt</span>':""}</b><span class="ce-pill ce-status-${state}">${label}</span></div><h3>${valid?esc(current.question):"Nội dung câu hỏi hiện tại không khớp với dữ liệu đã lưu."}</h3>${valid&&current.imageAtlas?`<div class="ce-review-image" data-review-image="${q.question_id}" role="img" aria-label="Hình minh họa câu hỏi"></div>`:""}<div class="ce-review-choices">${Array.from({length:q.options},(_,i)=>{const n=i+1,correct=n===q.correct,selected=n===q.selected;return `<div class="ce-review-choice ${correct?"is-correct":selected?"is-wrong":""}"><span>${n}.</span><div>${valid?esc(current.options[i].text):"Phương án "+n}</div>${correct||selected?`<strong>${correct&&selected?"Đã chọn · Đúng":correct?"Đáp án đúng":"Đã chọn"}</strong>`:""}</div>`}).join("")}</div><p class="ce-review-meta">Học viên chọn: ${q.selected===null?"Bỏ trống":q.selected} · Đáp án đúng: ${q.correct}</p></article>`;
   }).join("")||'<div class="ce-empty">Không có câu hỏi phù hợp.</div>';
   $("ceReviewQuestions").querySelectorAll("[data-review-image]").forEach(pic=>{
     const a=reviewBank?.get(Number(pic.dataset.reviewImage))?.imageAtlas,nums=[a?.w,a?.h,a?.atlasW,a?.atlasH,a?.x,a?.y].map(Number);
     if(!a||typeof a.file!=="string"||!/^[a-zA-Z0-9_./-]+$/.test(a.file)||a.file.includes("..")||!nums.every(Number.isFinite)||nums[0]<=0||nums[1]<=0||nums[2]<nums[0]||nums[3]<nums[1]){pic.hidden=true;return;}
     const [w,h,aw,ah,x,y]=nums;pic.style.width=`min(100%, ${Math.min(w*1.75,650)}px)`;pic.style.aspectRatio=`${w}/${h}`;pic.style.backgroundImage=`url("/questions/${a.file}")`;pic.style.backgroundSize=`${aw/w*100}% ${ah/h*100}%`;pic.style.backgroundPosition=`${aw===w?0:x/(aw-w)*100}% ${ah===h?0:y/(ah-h)*100}%`;
   });
 }
 async function reviewAdmin(roundId,studentId){
   if(role!=="admin"||!printRecord)return;
   const generation=++reviewGeneration;reviewRecord=null;reviewBank=null;$("ceReviewName").textContent="Xem lại bài kiểm tra";$("ceReviewSubtitle").textContent="";$("ceReviewSummary").innerHTML="";$("ceReviewQuestions").innerHTML="";$("ceReviewFilter").value="";$("ceReviewMessage").textContent="Đang tải bài đã nộp…";if(!$("ceReview").open)$("ceReview").showModal();
   try{
     const record=validatePrintRecord(await printRecord(roundId,studentId));
     if(generation!==reviewGeneration)return;
     if(record.round_id!==roundId||record.student_id!==studentId)throw Error("Dữ liệu bài kiểm tra không đúng học viên đã chọn.");
     reviewRecord=record;$("ceReviewName").textContent=record.student_name;$("ceReviewSubtitle").textContent=`${record.title} · ${record.student_code} · Hạng ${record.license} · Nộp: ${date(record.submitted_at)}`;
     const wrong=record.questions.filter(q=>q.selected!==null&&q.selected!==q.correct).length,blank=record.questions.filter(q=>q.selected===null).length;
     $("ceReviewSummary").innerHTML=metrics([["Kết quả",record.passed?"Đạt":"Không đạt"],["Điểm",record.score+"/"+record.rules.count],["Câu sai",wrong],["Bỏ trống",blank]]);
     try{if(!bank){const loaded=await getQuestionBank();if(Array.isArray(loaded)&&loaded.length===600)bank=loaded;}}catch{}
     if(generation!==reviewGeneration)return;
     reviewBank=new Map((bank||[]).map(q=>[q.id,q]));renderReview();
   }catch(e){if(generation===reviewGeneration)$("ceReviewMessage").textContent=e.message||"Không tải được bài kiểm tra.";}
 }
 function displayResult(data){
   active=data;clearInterval(clock);reviewing=true;renderQuestion();
   const r={passed:data.passed,correct:data.score,wrong:data.rules.count-data.score,criticalCorrect:data.critical_correct,elapsed:data.elapsed||0};
   renderExamResultNotice($("examResultDialog"),r,{label:data.license,count:data.rules.count,pass:data.rules.pass},data.student_name);
   $("resultKicker").textContent=`KẾT QUẢ KIỂM TRA HẠNG ${data.license}`;
   $("resultSyncStatus").textContent=demo?"Kết quả minh họa":"Đã lưu kết quả trên hệ thống.";
   if(!$("examResultDialog").open)$("examResultDialog").showModal();
 }
 function tick(){
   if(!active||reviewing)return;
   const sec=Math.max(0,Math.ceil((Date.parse(active.deadline)-serverNow())/1000));
   $("ceTimer").textContent=`${String(Math.floor(sec/60)).padStart(2,"0")}:${String(sec%60).padStart(2,"0")}`;
   $("ceTimer").classList.toggle("warning",sec<=60);
   if(sec===0&&!busy&&performance.now()>=autoRetryAt)void submit(true);
 }
 function renderQuestion(){
   if(!active||!questions.length)return;
   const q=questions[index],answers=active.answers||{},chosen=Number(answers[q.id]||0),answered=Object.keys(answers).length;
   $("ceExamTitle").textContent=active.title;$("ceExamKicker").textContent=reviewing?`XEM LẠI · HẠNG ${active.license}`:`KIỂM TRA HẠNG ${active.license}`;
   $("ceQuestionNum").textContent=`CÂU ${index+1}/${questions.length}`;$("ceQuestionText").textContent=q.question;
   $("ceAnswered").textContent=`${answered}/${questions.length} đã trả lời`;
   const pic=$("cePicture"),a=q.imageAtlas;pic.hidden=!a;
   if(a){const w=Math.min(720,Math.max(a.w,Math.round(a.w*1.75)));pic.style.width=`min(100%, ${w}px)`;pic.style.aspectRatio=`${a.w}/${a.h}`;pic.style.backgroundImage=`url("/questions/${a.file}")`;pic.style.backgroundSize=`${a.atlasW/a.w*100}% ${a.atlasH/a.h*100}%`;pic.style.backgroundPosition=`${a.x/(a.atlasW-a.w)*100}% ${a.y/(a.atlasH-a.h)*100}%`;pic.setAttribute("aria-label","Hình minh họa câu hỏi");}
   $("ceOptions").innerHTML=q.options.map(o=>`<button type="button" data-choice="${o.n}" class="ce-option ${chosen===o.n?"selected":""} ${reviewing&&o.n===q.answer?"correct":""} ${reviewing&&chosen===o.n&&o.n!==q.answer?"incorrect":""}" aria-pressed="${chosen===o.n}" ${busy||reviewing?"disabled":""}><span>${o.n}</span><span>${esc(o.text)}</span></button>`).join("");
   $("cePalette").innerHTML=questions.map((x,i)=>`<button type="button" data-index="${i}" class="${answers[x.id]?"done":""} ${i===index?"current":""}" ${busy?"disabled":""} aria-label="Câu ${i+1}">${i+1}</button>`).join("");
   $("cePrev").disabled=busy||index===0;$("ceNext").disabled=busy||index===questions.length-1;
   $("ceSubmit").disabled=busy;$("ceSubmit").hidden=reviewing;$("ceReturn").hidden=!reviewing;$("ceTimer").hidden=reviewing;
 }
 async function start(id,button){
   if(role!=="student")return;
   error("");button.disabled=true;
   try{
     if(!bank){bank=await getQuestionBank();if(!Array.isArray(bank)||bank.length!==600){bank=null;throw Error("Ngân hàng câu hỏi chưa đầy đủ.");}}
     const data=await call("start",{id});
     const lookup=new Map(bank.map(q=>[q.id,q]));questions=(data.question_ids||[]).map(q=>lookup.get(q));
     if(questions.length!==data.rules.count||questions.some(q=>!q))throw Error("Không tải được đầy đủ đề kiểm tra.");
     active=data;index=0;reviewing=Boolean(data.submitted_at);autoRetryAt=0;setClock(data.now);
     show("ceStudent",false);show("ceRunner",true);show("ceRefresh",false);$("ceBack").hidden=true;$("ceExamStatus").textContent="Câu trả lời được lưu trên máy chủ.";
     renderQuestion();if(reviewing)displayResult(data);else{clearInterval(clock);clock=setInterval(tick,250);tick();}
     window.scrollTo({top:0,behavior:"smooth"});
   }catch(e){error(e.message||"Không thể mở đề.");button.disabled=false;}
 }
 async function answer(value){
   if(busy||reviewing||!active)return;busy=true;error("");$("ceExamStatus").textContent="Đang lưu câu trả lời…";renderQuestion();
   try{const data=await call("answer",{id:active.id,question:questions[index].id,answer:value});setClock(data.now);active=data;if(data.submitted_at){displayResult(data);return;} $("ceExamStatus").textContent="Đã lưu câu trả lời.";}
   catch(e){$("ceExamStatus").textContent="Chưa xác nhận câu trả lời.";error((e.message||"Mất kết nối")+" Vui lòng chọn lại câu trả lời để lưu.");}
   finally{busy=false;renderQuestion();tick();}
 }
 async function submit(auto){
   if(busy||reviewing||!active)return;
   if(!auto&&!confirm(`Nộp bài? Bạn đã trả lời ${Object.keys(active.answers||{}).length}/${questions.length} câu. Sau khi nộp không thể sửa bài.`))return;
   busy=true;error("");$("ceExamStatus").textContent="Đang chấm bài trên máy chủ…";renderQuestion();
   try{const data=await call("submit",{id:active.id});setClock(data.now);if(!data.submitted_at)throw Error("Máy chủ chưa xác nhận nộp bài.");$("ceExamStatus").textContent="Đã nộp bài.";displayResult(data);}
   catch(e){error((e.message||"Không thể nộp bài.")+" Hãy giữ trang và thử lại khi có mạng.");$("ceExamStatus").textContent="Chờ máy chủ xác nhận nộp bài.";autoRetryAt=performance.now()+5000;}
   finally{busy=false;renderQuestion();}
 }
 function returnToList(){clearInterval(clock);active=null;questions=[];reviewing=false;busy=false;show("ceRunner",false);show("ceStudent",true);show("ceRefresh",true);$("ceBack").hidden=false;if($("examResultDialog").open)$("examResultDialog").close();void refresh();}
 function navigate(i){if(busy)return;index=Math.max(0,Math.min(questions.length-1,i));renderQuestion();}
 $("ceDemo").hidden=!demo;
 $("ceBack").href=role==="admin"?"/?login=1":"/hoc-vien.html";
 $("ceSubtitle").textContent=role==="admin"?"Theo dõi kết quả, xem lại bài đã nộp và giao đợt kiểm tra.":"Xem thống kê, lịch sử và bài kiểm tra được giao.";
 $("ceRefresh").onclick=async()=>{await refresh();if(role==="admin"&&adminTab==="students")void loadStudentStats();};
 $("ceCourse").onchange=renderStudents;$("ceLicense").onchange=renderStudents;$("ceSearch").oninput=renderStudents;
 $("ceStudents").onchange=e=>{const id=e.target.dataset.student;if(!id)return;e.target.checked?selected.add(id):selected.delete(id);renderStudents();};
 $("ceAll").onchange=e=>{for(const s of filteredStudents().filter(s=>s.eligible))e.target.checked?selected.add(s.id):selected.delete(s.id);renderStudents();};
 $("ceClear").onclick=()=>{selected.clear();renderStudents();};$("ceRoundFilter").onchange=renderAdminRounds;$("ceRoundSearch").oninput=renderAdminRounds;
 $("ceTabStats").onclick=()=>setAdminTab("stats");$("ceTabCreate").onclick=()=>setAdminTab("create");$("ceTabStudents").onclick=()=>setAdminTab("students");
 $("ceByStudentSearch").oninput=()=>{studentListGeneration++;clearTimeout(studentSearchTimer);studentSearchTimer=setTimeout(()=>void loadStudentStats(true),350);};
 $("ceByStudentCourse").onchange=$("ceByStudentLicense").onchange=$("ceByStudentAttendance").onchange=()=>void loadStudentStats(true);
 $("ceByStudentPrev").onclick=()=>{studentStatOffset=Math.max(0,studentStatOffset-20);void loadStudentStats();};$("ceByStudentNext").onclick=()=>{studentStatOffset+=20;void loadStudentStats();};
 $("ceByStudentRows").onclick=e=>{const b=e.target.closest("[data-student-history]");if(b)void openStudentHistory(b.dataset.studentHistory);};
 $("ceStudentHistoryFilter").onchange=()=>{studentHistoryOffset=0;void openStudentHistory(studentHistoryId,false);};
 $("ceStudentHistoryPrev").onclick=()=>{studentHistoryOffset=Math.max(0,studentHistoryOffset-20);void openStudentHistory(studentHistoryId,false);};$("ceStudentHistoryNext").onclick=()=>{studentHistoryOffset+=20;void openStudentHistory(studentHistoryId,false);};
 $("ceCloseStudentHistory").onclick=()=>$("ceStudentHistory").close();$("ceStudentHistory").addEventListener("close",()=>{studentHistoryGeneration++;studentHistoryId="";$("ceStudentHistoryRows").innerHTML="";});
 $("ceStudentHistoryRows").onclick=e=>{if(role!=="admin"||!printRecord)return;const review=e.target.closest("[data-review-round][data-review-student]"),print=e.target.closest("[data-print-round][data-print-student]");if(review)void reviewAdmin(review.dataset.reviewRound,review.dataset.reviewStudent);else if(print){try{openCourseExamPrint(print.dataset.printRound,print.dataset.printStudent);}catch(error){$("ceStudentHistoryStatus").textContent=error.message||"Không thể mở biên bản.";}}};
$("ceStudentRoundSearch").oninput=renderStudentRounds;$("ceStudentRoundFilter").onchange=renderStudentRounds;
 $("ceReportSearch").oninput=()=>renderReportRows(true);for(const id of ["ceReportCourse","ceReportLicense","ceReportStatus"])$(id).onchange=()=>renderReportRows(true);$("ceReportPrev").onclick=()=>{reportPage--;renderReportRows();};$("ceReportNext").onclick=()=>{reportPage++;renderReportRows();};
 $("ceReviewFilter").onchange=renderReview;$("ceCloseReview").onclick=()=>$("ceReview").close();$("ceReview").addEventListener("close",()=>{reviewGeneration++;reviewRecord=null;reviewBank=null;$("ceReviewQuestions").innerHTML="";});
 $("ceRounds").onclick=e=>{const b=e.target.closest("[data-report]");if(b)void report(b.dataset.report);};
 $("ceReportRows").onclick=async e=>{
   const review=e.target.closest("[data-review-round][data-review-student]");if(review){void reviewAdmin(review.dataset.reviewRound,review.dataset.reviewStudent);return;}
   const button=e.target.closest("[data-print-round][data-print-student]");
   if(!button||role!=="admin"||!printRecord)return;
   button.disabled=true;button.textContent="Đang tải…";$("ceReportMessage").textContent="";
   try{openCourseExamPrint(button.dataset.printRound,button.dataset.printStudent);}
   catch(error){$("ceReportMessage").textContent=error?.message||"Không thể mở biên bản.";}
   finally{button.disabled=false;button.textContent="In biên bản";}
 };
 $("ceCloseReport").onclick=()=>$("ceReport").close();
 $("ceCreate").onsubmit=async e=>{
   e.preventDefault();error("");const b=$("ceCreateBtn");
   try{
     const title=$("ceTitle").value.trim(),opens_at=toIso($("ceOpen").value),closes_at=toIso($("ceClose").value);
     if(!title||!selected.size)throw Error("Nhập tên đợt và chọn ít nhất một học viên.");
     if(Date.parse(closes_at)<=Math.max(Date.parse(opens_at),serverNow()))throw Error("Giờ đóng phải sau giờ mở và thời điểm hiện tại.");
     const payload={title,opens_at,closes_at,students:[...selected].sort()},signature=JSON.stringify(payload);
     if(requestId&&requestSignature!==signature)throw Error("Đợt trước chưa được xác nhận. Hãy làm mới trang và kiểm tra danh sách đợt trước khi thay đổi nội dung.");
     if(!confirm(`Giao đợt “${title}” cho ${selected.size} học viên? Mở: ${date(opens_at)}. Đóng: ${date(closes_at)}.`))return;
     if(!requestId){requestId=crypto.randomUUID();requestSignature=signature;}b.disabled=true;b.textContent="Đang tạo đợt…";
     await call("create",{id:requestId,...payload});requestId=null;requestSignature="";selected.clear();$("ceTitle").value="";await refresh();setAdminTab("stats");
   }catch(e){error(e.message||"Không tạo được đợt. Vui lòng thử lại.");}
   finally{b.disabled=false;b.textContent="+ Tạo đợt và giao đề";}
 };
 $("ceStudentRounds").onclick=e=>{const b=e.target.closest("[data-start]");if(b)void start(b.dataset.start,b);};
 $("ceOptions").onclick=e=>{const b=e.target.closest("[data-choice]");if(b)void answer(Number(b.dataset.choice));};
 $("cePalette").onclick=e=>{const b=e.target.closest("[data-index]");if(b)navigate(Number(b.dataset.index));};
 $("cePrev").onclick=()=>navigate(index-1);$("ceNext").onclick=()=>navigate(index+1);$("ceSubmit").onclick=()=>void submit(false);
 $("ceReturn").onclick=returnToList;$("retryExamBtn").onclick=returnToList;$("reviewExamBtn").onclick=()=>$("examResultDialog").close();
 $("examResultDialog").addEventListener("cancel",e=>{e.preventDefault();$("examResultDialog").close();});
 if(role==="admin"){const t=Date.now()+5*60000;$("ceOpen").value=toLocal(t);$("ceClose").value=toLocal(t+60*60000);}
 window.addEventListener("online",()=>{if(active&&!reviewing)tick();else void refresh();});
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){if(active)tick();else void refresh();}});
 setInterval(()=>{if(document.visibilityState==="visible"&&!active&&!$("ceReport").open&&!$("ceStudentHistory").open&&!$("ceReview").open&&!requestId)void refresh();},30000);
 void refresh();
}


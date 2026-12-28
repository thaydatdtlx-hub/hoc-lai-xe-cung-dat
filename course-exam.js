import {renderExamResultNotice} from "./exam-result-notice.js";
import {openCourseExamPrint} from "./course-exam-print.js";
export function mountCourseExam({call, role, printRecord=null, demo=false, getQuestionBank=async()=>{const r=await fetch("/data/600-cau-hoi-2025.json");if(!r.ok)throw Error("Không tải được ngân hàng câu hỏi.");return r.json();}}){
 const $=id=>document.getElementById(id), esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const statusNames={scheduled:"Chưa mở",open:"Đang mở",closed:"Đã đóng",started:"Đang làm",passed:"Đạt",failed:"Không đạt",absent:"Chưa dự thi"};
 const fmt=new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",dateStyle:"short",timeStyle:"short",hourCycle:"h23"});
 const inputFmt=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const date=v=>v?fmt.format(new Date(v)):"—", toLocal=v=>inputFmt.format(new Date(v)).replace(" ","T"), toIso=v=>new Date(v+":00+07:00").toISOString();
 const pill=s=>`<span class="ce-pill ce-status-${esc(s)}">${esc(statusNames[s]||s)}</span>`;
 const metrics=(items)=>items.map(([s,n])=>`<article><span>${esc(s)}</span><strong>${esc(n)}</strong></article>`).join("");
 const normalize=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase();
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
 function renderAdminRounds(){
   $("ceRoundCount").textContent=rounds.length;$("ceOpenCount").textContent=rounds.filter(r=>r.status==="open").length;
   $("ceAssignedCount").textContent=rounds.reduce((s,r)=>s+Number(r.total),0);$("ceSubmittedCount").textContent=rounds.reduce((s,r)=>s+Number(r.submitted),0);
   const filter=$("ceRoundFilter").value,visible=rounds.filter(r=>!filter||r.status===filter);
   $("ceRounds").innerHTML=visible.length?visible.map(r=>`<article class="ce-round"><div class="ce-round-top"><div><h3>${esc(r.title)}</h3><div class="ce-round-dates"><span>Mở đề: ${date(r.opens_at)}</span><span>Đóng đề: ${date(r.closes_at)}</span></div></div>${pill(r.status)}</div><div class="ce-round-summary"><span><b>${r.total}</b> được giao</span><span><b>${r.submitted}</b> đã nộp</span><span><b>${r.passed}</b> đạt</span><span><b>${r.failed}</b> không đạt</span><span><b>${r.absent}</b> vắng</span></div><div class="ce-round-actions"><button type="button" data-report="${esc(r.id)}">Xem kết quả →</button></div></article>`).join(""):'<div class="ce-empty">Chưa có đợt kiểm tra phù hợp.</div>';
 }
 function renderStudentRounds(){
   $("ceStudentRounds").innerHTML=rounds.length?rounds.map(r=>{
     const can=["open","started","passed","failed"].includes(r.status), label=r.status==="started"?"Tiếp tục làm bài":r.submitted_at?"Xem kết quả":"Bắt đầu làm bài";
     return `<article class="ce-round" id="round-${esc(r.id)}"><div class="ce-round-top"><div><h3>${esc(r.title)}</h3><div class="ce-round-dates"><span>Mở đề: ${date(r.opens_at)}</span><span>Đóng đề: ${date(r.closes_at)}</span><span>Hạng ${esc(r.license)} · ${r.rules.count} câu · ${r.rules.minutes} phút · đạt từ ${r.rules.pass} điểm</span>${r.deadline&&!r.submitted_at?`<span>Hạn làm bài: ${date(r.deadline)}</span>`:""}</div></div>${pill(r.status)}</div>${r.submitted_at?`<div class="ce-round-summary"><b>Điểm: ${r.score}/${r.rules.count}</b><span>${r.critical_correct?"Đúng":"Sai hoặc bỏ trống"} câu điểm liệt</span></div>`:""}<div class="ce-round-actions"><button type="button" class="ce-primary" data-start="${esc(r.id)}" ${can?"":"disabled"}>${can?label:r.status==="scheduled"?"Chưa đến giờ mở đề":"Đã hết thời gian"}</button></div></article>`;
   }).join(""):'<div class="ce-empty">Bạn chưa được giao đợt kiểm tra nào.</div>';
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
 async function report(id){
   error("");$("ceReportMessage").textContent="";try{const data=await call("report",{id});const rows=data.rows||[];$("ceReportTitle").textContent=data.title;
     $("ceReportStats").innerHTML=metrics([["Được giao",rows.length],["Đạt",rows.filter(r=>r.status==="passed").length],["Không đạt",rows.filter(r=>r.status==="failed").length],["Chưa dự thi",rows.filter(r=>r.status==="absent").length]]);
     $("ceReportRows").innerHTML=rows.map(r=>`<div class="ce-report-row"><div><strong>${esc(r.student_name)}</strong><small>${esc(r.student_code)} · ${esc(r.course)}</small></div><div class="ce-report-license">${esc(r.license)}</div><div><strong>${r.submitted_at?`${r.score}/${r.rules.count}`:"—"}</strong><small>${r.submitted_at?date(r.submitted_at):""}</small></div><div>${pill(r.status)}</div><div class="ce-report-print">${r.submitted_at&&printRecord?`<button type="button" class="ce-print-button" data-print-round="${esc(id)}" data-print-student="${esc(r.student_id)}">In biên bản</button>`:""}</div></div>`).join("")||'<div class="ce-empty">Chưa có học viên.</div>';
     if(!$("ceReport").open)$("ceReport").showModal();
   }catch(e){error(e.message||"Không tải được kết quả.");}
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
 $("ceSubtitle").textContent=role==="admin"?"Chỉ định học viên, thiết lập thời gian và theo dõi kết quả.":"Làm bài kiểm tra được Admin giao.";
 $("ceRefresh").onclick=refresh;
 $("ceCourse").onchange=renderStudents;$("ceLicense").onchange=renderStudents;$("ceSearch").oninput=renderStudents;
 $("ceStudents").onchange=e=>{const id=e.target.dataset.student;if(!id)return;e.target.checked?selected.add(id):selected.delete(id);renderStudents();};
 $("ceAll").onchange=e=>{for(const s of filteredStudents().filter(s=>s.eligible))e.target.checked?selected.add(s.id):selected.delete(s.id);renderStudents();};
 $("ceClear").onclick=()=>{selected.clear();renderStudents();};$("ceRoundFilter").onchange=renderAdminRounds;
 $("ceRounds").onclick=e=>{const b=e.target.closest("[data-report]");if(b)void report(b.dataset.report);};
 $("ceReportRows").onclick=async e=>{
   const button=e.target.closest("[data-print-round][data-print-student]");
   if(!button||role!=="admin"||!printRecord)return;
   button.disabled=true;button.textContent="Đang tải…";$("ceReportMessage").textContent="";
   try{await openCourseExamPrint(()=>printRecord(button.dataset.printRound,button.dataset.printStudent));}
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
     await call("create",{id:requestId,...payload});requestId=null;requestSignature="";selected.clear();$("ceTitle").value="";await refresh();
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
 setInterval(()=>{if(document.visibilityState==="visible"&&!active&&!$("ceReport").open&&!requestId)void refresh();},30000);
 void refresh();
}

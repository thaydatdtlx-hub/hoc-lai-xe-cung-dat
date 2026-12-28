import {studentRpc} from "./student-rpc-client.js";
import {SCHEDULE_FIELDS,isMotorcycleLicense} from "./schedule-data.js";
import "./exam-dialog-readable.css";

const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const RESULT_LABELS={scheduled:"Chưa thi",passed:"Đậu",failed:"Rớt",absent:"Vắng thi",cancelled:"Đã hủy"};
const PART_LABELS={theory:"Lý thuyết",simulation:"Mô phỏng",yard:"Sa hình",road:"Đường trường"};
const fieldFor=type=>SCHEDULE_FIELDS.find(f=>f.key===type);
const fmt=value=>{const d=new Date(value);return Number.isNaN(d.valueOf())?"Chưa rõ":new Intl.DateTimeFormat("vi-VN",{hour:"2-digit",minute:"2-digit",day:"2-digit",month:"2-digit",year:"numeric"}).format(d)};
const localDate=value=>{const date=new Date(value);if(Number.isNaN(date.valueOf()))return "";return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16)};
const normalizeArray=value=>Array.isArray(value)?value:[];
const typeLabel=type=>type==="graduation"?"Thi tốt nghiệp":"Thi sát hạch";
const profileField=type=>type==="graduation"?"graduation_status":"exam_status";
function profileResult(value){
  const v=String(value||"").trim();
  if(["Đã đậu","Đã nhận bằng lái","Đã hoàn thành","Đã đạt"].includes(v))return "passed";
  if(v.startsWith("Thi rớt")||["Rớt","Không đạt"].includes(v))return "failed";
  if(v==="Vắng thi")return "absent";
  if(v==="Đã hủy")return "cancelled";
  if(["Chưa thi sát hạch","Chưa hoàn thành"].includes(v))return "scheduled";
  return null;
}

export async function fetchExamAttempts(token,studentId=null){
  const data=await studentRpc("app_list_exam_schedule_attempts",{p_token:token,p_student_id:studentId},{proxyTimeoutMs:6500,directTimeoutMs:4500});
  return normalizeArray(data);
}

export function examAttemptEvents(records,students){
  const studentMap=new Map(students.map(student=>[String(student.id),student]));
  return records.flatMap(record=>{
    const student=studentMap.get(String(record.student_id)),field=fieldFor(record.exam_type);
    if(!student||!field||!record.starts_at)return [];
    if(isMotorcycleLicense(student.license_class)&&record.exam_type==="graduation")return [];
    return [{id:record.id,student,field,date:record.starts_at,
      location:record.location||"",note:record.note||"",
      source:"exam_attempt",attempt:record,
      attemptNo:Number(record.attempt_no)||1,
      statusText:record.result_unverified?"Chưa xác minh":RESULT_LABELS[record.result]||"Chưa thi"}];
  });
}

export function createExamScheduleManager({me,students,token,onReload}){
  if(!["admin","user","student"].includes(me?.role))return null;
  let records=[],busy=false,available=true;
  const manager=["admin","user"].includes(me.role);
  let currentRecord=null;
  const host=document.createElement("dialog");
  host.id="examAttemptDialog";
  host.className="exam-attempt-dialog";
  host.innerHTML=`
    <form id="examAttemptForm">
      <div class="dialog-head"><div><p>LỊCH THI VÀ THI LẠI</p><h2 id="examAttemptTitle">Lập lịch thi</h2></div><button class="dialog-close" type="button" aria-label="Đóng">×</button></div>
      <div class="exam-body"><div class="exam-form-grid">
        <section class="exam-student-picker exam-wide" aria-label="Chọn học viên">
          <div class="exam-student-fields"><label>Tìm học viên<input id="examAttemptSearch" type="search" placeholder="Nhập họ tên, mã hoặc khóa học…" autocomplete="off" aria-controls="examAttemptMatches"></label><label>Học viên đang chọn<select id="examAttemptStudent" required></select></label></div>
          <p id="examAttemptSearchHint" class="exam-student-hint" aria-live="polite">Nhập tên hoặc mã để tìm nhanh học viên.</p>
          <div id="examAttemptMatches" class="exam-student-results" hidden></div>
        </section>
        <label>Loại kỳ thi<select id="examAttemptType" required><option value="graduation">🎓 Thi tốt nghiệp</option><option value="exam">🏁 Thi sát hạch</option></select></label>
        <div class="exam-counter"><small>ĐỢT THI</small><strong id="examAttemptNumber">Lần 1</strong><span id="examAttemptTip">Tự động đánh số theo lịch sử.</span></div>
        <label>Ngày và giờ thi<input type="datetime-local" id="examAttemptStartsAt" required></label>
        <label>Địa điểm / hình thức<input type="text" maxlength="255" id="examAttemptLocation" placeholder="Trung tâm sát hạch / hình thức thi" required></label>
        <label>Kết quả<select id="examAttemptResult"><option value="scheduled">Chưa thi</option><option value="passed">Đậu</option><option value="failed">Rớt</option><option value="absent">Vắng thi</option><option value="cancelled">Đã hủy</option></select></label>
        <div class="exam-failed-parts exam-wide" id="examFailedPartsBox" hidden><strong>Phần thi chưa đạt</strong><div id="examFailedParts"></div></div>
        <label class="exam-wide">Ghi chú<textarea id="examAttemptNote" rows="2" maxlength="1000" placeholder="Giấy tờ cần mang theo, thời gian tập trung…"></textarea></label>
      </div>
      <section class="exam-history"><strong>Lịch sử thi của học viên</strong><p id="examProfileStatus" class="exam-student-hint" aria-live="polite"></p><div id="examAttemptHistory"></div></section>
      <p id="examAttemptError" class="form-error" role="alert"></p></div>
      <div class="dialog-actions"><button type="button" class="dialog-close">Hủy</button><button id="examAttemptSave" type="submit" class="primary">Lưu lịch thi</button></div>
    </form>`;
  document.body.append(host);
  if(manager){
    const button=document.createElement("button");
    button.type="button";button.id="openExamAttemptBtn";button.className="secondary-light exam-open-button";
    button.textContent="Lập lịch thi";
    document.querySelector(".hero-actions")?.append(button);
    button.onclick=()=>open();
  }
  const setValue=(id,value)=>{$(id).value=value??""};
  const getRecords=(id,type)=>records.filter(r=>String(r.student_id)===String(id)&&r.exam_type===type).sort((a,b)=>Number(a.attempt_no)-Number(b.attempt_no));
  function eligibleStudents(){
    return students.filter(s=>s&&s.id&&s.deleted_at==null);
  }
  const searchText=value=>String(value??"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d");
  function renderStudentMatches(){
    const input=$("examAttemptSearch"), box=$("examAttemptMatches"), hint=$("examAttemptSearchHint"), query=searchText(input.value);
    box.hidden=!query||Boolean(currentRecord);
    if(box.hidden){box.innerHTML="";hint.textContent=currentRecord?"Đang chỉnh sửa lịch thi đã lưu.":"Nhập tên hoặc mã để tìm nhanh học viên.";return}
    const matches=eligibleStudents().filter(s=>searchText([s.name,s.student_code,s.course,s.license_class].join(" ")).includes(query));
    hint.textContent=matches.length+" học viên phù hợp"+(matches.length>40?" · hiển thị 40 kết quả đầu":"")+". Nhấn vào tên để chọn.";
    box.innerHTML=matches.length?matches.slice(0,40).map(s=>'<button type="button" data-pick-student="'+esc(s.id)+'"><span><b>'+esc(s.name)+'</b><small>'+esc([s.student_code,s.license_class,s.course].filter(Boolean).join(" · "))+'</small></span><span aria-hidden="true">›</span></button>').join(""):'<p>Không tìm thấy học viên phù hợp.</p>';
  }
  function updateTypes(){
    const student=eligibleStudents().find(s=>String(s.id)===$("examAttemptStudent").value);
    const bike=isMotorcycleLicense(student?.license_class);
    const type=$("examAttemptType");
    [...type.options].forEach(opt=>{opt.disabled=bike&&opt.value==="graduation";opt.hidden=false;opt.textContent=opt.value==="graduation"?(bike?"Thi tốt nghiệp (không áp dụng A1/A)":"Thi tốt nghiệp"):"Thi sát hạch"});
    if(bike&&type.value==="graduation")type.value="exam";
  }
  function computeNumber(studentId,type){
    return Math.max(0,...getRecords(studentId,type).map(record=>Number(record.attempt_no)||0))+1;
  }
  function renderHistory(){
    updateTypes();
    const id=$("examAttemptStudent").value,type=$("examAttemptType").value;
    const entries=getRecords(id,type);
    const no=currentRecord?Number(currentRecord.attempt_no):computeNumber(id,type);
    $("examAttemptNumber").textContent="Lần "+no;
    $("examAttemptTip").textContent=currentRecord?"Chỉnh sửa lần thi đã lưu.":"Lịch thi mới không ghi đè lịch sử.";
    const box=$("examAttemptHistory");
    const student=eligibleStudents().find(s=>String(s.id)===id);
    const latest=entries.at(-1),status=student?.[profileField(type)]|| (type==="exam"?"Chưa thi sát hạch":"Chưa hoàn thành");
    const mismatch=latest?.source==="saved"&&profileResult(status)&&profileResult(status)!==latest.result;
    $("examProfileStatus").textContent="Trạng thái hồ sơ: "+status+(mismatch?" · Cần đối chiếu với lần thi gần nhất.":entries.length?"":" · Chưa có ngày giờ thi được lưu.");
    box.innerHTML=entries.length?entries.map(r=>`<div class="exam-history-row"><span><b>Lần ${Number(r.attempt_no)} · ${esc(fmt(r.starts_at))}</b><small>${esc(r.location||"Chưa nhập địa điểm")} · ${esc(r.result_unverified?"Chưa xác minh":RESULT_LABELS[r.result]||"Chưa thi")}</small></span>${["saved","legacy"].includes(r.source)&&manager?`<button type="button" data-exam-id="${esc(r.id)}">Sửa</button>`:""}</div>`).join(""):'<p>Chưa có kỳ thi nào được ghi nhận.</p>';
    const options=isMotorcycleLicense(student?.license_class)?["theory","yard"]:type==="graduation"?[]:["theory","simulation","yard","road"];
    $("examFailedParts").innerHTML=options.map(part=>`<label><input type="checkbox" value="${part}"> ${PART_LABELS[part]}</label>`).join("");
    $("examFailedPartsBox").hidden=$("examAttemptResult").value!=="failed"||type!=="exam";
  }
  function open(record=null,prefillStudentId="",prefillType="graduation"){
    if(!manager||!available){return}
    currentRecord=record;
    $("examAttemptError").textContent="";
    $("examAttemptForm").reset();
    const eligible=eligibleStudents();
    $("examAttemptStudent").innerHTML=eligible.map(s=>`<option value="${esc(s.id)}">${esc(s.name)} · ${esc(s.student_code||s.course||"Chưa có mã")}</option>`).join("");
    if(!eligible.length)return;
    const id=record?.student_id||prefillStudentId||eligible[0].id;
    setValue("examAttemptStudent",id);
    setValue("examAttemptType",record?.exam_type||prefillType);
    updateTypes();
    setValue("examAttemptStartsAt",record?localDate(record.starts_at):"");
    setValue("examAttemptLocation",record?.location||"");
    setValue("examAttemptResult",record?.result||"scheduled");
    setValue("examAttemptNote",record?.note||"");
    $("examAttemptStudent").disabled=Boolean(record);
    $("examAttemptSearch").disabled=Boolean(record);
    renderStudentMatches();
    $("examAttemptType").disabled=Boolean(record);
    $("examAttemptTitle").textContent=record?"Cập nhật kết quả / lịch thi":"Lập lịch thi và thi lại";
    renderHistory();
    for(const item of [...$("examFailedParts").querySelectorAll("input")])item.checked=(record?.failed_parts||[]).includes(item.value);
    if(!host.open)host.showModal();
  }
  async function load(){
    try{
      records=await fetchExamAttempts(token,null);
      const studentMap=new Map(students.map(s=>[String(s.id),s]));
      for(const record of records){
        const student=studentMap.get(String(record.student_id));
        if(student&&typeof record.profile_result==="string")student[profileField(record.exam_type)]=record.profile_result;
      }
      available=true;return records
    }
    catch(error){available=false;console.warn("[exam-attempt] API chưa sẵn sàng",error);if($("openExamAttemptBtn"))$("openExamAttemptBtn").title="Cần cập nhật cơ sở dữ liệu lịch thi";return []}
  }
  function refresh(){return records}
  $("examAttemptSearch").oninput=renderStudentMatches;
  $("examAttemptSearch").onkeydown=event=>{
    if(event.key==="Enter"){event.preventDefault();const matches=$("examAttemptMatches").querySelectorAll("[data-pick-student]");if(! $("examAttemptMatches").hidden&&matches.length===1)matches[0].click()}
  };
  $("examAttemptMatches").onclick=event=>{
    const id=event.target.closest("[data-pick-student]")?.dataset.pickStudent;
    if(!id||currentRecord||!eligibleStudents().some(s=>String(s.id)===id))return;
    setValue("examAttemptStudent",id);setValue("examAttemptSearch","");renderStudentMatches();renderHistory();$("examAttemptStudent").focus();
  };
  $("examAttemptStudent").onchange=()=>{currentRecord=null;setValue("examAttemptSearch","");renderStudentMatches();renderHistory()};
  $("examAttemptType").onchange=()=>{currentRecord=null;renderHistory()};
  $("examAttemptResult").onchange=()=>{$("examFailedPartsBox").hidden=$("examAttemptResult").value!=="failed"||$("examAttemptType").value!=="exam"};
  $("examAttemptHistory").onclick=event=>{
    const id=event.target.closest("[data-exam-id]")?.dataset.examId;
    if(!id)return;
    const record=records.find(item=>String(item.id)===String(id)&&["saved","legacy"].includes(item.source));
    if(record)open(record);
  };
  host.querySelectorAll(".dialog-close").forEach(button=>button.onclick=()=>host.close());
  $("examAttemptForm").onsubmit=async event=>{
    event.preventDefault();if(busy||!manager)return;
    const studentId=$("examAttemptStudent").value,type=$("examAttemptType").value;
    const attemptNo=currentRecord?Number(currentRecord.attempt_no):computeNumber(studentId,type);
    const siblings=getRecords(studentId,type);
    if(!currentRecord&&siblings.some(r=>r.result==="passed")){
      $("examAttemptError").textContent="Học viên đã đậu kỳ thi này. Không thể lập kỳ thi tiếp theo.";return;
    }
    const student=eligibleStudents().find(s=>String(s.id)===studentId);
    const status=student?.[profileField(type)],latest=siblings.at(-1);
    if(!currentRecord&&profileResult(status)==="passed"&&!(attemptNo===1&&$("examAttemptResult").value==="passed")){
      $("examAttemptError").textContent="Hồ sơ đã ghi nhận đạt kỳ thi này. Chỉ lưu bổ sung lần thi đã đạt hoặc sửa lịch đã có.";return;
    }
    if(currentRecord&&latest?.id===currentRecord.id&&profileResult(status)&&profileResult(status)!==currentRecord.result){
      if(!confirm("Kết quả lần thi gần nhất hiện khác trạng thái hồ sơ. Lưu theo kết quả đã chọn và đồng bộ hồ sơ?"))return;
    }
    const fields={p_token:token,p_student_id:studentId,p_exam_type:type,p_attempt_no:attemptNo,
      p_starts_at:new Date($("examAttemptStartsAt").value).toISOString(),
      p_location:$("examAttemptLocation").value.trim(),p_result:$("examAttemptResult").value,
      p_failed_parts:[...$("examFailedParts").querySelectorAll("input:checked")].map(input=>input.value),
      p_note:$("examAttemptNote").value.trim()};
    busy=true;$("examAttemptSave").disabled=true;$("examAttemptError").textContent="";
    try{
      await studentRpc("app_save_exam_schedule_attempt",fields,{proxyTimeoutMs:6500,directTimeoutMs:4500});
      await load();
      host.close();
      onReload?.(records);
      try{localStorage.setItem("hv_exam_sync",String(Date.now()))}catch{}
      const toast=$("toast");
      if(toast){toast.textContent="Đã lưu lịch thi lần "+attemptNo+" và cập nhật cho học viên";toast.classList.add("show");setTimeout(()=>toast.classList.remove("show"),3500)}
    }catch(error){$("examAttemptError").textContent=error?.message||"Không thể lưu kỳ thi."}
    finally{busy=false;$("examAttemptSave").disabled=false}
  };
  return {load,refresh,events:()=>examAttemptEvents(records,students),openById(id){
    const item=records.find(r=>String(r.id)===String(id)&&["saved","legacy"].includes(r.source));
    if(item&&manager)open(item);
  },openStudent:(studentId,type)=>open(null,studentId,type),getRecords:refresh,isAvailable:()=>available};
}

import {EXAM_TYPES,OUTCOMES,PARTS,WORK_GROUPS,examDay,examDateLabel,batchCandidates,filterCandidates,buildBatchPayload,allowedFailedParts,buildExamWorkItems} from "./exam-operations-data.js";
import "./exam-operations.css";

const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const selectorOptions=(entries,placeholder)=>'<option value="">'+esc(placeholder)+'</option>'+entries.map(([key,label])=>'<option value="'+esc(key)+'">'+esc(label)+'</option>').join("");

// On the admin dashboard, use existing roster data and the scoped exam-history cache.
export function mountExamWorkCenter(host,{onAction,onRefresh}){
  let groups={},active="",available=false;
  host.innerHTML='<div class="examops-heading"><div><h3>Việc cần xử lý hôm nay</h3><p>Theo dõi lịch thi, thi lại và bàn giao bằng lái.</p></div><div class="examops-actions"><a class="examops-button primary" href="/lich-dao-tao.html?batchResults=1">Nhập kết quả hàng loạt</a><button type="button" data-work-refresh>Tải lại</button></div></div><div class="examops-metrics" aria-label="Nhóm công việc"></div><p class="examops-status" role="status"></p><section class="examops-work-list" hidden aria-label="Danh sách công việc"></section>';
  const metrics=host.querySelector(".examops-metrics"),status=host.querySelector(".examops-status"),list=host.querySelector(".examops-work-list");
  function draw(){
    metrics.innerHTML=WORK_GROUPS.map(group=>'<button type="button" data-work-group="'+group.key+'" data-tone="'+group.tone+'" aria-pressed="'+(active===group.key)+'" '+(!available?'disabled':'')+'><strong>'+esc(available?(groups[group.key]||[]).length:"—")+'</strong><span>'+esc(group.label)+'</span><small>Xem danh sách →</small></button>').join("");
    if(!available||!active){list.hidden=true;list.replaceChildren();return}
    const items=groups[active]||[],label=WORK_GROUPS.find(g=>g.key===active)?.label||"";
    list.hidden=false;
    list.innerHTML='<div class="examops-list-head"><strong>'+esc(label)+' · '+items.length+' công việc</strong><button type="button" data-work-close>Đóng</button></div>'+
      (items.length?items.map((item,i)=>'<article class="examops-work-row"><div><strong>'+esc(item.student.name)+'</strong><small>'+esc([item.student.student_code,item.student.course||"Chưa có khóa",item.student.license_class].filter(Boolean).join(" · "))+'</small></div><div><b>'+esc(EXAM_TYPES[item.type])+'</b><small>'+esc(item.detail)+'</small></div><button type="button" data-work-action="'+i+'">'+esc(({overdue:"Nhập kết quả",retry:"Lập lịch thi lại",upcoming:"Xem lịch",license:"Mở hồ sơ",review:"Đối chiếu"})[active])+' →</button></article>').join(""):'<p class="examops-empty">Không có công việc trong nhóm này.</p>');
  }
  host.addEventListener("click",e=>{
    const target=e.target.closest("button");if(!target)return;
    if(target.hasAttribute("data-work-refresh")){onRefresh?.();return}
    if(target.hasAttribute("data-work-close")){active="";draw();return}
    if(target.dataset.workGroup&&available){active=active===target.dataset.workGroup?"":target.dataset.workGroup;draw();return}
    if(target.hasAttribute("data-work-action")){const item=(groups[active]||[])[Number(target.dataset.workAction)];if(item)onAction?.(item)}
  });
  return {update({students,records,ready,message}){available=Boolean(ready);groups=available?buildExamWorkItems(students,records):{};status.textContent=message||(available?"Số liệu theo từng kỳ thi/hồ sơ, cập nhật từ dữ liệu đã lưu.":"Đang đồng bộ lịch thi…");draw()}};
}

// Submit exactly once: an ambiguous network result is never automatically replayed.
async function saveBatch(token,items){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);
  try{
    const response=await fetch("/api/student-rpc",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({fn:"app_save_exam_results_batch",body:{p_token:token,p_items:items}}),signal:controller.signal});
    const data=await response.json().catch(()=>null);
    if(!response.ok){const error=new Error(data?.message||data?.details||data?.error||"Không thể lưu kết quả.");error.status=response.status;throw error}
    if(Number(data?.updated)!==items.length){const error=new Error("Chưa xác nhận được số kết quả đã lưu.");error.status=502;throw error}
    return data;
  }finally{clearTimeout(timer)}
}

export function mountBatchExamDialog({me,students,token,getRecords,reload,onSaved}){
  if(!["admin","user"].includes(me?.role))return null;
  const dialog=document.createElement("dialog");
  dialog.id="batchExamDialog";dialog.className="examops-dialog";
  dialog.innerHTML='<div class="examops-modal-head"><div><h2>Nhập kết quả thi hàng loạt</h2><p>Chọn khóa, ngày thi và kết quả từng học viên.</p></div><button type="button" data-batch-close aria-label="Đóng">×</button></div>'+
    '<div class="examops-modal-body"><div class="examops-filters"><label>Khóa học<select id="batchExamCourse"></select></label><label>Ngày thi<input id="batchExamDate" type="date"></label><label>Loại kỳ thi<select id="batchExamType">'+selectorOptions(Object.entries(EXAM_TYPES),"Tất cả kỳ thi")+'</select></label><label>Tìm học viên<input id="batchExamSearch" type="search" placeholder="Họ tên hoặc mã học viên"></label></div>'+
    '<p class="examops-help">Chỉ hiện lần thi gần nhất đã đến giờ và chưa có kết quả. Bỏ trống kết quả để không thay đổi hồ sơ. Lịch cũ phải có ngày giờ, địa điểm đầy đủ; kết quả đã lưu sửa riêng.</p>'+
    '<div class="examops-bulkbar"><label>Áp dụng cả danh sách<select id="batchExamAllResult">'+selectorOptions(Object.entries(OUTCOMES),"Chọn kết quả")+'</select></label><button type="button" id="batchExamApply">Áp dụng</button><button type="button" id="batchExamReload">Tải lại dữ liệu</button></div>'+
    '<div class="examops-summary" id="batchExamSummary" aria-live="polite"></div><div class="examops-result-list" id="batchExamRows"></div><p id="batchExamMessage" role="status" class="examops-message"></p></div>'+
    '<div class="examops-footer"><button type="button" data-batch-close>Đóng</button><button type="button" id="batchExamSave" class="primary">Lưu kết quả đã chọn</button></div>';
  document.body.append(dialog);
  const $=id=>dialog.querySelector("#"+id);
  const fields=["batchExamCourse","batchExamDate","batchExamType","batchExamSearch"];
  let rows=[],visible=[],drafts=new Map(),busy=false,ready=false,needsReload=false;
  const getFilters=()=>({course:$("batchExamCourse").value,date:$("batchExamDate").value,type:$("batchExamType").value,query:$("batchExamSearch").value});
  let previousFilters={};
  function setMessage(message,error=false){const el=$("batchExamMessage");el.textContent=message;el.classList.toggle("is-error",error)}
  function setBusy(value){
    busy=value;
    for(const el of dialog.querySelectorAll("button,input,select"))el.disabled=value;
    if(!value)drawSummary();
  }
  function drawSummary(){
    const selected=visible.filter(row=>OUTCOMES[drafts.get(row.key)?.result]);
    const totals=Object.fromEntries(Object.keys(OUTCOMES).map(result=>[result,selected.filter(r=>drafts.get(r.key)?.result===result).length]));
    $("batchExamSummary").innerHTML='<strong>'+visible.length+' lần thi phù hợp</strong><span>'+selected.length+' chọn lưu</span><span class="is-pass">'+totals.passed+' đậu</span><span class="is-fail">'+totals.failed+' rớt</span><span>'+totals.absent+' vắng</span>';
    $("batchExamSave").disabled=busy||!ready||needsReload||selected.length===0||selected.length>50;
    $("batchExamApply").disabled=busy||!ready||needsReload||!visible.length||visible.length>50||!OUTCOMES[$("batchExamAllResult").value];
  }
  function drawRows(){
    visible=ready?filterCandidates(rows,getFilters()):[];
    const list=$("batchExamRows");
    if(!ready){list.innerHTML='<p class="examops-empty">Chưa tải được danh sách. Chọn Tải lại dữ liệu.</p>';drawSummary();return}
    list.innerHTML=visible.length?visible.map((row,i)=>{
      const d=drafts.get(row.key)||{result:"",parts:[]};
      const parts=allowedFailedParts(row.student,row.type);
      return '<article class="examops-result-row"><div class="examops-person"><strong>'+esc(row.student.name)+'</strong><small>'+esc([row.student.student_code,row.course||"Chưa có khóa",row.student.license_class].filter(Boolean).join(" · "))+'</small></div><div class="examops-datetime"><b>'+esc(EXAM_TYPES[row.type])+' · Lần '+Number(row.record.attempt_no)+'</b><small>'+esc(row.label)+' · '+esc(row.record.location)+'</small>'+(row.record.source==="legacy"?'<small class="examops-legacy">Xác nhận từ lịch đã lập theo khóa / cá nhân</small>':'')+'</div><label class="examops-result-select">Kết quả<select data-batch-result="'+i+'" aria-label="Kết quả '+esc(row.student.name)+'">'+[['',"Chưa có kết quả"],...Object.entries(OUTCOMES)].map(([v,l])=>'<option value="'+v+'" '+(d.result===v?'selected':'')+'>'+l+'</option>').join("")+'</select></label>'+(parts.length?'<fieldset class="examops-parts" '+(d.result==="failed"?'':'hidden')+' data-batch-parts="'+i+'"><legend>Phần chưa đạt (nếu biết)</legend>'+parts.map(part=>'<label><input type="checkbox" data-batch-part="'+i+'" value="'+part+'" '+(d.parts.includes(part)?'checked':'')+'> '+esc(PARTS[part])+'</label>').join("")+'</fieldset>':'')+'</article>';
    }).join(""):'<p class="examops-empty">Không có lần thi chờ nhập kết quả phù hợp bộ lọc.</p>';
    drawSummary();
  }
  function refreshCourses(){
    const old=$("batchExamCourse").value;
    const courses=[...new Set(students.filter(s=>s.deleted_at==null).map(s=>String(s.course??"")))].sort((a,b)=>a.localeCompare(b,"vi"));
    $("batchExamCourse").innerHTML=selectorOptions(courses.map(c=>["course:"+c,c||"Chưa có khóa"]),"Tất cả khóa");
    if([...$("batchExamCourse").options].some(o=>o.value===old))$("batchExamCourse").value=old;
  }
  async function refresh(message=""){
    setBusy(true);ready=false;needsReload=false;setMessage("Đang tải dữ liệu lịch thi…");
    try{
      const ok=await reload();
      if(!ok)throw Error("Không tải được lịch thi. Vui lòng thử lại.");
      rows=batchCandidates(students,getRecords(),new Date());drafts.clear();ready=true;refreshCourses();previousFilters=getFilters();drawRows();setMessage(message);
    }catch(error){rows=[];drafts.clear();ready=false;drawRows();setMessage((message?message+" Tuy nhiên chưa tải lại được danh sách. ":"")+(error?.message||"Không tải được lịch thi."),true)}
    finally{setBusy(false)}
  }
  function changeFilters(){
    const next=getFilters();
    if(drafts.size&&!confirm("Đổi bộ lọc sẽ bỏ các kết quả chưa lưu. Tiếp tục?")){
      $("batchExamCourse").value=previousFilters.course||"";$("batchExamDate").value=previousFilters.date||"";$("batchExamType").value=previousFilters.type||"";$("batchExamSearch").value=previousFilters.query||"";return;
    }
    drafts.clear();previousFilters=next;drawRows();
  }
  for(const id of fields)$(id).addEventListener("change",changeFilters);
  $("batchExamAllResult").onchange=drawSummary;
  $("batchExamApply").onclick=()=>{
    const result=$("batchExamAllResult").value;
    if(!OUTCOMES[result]||visible.length>50||needsReload||busy)return;
    for(const row of visible){const old=drafts.get(row.key);drafts.set(row.key,{result,parts:result==="failed"&&old?.result==="failed"?old.parts:[]})}
    drawRows();
  };
  $("batchExamRows").addEventListener("change",e=>{
    const select=e.target.closest("[data-batch-result]"),part=e.target.closest("[data-batch-part]");
    if(select){
      const i=Number(select.dataset.batchResult),row=visible[i],previous=drafts.get(row?.key);
      if(!row||busy)return;
      if(!OUTCOMES[select.value])drafts.delete(row.key);
      else drafts.set(row.key,{result:select.value,parts:select.value==="failed"&&previous?.result==="failed"?previous.parts:[]});
      const field=$("batchExamRows").querySelector('[data-batch-parts="'+i+'"]');
      if(field){field.hidden=select.value!=="failed";if(field.hidden)field.querySelectorAll("input").forEach(c=>c.checked=false)}
    }else if(part){
      const i=Number(part.dataset.batchPart),row=visible[i],d=drafts.get(row?.key);if(!d||d.result!=="failed")return;
      d.parts=[...$("batchExamRows").querySelectorAll('[data-batch-part="'+i+'"]:checked')].map(c=>c.value);
    }
    drawSummary();
  });
  function close(){if(busy)return;if(drafts.size&&!confirm("Đóng sẽ bỏ kết quả chưa lưu. Tiếp tục?"))return;drafts.clear();dialog.close()}
  dialog.querySelectorAll("[data-batch-close]").forEach(b=>b.onclick=close);
  dialog.addEventListener("cancel",e=>{e.preventDefault();close()});
  $("batchExamReload").onclick=()=>{if(!drafts.size||confirm("Tải lại sẽ bỏ các kết quả chưa lưu. Tiếp tục?"))void refresh()};
  $("batchExamSave").onclick=async()=>{
    if(busy||!ready||needsReload)return;
    let items;
    try{items=buildBatchPayload(visible,drafts)}catch(error){setMessage(error.message,true);return}
    if(!items.length)return;
    const total=result=>items.filter(x=>x.result===result).length;
    if(!confirm("Xác nhận lưu "+items.length+" kết quả: "+total("passed")+" đậu, "+total("failed")+" rớt, "+total("absent")+" vắng thi? Hệ thống sẽ đồng bộ hồ sơ và thông báo kết quả cho học viên."))return;
    setBusy(true);setMessage("Đang lưu và đồng bộ kết quả…");
    try{
      await saveBatch(token,items);
      drafts.clear();try{localStorage.setItem("hv_exam_sync",String(Date.now()))}catch{}
      onSaved?.(items.length);
      await refresh("Đã lưu thành công "+items.length+" kết quả và đồng bộ hồ sơ.");
    }catch(error){
      needsReload=true;
      setMessage((error?.status>=400&&error?.status<500?"Không lưu được nhóm kết quả: ":"Chưa xác nhận được việc lưu: ")+(error?.message||"Mất kết nối")+". Hãy tải lại dữ liệu để kiểm tra trước khi thử lại.",true);
    }finally{setBusy(false)}
  };
  return {open(options={}){
    if(dialog.open)return;
    drafts.clear();ready=false;needsReload=false;refreshCourses();
    $("batchExamCourse").value="";$("batchExamDate").value=options.date||"";$("batchExamDate").max=examDay(new Date());$("batchExamType").value=options.type||"";$("batchExamSearch").value=options.query||"";$("batchExamAllResult").value="";
    previousFilters=getFilters();drawRows();dialog.showModal();void refresh();
  }};
}

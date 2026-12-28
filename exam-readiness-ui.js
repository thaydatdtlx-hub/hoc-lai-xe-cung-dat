import {buildExamReadiness,filterReadiness,readinessCounts} from "./exam-readiness-data.js";
import "./exam-readiness.css";

const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const labels={all:"Chưa đậu sát hạch",ready:"Đủ mục theo dõi",missing:"Cần bổ sung",unknown:"Cần đối chiếu"};
const states={done:"Hoàn tất",missing:"Cần bổ sung",unknown:"Chưa xác minh"};
const icons={done:"✓",missing:"!",unknown:"?"};
const pageSize=10;
const option=(value,label)=>'<option value="'+esc(value)+'">'+esc(label)+'</option>';
const sortedValues=(rows,key)=>[...new Set(rows.map(r=>r[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"vi"));
function updateOptions(select,values,placeholder){
  const old=select.value;select.innerHTML=option("",placeholder)+values.map(value=>option(value,value)).join("");
  if(values.includes(old))select.value=old;
}
function renderRow(row,expanded){
  const details=row.criteria.map(c=>'<div class="er-criterion" data-state="'+c.state+'"><span class="er-check" aria-hidden="true">'+icons[c.state]+'</span><div><strong>'+esc(c.label)+'</strong><small>'+esc(c.detail)+'</small></div><span class="er-criterion-state">'+states[c.state]+'</span><button type="button" data-er-action="'+c.action+'" data-er-id="'+esc(row.id)+'" aria-label="Mở '+esc(c.label)+' của '+esc(row.name)+'">Mở →</button></div>').join("");
  const outstanding=row.criteria.filter(c=>c.state!=="done");
  const note=outstanding.length?outstanding.slice(0,3).map(c=>c.label).join(" · ")+(outstanding.length>3?" · +"+(outstanding.length-3)+" mục":""):"Đã hoàn tất toàn bộ mục theo dõi";
  const attendance=row.attendance===null?"Chưa tải được điểm danh":row.attendance.sessions?row.attendance.present+"/"+row.attendance.sessions+" buổi có mặt · "+Math.round(row.attendance.actualMinutes/60*10)/10+" giờ thực học":"Chưa ghi nhận điểm danh";
  return '<article class="er-row"><div class="er-row-main"><div class="er-person"><strong>'+esc(row.name)+'</strong><small>'+esc([row.code,row.license,row.course].filter(Boolean).join(" · ")||"Chưa có thông tin khóa")+'</small><small class="er-date">Sát hạch: '+esc(row.dateLabel||"Chưa có lịch")+'</small></div><div class="er-progress"><div class="er-progress-head"><b>'+row.done+'/'+row.criteria.length+' mục</b><span class="er-status" data-state="'+row.status+'">'+labels[row.status]+'</span></div><div class="er-meter" role="img" aria-label="'+row.done+' hoàn tất, '+row.missing+' cần bổ sung, '+row.unknown+' chưa xác minh"><i class="er-done" style="width:'+100*row.done/row.criteria.length+'%"></i><i class="er-missing" style="width:'+100*row.missing/row.criteria.length+'%"></i><i class="er-unknown" style="width:'+100*row.unknown/row.criteria.length+'%"></i></div><small>'+esc(note)+'</small></div><button type="button" class="er-detail-button" data-er-toggle="'+esc(row.id)+'" aria-expanded="'+expanded+'">'+(expanded?"Thu gọn":"Xem chi tiết")+'</button></div>'+(expanded?'<div class="er-details">'+details+'<div class="er-attendance"><span><strong>Điểm danh (tham khảo)</strong><small>'+esc(attendance)+'</small></span><button type="button" data-er-action="attendance" data-er-id="'+esc(row.id)+'">Xem điểm danh →</button></div></div>':"")+'</article>';
}
export function mountExamReadiness(host,{onAction,onRefresh}={}){
  let data={rows:[],completed:0},status="all",page=0,expanded=new Set(),loading=true;
  host.innerHTML='<div class="er-heading"><div><h2 id="erTitle">Sẵn sàng dự thi</h2><p>Rà soát hồ sơ, học phí, tiến độ đào tạo, thi thử và lịch sát hạch.</p></div><button type="button" data-er-refresh class="er-refresh">↻ Tải lại dữ liệu</button></div><div class="er-metrics" role="group" aria-label="Lọc theo trạng thái"></div><p class="er-notice" role="status"></p><div class="er-filters"><label>Hạng bằng<select data-er-filter="license"><option value="">Tất cả hạng</option></select></label><label>Khóa học<select data-er-filter="course"><option value="">Tất cả khóa</option></select></label><label>Thời điểm<select data-er-filter="timeline"><option value="all">Tất cả</option><option value="soon">7 ngày tới</option><option value="unscheduled">Chưa có lịch mới</option></select></label><label>Ngày sát hạch<input type="date" data-er-filter="date"></label><label class="er-search">Tìm kiếm<input type="search" data-er-filter="query" placeholder="Tên hoặc mã học viên"></label><button type="button" data-er-reset>Xóa bộ lọc</button></div><div class="er-list-head"><strong class="er-count" aria-live="polite"></strong><span>Chọn học viên để xem các mục còn thiếu.</span></div><div class="er-list"></div><div class="er-pagination"><button type="button" data-er-page="-1">‹ Trước</button><span class="er-page-label"></span><button type="button" data-er-page="1">Sau ›</button></div><p class="er-disclaimer">Checklist theo dõi nội bộ, không phải xác nhận đủ điều kiện pháp lý dự thi. Thi thử căn cứ lần gần nhất đúng hạng; chưa có dữ liệu không được tính hoàn tất. Điểm danh chỉ để tham khảo.</p>';
  const $=s=>host.querySelector(s);
  const fields=Object.fromEntries([...host.querySelectorAll("[data-er-filter]")].map(el=>[el.dataset.erFilter,el]));
  function filtered(){return filterReadiness(data.rows,Object.fromEntries(Object.entries(fields).map(([key,el])=>[key,el.value])))}
  function render(){
    const base=filtered(),counts=readinessCounts(base),rows=base.filter(row=>status==="all"||row.status===status),pages=Math.max(1,Math.ceil(rows.length/pageSize));
    page=Math.max(0,Math.min(page,pages-1));
    $(".er-metrics").innerHTML=Object.entries(labels).map(([key,label])=>'<button type="button" class="er-metric" data-er-status="'+key+'" aria-pressed="'+(status===key)+'" '+(loading?"disabled":"")+'><span>'+esc(label)+'</span><strong>'+(loading?"—":counts[key])+'</strong></button>').join("");
    $(".er-count").textContent=loading?"Đang tải dữ liệu…":rows.length+" học viên"+(data.completed?" · Đã loại "+data.completed+" hồ sơ đậu/nhận bằng":"");
    $(".er-list").innerHTML=loading?'<div class="er-empty">Đang tổng hợp dữ liệu học viên…</div>':rows.length?rows.slice(page*pageSize,(page+1)*pageSize).map(row=>renderRow(row,expanded.has(row.id))).join(""):'<div class="er-empty">Không có học viên phù hợp với bộ lọc.</div>';
    $(".er-pagination").hidden=loading||pages===1;
    $(".er-page-label").textContent="Trang "+(page+1)+"/"+pages;
    $('[data-er-page="-1"]').disabled=page===0;$('[data-er-page="1"]').disabled=page>=pages-1;
  }
  host.addEventListener("input",e=>{if(e.target.matches("[data-er-filter]")){page=0;render()}});
  host.addEventListener("change",e=>{if(e.target.matches("[data-er-filter]")&&e.target.tagName==="SELECT"){page=0;render()}});
  host.addEventListener("click",async e=>{
    const btn=e.target.closest("button");if(!btn||!host.contains(btn))return;
    if(btn.dataset.erStatus){status=btn.dataset.erStatus;page=0;render();return}
    if(btn.hasAttribute("data-er-reset")){Object.entries(fields).forEach(([k,el])=>el.value=k==="timeline"?"all":"");status="all";page=0;render();return}
    if(btn.dataset.erPage){page+=Number(btn.dataset.erPage);render();return}
    if(btn.dataset.erToggle){const id=btn.dataset.erToggle;expanded.has(id)?expanded.delete(id):expanded.add(id);render();const replacement=[...host.querySelectorAll("[data-er-toggle]")].find(el=>el.dataset.erToggle===id);replacement?.focus({preventScroll:true});return}
    if(btn.dataset.erAction&&btn.dataset.erId)return onAction?.(btn.dataset.erAction,btn.dataset.erId);
    if(btn.hasAttribute("data-er-refresh")){btn.disabled=true;btn.textContent="Đang tải…";try{await onRefresh?.()}finally{btn.disabled=false;btn.textContent="↻ Tải lại dữ liệu"}}
  });
  render();
  return {
    update(input){
      loading=Boolean(input.loading);
      data=buildExamReadiness(input);
      updateOptions(fields.license,sortedValues(data.rows,"license"),"Tất cả hạng");
      updateOptions(fields.course,sortedValues(data.rows,"course"),"Tất cả khóa");
      const unavailable=[!input.theoryReady?"thi thử":"",!input.examReady?"lịch và kết quả thi":"",!input.attendanceReady?"điểm danh":""].filter(Boolean);
      $(".er-notice").textContent=loading?"":unavailable.length?"Chưa đồng bộ đầy đủ: "+unavailable.join(", ")+". Các mục chưa xác minh không được tính hoàn tất.":"Đang sử dụng dữ liệu hiện có trong phạm vi học viên được chọn.";
      $(".er-notice").dataset.warning=String(unavailable.length>0);
      render();
    }
  };
}

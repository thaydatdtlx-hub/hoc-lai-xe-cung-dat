import {parseScheduleFromNotes} from "./schedule-data.js";
import {classify,day} from "./missing-exam-status.js";
import "./missing-exam.css";
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm=v=>String(v??"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d");
const types=["graduation","exam"], labels={graduation:"Thi tốt nghiệp",exam:"Thi sát hạch"};
const fmt=v=>{if(!v)return "";if(/^\d{4}-\d{2}-\d{2}$/.test(String(v)))return String(v).split("-").reverse().join("/");const d=new Date(v);return Number.isNaN(+d)?"":new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(d)};
let active="",rows=[],ready=false,openStudent;
function options(el,values,label){const old=el.value;el.innerHTML='<option value="">'+esc(label)+'</option>'+values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");if(values.includes(old))el.value=old}
function chip(s){return '<span class="missing-exam-chip '+esc(s.state)+'">'+esc(s.label)+'</span>'+(s.date?'<small>'+esc(fmt(s.date))+'</small>':"")}
function render(){
 if(!active)return;
 $("missingExamPanel").classList.remove("hidden");
 const review=$("missingExamMode").value==="review";
 $("missingExamHeading").textContent=(review?"Cần cập nhật kết quả: ":"Học viên chưa có lịch ")+labels[active].toLowerCase();
 if(!ready){$("missingExamResults").innerHTML='<p class="missing-exam-empty">Chưa tải đầy đủ dữ liệu kỳ thi. Vui lòng tải lại trang.</p>';$("missingExamResultCount").textContent="—";$("missingExamReviewCount").textContent="";return}
 const q=norm($("missingExamSearch").value),rank=$("missingExamRank").value,course=$("missingExamCourse").value;
 const filtered=rows.filter(r=>r[active].state===(review?"review":"missing")&&(!rank||String(r.student.license_class||"")===rank)&&(!course||String(r.student.course||"")===course)&&(!q||norm([r.student.name,r.student.student_code,r.student.course].join(" ")).includes(q)));
 $("missingExamResultCount").textContent=filtered.length+" học viên";
 $("missingExamReviewCount").textContent=rows.filter(r=>r[active].state==="review").length+" học viên đã qua ngày thi, chưa cập nhật kết quả.";
 $("missingExamResults").innerHTML=filtered.length?filtered.map(r=>'<article class="missing-exam-row"><div class="missing-exam-person"><strong>'+esc(r.student.name||"Chưa có tên")+'</strong><small>'+esc(r.student.student_code||"Chưa có mã")+' · '+esc(r.student.license_class||"Chưa có hạng")+' · '+esc(r.student.course||"Chưa có khóa")+'</small></div><div><b>Thi tốt nghiệp</b>'+chip(r.graduation)+'</div><div><b>Thi sát hạch</b>'+chip(r.exam)+'</div><div class="missing-exam-action">'+(review?'<small>Cập nhật trong lịch thi hiện có</small>':'<button type="button" data-missing-student="'+esc(r.student.id)+'">'+(r[active].label.includes("lại")?"Lập lịch thi lại":"Lập lịch thi")+'</button>')+'</div></article>').join(""):'<p class="missing-exam-empty">Không có học viên phù hợp với bộ lọc.</p>';
}
function activate(type){active=type;for(const id of ["missingExamSearch","missingExamRank","missingExamCourse"])$(id).value="";$("missingExamMode").value="missing";for(const t of types){const el=$("missingExamCard-"+t);el.classList.toggle("is-active",t===type);el.querySelector("button").setAttribute("aria-expanded",String(t===type))}render();$("missingExamPanel").scrollIntoView({behavior:"smooth",block:"start"})}
export function refreshMissingExams({students,records,available,manager,onOpen}){
 const host=$("missingExamPanel");if(!host)return;
 if(!manager){host.classList.add("hidden");return}
 openStudent=onOpen;ready=Boolean(available);const today=day(new Date());
 rows=ready?students.filter(s=>s.id&&s.deleted_at==null).map(student=>{const dates=parseScheduleFromNotes(student.notes)?.dates||{};return {student,graduation:classify(student,"graduation",records,dates.graduation,today),exam:classify(student,"exam",records,dates.exam,today)}}).sort((a,b)=>String(a.student.name||"").localeCompare(String(b.student.name||""),"vi")):[];
 for(const t of types){$("missingExamCount-"+t).textContent=ready?String(rows.filter(r=>r[t].state==="missing").length):"—";$("missingExamCard-"+t).querySelector("button").onclick=()=>activate(t)}
 options($("missingExamRank"),[...new Set(rows.map(r=>String(r.student.license_class||"")).filter(Boolean))].sort(),"Tất cả hạng");
 options($("missingExamCourse"),[...new Set(rows.map(r=>String(r.student.course||"")).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"vi")),"Tất cả khóa");
 $("missingExamSearch").oninput=render;for(const id of ["missingExamRank","missingExamCourse","missingExamMode"])$(id).onchange=render;
 $("missingExamClose").onclick=()=>{active="";host.classList.add("hidden");for(const t of types){const el=$("missingExamCard-"+t);el.classList.remove("is-active");el.querySelector("button").setAttribute("aria-expanded","false")}};
 $("missingExamResults").onclick=e=>{const id=e.target.closest("[data-missing-student]")?.dataset.missingStudent;if(!id||!ready)return;const r=rows.find(r=>String(r.student.id)===id);if(r?.[active]?.state==="missing")openStudent?.(id,active)};
 if(active)render();
}

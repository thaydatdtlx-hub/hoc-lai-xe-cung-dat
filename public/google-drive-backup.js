const $=id=>document.getElementById(id),status=$("status"),message=$("message"),form=$("connectForm"),button=$("connect"),folder=$("folder");
async function call(action,extra={}){
 const token=sessionStorage.getItem("hv_token")||localStorage.getItem("hv_token")||"";
 const r=await fetch("/api/google-drive",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,token,...extra})});
 const x=await r.json();if(!r.ok||!x.ok)throw Error(x.message||"Không thể kiểm tra kết nối.");return x;
}
const result=new URL(location.href).searchParams.get("result");
const labels={connected:"Đã nhận quyền Google Drive.",denied:"Chưa cấp quyền hoặc phiên đăng nhập hết hạn.",failed:"Không thể hoàn tất liên kết.",unavailable:"Chưa kích hoạt môi trường.","wrong-account":"Tài khoản Google không khớp email đã nhập.","already-connected":"Đã tồn tại kết nối."};
if(result){message.textContent=labels[result]||"";history.replaceState(null,"",location.pathname)}
async function load(){try{
 const x=await call("status");
 if(!x.configured){status.textContent="Chưa kích hoạt kết nối";message.textContent=x.message||"Chức năng chưa được cấu hình trên môi trường này.";return}
 if(x.connected){status.textContent="Đã liên kết: "+x.connection.email;folder.href="https://drive.google.com/drive/folders/"+encodeURIComponent(x.connection.root_id);folder.hidden=false;$("testSection").hidden=false;$("autoSection").hidden=false;try{await loadAuto()}catch(e){$("autoState").textContent=e.message}return}
 status.textContent="Chưa liên kết";$("email").value=x.allowedEmail||"";form.hidden=false;
 }catch(e){status.textContent="Chưa thể xác minh";message.textContent=e.message}}
form.addEventListener("submit",async e=>{e.preventDefault();button.disabled=true;try{const x=await call("connect",{email:$("email").value});const u=new URL(x.url);if(u.origin!=="https://accounts.google.com")throw Error("Địa chỉ xác thực không hợp lệ");location.assign(u.href)}catch(e){message.textContent=e.message;button.disabled=false}});
$("testForm").addEventListener("submit",async e=>{
 e.preventDefault();const p=$("backupPassword"),c=$("backupConfirm"),btn=$("testButton"),msg=$("testMessage"),link=$("testFile");
 if(p.value!==c.value){msg.textContent="Hai mật khẩu không trùng khớp.";return}
 btn.disabled=true;link.hidden=true;msg.textContent="Đang sao lưu, mã hóa và kiểm tra đọc lại…";
 try{const x=await call("backup-test",{password:p.value});if(!x.backup?.verified)throw Error("Chưa xác minh bản sao");
 const b=x.backup;msg.textContent="Đã lưu và giải mã kiểm tra thành công.\n"+b.name+"\n"+Object.entries(b.counts).map(([k,v])=>k+": "+v).join("\n")+"\nSHA-256: "+b.sha256;link.href="https://drive.google.com/file/d/"+encodeURIComponent(b.id)+"/view";link.hidden=false;
 }catch(e){msg.textContent=e.message}finally{p.value="";c.value="";btn.disabled=false}
});
$("sheetButton").addEventListener("click",async ()=>{
 const btn=$("sheetButton"),msg=$("sheetMessage"),link=$("sheetFile");
 if(!$("confirmPrivate").checked){msg.textContent="Vui lòng xác nhận lưu bản tra cứu riêng tư.";return}
 btn.disabled=true;link.hidden=true;msg.textContent="Đang xuất Google Sheets và đối chiếu từng ô…";
 try{const x=await call("backup-sheet",{confirmPrivate:true}),b=x.backup;
 if(!b?.verified||!b.native)throw Error("Chưa xác minh bảng tính");
 msg.textContent="Đã lưu Google Sheets và kiểm tra dữ liệu thành công.\n"+b.name+"\n"+Object.entries(b.counts).map(([k,v])=>k+": "+v).join("\n");
 link.href="https://docs.google.com/spreadsheets/d/"+encodeURIComponent(b.id)+"/edit";link.hidden=false;
 }catch(e){msg.textContent=e.message}finally{btn.disabled=false}
});
$("webDataButton").addEventListener("click",async ()=>{
 const btn=$("webDataButton"),msg=$("webDataMessage"),link=$("webDataFile");
 if(!$("confirmFullProfile").checked){msg.textContent="Cần xác nhận lưu dữ liệu cá nhân đầy đủ vào thư mục riêng.";return}
 btn.disabled=true;link.hidden=true;msg.textContent="Đang lấy dữ liệu theo mẫu XUẤT FILE và đối chiếu từng ô…";
 try{const x=await call("backup-web-data",{confirmPrivate:true,confirmFullProfile:true}),b=x.backup;
 if(!b?.verified||!b.native)throw Error("Chưa xác minh DATA");
 msg.textContent="Đã lưu DATA theo mẫu trên web.\n"+b.name+"\nSố học viên: "+b.counts["DATA HỌC VIÊN"];
 link.href="https://docs.google.com/spreadsheets/d/"+encodeURIComponent(b.id)+"/edit";link.hidden=false;
 }catch(e){msg.textContent=e.message}finally{btn.disabled=false}
});
async function loadAuto(){
 const x=await call("auto-status"),a=x.auto;
 if(!a){$("autoState").textContent="Chưa thiết lập bộ lập lịch.";return}
 $("autoState").textContent=(a.enabled?"Đã bật đồng bộ mỗi 5 phút":"Đang tạm dừng")+"\nKiểm tra gần nhất: "+(a.last_checked?new Date(a.last_checked).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}):"Chưa chạy")+"\nLần thành công: "+(a.last_success?new Date(a.last_success).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}):"Chưa có")+"\nSố học viên: "+(a.student_count??"—")+(a.last_error?"\nLần chạy gần nhất chưa thành công.":"");
 $("autoRetention").checked=a.retention_enabled===true;
 for(const [key,id] of [["latest_file_id","autoLatest"],["daily_file_id","autoDaily"]]){const link=$(id);link.hidden=!a[key];if(a[key])link.href="https://docs.google.com/spreadsheets/d/"+encodeURIComponent(a[key])+"/edit"}
}
async function setAuto(enabled){
 const msg=$("autoMessage"),on=$("autoEnable"),off=$("autoDisable");
 if(enabled&&!$("autoConsent").checked){msg.textContent="Vui lòng xác nhận phạm vi dữ liệu tự động.";return}
 on.disabled=off.disabled=true;
 try{await call("auto-config",{enabled,confirmFullProfile:enabled&&$("autoConsent").checked,confirmRetention:enabled&&$("autoRetention").checked});msg.textContent=enabled?"Đã bật lịch. Xem trạng thái lần chạy tại đây.":"Đã tạm dừng lịch mới.";await loadAuto()}catch(e){msg.textContent=e.message}finally{on.disabled=off.disabled=false}
}
$("autoEnable").addEventListener("click",()=>setAuto(true));$("autoDisable").addEventListener("click",()=>setAuto(false));
load();

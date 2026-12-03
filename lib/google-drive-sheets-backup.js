import ExcelJS from "exceljs";
import {randomBytes} from "node:crypto";
export const SPECS=[
  {
    "key": "students",
    "title": "HỌC VIÊN",
    "cols": [
      "id",
      "student_code",
      "owner_id",
      "name",
      "date_of_birth",
      "phone",
      "license_class",
      "course",
      "profile_status",
      "online_status",
      "cabin_status",
      "dat_status",
      "graduation_status",
      "exam_status",
      "tuition_total",
      "paid",
      "created_at",
      "updated_at",
      "deleted_at",
      "training_center",
      "exam_center"
    ]
  },
  {
    "key": "app_student_payments",
    "title": "HỌC PHÍ",
    "cols": [
      "id",
      "student_id",
      "receipt_no",
      "amount",
      "payment_date",
      "payment_method",
      "created_by",
      "created_at",
      "voided_at",
      "voided_by"
    ]
  },
  {
    "key": "app_student_exam_attempts",
    "title": "THI THỬ",
    "cols": [
      "id",
      "student_id",
      "license_class",
      "score",
      "total",
      "passed",
      "critical_correct",
      "elapsed_seconds",
      "submitted_at",
      "recovered_from_notification",
      "client_completed_at"
    ]
  },
  {
    "key": "student_exam_schedule_attempts",
    "title": "LỊCH THI",
    "cols": [
      "id",
      "student_id",
      "exam_type",
      "attempt_no",
      "starts_at",
      "location",
      "result",
      "failed_parts",
      "created_by",
      "created_at",
      "updated_at"
    ]
  },
  {
    "key": "student_training_sessions",
    "title": "LỊCH HỌC",
    "cols": [
      "id",
      "student_id",
      "session_type",
      "starts_at",
      "location",
      "created_at",
      "updated_at",
      "slot_id",
      "instructor_name",
      "duration_minutes",
      "slot_segment_index"
    ]
  },
  {
    "key": "student_training_requests",
    "title": "YÊU CẦU HỌC",
    "cols": [
      "id",
      "student_id",
      "request_type",
      "requested_at",
      "status",
      "approved_session_id",
      "created_at",
      "updated_at",
      "reviewed_at",
      "slot_id",
      "slot_segment_index",
      "slot_segment_minutes"
    ]
  },
  {
    "key": "training_slots",
    "title": "CA HỌC",
    "cols": [
      "id",
      "session_type",
      "starts_at",
      "duration_minutes",
      "location",
      "instructor_name",
      "vehicle_plate",
      "capacity",
      "status",
      "created_at",
      "updated_at",
      "allowed_student_ids",
      "split_enabled"
    ]
  },
  {
    "key": "app_attendance_records",
    "title": "ĐIỂM DANH",
    "cols": [
      "id",
      "student_id",
      "session_date",
      "session_type",
      "status",
      "started_at",
      "ended_at",
      "actual_minutes",
      "created_by",
      "created_at",
      "updated_at",
      "training_session_id",
      "student_checkin_at",
      "review_status",
      "reviewed_by",
      "reviewed_at",
      "attendance_source"
    ]
  },
  {
    "key": "app_student_theory_progress",
    "title": "TIẾN ĐỘ",
    "cols": [
      "student_id",
      "answered_count",
      "correct_count",
      "wrong_count",
      "bookmarks_count",
      "last_question_id",
      "last_activity",
      "created_at",
      "updated_at"
    ]
  },
  {
    "key": "new_student_registrations",
    "title": "ĐĂNG KÝ MỚI",
    "cols": [
      "id",
      "registration_code",
      "full_name",
      "phone",
      "license_class",
      "date_of_birth",
      "area",
      "preferred_start_date",
      "preferred_contact_time",
      "consultation_channel",
      "learning_history",
      "status",
      "created_at",
      "updated_at"
    ]
  },
  {
    "key": "driving_refresh_registrations",
    "title": "ĐĂNG KÝ BỔ TÚC",
    "cols": [
      "id",
      "registration_code",
      "full_name",
      "phone",
      "license_status",
      "transmission",
      "preferred_date",
      "preferred_time",
      "area",
      "status",
      "contacted_at",
      "scheduled_at",
      "completed_at",
      "created_at",
      "updated_at",
      "duration_hours",
      "service_type",
      "training_package",
      "vehicle_hourly_rate",
      "track_hourly_rate",
      "base_hourly_rate",
      "weekend_surcharge_per_hour",
      "estimated_total"
    ]
  },
  {
    "key": "app_public_theory_exam_attempts",
    "title": "THI THỬ CÔNG KHAI",
    "cols": [
      "id",
      "account_id",
      "license_class",
      "score",
      "total",
      "passed",
      "critical_correct",
      "elapsed_seconds",
      "submitted_at",
      "client_completed_at"
    ]
  },
  {
    "key": "app_public_theory_progress",
    "title": "TIẾN ĐỘ CÔNG KHAI",
    "cols": [
      "account_id",
      "answered_count",
      "correct_count",
      "wrong_count",
      "bookmarks_count",
      "last_question_id",
      "last_activity",
      "created_at",
      "updated_at"
    ]
  },
  {
    "key": "app_simulation_exam_attempts",
    "title": "THI MÔ PHỎNG",
    "cols": [
      "id",
      "account_id",
      "score",
      "total",
      "passed",
      "scenario_ids",
      "scenario_scores",
      "elapsed_seconds",
      "submitted_at"
    ]
  },
  {
    "key": "app_simulation_progress",
    "title": "TIẾN ĐỘ MÔ PHỎNG",
    "cols": [
      "account_id",
      "completed_count",
      "mastered_count",
      "total_attempts",
      "last_scenario_id",
      "last_activity",
      "created_at",
      "updated_at"
    ]
  },
  {
    "key": "app_notifications",
    "title": "THÔNG BÁO",
    "cols": [
      "id",
      "recipient_kind",
      "recipient_id",
      "category",
      "tone",
      "event_at",
      "read_at",
      "created_at",
      "push_delivery_state",
      "push_delivery_at",
      "push_delivered_count",
      "push_failed_count"
    ]
  },
  {
    "key": "app_training_hour_targets",
    "title": "ĐỊNH MỨC GIỜ HỌC",
    "cols": [
      "license_class",
      "session_type",
      "required_minutes",
      "updated_by",
      "updated_at"
    ]
  },
  {
    "key": "app_tuition_config",
    "title": "CẤU HÌNH HỌC PHÍ",
    "cols": [
      "license_class",
      "tuition",
      "fees",
      "promotion_title",
      "promotion_description",
      "discount_amount",
      "promotion_end",
      "active",
      "updated_at",
      "updated_by"
    ]
  },
  {
    "key": "app_student_accounts",
    "title": "TÀI KHOẢN HỌC VIÊN",
    "cols": [
      "id",
      "student_id",
      "account_type",
      "active",
      "force_change_password",
      "created_at",
      "updated_at",
      "last_login_at"
    ]
  },
  {
    "key": "app_users",
    "title": "PHÂN QUYỀN",
    "cols": [
      "id",
      "role",
      "active",
      "force_change_password",
      "created_at",
      "updated_at",
      "deleted_at"
    ]
  },
  {
    "key": "app_student_profile_changes",
    "title": "LỊCH SỬ HỒ SƠ",
    "cols": [
      "id",
      "student_id",
      "student_code",
      "reviewed_at",
      "reviewed_by",
      "created_at"
    ]
  }
];
const LABELS={"id":"ID","student_id":"ID học viên","student_code":"Mã học viên","owner_id":"ID quản lý","name":"Họ và tên","date_of_birth":"Ngày sinh","phone":"Điện thoại","license_class":"Hạng bằng","course":"Khóa học","profile_status":"Hồ sơ","online_status":"Online","cabin_status":"Cabin","dat_status":"DAT","graduation_status":"Tốt nghiệp","exam_status":"Sát hạch","tuition_total":"Tổng học phí","paid":"Đã đóng","training_center":"Trung tâm đào tạo","exam_center":"Trung tâm sát hạch","receipt_no":"Số biên lai","amount":"Số tiền (đ)","payment_date":"Ngày thu","payment_method":"Phương thức","score":"Điểm","total":"Điểm tối đa","passed":"Đạt","critical_correct":"Đúng điểm liệt","elapsed_seconds":"Số giây","exam_type":"Loại kỳ thi","attempt_no":"Lần thi","starts_at":"Bắt đầu (UTC)","location":"Địa điểm","result":"Kết quả","failed_parts":"Phần chưa đạt","session_type":"Loại buổi học","slot_id":"ID ca học","instructor_name":"Giáo viên","duration_minutes":"Số phút","request_type":"Loại yêu cầu","status":"Trạng thái","session_date":"Ngày học","vehicle_plate":"Biển số xe","capacity":"Số chỗ","actual_minutes":"Phút thực tế","review_status":"Trạng thái duyệt","answered_count":"Đã trả lời","correct_count":"Số câu đúng","wrong_count":"Số câu sai","bookmarks_count":"Đánh dấu","last_question_id":"Câu gần nhất","created_at":"Ngày tạo (UTC)","updated_at":"Cập nhật (UTC)","submitted_at":"Nộp bài (UTC)","deleted_at":"Xóa lúc (UTC)","last_activity":"Hoạt động cuối (UTC)","registration_code":"Mã đăng ký","full_name":"Họ và tên","area":"Khu vực","preferred_start_date":"Ngày dự kiến học","preferred_contact_time":"Khung giờ liên hệ","consultation_channel":"Kênh tư vấn","learning_history":"Lịch sử học","license_status":"Tình trạng bằng","transmission":"Hộp số","preferred_date":"Ngày mong muốn","preferred_time":"Giờ mong muốn","duration_hours":"Số giờ","service_type":"Loại dịch vụ","training_package":"Gói đào tạo","vehicle_hourly_rate":"Giá xe/giờ","track_hourly_rate":"Giá sân/giờ","base_hourly_rate":"Giá cơ bản/giờ","weekend_surcharge_per_hour":"Phụ thu cuối tuần/giờ","estimated_total":"Tổng dự kiến","account_id":"ID tài khoản","scenario_ids":"Mã tình huống","scenario_scores":"Điểm tình huống","completed_count":"Đã hoàn thành","mastered_count":"Thành thạo","total_attempts":"Lượt thực hành","last_scenario_id":"Tình huống gần nhất","recipient_kind":"Loại người nhận","recipient_id":"ID người nhận","category":"Nhóm thông báo","tone":"Mức độ","event_at":"Sự kiện (UTC)","read_at":"Đọc lúc (UTC)","push_delivery_state":"Trạng thái gửi","push_delivery_at":"Gửi lúc (UTC)","push_delivered_count":"Gửi thành công","push_failed_count":"Gửi lỗi","required_minutes":"Số phút yêu cầu","tuition":"Học phí (đ)","fees":"Các khoản phí","promotion_title":"Tên ưu đãi","promotion_description":"Mô tả ưu đãi","discount_amount":"Mức giảm (đ)","promotion_end":"Hết ưu đãi","active":"Hoạt động","account_type":"Loại tài khoản","role":"Vai trò","force_change_password":"Yêu cầu đổi mật khẩu","last_login_at":"Đăng nhập gần nhất (UTC)","reviewed_at":"Duyệt lúc (UTC)"};

const XLSX="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",NATIVE="application/vnd.google-apps.spreadsheet",DRIVE="https://www.googleapis.com/drive/v3";
function value(v){if(v==null)return "";if(typeof v==="number"){if(!Number.isFinite(v)||(Number.isInteger(v)&&!Number.isSafeInteger(v)))throw Error("invalid number");return v}if(typeof v==="string"||typeof v==="boolean")return v;return JSON.stringify(v)}
export function matrices(s){
 if(s?.version!==1||s.scope!=="business-v2"||!s.tables||!s.captured_at)throw Error("invalid snapshot");
 const rows=SPECS.map(t=>{const data=s.tables[t.key];if(!Array.isArray(data))throw Error("missing table");return {...t,count:data.length,values:[t.cols.map(k=>LABELS[k]||k),...data.map(r=>t.cols.map(k=>value(r[k])))]}});
 if(!rows[0].count)throw Error("empty student snapshot");
 return [{title:"TỔNG QUAN",values:[["HỌC LÁI XE CÙNG ĐẠT","SAO LƯU TRA CỨU"],["Thời điểm chụp (UTC)",String(s.captured_at)],["Nguồn","Supabase - chỉ đọc"],["Phạm vi","21 nhóm nghiệp vụ; không phải bản phục hồi toàn bộ"],["Bảo mật","Chỉ chủ sở hữu; không có mật khẩu mã hóa riêng"],["Nhóm dữ liệu","Số bản ghi"],...rows.map(t=>[t.title,t.count]),["TỔNG CỘNG",rows.reduce((a,t)=>a+t.count,0)]]},...rows];
}
export async function buildWorkbook(s){
 const sheets=matrices(s),wb=new ExcelJS.Workbook();wb.creator="HỌC LÁI XE CÙNG ĐẠT";
 for(const t of sheets){
 const ws=wb.addWorksheet(t.title,{views:[{state:"frozen",ySplit:1}]});ws.addRows(t.values);
 for(let i=1;i<=t.values[0].length;i++){
 const k=t.cols?.[i-1]||"";ws.getColumn(i).width=t.key?(/name|location|center/.test(k)?32:/_at$|date|activity/.test(k)?30:/^id$|_id$|_by$/.test(k)?25:Math.max(16,Math.min(28,t.values[0][i-1].length+4))):(i===1?34:78);
 if(/phone|student_code|receipt_no/.test(k))ws.getColumn(i).numFmt="@";
 if(/^(amount|paid|tuition_total)$/.test(k))ws.getColumn(i).numFmt="#,##0";
 }
 for(let ri=2;ri<=t.values.length;ri++)for(let ci=1;ci<=t.values[ri-1].length;ci++)if(typeof t.values[ri-1][ci-1]==="string")ws.getCell(ri,ci).numFmt="@";
 const h=ws.getRow(1);h.height=28;h.font={bold:true,color:{argb:"FF202124"}};h.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFE8EAED"}};h.alignment={vertical:"middle",wrapText:true};
 if(t.key&&t.count)ws.autoFilter={from:{row:1,column:1},to:{row:t.values.length,column:t.values[0].length}};
 if(!t.key){ws.getRow(6).font={bold:true};ws.getRow(t.values.length).font={bold:true}}
 }
 const bytes=Buffer.from(await wb.xlsx.writeBuffer());if(bytes.length>5*1024*1024)throw Error("sheet too large");return {bytes,sheets};
}
function readCell(c){const v=c.value;if(v==null)return "";if(typeof v==="object"){if(Array.isArray(v.richText))return v.richText.map(t=>t.text).join("");throw Error("unexpected formula or converted cell type")}return v}
export async function verifyWorkbook(bytes,sheets){
 const wb=new ExcelJS.Workbook();await wb.xlsx.load(bytes);if(wb.worksheets.length!==sheets.length)throw Error("sheet count mismatch");
 for(const t of sheets){const ws=wb.getWorksheet(t.title);if(!ws||ws.actualRowCount!==t.values.length)throw Error("row count mismatch");for(let ri=0;ri<t.values.length;ri++)for(let ci=0;ci<t.values[ri].length;ci++)if(readCell(ws.getCell(ri+1,ci+1))!==t.values[ri][ci])throw Error("cell readback mismatch")}
 return true;
}
const privateFile=f=>f?.trashed===false&&f.shared===false&&f.ownedByMe===true&&Array.isArray(f.permissions)&&f.permissions.length===1&&f.permissions[0].type==="user"&&f.permissions[0].role==="owner";
export async function saveVerifiedSheet({snapshot,access,folderId,fetcher=fetch}){
 const prepared=await buildWorkbook(snapshot);
 return saveNativeWorkbook({prepared,access,folderId,capturedAt:snapshot.captured_at,fetcher,kind:"manual-sheet-v1"});
}
export async function saveNativeWorkbook({prepared,access,folderId,capturedAt,fetcher=fetch,kind,namePrefix,exactName,properties={}}){
 const {bytes,sheets}=prepared;await verifyWorkbook(bytes,sheets);
 const get=async(url,opts={})=>{const res=await fetcher(url,{...opts,signal:AbortSignal.timeout(20000),headers:{Authorization:"Bearer "+access,...opts.headers}});if(!res.ok){const e=new Error("drive "+res.status);e.upstreamStatus=res.status;throw e}return res};
 const fields="id,name,mimeType,parents,trashed,shared,ownedByMe,permissions(type,role),webViewLink";
 const folder=await (await get(DRIVE+"/files/"+encodeURIComponent(folderId)+"?fields="+encodeURIComponent(fields))).json();
 if(folder.id!==folderId||folder.mimeType!=="application/vnd.google-apps.folder"||!privateFile(folder))throw Error("folder not private");
 const date=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date(capturedAt)).replace(/\//g,"-");
 const name=exactName||(namePrefix||"BACKUP_"+date+"_THU")+"_"+randomBytes(5).toString("hex"),pending="CHUA_XAC_MINH_"+name,boundary="hv_"+randomBytes(20).toString("hex");
 const meta={name:pending,parents:[folderId],mimeType:NATIVE,appProperties:{...properties,hv_backup_role:kind,hv_verified:"no"}};
 const body=Buffer.concat([Buffer.from("--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(meta)+"\r\n--"+boundary+"\r\nContent-Type: "+XLSX+"\r\n\r\n"),bytes,Buffer.from("\r\n--"+boundary+"--\r\n")]);
 const created=await (await get("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&ignoreDefaultVisibility=true&fields="+encodeURIComponent(fields),{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body})).json();
 if(!created.id||created.name!==pending||created.mimeType!==NATIVE||!created.parents?.includes(folderId)||!privateFile(created))throw Error("unsafe sheet metadata");
 const exported=Buffer.from(await (await get(DRIVE+"/files/"+encodeURIComponent(created.id)+"/export?mimeType="+encodeURIComponent(XLSX))).arrayBuffer());
 if(exported.length>10*1024*1024)throw Error("export too large");await verifyWorkbook(exported,sheets);
 const final=await (await get(DRIVE+"/files/"+encodeURIComponent(created.id)+"?fields="+encodeURIComponent(fields),{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,appProperties:{...properties,hv_backup_role:kind,hv_verified:"yes"}})})).json();
 if(final.id!==created.id||final.name!==name||final.mimeType!==NATIVE||!final.parents?.includes(folderId)||!privateFile(final))throw Error("final metadata mismatch");
 return {id:created.id,name,verified:true,native:true,capturedAt,counts:Object.fromEntries(sheets.filter(t=>t.key).map(t=>[t.title,t.count]))};
}

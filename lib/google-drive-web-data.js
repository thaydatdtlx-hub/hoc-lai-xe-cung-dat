import ExcelJS from "exceljs";
import {parseScheduleFromNotes,stripScheduleFromNotes} from "../schedule-data.js";
import {saveNativeWorkbook,verifyWorkbook} from "./google-drive-sheets-backup.js";
export const WEB_HEADERS=["Mã học viên","Họ và tên","Ngày sinh","CCCD","Điện thoại","Địa chỉ","Hạng","Khóa","Hồ sơ","Lý thuyết online","Bắt đầu lý thuyết online","Kết thúc lý thuyết online","Cabin","DAT","Bắt đầu DAT số tự động","Kết thúc DAT số tự động","Bắt đầu DAT số cơ khí","Kết thúc DAT số cơ khí","Thi tốt nghiệp","Thi sát hạch","Tổng học phí","Đã thu","Còn lại","Tài khoản","Ghi chú"];
const WIDTHS=[14,24,13,16,15,28,16,16,18,20,22,22,18,18,22,22,22,22,20,22,16,16,16,16,28];

const dateFmt=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"});
const clockFmt=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const asText=v=>v==null?"":String(v);
const nonnegative=v=>Math.max(0,Number(v)||0);
function day(v){if(!v)return "";const m=String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return m[3]+"/"+m[2]+"/"+m[1];const d=new Date(v);return Number.isNaN(+d)?String(v):dateFmt.format(d).split("-").reverse().join("/")}
function datetime(v){if(!v)return "";const str=String(v),m=str.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);if(m)return m[3]+"/"+m[2]+"/"+m[1]+" "+m[4]+":"+m[5];const d=new Date(v);return Number.isNaN(+d)?str:clockFmt.format(d).replace(",","")}
export function webDataMatrices(students,capturedAt){
 if(!Array.isArray(students)||students.some(s=>!s||typeof s!=="object"||!s.id||!Object.hasOwn(s,"cccd")||!Object.hasOwn(s,"address")||!Object.hasOwn(s,"notes")||!Object.hasOwn(s,"owner_username")))throw Error("incomplete web student export source");
 const list=students.filter(s=>!s.deleted_at);
 const values=[WEB_HEADERS,...list.map(s=>{const dates=parseScheduleFromNotes(s.notes)?.dates||{};return [s.student_code,s.name,s.date_of_birth,s.cccd,s.phone,s.address,s.license_class,s.course,s.profile_status,s.online_status,day(dates.online_start),day(dates.online_end),s.cabin_status,s.dat_status,datetime(dates.dat_auto_start),datetime(dates.dat_auto_end),datetime(dates.dat_manual_start),datetime(dates.dat_manual_end),s.graduation_status,s.exam_status].map(asText).concat([nonnegative(s.tuition_total),nonnegative(s.paid),Math.max(0,(Number(s.tuition_total)||0)-(Number(s.paid)||0)),asText(s.owner_username),stripScheduleFromNotes(s.notes)])})];
 const totals=list.reduce((a,s)=>{a.total+=nonnegative(s.tuition_total);a.paid+=nonnegative(s.paid);const debt=Math.max(0,(Number(s.tuition_total)||0)-(Number(s.paid)||0));a.debt+=debt;if(debt>0)a.debtCount++;return a},{total:0,paid:0,debt:0,debtCount:0});
 return [{title:"DATA HỌC VIÊN",key:"web_students",count:list.length,values},{title:"TỔNG HỢP",values:[["TỔNG HỢP TÀI CHÍNH","GIÁ TRỊ"],["Phạm vi","Toàn bộ học viên"],["Số học viên",list.length],["Tổng tiền học phí",totals.total],["Số tiền đã đóng",totals.paid],["Số tiền học phí còn nợ",totals.debt],["Số học viên còn nợ",totals.debtCount],["Ngày xuất dữ liệu",dateFmt.format(new Date(capturedAt))]]}];
}
export async function buildWebDataWorkbook(students,capturedAt){
 const sheets=webDataMatrices(students,capturedAt),wb=new ExcelJS.Workbook();wb.creator="Hệ thống quản lý học viên HỌC LÁI XE CÙNG ĐẠT";wb.title="DATA học viên HỌC LÁI XE CÙNG ĐẠT";wb.subject="Dữ liệu quản lý học viên lái xe";
 for(const t of sheets){
  const ws=wb.addWorksheet(t.title,{views:[{state:"frozen",ySplit:1,activeCell:"A2"}]});ws.addRows(t.values);
  (t.key?WIDTHS:[30,24]).forEach((w,i)=>ws.getColumn(i+1).width=w);
  const header=ws.getRow(1);header.height=25;header.font={bold:true,color:{argb:"FFFFFFFF"}};header.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF155FAF"}};header.alignment={vertical:"middle",horizontal:"center",wrapText:true};
  if(t.key){if(t.count)ws.autoFilter={from:"A1",to:"Y"+t.values.length};for(let ri=2;ri<=t.values.length;ri++){for(let ci=1;ci<=25;ci++)if(typeof t.values[ri-1][ci-1]==="string")ws.getCell(ri,ci).numFmt="@";for(const col of ["U","V","W"])ws.getCell(col+ri).numFmt="#,##0 [$₫-vi-VN]"}}
  else{for(const ri of [4,5,6])ws.getCell("B"+ri).numFmt="#,##0 [$₫-vi-VN]";ws.getCell("B8").numFmt="@"}
 }
 const bytes=Buffer.from(await wb.xlsx.writeBuffer());if(bytes.length>5*1024*1024)throw Error("sheet too large");await verifyWorkbook(bytes,sheets);return {bytes,sheets};
}
export async function saveWebDataSheet({students,access,folderId,capturedAt=new Date().toISOString(),fetcher=fetch}){
 const prepared=await buildWebDataWorkbook(students,capturedAt);
 return saveNativeWorkbook({prepared,access,folderId,capturedAt,fetcher,kind:"web-data-v1",namePrefix:"DATA-hoc-vien-"+dateFmt.format(new Date(capturedAt))});
}

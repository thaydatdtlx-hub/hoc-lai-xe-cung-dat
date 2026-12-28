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
// The same A4 vector artwork is used for on-screen preview, browser printing and PDF.
// Explicit vector paths draw every grid line, including empty answer cells.
export const A4={width:210,height:297};
const font='"Times New Roman", "Liberation Serif", "Noto Serif", serif';
let measureContext;
function textWidth(value,size,bold){
  try{
    measureContext??=document.createElement("canvas").getContext("2d");
    measureContext.font=(bold?"bold ":"")+size*96/25.4+"px "+font;
    return measureContext.measureText(value).width*25.4/96;
  }catch{return Array.from(value).length*size*.53;}
}
function svgText(x,y,value,{size=3.7,bold=false,anchor="start",maxWidth=0,italic=false,underline=false}={}){
  const str=String(value??"—").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"").replace(/\s+/g," ").trim()||"—";
  const width=textWidth(str,size,bold);
  const fit=maxWidth&&width>maxWidth?' textLength="'+maxWidth+'" lengthAdjust="spacingAndGlyphs"':"";
  return '<text x="'+x+'" y="'+y+'" font-size="'+size+'" font-weight="'+(bold?"700":"400")+'" text-anchor="'+anchor+'"'+(italic?' font-style="italic"':"")+(underline?' text-decoration="underline"':"")+fit+'>'+esc(str)+'</text>';
}
function linesFor(value,width,size,bold,maxLines=2){
  const words=String(value||"—").replace(/\s+/g," ").trim().split(" ");
  const lines=[];let line="";
  for(const word of words){let next=line?line+" "+word:word;
    if(line&&textWidth(next,size,bold)>width&&lines.length<maxLines-1){lines.push(line);line=word;}else line=next;
  }
  if(line)lines.push(line);return lines;
}
const line=(x1,y1,x2,y2,stroke=.32)=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="#000" stroke-width="'+stroke+'" />';
const rect=(x,y,w,h,stroke=.35)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="none" stroke="#000" stroke-width="'+stroke+'" />';
function grid(questions,y){
  const x=10,w=190,label=17,option=9,cell=(w-label-option)/questions.length,row=6.8;
  let html='<g class="answer-grid" data-question-count="'+questions.length+'">'+rect(x,y,w,row*5,.48);
  for(let i=1;i<=4;i++)html+=line(i===1?x:x+label,y+i*row,x+w,y+i*row);
  html+=line(x+label,y+row,x+label,y+row*5)+line(x+label+option,y,x+label+option,y+row*5);
  for(let i=1;i<questions.length;i++)html+=line(x+label+option+cell*i,y,x+label+option+cell*i,y+5*row);
  html+=svgText(x+(label+option)/2,y+4.7,"Câu hỏi",{size:3.4,bold:true,anchor:"middle"});
  html+=svgText(x+label/2,y+3.25*row,"Trả lời",{size:3.3,bold:true,anchor:"middle"});
  questions.forEach((q,i)=>{const cx=x+label+option+cell*(i+.5);
    html+=svgText(cx,y+4.7,String(q.position)+(q.critical?"*":""),{size:3.5,bold:true,anchor:"middle"});
    for(let a=1;a<=4;a++){const mark=answerMark(q,a);if(mark)html+=svgText(cx,y+a*row+4.7,mark,{size:3.6,anchor:"middle",bold:mark!=="X"});}
  });
  for(let a=1;a<=4;a++)html+=svgText(x+label+option/2,y+a*row+4.7,a,{size:3.5,anchor:"middle"});
  return html+'</g>';
}
export function renderCourseExamPrintSvg(input){
  const r=validatePrintRecord(input),photo=safePhoto(r.photo_data);
  const unanswered=r.questions.filter(q=>q.selected===null).length,wrong=r.questions.length-r.score-unanswered;
  const text=svgText;let svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 210 297" width="210mm" height="297mm" role="img" aria-label="Biên bản kiểm tra lý thuyết khổ A4" font-family="Times New Roman, Liberation Serif, Noto Serif, serif" fill="#000"><title>Biên bản kiểm tra lý thuyết</title><rect width="210" height="297" fill="#fff"/>';
  svg+=text(55,15,"HỌC LÁI XE CÙNG ĐẠT",{size:4.1,bold:true,anchor:"middle"})+text(55,21,"BỘ PHẬN ĐÀO TẠO",{size:3.6,bold:true,anchor:"middle",underline:true});
  svg+=text(155,15,"ĐỢT KIỂM TRA KHÓA HỌC",{size:4.1,bold:true,anchor:"middle"})+text(155,21,"Phiếu kết quả nội bộ",{size:3.6,anchor:"middle"});
  svg+=text(105,33,"BIÊN BẢN KIỂM TRA LÝ THUYẾT",{size:5.5,bold:true,anchor:"middle",maxWidth:190});
  const left=[["Họ và tên:",String(r.student_name||"").toLocaleUpperCase("vi-VN")],["Ngày sinh:",formatDate(r.date_of_birth)],["Số định danh:",r.cccd],["Hạng:",r.license],["Mã học viên:",r.student_code]];
  let y=44;
  for(const [label,value] of left){
    svg+=text(10,y,label,{size:3.6});
    const ls=linesFor(value,48,3.6,true,label==="Họ và tên:"?2:1);
    ls.forEach((s,i)=>svg+=text(37,y+i*4.6,s,{size:3.6,bold:true,maxWidth:48}));
    y+=Math.max(7,ls.length*4.6+2);
  }
  y=44;
  for(const [label,value] of [["Khóa học:",r.course],["Đợt kiểm tra:",r.title],["Ngày kiểm tra:",formatDate(r.started_at)],["Bắt đầu:",formatTimestamp(r.started_at)],["Kết thúc:",formatTimestamp(r.submitted_at)],["Lần kiểm tra:",String(r.attempt_no??1)+" (trong đợt)"]]){
    const isTitle=label==="Đợt kiểm tra:";
    svg+=text(89,y,label,{size:3.6});
    if(isTitle){const ls=linesFor(value,76,3.6,true,2);ls.forEach((s,i)=>svg+=text(89,y+4.6+i*4.6,s,{size:3.6,bold:true,maxWidth:76}));y+=4.6*ls.length+6.3;}
    else{svg+=text(119,y,value||"—",{size:3.6,bold:true,maxWidth:47});y+=7;}
  }
  svg+=rect(170,40,30,40);
  if(photo)svg+='<image x="170.5" y="40.5" width="29" height="39" preserveAspectRatio="xMidYMid meet" xlink:href="'+esc(photo)+'"/>';
  else svg+=text(185,58,"Chưa có ảnh",{size:3.15,anchor:"middle"})+text(185,63,"hồ sơ",{size:3.15,anchor:"middle"});
  // 3 blocks for C1, 2 for other classes. Leave generous signing space.
  y=99;
  for(let i=0;i<r.questions.length;i+=15){svg+=grid(r.questions.slice(i,i+15),y);y+=37.5;}
  y+=2;
  svg+=text(10,y,"Chú thích: X: trả lời đúng · S: lựa chọn sai · Đ: đáp án đúng của câu sai hoặc bỏ trống · *: câu điểm liệt.",{size:3.05,maxWidth:190});
  y+=8;
  svg+=text(10,y,"Kết luận:",{bold:true,size:4});
  y+=7;
  svg+=text(10,y,"Số điểm đạt được:",{size:4})+text(51,y,r.score+"/"+r.rules.count,{size:4.7,bold:true})+text(77,y,"(Đúng "+r.score+" · Sai "+wrong+" · Bỏ trống "+unanswered+")",{size:3.6});
  y+=6;
  svg+=text(10,y,"Câu điểm liệt: "+(r.critical_correct?"Đúng":"Sai hoặc bỏ trống")+" · Ngưỡng đạt: "+r.rules.pass+"/"+r.rules.count,{size:3.6});
  y+=8;
  svg+=text(10,y,"Đạt",{size:4,bold:true})+rect(23,y-5,6,6,.4)+(r.passed?text(26,y-.6,"X",{size:4,bold:true,anchor:"middle"}):"");
  svg+=text(40,y,"Không đạt",{size:4,bold:true})+rect(68,y-5,6,6,.4)+(!r.passed?text(71,y-.6,"X",{size:4,bold:true,anchor:"middle"}):"");
  y+=10;
  svg+=text(55,y,"Người coi kiểm tra ký xác nhận",{size:3.8,bold:true,anchor:"middle",maxWidth:90})+text(155,y,"Học viên ký xác nhận kết quả",{size:3.8,bold:true,anchor:"middle",maxWidth:90});
  svg+=text(55,y+5,"(Ký, ghi rõ họ tên)",{size:3.3,italic:true,anchor:"middle"})+text(155,y+5,"(Ký, ghi rõ họ tên)",{size:3.3,italic:true,anchor:"middle"});
  svg+=line(10,282,200,282,.22)+text(105,286.6,"Biên bản kiểm tra nội bộ của HỌC LÁI XE CÙNG ĐẠT — không phải biên bản sát hạch chính thức.",{size:3.0,anchor:"middle",maxWidth:190});
  return svg+"</svg>";
}
export function courseExamPrintPath(roundId,studentId){
  return "/bien-ban-kiem-tra.html#"+new URLSearchParams({round:roundId,student:studentId});
}
export function openCourseExamPrint(roundId,studentId){
  window.location.assign(courseExamPrintPath(roundId,studentId));
}
// Encode a high-resolution JPEG of the exact preview into a one-page A4 PDF.
// The binary xref uses actual byte offsets, not JS string character counts.
export function jpegToA4Pdf(jpeg,width,height){
  if(!(jpeg instanceof Uint8Array)||jpeg[0]!==255||jpeg[1]!==216||!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0)throw Error("Không thể tạo dữ liệu PDF.");
  const enc=new TextEncoder(),chunks=[],offsets=[0];let length=0;
  const add=v=>{const b=typeof v==="string"?enc.encode(v):v;chunks.push(b);length+=b.byteLength;};
  const object=(n,body)=>{offsets[n]=length;add(n+" 0 obj\n");add(body);add("\nendobj\n");};
  add("%PDF-1.4\n");
  object(1,"<< /Type /Catalog /Pages 2 0 R >>");
  object(2,"<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(3,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>");
  offsets[4]=length;add("4 0 obj\n<< /Type /XObject /Subtype /Image /Width "+width+" /Height "+height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+jpeg.length+" >>\nstream\n");add(jpeg);add("\nendstream\nendobj\n");
  const draw="q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n";
  object(5,"<< /Length "+draw.length+" >>\nstream\n"+draw+"endstream");
  const xref=length;add("xref\n0 6\n0000000000 65535 f \n");for(let i=1;i<=5;i++)add(String(offsets[i]).padStart(10,"0")+" 00000 n \n");
  add("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
  const bytes=new Uint8Array(length);let at=0;for(const b of chunks){bytes.set(b,at);at+=b.length;}return bytes;
}
export async function renderCourseExamCanvas(svg){
  const url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml;charset=utf-8"}));
  try{
    const img=new Image();
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("Không thể tạo ảnh biên bản."));img.src=url;});
    const canvas=document.createElement("canvas");canvas.width=2480;canvas.height=3508;
    const ctx=canvas.getContext("2d");if(!ctx)throw Error("Thiết bị chưa hỗ trợ xuất biên bản.");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas;
  } finally{URL.revokeObjectURL(url);}
}

function canvasBlob(canvas,type,quality){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?.size&&blob.type===type?resolve(blob):reject(Error("Không thể tạo tệp "+type.split("/").pop().toUpperCase()+".")),type,quality));
}
export async function makeCourseExamPdf(canvas){
  const jpeg=await canvasBlob(canvas,"image/jpeg",.98);
  return new Blob([jpegToA4Pdf(new Uint8Array(await jpeg.arrayBuffer()),canvas.width,canvas.height)],{type:"application/pdf"});
}
export function makeCourseExamPng(canvas){
  return canvasBlob(canvas,"image/png");
}

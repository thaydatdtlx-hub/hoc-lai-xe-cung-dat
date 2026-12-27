import {mountCourseExam} from "./course-exam.js";
(function previewFixture(){
 const role=new URLSearchParams(location.search).get("role")==="student"?"student":"admin";
 const now=Date.now(), ts=m=>new Date(now+m*60000).toISOString(), dates=(a,b)=>({opens_at:ts(a),closes_at:ts(b)}), people=[
 {id:"demo01",name:"Nguyễn Minh Anh",code:"HV001",course:"B-12/2026",license:"B",eligible:true},
 {id:"demo02",name:"Trần Hoàng Nam",code:"HV002",course:"B-12/2026",license:"B",eligible:true},
 {id:"demo03",name:"Lê Gia Hân",code:"HV003",course:"A1-12/2026",license:"A1",eligible:true},
 {id:"demo04",name:"Phạm Quốc Bảo",code:"HV004",course:"B-12/2026",license:"B",eligible:true},
 {id:"demo05",name:"Võ Thanh Trúc",code:"HV005",course:"C1-01/2027",license:"C1",eligible:true},
 {id:"demo06",name:"Đặng Tuấn Kiệt",code:"HV006",course:"A1-12/2026",license:"A1",eligible:false},
 {id:"demo07",name:"Bùi Hoàng Phúc",code:"HV007",course:"A-12/2026",license:"A",eligible:true},
 {id:"demo08",name:"Nguyễn Thảo Linh",code:"HV008",course:"B-12/2026",license:"B",eligible:true}];
 let rounds=[{id:"round-open",title:"Kiểm tra lý thuyết khóa B",...dates(-20,40),status:"open",total:4,submitted:2,passed:1,failed:1,absent:0},{id:"round-future",title:"Kiểm tra tổng hợp cuối khóa",...dates(60,120),status:"scheduled",total:6,submitted:0,passed:0,failed:0,absent:0}];
 let studentRounds=rounds.map(r=>({...r,student_name:people[0].name,license:"B",rules:{count:30,minutes:20,pass:27},answers:{},submitted_at:null}));
 let bank;
 async function getBank(){if(!bank)bank=await fetch("/data/600-cau-hoi-2025.json").then(r=>r.json());return bank}
 const stamp=()=>new Date().toISOString();
 const call=async(action,data)=>{
 if(action==="admin_list")return {now:stamp(),students:people,rounds};
 if(action==="student_list")return {now:stamp(),rounds:studentRounds};
 if(action==="create"){rounds.unshift({id:data.id,title:data.title,opens_at:data.opens_at,closes_at:data.closes_at,status:Date.parse(data.opens_at)<=Date.now()?"open":"scheduled",total:data.students.length,submitted:0,passed:0,failed:0,absent:0,selected:data.students});return {id:data.id,created:true}}
 if(action==="report"){const r=rounds.find(x=>x.id===data.id);const selected=r.selected?people.filter(p=>r.selected.includes(p.id)):people.slice(0,r.total);return {title:r.title,rows:selected.map((s,i)=>({...s,student_name:s.name,student_code:s.code,status:r.submitted&&i===0?"passed":r.submitted&&i===1?"failed":"open",submitted_at:r.submitted&&i<2?stamp():null,score:i===0?28:20,rules:{count:30,minutes:20,pass:27}}))}}
 const r=studentRounds.find(x=>x.id===data.id);
 if(!r||r.status==="scheduled")throw Error("Chưa đến giờ mở đề.");
 if(action==="start"&&!r.started_at){const b=await getBank();r.question_ids=[b.find(q=>q.critical).id,...b.filter(q=>!q.critical).slice(0,29).map(q=>q.id)];r.started_at=stamp();r.deadline=new Date(Date.now()+20*60000).toISOString();r.status="started";}
 if(action==="answer"&&!r.submitted_at)r.answers[data.question]=data.answer;
 if(action==="submit"&&!r.submitted_at){const b=await getBank();const items=r.question_ids.map(id=>b.find(q=>q.id===id));r.score=items.filter(q=>r.answers[q.id]===q.answer).length;r.critical_correct=items.some(q=>q.critical&&r.answers[q.id]===q.answer);r.passed=r.score>=27&&r.critical_correct;r.status=r.passed?"passed":"failed";r.submitted_at=stamp();}
 return {...r,now:stamp(),elapsed:r.started_at?Math.round((Date.now()-Date.parse(r.started_at))/1000):0};
 };
 mountCourseExam({call,role,demo:true,getQuestionBank:getBank});
})();

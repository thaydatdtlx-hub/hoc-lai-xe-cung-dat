// Optional intent classifier. Disabled by default until an approved budget and model are configured.
const WORDS=new Set("ai nao nhung cac ban hoc vien con no tien phi cong thanh toan dong nop thieu du het them chua da bao cao tong quan thong ke tinh hinh hom nay tuan toi lich thi sat hach tot nghiep lai rot dat qua trinh tien do online cabin diem danh chuyen can vang nghi ho so canh bao ly thuyet on luyen thi thu chuc mung soan gui thong bao nhac xong ket qua bao nhieu xem kiem tra danh sach doi chieu can ho tro".split(" "));
const INTENTS=new Set(["overview","daily","debt","paid","exams","retake","progress","attendance","theory","profile","warning","unknown"]);
const recent=new Map();
const SUPABASE_URL="https://pkzxkvcncipfszeukpwu.supabase.co";
const SUPABASE_KEY="sb_publishable_rrQ2fAG7ZpIKizN3-tss1w_4xPxq3Vo";
const send=(res,status,body)=>{res.setHeader("Cache-Control","no-store");return res.status(status).json(body)};
export default async function handler(req,res){
  if(req.method!=="POST")return send(res,405,{intent:"unknown"});
  if(process.env.ADMIN_ASSISTANT_GATEWAY_ENABLED!=="1"||!process.env.ADMIN_ASSISTANT_GATEWAY_MODEL)return send(res,503,{intent:"unknown",mode:"local"});
  const auth=process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN;if(!auth)return send(res,503,{intent:"unknown",mode:"local"});
  try{
    const b=typeof req.body==="string"?JSON.parse(req.body):req.body||{};
    if(typeof b.token!=="string"||b.token.length<8||b.token.length>500||typeof b.words!=="string"||b.words.length>300)return send(res,400,{intent:"unknown"});
    const words=b.words.trim().split(/\s+/);if(words.length<2||words.length>40||words.some(w=>!WORDS.has(w)))return send(res,400,{intent:"unknown"});
    const me=await fetch(SUPABASE_URL+"/rest/v1/rpc/app_me",{method:"POST",headers:{apikey:SUPABASE_KEY,"Content-Type":"application/json"},body:JSON.stringify({p_token:b.token}),signal:AbortSignal.timeout(4500)});
    if(!me.ok)return send(res,401,{intent:"unknown"});
    const account=await me.json();if(account?.role!=="admin"||!account.id)return send(res,403,{intent:"unknown"});
    // Best-effort per-instance throttling. Configure a hard project budget before enabling.
    const now=Date.now();for(const [id,stamp] of recent)if(now-stamp>60000)recent.delete(id);
    const id=String(account.id);if(recent.has(id)||recent.size>=100)return send(res,429,{intent:"unknown"});recent.set(id,now);
    const previous=["exam","debt","progress","general"].includes(b.previous)?b.previous:"general";
    const r=await fetch("https://ai-gateway.vercel.sh/v1/responses",{method:"POST",headers:{Authorization:"Bearer "+auth,"Content-Type":"application/json"},body:JSON.stringify({model:process.env.ADMIN_ASSISTANT_GATEWAY_MODEL,instructions:"Classify the Vietnamese generic words into exactly ONE intent label. Labels: overview,daily,debt,paid,exams,retake,progress,attendance,theory,profile,warning,unknown. If ambiguous, combined conditions, draft, or any requested action, return unknown. Do not answer questions or produce facts. Output only the label.",input:"Words: "+words.join(" ")+"\nPrevious topic: "+previous,max_output_tokens:256,store:false}),signal:AbortSignal.timeout(6500)});
    if(!r.ok)return send(res,503,{intent:"unknown"});
    const data=await r.json(),raw=(data.output_text||data.output?.flatMap(x=>x.content||[]).filter(x=>x.type==="output_text").map(x=>x.text).join("")||"").trim().toLowerCase();
    return send(res,200,{intent:INTENTS.has(raw)?raw:"unknown"});
  }catch{return send(res,503,{intent:"unknown"})}
}

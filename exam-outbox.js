/* Account-scoped durable submissions. Each exam uses an independent storage key
   so tabs never overwrite another exam. Only a matching server acknowledgement
   can remove a pending record. The server uses the same UUID for every retry. */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function newExamId(){
  if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID();
  const a=globalThis.crypto.getRandomValues(new Uint8Array(16));
  a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;
  const hex=Array.from(a,x=>x.toString(16).padStart(2,"0")).join("");
  return hex.slice(0,8)+"-"+hex.slice(8,12)+"-"+hex.slice(12,16)+"-"+hex.slice(16,20)+"-"+hex.slice(20);
}
export function createExamOutbox({storage,accountId,send}){
  if(!UUID.test(accountId))throw new Error("Invalid exam account");
  const prefix="hv_exam_outbox_v1:"+accountId+":";
  const memory=new Map();
  let running=null;
  function valid(row){
    return row&&UUID.test(row.id)&&row.accountId===accountId&&["A1","A","B","C1"].includes(row.examKey)&&
      Number.isInteger(row.correct)&&Number.isInteger(row.total)&&typeof row.criticalCorrect==="boolean"&&
      Number.isInteger(row.elapsed)&&typeof row.date==="string"&&Number.isFinite(Date.parse(row.date));
  }
  function pending(){
    const found=new Map(memory);
    try{
      for(let i=0;i<storage.length;i++){
        const key=storage.key(i);
        if(!key?.startsWith(prefix))continue;
        try{const row=JSON.parse(storage.getItem(key));if(valid(row)&&key===prefix+row.id)found.set(row.id,row);}catch{}
      }
    }catch{}
    return [...found.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  }
  function enqueue(result){
    const row={id:result.id,accountId,examKey:result.examKey,correct:result.correct,total:result.total,
      criticalCorrect:result.criticalCorrect,elapsed:result.elapsed,date:result.date};
    if(!valid(row))throw new Error("Invalid exam result");
    memory.set(row.id,row);
    try{storage.setItem(prefix+row.id,JSON.stringify(row));return true;}catch{return false;}
  }
  function has(id){return pending().some(row=>row.id===id)}
  function flush(){
    if(running)return running;
    running=(async()=>{
      let sent=0,lastError=null;
      for(const row of pending()){
        try{
          const ack=await send(row);
          if(String(ack?.id)!==row.id)throw new Error("Máy chủ chưa xác nhận đúng bài thi.");
          // If removal fails, keep the durable record; retry is idempotent.
          try{storage.removeItem(prefix+row.id);}catch{}
          memory.delete(row.id);
          sent++;
        }catch(error){lastError=error;break;}
      }
      return {sent,pending:pending().length,error:lastError};
    })().finally(()=>{running=null});
    return running;
  }
  return {enqueue,pending,has,flush};
}

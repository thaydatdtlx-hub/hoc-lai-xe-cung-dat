/* All results remain on the server. Pagination limits rendering, never retention. */
export function summarizeExamHistory(attempts){
  const rows=Array.isArray(attempts)?attempts:[];
  const passed=rows.filter(row=>row.passed===true).length;
  const best=rows.reduce((current,row)=>{
    const total=Number(row.total),score=Number(row.score);
    if(!Number.isFinite(score)||!Number.isFinite(total)||total<=0)return current;
    return !current||score/total>Number(current.score)/Number(current.total)?row:current;
  },null);
  return {total:rows.length,passed,failed:rows.length-passed,best,recovered:rows.filter(row=>row.recovered_from_notification===true).length};
}
export function examHistoryPage(attempts,page=1,pageSize=20){
  const rows=Array.isArray(attempts)?attempts:[];
  const size=Math.max(1,Math.min(100,Math.floor(Number(pageSize)||20)));
  const pages=Math.max(1,Math.ceil(rows.length/size));
  const current=Math.max(1,Math.min(pages,Math.floor(Number(page)||1)));
  const start=(current-1)*size,end=Math.min(start+size,rows.length);
  return {rows:rows.slice(start,end),current,pages,total:rows.length,first:rows.length?start+1:0,last:end};
}

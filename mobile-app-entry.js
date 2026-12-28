// No account or message data is put in a URL. The opaque notification ID
// must be resolved from the currently authenticated account's notification list.
const NOTICE_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const NOTICE_PARAM="hvNotice";
export function requestedNoticeId(href=globalThis.location?.href){
  try{
    const value=new URL(href).searchParams.get(NOTICE_PARAM)||"";
    return NOTICE_ID.test(value)?value.toLowerCase():"";
  }catch{return ""}
}
export function withNoticeDestination(destination,href=globalThis.location?.href){
  if(!destination)return destination;
  const id=requestedNoticeId(href);
  if(!id)return destination;
  try{
    const base=new URL(href),target=new URL(destination,base);
    if(target.origin!==base.origin||!["/","/index.html","/dang-nhap.html","/hoc-vien.html","/600-cau-hoi.html"].includes(target.pathname))return destination;
    target.searchParams.set(NOTICE_PARAM,id);
    return target.pathname+target.search+target.hash;
  }catch{return destination}
}
export function consumeRequestedNotice(href=globalThis.location?.href){
  try{
    const target=new URL(href);if(!target.searchParams.has(NOTICE_PARAM))return;
    target.searchParams.delete(NOTICE_PARAM);
    globalThis.history.replaceState(globalThis.history.state,"",target.pathname+target.search+target.hash);
  }catch{}
}
export function findOwnedNotice(rows,id){
  return NOTICE_ID.test(id||"")&&Array.isArray(rows)?rows.find(n=>String(n.server_id||"").toLowerCase()===id.toLowerCase())||null:null;
}
export function installedAppContext({referrer=globalThis.document?.referrer||"",standalone=globalThis.matchMedia?.("(display-mode: standalone)")?.matches||globalThis.navigator?.standalone===true}={}){
  return !!standalone||/^android-app:\/\/com\.hoclaixecungdat\.app(?:\.test)?(?:\/|$)/i.test(referrer);
}
export function defaultRemember({savedUser="",preference="",installed=false}={}){
  if(preference==="yes")return true;
  if(preference==="no")return false;
  return !!savedUser||!!installed;
}

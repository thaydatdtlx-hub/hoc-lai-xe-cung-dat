import {readFileSync} from "node:fs";
import {strict as assert} from "node:assert";
import {execFileSync} from "node:child_process";
import {runInNewContext} from "node:vm";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const js=read("site-color-mode.js");
const init=read("site-color-mode-init.js");
const css=read("site-color-mode.css");
const vite=read("vite.config.js");
const pkg=read("package.json");
const backup=read("public/google-drive-backup.html");
const worker=read("public/sw.js");
for(const file of ["site-color-mode.js","site-color-mode-init.js","vite.config.js","public/sw.js"]){
  execFileSync(process.execPath,["--check",new URL("../"+file,import.meta.url).pathname],{stdio:"pipe"});
}
assert(vite.includes("html=injectFixedLightMode(html);"),"All Vite pages must use fixed light");
assert(vite.includes('content="light"')&&vite.includes('id="site-color-mode-first-paint"'),"Missing first-paint light");
const firstPaint=vite.match(/<script id="site-color-mode-first-paint">([\s\S]*?)<\/script>/)?.[1];
assert(firstPaint,"Missing first-paint script");
for(const source of [js,init,firstPaint]){
  assert(!/localStorage|matchMedia|prefers-color-scheme|storage["']|createElement|fetch\s*\(/.test(source),"Appearance must not follow old preferences, device theme, or send data");
  for(const initial of ["dark","light","system"]){
    const root={style:{colorScheme:initial},setAttribute(key,value){this[key]=value},"data-hv-theme":initial};
    let removed=0,pending;
    const document={documentElement:root,readyState:"complete",querySelectorAll(selector){assert(selector.includes("site-color-control"));return [{remove(){removed++}},{remove(){removed++}}]},addEventListener(type,fn){assert.equal(type,"DOMContentLoaded");pending=fn}};
    runInNewContext(source,{document,get localStorage(){throw Error("Must not read legacy theme")},matchMedia(){throw Error("Must not read OS mode")}});
    pending?.();
    assert.equal(root["data-hv-theme"],"light");
    assert.equal(root.style.colorScheme,"only light");
    if(source===js)assert.equal(removed,2,"Cached controls must be removed");
  }
}
assert(css.includes("color-scheme:only light")&&!css.includes('data-hv-theme="dark"'),"CSS must not apply dark mode");
assert(css.includes(".site-color-control{display:none!important}"),"Cached controls must be hidden");
assert(css.includes(".mobile-app-brand strong")&&css.includes(".contact-footer__brand strong"),"Preserve responsive brand layout");
assert(!backup.includes("prefers-color-scheme")&&backup.includes("color-scheme:only light"),"Backup page must stay light");
assert(worker.includes('CACHE_NAME="hoclaixecungdat-pwa-v57"'),"PWA must refresh cached old appearance");
assert(pkg.includes("validate-color-mode.mjs"),"Build must validate fixed light");
for(const path of ["index.html","hoc-vien.html","lich-dao-tao.html","250-cau-hoi.html","600-cau-hoi.html","dang-ky-hoc-lai-xe.html"]){
  assert(/<!doctype html>/i.test(read(path)),"Unexpected HTML page: "+path);
}
// Settings dialogs once had independent theme controls. Verify they cannot re-enable dark mode
// and still preserve each account's saved accent and clock preference.
for(const [page,id,key,clockId,ownerId,accent] of [
  ["index.html","admin-appearance-script","hld.admin.appearance.v1:","asClockEnabled","accountName","#7c3aed"],
  ["hoc-vien.html","student-settings-script","hld.student.appearance.v1:","hsShowClock","studentUsername","#7c3aed"]
]){
  const html=read(page);
  assert(!/data-as-theme=|data-hs-mode=|prefers-color-scheme|hoclaixecungdat_color_mode_v1|☀ Sáng|☾ Tối/.test(html),"Retired mode remains in "+page);
  const source=html.match(new RegExp('<script id="'+id+'">([\\s\\S]*?)<\\/script>'))?.[1];
  assert(source,"Missing settings script for "+page);
  const props={},clock={checked:true,addEventListener(){}},account={textContent:"QA"};
  const dialog={querySelectorAll(){return []},addEventListener(){}};
  const owner={dataset:{asDark:"true"},style:{setProperty(k,v){props[k]=v}},classList:{contains(){return false}}};
  const document={body:owner,getElementById(name){return name===ownerId?account:name===clockId?clock:name==="app"?owner:dialog},querySelectorAll(){return []},addEventListener(){}};
  runInNewContext(source,{document,localStorage:{getItem(k){assert.equal(k,key+"QA");return JSON.stringify({accent,clock:false,theme:"dark"})}},window:{addEventListener(){}},MutationObserver:class{observe(){}},setInterval(){},Intl,Date,matchMedia(){throw Error("Do not read system theme")}});
  assert.equal(props[page==="index.html"?"--as-accent":"--hs-accent"],accent,"Saved accent must remain");
  assert.equal(clock.checked,false,"Saved clock preference must remain");
  if(page==="index.html")assert.equal(owner.dataset.asDark,undefined,"Legacy admin dark preference must be ignored");
}
console.log("PASS: cố định giao diện sáng, bỏ bộ chọn Sáng/Tối/Tự động, bỏ qua thiết lập cũ, giữ bố cục thương hiệu, cập nhật PWA.");

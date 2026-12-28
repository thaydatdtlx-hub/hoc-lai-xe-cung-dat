/* Fixed light appearance for Học lái xe cùng Đạt.
   Keep a compatibility module for cached shells; there is no theme selector. */
const root=document.documentElement;
root.setAttribute("data-hv-theme","light");
root.style.colorScheme="light";
root.style.colorScheme="only light";
function removeRetiredControls(){
  document.querySelectorAll("[data-site-color-control],.site-color-control").forEach(control=>control.remove());
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",removeRetiredControls,{once:true});
else removeRetiredControls();

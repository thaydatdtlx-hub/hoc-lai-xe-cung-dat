// Fixed light appearance. Do not read legacy device/OS preferences.
(()=>{
  const root=document.documentElement;
  root.setAttribute("data-hv-theme","light");
  root.style.colorScheme="light";
  root.style.colorScheme="only light";
})();

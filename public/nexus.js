/* Shared navigation only. The page continues to own its data, actions and exports. */
(()=>{
'use strict';
const html=document.documentElement, body=document.body, page=document.currentScript.dataset.page;
const groups=[
 ['شبکه',[
 ['index','نمای کلی','M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z'],
 ['network-ops','مرکز عملیات','M4 3h16v7H4zM4 14h16v7H4zM7 6.5h1m-1 11h1'],
 ['dashboard','دفترکل','M5 3h14v18H5zM9 3v18M12 8h4m-4 4h3'],
 ['explorer','کاوشگر بلوک','M11 2l8 4v8l-8 4-8-4V6zM3 6l8 4 8-4M11 10v8m6-2 5 5'],
 ['ledger-admin','مدیریت فضا','M3 6C3 1 21 1 21 6S3 11 3 6V18C3 23 21 23 21 18V6M3 12c0 5 18 5 18 0']]],
 ['آزمایش‌ها',[
 ['dynamic-c','آزمایش پویای 6G','M2 12h5l3-8 4 16 3-8h5'],
 ['research','آزمایشگاه پژوهش','M9 3h6m-5 0v7L4 20h16l-6-10V3M8 14h8'],
 ['scenario','شبیه‌سازی سلولی','M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16'],
 ['gossip','آزمایش Gossip','M4 9a10 10 0 0 1 16 0M7 12a6 6 0 0 1 10 0M10 15a3 3 0 0 1 4 0M12 18v3'],
 ['test','بنچمارک','M3 17a10 10 0 1 1 18 0H3zm9-4 5-5m-9 2L7 9'],
 ['test-dashboard','گزارش بنچمارک','M3 3v18h18M8 16V9m5 7V5m5 11v-4']]],
 ['دانشنامه',[
 ['papers','مقالات علمی','M6 3h14v16H6zM3 7v15h13M10 8h6m-6 4h6m-6 4h3'],
 ['c-lab-guide','راهنمای آزمایش 6G','M12 6Q7 2 2 5v15q5-3 10 0 5-3 10 0V5q-5-3-10 1v14'],
 ['test-guide-fa','راهنمای آزمون‌ها','M2 8l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 8v8']]]
];
const all=groups.flatMap(([g,ls])=>ls.map(([id,label,path])=>({g,id,label,path}))),here=all.find(p=>p.id===page);
if(!here||!window.HTMLDialogElement||!document.querySelector('link[href*="nexus.css"]')?.sheet)return;
const icon=d=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
const search=icon('M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6');
const logo='<a class="nx-brand" href="index.html" aria-label="Fabric 6G، نمای کلی"><svg aria-hidden="true" viewBox="0 0 40 40"><path d="M20 3 35 12V28L20 37 5 28V12Z" fill="#62ded1" stroke="none"/><path d="M10 15l10 6 10-6M10 22l10 6 10-6M20 21v11" stroke="#0b2440" stroke-width="2.5"/><circle cx="20" cy="12" r="3" fill="#0b2440" stroke="none"/></svg><b dir="ltr">Fabric <span>6G</span></b></a>';
const node=(tag,cls,content='')=>{const e=document.createElement(tag);e.className=cls;e.lang='fa';e.dir='rtl';e.innerHTML=content;return e};
const rail=node('div','nx nx-rail',logo);
rail.setAttribute('role','navigation');rail.setAttribute('aria-label','بخش‌های پروژه');
for(const [g,items] of groups){
 rail.append(node('div','nx-label',g));
 for(const [key,label,path] of items){
  const a=node('a','nx-item',icon(path)+'<span>'+label+'</span>');
  a.href=key+'.html';a.title=label;a.setAttribute('aria-label',label);
  if(key===page)a.setAttribute('aria-current','page');
  rail.append(a);
 }
}
const top=node('div','nx nx-top','<button type="button" class="nx-toggle" aria-label="فهرست صفحه‌ها">'+icon('M3 6h18M3 12h18M3 18h18')+'</button><div class="nx-crumb"><span>'+here.g+'　/　</span><b>'+here.label+'</b></div><div class="nx-gap"></div><button type="button" class="nx-search" aria-label="جست‌وجو در صفحه‌ها و عنوان‌ها">'+search+'<span>جست‌وجو در پروژه</span><kbd dir="ltr">Ctrl K</kbd></button>');
const popup=node('dialog','nx nx-dialog','<div class="nx-query">'+search+'<input type="search" placeholder="نام صفحه یا عنوان در همین صفحه…" aria-label="جست‌وجو" autocomplete="off"><button type="button" aria-label="بستن">'+icon('M6 6l12 12M6 18 18 6')+'</button></div><div class="nx-found"></div>');
popup.setAttribute('aria-label','رفتن به بخش‌های پروژه');
const input=popup.querySelector('input'),results=popup.lastChild;
const normalize=t=>t.toLowerCase().replaceAll('ي','ی').replaceAll('ك','ک').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[\s\u200c\u064b-\u065f-]/g,'');
let titles=[],cursor=0;
function render(){
 const q=normalize(input.value);results.replaceChildren();cursor=0;
 let last='';
 for(const item of [...all,...(q?titles:[])]){
  if(!normalize(item.label+item.id+item.g).includes(q))continue;
  if(last!==item.g){last=item.g;const h=node('div','nx-label');h.textContent=last;results.append(h)}
  const a=node('a','nx-item',icon(item.path));
  const span=node('span','');span.textContent=item.label;a.append(span);
  if(item.target){
   a.href='#'+encodeURIComponent(item.id);
   a.onclick=e=>{e.preventDefault();popup.close();
    if(page==='c-lab-guide'||page==='test-guide-fa')location.hash=item.id;
    else{item.target.scrollIntoView({block:'center'});item.target.setAttribute('tabindex','-1');item.target.focus({preventScroll:true})}
   };
  }else{a.href=item.id+'.html';if(item.id===page){a.setAttribute('aria-current','page');a.onclick=e=>{e.preventDefault();popup.close();window.scrollTo(0,0)}}}
  results.append(a);
 }
 if(!results.childElementCount)results.append(node('p','nx-empty','چیزی پیدا نشد. نام کوتاه‌تری را امتحان کنید.'));
 results.scrollTop=0;
}
function openMenu(){
 if(document.querySelector('dialog[open],.modal-overlay.open,.modal-overlay.active'))return;
 titles=[...document.querySelectorAll('h2,h3')].filter(h=>h.textContent.trim()&&(h.getClientRects().length||page.endsWith('guide')||page==='test-guide-fa')).map((h,i)=>{
  const target=page==='c-lab-guide'?h.closest('#reader > section,#reader > article'):h;
  return {label:h.textContent.trim(),target,id:target?.id||'section'+i,g:'عنوان‌های همین صفحه',path:'M4 6h16M4 12h12M4 18h8'};
 }).filter(t=>t.target&&(page!=='test-guide-fa'||t.target.id));
 input.value='';render();popup.showModal();input.focus();
}
popup.querySelector('button').onclick=()=>popup.close();
popup.onclick=e=>{if(e.target===popup){const r=popup.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)popup.close()}};
input.oninput=render;
input.onkeydown=e=>{if(e.isComposing)return;const a=results.querySelector('a');if(!a)return;if(e.key==='Enter'){e.preventDefault();a.click()}else if(e.key==='ArrowDown'){e.preventDefault();a.focus()}};
results.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const arr=[...results.querySelectorAll('a')];cursor=arr.indexOf(e.target)+(e.key==='ArrowDown'?1:-1);(arr[cursor]||input).focus()}};
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'&&!e.altKey){e.preventDefault();if(popup.open)popup.close();else openMenu()}});
const toggle=top.firstChild,mobile=matchMedia('(max-width:1199px)');
function describe(){
 const folded=html.classList.contains('nx-fold');
 toggle.title=mobile.matches?'فهرست صفحه‌ها':folded?'نمایش نام بخش‌ها':'جمع کردن منو';
 toggle.setAttribute('aria-label',toggle.title);
 if(mobile.matches)toggle.removeAttribute('aria-expanded');else toggle.setAttribute('aria-expanded',String(!folded));
}
try{html.classList.toggle('nx-fold',localStorage.getItem('fabric:side')==='closed')}catch{}
toggle.onclick=()=>{if(mobile.matches)return openMenu();const folded=html.classList.toggle('nx-fold');describe();try{localStorage.setItem('fabric:side',folded?'closed':'open')}catch{}};
mobile.addEventListener('change',describe);describe();top.lastChild.onclick=openMenu;
const home=node('button','nx nx-up',icon('M12 20V4M5 11l7-7 7 7'));
home.type='button';home.title='بازگشت به بالا';home.setAttribute('aria-label',home.title);
home.onclick=()=>window.scrollTo({top:0,behavior:'instant'});
const scroll=()=>home.hidden=window.scrollY<720;
window.addEventListener('scroll',scroll,{passive:true});scroll();
body.prepend(rail,top);body.append(popup,home);
const health=document.querySelector('.console-rail .health');
if(health)top.insertBefore(health,top.lastChild);
const quick={gossip:['#guide','راهنمای اجرا'],'dynamic-c':['c-lab-guide.html?v=cell36','راهنمای آزمایش 6G'],'ledger-admin':['network-ops.html','مرکز عملیات'],research:['test-guide-fa.html','راهنمای پژوهش']}[page];
if(quick){
 const link=node('a','nx-help',icon(all.at(-1).path)+'<span>'+quick[1]+'</span>');
 link.title=quick[1];link.setAttribute('aria-label',quick[1]);link.href=quick[0];
 if(!quick[0].startsWith('#')){link.target='_blank';link.rel='noopener'}
 top.insertBefore(link,top.lastChild);
}
const print=document.querySelector('body>nav #print');if(print)top.insertBefore(print,top.lastChild);
html.dataset.nexus=page;
const glyphs=['network-ops','dashboard','explorer','research'];
document.querySelectorAll('.atlas-margin dl>div').forEach((el,i)=>{
 if(glyphs[i])el.append(node('span','nx-stat',icon(all.find(item=>item.id===glyphs[i]).path)));
});
const steps=document.querySelector('.lab-steps');
if(steps){
 const reveal=()=>{const a=steps.querySelector('[aria-current]');if(!a||steps.scrollWidth<=steps.clientWidth)return;
 const r=a.getBoundingClientRect(),b=steps.getBoundingClientRect();
 if(r.left<b.left||r.right>b.right)steps.scrollLeft+=(r.left+r.right-b.left-b.right)/2};
 new MutationObserver(reveal).observe(steps,{subtree:true,attributes:true,attributeFilter:['aria-current']});reveal();
}
})();

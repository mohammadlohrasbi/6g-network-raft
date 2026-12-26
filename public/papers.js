'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const links=[...document.querySelectorAll('.list a')];
 const fa=n=>n.toLocaleString('fa-IR');
 const norm=t=>t.toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\s\u200c\u064b-\u065f]/g,'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
 const all=links.map(a=>{const el=$(a.hash.slice(1));return {a,el,text:norm(a.textContent+el.textContent)}});
 let selected,visible;
 function render(focus=false){
  const term=norm($('q').value),topic=$('topic').value;
  visible=all.filter(({a,text})=>(!topic||a.dataset.topic===topic)&&text.includes(term));
  selected=visible.find(x=>x.a.hash===location.hash)||visible[0];
  const index=visible.indexOf(selected);
  for(const x of all){
   x.a.hidden=!visible.includes(x);x.el.hidden=x!==selected;
   if(x===selected)x.a.setAttribute('aria-current','page');else x.a.removeAttribute('aria-current');
  }
  $('empty').hidden=!!selected;
  $('count').textContent=fa(visible.length)+' مقاله از '+fa(all.length);
  $('position').textContent=selected?'مقالهٔ '+fa(index+1)+' از '+fa(visible.length):'';
  $('prev').disabled=index<=0;$('next').disabled=index<0||index===visible.length-1;
  if(focus&&selected){
   selected.el.focus({preventScroll:true});
   document.querySelector('.tools').scrollIntoView({block:'start'});
  }
 }
 function choose(x){
  if(!x)return;
  history.pushState(null,'',x.a.hash);render(true);
 }
 function reset(){$('topic').value=$('q').value='';render()}
 all.forEach(x=>x.a.onclick=e=>{
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  e.preventDefault();choose(x);
 });
 $('prev').onclick=()=>choose(visible[visible.indexOf(selected)-1]);
 $('next').onclick=()=>choose(visible[visible.indexOf(selected)+1]);
 function filter(){
  render();history.replaceState(null,'',selected?.a.hash||location.pathname+location.search);
 }
 $('q').oninput=$('topic').onchange=filter;
 $('reset').onclick=reset;
 $('print').onclick=()=>window.print();
 window.addEventListener('hashchange',()=>{if(location.hash!=='#plan'){reset();render(!!location.hash)}});
 render();
})();

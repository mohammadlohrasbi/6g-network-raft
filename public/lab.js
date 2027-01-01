'use strict';
(()=>{
 const id=k=>document.getElementById(k);
 const mk=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text)e.textContent=text;return e;};
 const paths={
  papers:'M3 4h13v16H3zM7 9h5M7 13h5M20 7v13h-1',
  'dynamic-c':'M3 12h5l3-8 4 16 3-8h4',
  gossip:'M5 8a9 9 0 0 1 14 0M8 12a5 5 0 0 1 8 0M12 15v6M9 21h6',
  'network-ops':'M3 4h18v6H3zM3 14h18v6H3zM6 7h2M6 17h2',
  research:'M9 3h6M10 3v7L4 20h16l-6-10V3M8 14h8',
  'c-lab-guide':'M12 6Q7 2 2 5v15q5-3 10 0 5-3 10 0V5q-5-3-10 1v14'
 };
 function link(key,title){
   const a=mk('a','lab-link');a.href=key+'.html';
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(svg.namespaceURI,'path');
   svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');p.setAttribute('d',paths[key]);svg.append(p);
   a.append(svg,mk('span','',title));return a;
 }
 const nav=document.querySelector('.workspace-nav');
 if(nav){
   const research=nav.querySelector('[href="research.html"]');
   if(research)research.after(link('dynamic-c','آزمایش پویای 6G'),link('gossip','آزمایش Gossip'));
   nav.append(link('papers','مقالات علمی'),link('c-lab-guide','راهنمای آزمایش 6G'));
 }else{
   const bar=document.querySelector('nav');
   const home=mk('a','lab-brand','Fabric 6G');home.href='index.html';home.dir='ltr';
   bar.querySelector('b')?.replaceWith(home);
   if(document.body.classList.contains('gp'))bar.append(link('c-lab-guide','راهنمای آزمایش 6G'));
 }
 const mast=document.querySelector('.mast,.lab-banner');
 if(mast&&['index','network-ops'].includes(document.body.dataset.view)){
   const grid=mk('div','lab-launch');
   for(const [key,title,sub] of [['network-ops','آمادگی شبکه','استقرار و بررسی خواندن'],['dynamic-c','آزمایش پویای 6G','حرکت دستگاه‌ها و بار هم‌زمان'],['research','آزمایشگاه','مقایسهٔ نرخ، تأخیر و ظرفیت']]){
     const a=link(key,title);a.lastChild.append(mk('small','',sub));a.append(mk('b','','↖'));grid.append(a);
     if(key===document.body.dataset.view){a.href='#atlasOrg';a.lastChild.textContent='↓';}
   }
   mast.after(grid);
 }
 if(!document.body.classList.contains('dc'))return;
 const steps=[...document.querySelectorAll('.lab-steps a')];
 function current(){
   const active=steps.filter(a=>id(a.hash.slice(1))?.getBoundingClientRect().top<=140).pop()||steps[0];
   for(const a of steps)if(a===active)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');
 }
 window.addEventListener('scroll',current,{passive:true});current();
 const fa=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:1});
 function filter(){
   const query=id('findTarget').value.trim().toLowerCase(),mode=id('targetFilter').value;
   let visible=0;
   for(const row of id('table').rows){
     const cells=row.cells,match=cells[0].textContent.toLowerCase().includes(query);
     const v=i=>Number(cells[i].textContent);
     const failed=v(4)>0||v(5)>0;
     row.hidden=!(match&&(mode==='all'||mode==='none'&&v(1)===0||mode==='failed'&&failed||mode==='ok'&&v(2)+v(3)>0));
     row.classList.toggle('needs-check',failed);if(!row.hidden)visible++;
   }
   id('shown').textContent=fa.format(visible)+' ردیف';
 }
 id('findTarget').oninput=id('targetFilter').onchange=filter;
 new MutationObserver(filter).observe(id('table'),{childList:true});filter();
})();

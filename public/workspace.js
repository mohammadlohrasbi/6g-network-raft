'use strict';
(() => {
  const nav = document.querySelector('.workspace-nav');
  if (nav) {
    const button = document.createElement('button');
    const mobile = matchMedia('(max-width:930px)');
    button.type='button';
    button.className='open-nav';
    button.setAttribute('aria-controls',nav.id='sections');
    nav.before(button);
    function toggle(open) {
      button.textContent=open?'بستن منو ×':'منوی پروژه ☰';
      button.setAttribute('aria-expanded',String(open));
      nav.hidden=!open;
    }
    button.onclick=()=>toggle(nav.hidden);
    mobile.addEventListener('change',()=>toggle(!mobile.matches));
    toggle(!mobile.matches);
    document.addEventListener('keydown',e=>{
      if(mobile.matches && !nav.hidden && e.key==='Escape'){toggle(false);button.focus();}
    });
  }
  const toc = document.getElementById('TOC');
  if (!toc) return;
  const box=document.createElement('div');
  box.className='reader-find';
  box.innerHTML='<label for="term-search">جست‌وجوی راهنما</label><input type="search" id="term-search" placeholder="مثلاً تأخیر، SINR یا Tape" autocomplete="off"><div aria-live="polite"></div>';
  toc.before(box);
  const input=box.querySelector('input'), list=box.lastElementChild;
  const normalize=t=>t.toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\u064b-\u065f\u200c\s]/g,'');
  const rows=[...document.querySelectorAll('h2[id], h3[id], h4[id], .enotes li[id]')].map(item=>{
    const label=item.matches('li')?item.querySelector('span').textContent+' · '+item.querySelector('bdi').textContent:item.textContent;
    return {label,key:normalize(label),id:item.id};
  });
  input.oninput=()=>{
    const q=normalize(input.value);
    list.replaceChildren();
    if (!q) return;
    const found=rows.filter(r=>r.key.includes(q));
    if(!found.length)list.textContent='عنوان یا اصطلاحی پیدا نشد.';
    for(const row of found){
      const a=document.createElement('a');
      a.href='#'+row.id;
      a.textContent=row.label;
      list.append(a);
    }
  };
})();

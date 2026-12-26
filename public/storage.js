'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const fmt=n=>{
  const i=Math.min(4,Math.floor(Math.log(Math.max(1,n))/Math.log(1024)));
  return (n/1024**i).toFixed(i?2:0)+' '+['B','KiB','MiB','GiB','TiB'][i];
 };
 const date=t=>new Date(t).toLocaleString('fa-IR');
 const fa=n=>n.toLocaleString('fa-IR');
 const colors=['#047e76','#4961bb','#c06c27','#9671b6','#7891a8','#cfdae4','#526c81'];
 let report,mode='channels',serial=0,exportRows;
 function chart(id,entries,ring){
  const sum=entries.reduce((s,e)=>s+e[1],0);
  const list=$(id),arcs=[];let start=0;list.replaceChildren();
  if(!ring)$('segments').replaceChildren();
  entries.forEach(([label,n],i)=>{
   const end=start+(sum?n*100/sum:0),color=colors[i];
   const item=document.createElement('div');item.className='item';
   const dot=document.createElement('i'),value=document.createElement('bdi');
   dot.style.background=color;value.dir='ltr';value.textContent=fmt(n);
   item.append(dot,label,value);list.append(item);
   if(ring)arcs.push(color+' '+start+'% '+end+'%');
   else if(n){
    const bar=document.createElement('i');bar.style.flex=String(n);bar.style.background=color;
    bar.title=label+' '+fmt(n);$('segments').append(bar);
   }
   start=end;
  });
  if(ring)$('ring').style.background='conic-gradient('+arcs.join(',')+')';
 }
 function table(){
  if(!report)return;
  const byChannel=mode==='channels';
  for(const k of ['channels','nodes'])$(k).setAttribute('aria-pressed',k===mode);
  $('definition').textContent=byChannel?'حجم فایل‌های بلوک در همهٔ نسخه‌های محلی، شامل بلوک‌های پیکربندی و کانال سیستمی. طول هر نوار نسبت به بزرگ‌ترین ردیف قابل مشاهده است.':'حجم هر گره شامل تمام کانال‌های آن است. سایر موارد شامل نمایه‌ها و پایگاه وضعیت است.';
  const cols=byChannel?['کانال','جمع بلوک‌ها','همتاها','ترتیب‌دهنده‌ها','پوشه‌ها']:['گره','کل','فایل اجرایی','بسته‌ها','Raft','بلوک‌ها','سایر'];
  const fields=byChannel?['channel','total_bytes','peer_bytes','orderer_bytes','directories']:['node','total_bytes','build_bytes','package_bytes','raft_bytes','block_bytes','other_bytes'];
  const q=$('search').value.trim().toLowerCase();
  const rows=report[mode].map(r=>byChannel?[r.name,r.peer+r.orderer,r.peer,r.orderer,r.copies]:[r.node,r.total,r.build,r.packages,r.raft,r.blocks,r.other])
    .filter(r=>r[0].toLowerCase().includes(q)).sort((a,b)=>($('sort').value==='size'?b[1]-a[1]:0)||a[0].localeCompare(b[0]));
  const max=Math.max(1,...rows.map(r=>r[1]));
  $('head').replaceChildren();$('rows').replaceChildren();
  const tr=$('head').insertRow();
  for(const c of cols){const th=document.createElement('th');th.textContent=c;tr.append(th)}
  for(const r of rows){
   const row=$('rows').insertRow();
   r.forEach((v,i)=>{
    const cell=row.insertCell();cell.textContent=i===0?v:byChannel&&i===4?fa(v):fmt(v);
    if(i===1){const track=document.createElement('span'),fill=document.createElement('i');fill.style.width=v*100/max+'%';track.append(fill);cell.append(track)}
   });
  }
  $('matches').textContent=fa(rows.length)+' از '+fa(report[mode].length)+' ردیف · خروجی CSV شامل ردیف‌های نمایش‌داده‌شده با حجم بر حسب بایت است.';
  $('csv').disabled=!rows.length;exportRows=[fields,...rows];
 }
 $('csv').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([exportRows.map(r=>r.join(',')).join('\r\n')],{type:'text/csv'}));
  a.download='fabric-'+mode+'-'+report.at+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 };
 for(const k of ['channels','nodes'])$(k).onclick=()=>{mode=k;$('search').value='';table()};
 $('search').oninput=$('sort').onchange=table;
 window.showStorage=async s=>{
  const seq=++serial;
  $('stats').hidden=true;$('notice').textContent='';$('saving').textContent='';
  const last=s.lastCleanup;
  $('receipt').textContent=last?'آخرین پاک‌سازی در '+date(last.at)+' · '+(last.action==='purge'?'دفترکل غیرفعال':fa(last.count)+' گزارش')+' · تغییر خالص فضای آزاد دیسک '+(last.delta>0?'+':'')+last.delta+' MiB (شامل تغییرات هم‌زمان سرور)':'';
  $('stamp').textContent=s.locked?'اندازه‌گیری پس از پایان عملیات در دسترس است':'در حال محاسبهٔ حجم داده‌ها…';
  if(s.locked)return;
  try{
   const res=await fetch('/api/network-ops/ledger-admin/storage',{cache:'no-store',signal:AbortSignal.timeout(95000)});
   if(!res.ok)throw Error();
   const d=await res.json();if(seq!==serial)return;
   if(d.stage!==s.stage||(d.session||null)!==s.session)throw Error();
   report=d;
   $('stamp').textContent='زمان اندازه‌گیری '+date(d.at)+' · فاصلهٔ نمونه‌گیری حداقل یک دقیقه';
   $('free').textContent=fmt(d.free);
   $('percent').textContent=fa(Math.round(100*d.used/(d.free+d.used)))+'٪';
   $('ring').setAttribute('aria-label','درصد مصرف فضای قابل استفاده '+$('percent').textContent);
   $('capacity').textContent='کل دیسک '+fmt(d.free+d.used+d.reserved)+' · مصرف '+fmt(d.used)+' · ذخیرهٔ سیستم '+fmt(d.reserved)+' خارج از نمودار';
   chart('diskList',[['شبکهٔ فعال',d.active],['غیرفعال',d.inactive],['پایه و نشست‌ها',d.baseline+d.sessions],['گزارش‌های نهایی',d.reports],['سایر ابزارها',d.tools],['آزاد',d.free],['سایر داده‌های سرور',d.rest]],true);
   const g=d.groups;
   chart('fabricList',[['فایل‌های اجرایی قراردادها',g.build],['اجماع Raft و WAL',g.raft],['بسته‌های نصب',g.packages],['بلوک‌های کانال‌ها',g.blocks],['وضعیت، نمایه‌ها و سایر',g.other]],false);
   $('total').textContent=fmt(d.active);$('reports').textContent=fmt(d.reports);
   $('reportCount').textContent=fa(d.count)+' گزارش قابل شناسایی';
   $('snap').textContent=fmt(d.baseline);$('inactive').textContent=fmt(d.inactive);
   const purge=s.allowed.includes('purge'),can=s.allowed.includes('reports');
   $('purgeHint').textContent=!d.inactive?'مجموعه‌ای کنار گذاشته نشده':purge?'حذف با تأیید جداگانه':'حذف قفل است';
   $('possible').textContent=fmt(purge?d.inactive:can?d.reports:0);
   $('hint').textContent=purge?'برآورد حذف مجموعهٔ غیرفعال':can?'برآورد حذف همهٔ گزارش‌های نهایی':'فعلاً حذفی مجاز نیست';
   $('saving').textContent=fa(d.olderCount)+' گزارش قدیمی · حدود '+fmt(d.older);
   $('stats').hidden=false;table();
  }catch{
   if(seq!==serial)return;
   $('stamp').textContent='گزارش تفصیلی در دسترس نیست';
   $('notice').textContent='وضعیت گره‌ها، مجوز دسترسی و پایان عملیات را بررسی کنید و دوباره به‌روزرسانی کنید. مقدار نامشخص صفر محسوب نمی‌شود.';
  }
 };
})();

'use strict';
const el=id=>document.getElementById(id);
const api='/api/network-ops/';
const labels={idle:'آماده',running:'در حال اجرا',interrupted:'اجرا قطع شده است',paused:'مکث',failed:'خطا',ready:'خواندن کامل شد',finished:'پایان'};
let pending=false;
function link(id,href) { el(id).hidden=!href; if(href)el(id).href=href; }
async function request(route,method='GET') {
  const r=await fetch(api+route,method==='GET'?{cache:'no-store'}:{method,headers:{'Content-Type':'application/json'},body:'{}'});
  if(!r.ok) throw Error((await r.text()).slice(0,300));
  return r;
}
async function refresh(){
  const s=await (await request('state')).json();
  const busy=s.status==='running', writing=s.benchmark?.status==='running';
  const source=s.source==='console'?'کنسول · ':s.source==='external'?'قفل استقرار فعال است · ':'';
  el('state').textContent=source+(labels[s.status]||s.status)+' · '+(s.passed||0)+' / 90';
  el('start').title=busy?'تا پایان اجرای فعلی صبر کنید':'';
  el('pause').title=s.source?'مکث اجرای کنسول از این صفحه ممکن نیست':'';
  el('progress').value=s.passed||0;
  el('start').disabled=pending||busy||writing;
  el('pause').disabled=pending||!busy||!!s.source;
  el('writes').disabled=pending||writing||s.status!=='ready';
  el('log').hidden=!s.log; el('log').textContent=s.log||'';
  link('reads',s.id&&api+'runs/'+s.id+'/reads.csv');
  link('logfile',s.id&&api+'runs/'+s.id+'/run.log');
  link('csv',s.job&&api+'runs/'+s.id+'/writes.csv');
  el('job').textContent=s.benchmark?(labels[s.benchmark.status]||s.benchmark.status)+' · '+(s.benchmark.passed||0)+' / 89 موفق':'';
}
for(const action of ['start','pause','writes']) el(action).onclick=async()=>{
  if(pending)return;
  pending=true;el(action).disabled=true;el('error').textContent='';
  try { await request(action,'POST'); } catch(e){el('error').textContent=e.message;}
  finally {pending=false; await refresh().catch(e=>el('error').textContent=e.message);}
};
async function poll(){ try {await refresh();}catch(e){el('error').textContent=e.message;}setTimeout(poll,4000);}
poll();

el('archive').ontoggle=async()=>{
  if(!el('archive').open)return;
  try {
    const rows=await (await request('history')).json();
    el('history').replaceChildren();
    if (!rows.length) el('history').textContent = 'هنوز اجرایی ثبت نشده است.';
    for(const row of rows){
      const li=document.createElement('li');
      li.append((row.source==='console'?'کنسول · ':'')+new Date(row.started).toLocaleString('fa-IR')+' ');
      const files=[['run.log','لاگ'],['reads.csv','خواندن']];
      if(row.job)files.push(['writes.csv','نوشتن']);
      for(const [file,label] of files){
        const a=document.createElement('a');a.href=api+'runs/'+row.id+'/'+file;
        a.textContent=label;li.append(a);
      }
      el('history').append(li);
    }
  }catch(e){el('error').textContent=e.message;}
};

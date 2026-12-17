'use strict';
const $=id=>document.getElementById(id);
const api='/api/network-ops/dynamic-c';
const labels=['رادیو','منابع','پایش','حسگر','ترافیک','امنیت','تحلیل','ممیزی','سایر'];
const fields=[['users','گوشی',3,1,40],['iot','حسگر',2,1,40],['speed','سرعت (m/s)',15,0,60],['seed','بذر حرکت و بار',42,1,2147483647],['tps','میانگین TPS جریان C',2,1,20],['seconds','ثانیه در هر چرخه',150,10,600],['limit','سقف در جریان',3,1,8]];
let catalog,run,active,timer,locked=false;
async function call(suffix='',body){
 const res=await fetch(api+suffix,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const data=await res.json().catch(()=>null);
 if(!res.ok||!data)throw Error(data?.error||'دسترسی یا وضعیت سرویس را بررسی کنید. HTTP '+res.status);
 return data;
}
function input(box,key,title,v,min,max){
 const el=document.createElement('label');el.textContent=title;
 const n=document.createElement('input');Object.assign(n,{type:'number',id:key,value:v,min,max,required:true,dir:'ltr'});
 el.append(n);$(box).append(el);
}
const values=()=>({...Object.fromEntries(fields.map(([k])=>[k,+$(k).value])),test:pairedUI.values(),weights:labels.map((_,i)=>+$('w'+i).value)});
function controls(){
 $('start').disabled=!!active||locked||!$('allow').checked||!catalog;
 $('preview').disabled=!!active||locked||!catalog;
 $('history').disabled=!!active||locked;
 $('stop').disabled=!active||locked;
}
function budget(){
 const {tps,seconds}=values(),n=tps*seconds;
 $('budget').textContent='هر چرخهٔ C شامل '+n+' نوبت · اوج اسمی '+2*tps+' درخواست در ثانیه · '+(n<268?'برای تضمین پوشش برنامه، تعداد را به ۲۶۸ یا بیشتر برسانید.':'در صورت ارسال همهٔ نوبت‌ها هر ۹۰ هدف فراخوانی می‌شود.');
}
function p95(a){return a.length?a.map(x=>x.ms).sort((a,b)=>a-b)[Math.ceil(.95*a.length)-1]:null;}
const count=(a,status)=>a.filter(x=>x.outcome===status).length;
const num=n=>Number.isFinite(n)?+n.toFixed(2):'—';
function draw(){
 if(!run)return;
 const preview=run.mode==='preview',duration=preview?run.config.seconds:run.elapsed/1000;
 const key=$('metric').value,step=Math.max(1,Math.ceil(run.config.seconds/30));
 const end=Math.max(1,Math.ceil(duration/step)),bins=Array.from({length:end},()=>[]);
 for(const r of run.rows){
   const time=key==='planned'?r.due:key==='sent'?r.start:r.outcome==='valid'?r.end:null;
   if(time==null)continue;
   bins[Math.min(end-1,Math.floor(time/1000/step))].push(r);
 }
 const values=bins.map((a,i)=>{
   const t=Math.min(step,duration-i*step);
   if(t<=0||t<step&&['running','draining','preparing'].includes(run.status))return null;
   return key==='p95'?p95(a):(key==='kbps'?a.reduce((n,r)=>n+r.bytes*8/1000,0):a.length)/t;
 });
 const max=Math.max(1,...values.filter(Number.isFinite));
 let svg='<rect width="660" height="312" fill="white"/><g font-family="sans-serif" direction="ltr" font-size="13" fill="#183651">';
 svg+='<text x="59" y="23">'+(preview?'PREVIEW ONLY':'FABRIC')+'  /  '+key+'  /  '+(key==='p95'?'ms':key==='kbps'?'kbit/s':'requests/s')+'  /  '+step+' s bins</text>';
 for(let i=0;i<=4;i++)svg+='<path stroke="#d4e2e8" d="M58 '+(260-54*i)+'h570"/><text text-anchor="end" x="52" y="'+(265-54*i)+'">'+num(max*i/4)+'</text>';
 const w=570/end;
 values.forEach((v,i)=>{
   if(v!=null)svg+='<rect x="'+(58+w*i)+'" y="'+(260-v/max*216)+'" width="'+w*.82+'" height="'+(v/max*216)+'" fill="'+(preview?'#af6821':'#007669')+'"><title>'+num(v)+'</title></rect>';
   if(i%Math.ceil(end/7)===0)svg+='<text x="'+(58+w*i)+'" y="282">'+i*step+'</text>';
 });
 $('chart').innerHTML=svg+'<text x="578" y="304">Time (s)</text></g>';
 const devices=new Map(run.rows.filter(r=>r.device).map(r=>[r.device,r]));
 $('map').innerHTML='<rect width="300" height="300" rx="12" fill="#edf4f7"/>'+ (run.sites||[]).map(s=>'<rect width="10" height="10" fill="#143455" x="'+(5+s.x*.028)+'" y="'+(5+s.y*.028)+'"/>').join('')+
 [...devices.values()].map(d=>'<g transform="translate('+(10+d.x*.028)+' '+(10+d.y*.028)+')">'+(d.sensor?'<path fill="#ba4d10" d="M0 -6L6 5H-6Z"/>':'<circle fill="#008c68" r="4"/>')+'</g>').join('');
}
function show(r){
 pairedUI.show(r);
 const preview=r.mode==='preview',a=r.rows,valid=a.filter(x=>x.outcome==='valid'),sent=a.filter(x=>x.start!=null);
 if(!run||run.id!==r.id){
   $('metric').replaceChildren();
   for(const [k,v] of Object.entries({planned:'نوبت‌های برنامه',sent:'ارسال واقعی',valid:'ثبت معتبر',p95:'تأخیر P95 نوشتن',kbps:'نرخ دادهٔ معتبر'})){
     if(!preview||k==='planned')$('metric').add(new Option(v,k));
   }
   if(!preview)$('metric').value='valid';
 }
 run=r;
 $('state').textContent=({preview:'فقط برنامهٔ فرضی · بدون اتصال به Fabric',preparing:'آماده‌سازی',running:'در حال اجرا',draining:'انتظار برای پاسخ‌ها',stopped:'متوقف',failed:'خطا',partial:'ناقص',finished:'پایان اجرا',interrupted:'قطع سرویس'})[r.status];
 $('meta').textContent=[r.id,r.created,r.config.tps+' TPS',r.config.seconds+' s',r.error,r.saveError,r.reason].filter(Boolean).join(' · ');
 $('progress').value=a.length*100/r.planned;
 const tiles=preview?{'نوبت برنامه':a.length,'جابه‌جایی فرضی':a.filter(x=>x.handover).length}:
 {'ارسال':sent.length,'ثبت معتبر':valid.length,'خواندن موفق':count(a,'read_ok'),'حذف نوبت':count(a,'busy')+count(a,'late'),'نامعتبر':count(a,'invalid'),'بی‌تأیید':count(a,'unconfirmed'),'ثبت در ثانیه':num(valid.length*1000/r.elapsed),'P95 ثبت (ms)':num(p95(valid)),'دادهٔ معتبر kb/s':num(valid.reduce((n,x)=>n+8*x.bytes,0)/r.elapsed)};
 $('stats').replaceChildren();
 for(const [label,v] of Object.entries(tiles)){
   const tile=document.createElement('div');tile.className='tile';tile.textContent=label;
   const b=document.createElement('strong');b.textContent=v;tile.append(b);$('stats').append(tile);
 }
 const h=r.samples.at(-1);
 $('health').textContent=h?'آخرین نمونه (MiB) · RAM در دسترس '+h.availableMiB+' · Swap آزاد '+h.freeSwapMiB+' · دیسک آزاد '+h.freeDiskMiB+' · CPU '+num(h.hostBusyPct)+'%':'';
 const groups=new Map(catalog.targets.map(k=>[k,[]]));
 for(const x of a)groups.get(x.channel+'/'+x.contract)?.push(x);
 let reached=0,ok=0;
 const frag=document.createDocumentFragment();
 for(const [id,list] of groups){
   const n=count(list,'valid'),q=count(list,'read_ok');
   if(list.length)reached++;
   if(n+q)ok++;
   const tr=document.createElement('tr');
   for(const value of [id,list.length,...(preview?Array(5).fill('—'):[n,q,count(list,'invalid'),count(list,'unconfirmed'),num(p95(list.filter(x=>x.outcome==='valid')))])]){
     const td=document.createElement('td');td.textContent=value;tr.append(td);
   }
   frag.append(tr);
 }
 $('table').replaceChildren(frag);
 $('coverage').textContent=(preview?'برنامه‌ریزی شده ':'فراخوانی شده ')+reached+' از '+groups.size+(preview?'':' · حداقل یک موفقیت برای '+ok+' هدف');
 for(const id of ['csv','json','svg'])$(id).disabled=false;
 draw();
}
function download(ext,data,type){
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([data],{type}));
 link.download='C-'+run.mode+'-'+run.id+'-'+$('metric').value+'.'+ext;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}
$('metric').onchange=draw;
$('svg').onclick=()=>download('svg',new XMLSerializer().serializeToString($('chart')),'image/svg+xml');
$('json').onclick=()=>download('json',JSON.stringify(run,null,2),'application/json');
$('csv').onclick=()=>{
 const cols='id mode seq due phase kind group device sensor step previous handover x y nearest org channel contract fn op bytes start end ms outcome txid code block error'.split(' ');
 const quote=v=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,"'$&").replace(/"/g,'""')+'"';
 download('csv','\uFEFF'+[cols.join(','),...run.rows.map(x=>cols.map(k=>quote(k==='id'?run.id:k==='mode'?run.mode:x[k])).join(','))].join('\r\n'),'text/csv');
};
async function catalogLoad(){
 catalog=await call();active=catalog.active;
 $('history').length=1;
 for(const f of catalog.files)$('history').add(new Option(new Date(f.time).toLocaleString('fa-IR')+' · '+f.id.slice(0,8),f.id));
}
async function poll(){
 clearTimeout(timer);
 try{
   const r=await call('/'+active);show(r);
   if(!['preparing','running','draining'].includes(r.status)){active=null;await catalogLoad();}
 }catch(e){$('note').textContent=e.message;}
 controls();if(active)timer=setTimeout(poll,2500);
}
async function action(fn){
 if(locked)return;
 locked=true;controls();$('note').textContent='';
 try{await fn();}catch(e){$('note').textContent=e.message;}
 finally{locked=false;controls();}
}
$('history').onchange=()=>action(async()=>{if($('history').value)show(await call('/'+$('history').value));});
$('allow').onchange=controls;
$('plan').oninput=e=>{if(e.target!==$('allow'))$('allow').checked=false;if(!['allow','faultCheck'].includes(e.target.id))$('faultCheck').checked=false;budget();controls();};
$('plan').onsubmit=e=>{e.preventDefault();if(!active)action(async()=>show(await call('/preview',values())));};
$('start').onclick=()=>action(async()=>{
 if(!$('plan').reportValidity()||!$('allow').checked||active)return;
 if((values().test?.name==='raft'||values().test?.names?.includes('raft'))&&!$('faultCheck').checked)throw Error('قطع گره را جداگانه تأیید کنید.');
 const r=await call('/start',{...values(),confirm:true});active=r.id;$('faultCheck').checked=false;$('allow').checked=false;await poll();
});
$('stop').onclick=()=>action(async()=>{await call('/stop',{id:active});$('note').textContent='ارسال تازه متوقف می‌شود. منتظر پاسخ درخواست‌های جاری بمانید.';});
action(async()=>{
 await catalogLoad();pairedUI.init(catalog);
 fields.forEach(row=>input('fields',...row));
 catalog.groups.forEach(([,w],i)=>input('weights','w'+i,labels[i],w,0,100));
 budget();
 if(active)await poll();
 else if(catalog.files.some(f=>f.id===new URLSearchParams(location.search).get('stage'))){
   $('history').value=new URLSearchParams(location.search).get('stage');show(await call('/'+$('history').value));
 }
 else if(catalog.last||catalog.files.length)show(await call('/'+(catalog.last||catalog.files[0].id)));
 else show(await call('/preview',values()));
});

'use strict';
const el=id=>document.getElementById(id),api='/api/network-ops/gossip';
const labels={peers_pct:'CPU هشت Peer (%)',org2_pct:'CPU سازمان دوم (%)',peer_mib:'حافظهٔ هشت Peer (MiB)',memory_full:'فشار کامل حافظه (%)',cpu_some:'فشار CPU (%)',valid_tps:'ثبت معتبر C (TPS)',kbps:'نرخ دادهٔ C (kb/s)',p50:'P50 (ms)',p95:'P95 (ms)',p99:'P99 (ms)',spread_p95:'P95 انتشار (ms)',commit_gap:'فاصلهٔ ثبت هنگام قطع (ms)',return_to_baseline_window:'بازگشت به نرخ پایه (ms)'};
const statuses={running:'در حال اجرا',restoring:'در حال بازگشت',finished:'پایان موفق',partial:'ناقص',interrupted:'قطع سرویس',failed:'خطا',stopped:'متوقف'};
for(const [k,v] of Object.entries(labels))el('metric').add(new Option(v,k));
let active,run,busy=false,recovery=false,selected='',online=false;
const fmt=x=>Number.isFinite(x)?String(+x.toFixed(2)):'—';
function node(p,tag,t){const x=document.createElement(tag);x.textContent=t;p.append(x);return x;}
function reset(){for(const id of ['confirm','write','fault'])el(id).checked=false;}
function plan(){
 const mode=el('mode').value,level=+el('level').value,study=['single','sweep','pilot'].includes(mode);
 const levels=mode==='pilot'?[4,8]:mode==='sweep'?[4,8,12,16]:['single','apply'].includes(mode)?[level]:[];
 const trials=levels.length*(+el('repeat').value);
 const role=study?el('role').value:'none',load=study&&el('load').checked,spread=study&&el('spread').checked;
 const faults=role==='none'?0:trials;
 el('levels').replaceChildren();
 for(const n of [4,8,12,16])node(el('levels'),'span','G'+n/4+' · '+n+'s').className=levels.includes(n)?'on':'';
 el('settings').hidden=!study;el('rateBox').hidden=!load;
 el('levelBox').hidden=!['single','apply'].includes(mode);
 el('confirmBox').hidden=mode==='check';el('writeBox').hidden=!(load||spread||faults);el('faultBox').hidden=!faults;
 el('faultText').textContent='قطع واقعی یک Orderer در هر تکرار، مجموعاً '+faults+' بار را تأیید می‌کنم.';
 const blocked=recovery&&!active&&mode!=='restore'&&mode!=='check';
 el('budget').textContent=(blocked?'تنظیم قبلی باقی مانده است. ابتدا «بازگرداندن» را انتخاب کن. ':recovery&&!active?'تنظیم ثبت‌شده برای بازیابی وجود دارد. ':'')+
 (study?trials+' پنجره، '+trials*el('seconds').value+' ثانیه اندازه‌گیری، '+(load?trials*el('seconds').value*el('tps').value:0)+' نوبت C و '+(spread?10*trials:0)+' تراکنش انتشار. زمان گرم‌شدن، تعویض گره‌ها و آزمون‌های جداگانه اضافه می‌شود.':
 mode==='check'?'خواندن تنظیمات، مقایسهٔ منابع متصل و کنترل دفترکل هر هشت سازمان.':mode==='apply'?'تنظیم انتخابی تا بازگشت دستی یا بازسازی کانتینرها باقی می‌ماند.':'تنظیم اولیهٔ همتاهای تغییرکرده به‌ترتیب معکوس بازیابی می‌شود.');
 el('start').disabled=!online||busy||!!active||blocked||(mode==='restore'&&!recovery)||
 ['confirm','write','fault'].some(k=>!el(k+'Box').hidden&&!el(k).checked);
 el('stop').disabled=!active||busy||run?.status==='restoring';el('history').disabled=!!active||busy;
 return {mode,level,role,load,spread,faults,tps:+el('tps').value,repeat:+el('repeat').value,seconds:+el('seconds').value,confirm:el('confirm').checked,write:el('write').checked,fault:el('fault').checked};
}
async function call(route='',body){
 const r=await fetch(api+route,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const data=await r.json().catch(()=>null);if(!r.ok||!data)throw Error(data?.error||'HTTP '+r.status);return data;
}
function chart(){
 const k=el('metric').value,rows=run?.rows||[],max=Math.max(0.001,...rows.map(x=>x[k]||0)),w=Math.max(740,rows.length*90+100);
 const target=el('plot');target.replaceChildren();el('svg').disabled=!rows.some(x=>Number.isFinite(x[k]));
 if(el('svg').disabled){node(target,'p','برای این سنجه هنوز داده‌ای وجود ندارد.');return;}
 const step=(w-100)/rows.length;
 let s='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' 355" direction="ltr" font-family="Tahoma, sans-serif" font-size="14" fill="#193247"><rect width="100%" height="100%" fill="white"/><text x="20" y="28" font-weight="bold">'+labels[k]+'</text>';
 for(let i=0;i<=4;i++){const y=285-i*54;s+='<path d="M68 '+y+'H'+(w-14)+'" stroke="#dce7ed"/><text x="60" y="'+(y+5)+'" text-anchor="end">'+fmt(max*i/4)+'</text>';}
 rows.forEach((r,i)=>{
   const x=70+step*(i+.5),v=r[k],h=Number.isFinite(v)?216*v/max:0;
   const color=({4:'#234a70',8:'#007e75',12:'#8955a0',16:'#b45118'})[r.level];
   s+='<rect rx="5" x="'+(x-26)+'" y="'+(285-h)+'" width="52" height="'+h+'" fill="'+color+'"/><g text-anchor="middle"><text x="'+x+'" y="'+(276-h)+'">'+fmt(v)+'</text><text x="'+x+'" y="311">'+Number(r.level)+' s · R'+Number(r.rep)+'</text><text x="'+x+'" y="335">'+(statuses[r.status]||'')+'</text></g>';
 });
 target.innerHTML=s+'</svg>';
}
function table(id,heads,rows){
 const p=el(id);p.replaceChildren();const t=node(p,'table',''),tr=node(t,'tr','');
 for(const h of heads)node(tr,'th',h);
 for(const row of rows){const line=node(t,'tr','');for(const cell of row){
   const x=node(line,'td','');if(Array.isArray(cell)){for(const [label,url] of cell){node(x,'a',label).href=url;x.append(' ');}}else x.textContent=cell;
 }}
}
function show(r){
 run=r;
 el('status').textContent=[statuses[r.status],r.restored?'بازگشت تأیید شد':'',r.kept?'تنظیم روی کانتینرها حفظ شد':'',r.error,r.restoreError].filter(Boolean).join(' · ');
 el('meta').textContent=r.id+' · '+r.start;
 el('events').replaceChildren();
 for(const e of r.events.slice(-35).reverse()){const line=node(el('events'),'div','');node(line,'bdi',e.at.slice(11,19)+' UTC');line.append(e.msg);}
 table('peers',['سازمان','شروع','پایان','کانال','ارتفاع اولیه','پردازه'],Object.entries(r.base?.rows||{}).map(([id,x])=>['org'+id,x.seconds+'s',r.final?.[id]?r.final[id].seconds+'s':'—',x.channels.length,x.height,x.count]));
 table('results',['فاصله','تکرار','وضعیت','خروجی',...Object.values(labels),'پوشش C','انتشار کامل'],r.rows.map(x=>{
   const links=[];
   if(x.trace)links.push(['C',api+'/'+r.id+'/'+x.key]);
   for(const kind of ['spread','raft'])if(x[kind+'_id'])links.push([kind,'research.html?paired='+x[kind+'_id']+'#cellular']);
   return [x.level+'s',x.rep,statuses[x.status],links,...Object.keys(labels).map(k=>fmt(x[k])),fmt(x.targets),fmt(x.spread_n)];
 }));
 for(const f of ['csv','json']){el(f).hidden=false;el(f).href=api+'/'+r.id+'/'+f;}
 chart();
}
async function refresh(){
 const s=await call();online=true;active=s.active;recovery=s.recovery;
 el('host').replaceChildren();
 for(const [k,v] of Object.entries({ram:'RAM در دسترس',swap:'Swap آزاد',disk:'دیسک آزاد',memPressure:'فشار کامل حافظه',cpuPressure:'فشار پردازنده'})){
   const box=node(el('host'),'div',v);node(box,'b',fmt(s.host[k])+(k.endsWith('Pressure')?' %':' MiB')).dir='ltr';
 }
 selected=active||selected||s.ids[0]?.id;
 el('history').replaceChildren(...s.ids.map(f=>new Option(new Date(f.mtime).toLocaleString('fa-IR')+' · '+f.id.slice(0,8),f.id)));
 if(selected){el('history').value=selected;show(await call('/'+selected));}
}
async function action(task){
 if(busy)return;busy=true;plan();el('error').textContent='';
 try{if(task)await task();await refresh();}catch(e){el('error').textContent=e.message;online=false;}finally{busy=false;plan();}
}
el('plan').onchange=e=>{if(!['confirm','write','fault'].includes(e.target.id))reset();plan();};
el('plan').onsubmit=e=>{e.preventDefault();const b=plan();if(el('start').disabled)return;action(async()=>{reset();selected=(await call('/start',b)).id;});};
el('stop').onclick=()=>action(()=>call('/stop',{id:active}));
el('history').onchange=()=>{selected=el('history').value;action();};
el('metric').onchange=chart;
el('svg').onclick=()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([el('plot').firstChild.outerHTML],{type:'image/svg+xml'}));
 a.download=run.id+'-'+el('metric').value+'.svg';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
};
reset();action();setInterval(()=>action(),6000);

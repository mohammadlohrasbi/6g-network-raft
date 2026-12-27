'use strict';
const CStudy=(()=>{
 const ok=x=>x.outcome==='valid'||x.outcome==='read_ok', finite=x=>Number.isFinite(x)&&x>=0;
 const ratio=(n,d)=>d>0?100*n/d:null;
 function quant(rows,key='ms'){
   const a=rows.map(x=>x[key]).filter(finite).sort((a,b)=>a-b);
   return [50,95,99].map(p=>a[Math.ceil(a.length*p/100)-1]??null);
 }
 function compute(r,targets){
   const rows=r.rows,sent=rows.filter(x=>finite(x.start)),valid=sent.filter(x=>x.outcome==='valid');
   const n=(list,k)=>list.filter(x=>x.outcome===k).length;
   const duration=r.elapsed/1000, rate=v=>duration>0?v/duration:null;
   const busy=n(rows,'busy'),late=n(rows,'late'),reads=n(sent,'read_ok'),unknown=n(sent,'unconfirmed'),invalid=n(sent,'invalid');
   const lat=valid.filter(x=>finite(x.ms)),wait=sent.filter(x=>finite(x.waitMs));
   const key=x=>x.channel+'/'+x.contract,hit=new Set(sent.filter(ok).map(key));
   const covered=targets.filter(t=>hit.has(t)).length;
   const metric=(name,unit,value)=>[name,unit,value];
   const metrics=[metric('slot_budget','slots',r.planned),metric('elapsed','s',duration),metric('sent','requests',sent.length),
     metric('sent_budget','%',ratio(sent.length,r.planned)),metric('busy','slots',busy),metric('late','slots',late),metric('unused','slots',Math.max(0,r.planned-rows.length)),
     metric('valid','writes',valid.length),metric('read_ok','reads',reads),metric('invalid','requests',invalid),metric('unconfirmed','requests',unknown),
     metric('success_sent','%',ratio(valid.length+reads,sent.length)),metric('covered','targets',covered),metric('catalog','targets',targets.length),
     metric('coverage','%',ratio(covered,targets.length)),metric('send_rate','req/s',rate(sent.length)),metric('valid_rate','TPS',rate(valid.length)),
     metric('payload','kbit/s',valid.length&&valid.every(x=>finite(x.bytes))?rate(valid.reduce((s,x)=>s+x.bytes*8,0)/1000):null),
     metric('latency_n','writes',lat.length),...quant(lat).map((v,i)=>metric('P'+[50,95,99][i],'ms',v)),
     metric('wait_n','requests',wait.length),metric('wait_P95','ms',quant(wait,'waitMs')[1])];
   const plots={};
   function plot(id,label,title,unit,names,data,note,ref,lines=false){
     plots[id]={label,title,unit,names,data,note,ref,lines};
   }
   const bins=Array.from({length:30},(_,i)=>[duration*(i+1)/30,0,0,0]);
   if(duration>0){
     for(const x of rows){
       for(const [j,t] of [x.due,x.start,x.outcome==='valid'?x.end:null].entries())
         if(finite(t)&&t<=r.elapsed)bins[Math.min(29,Math.floor(t/r.elapsed*30))][j+1]++;
     }
     for(const b of bins)for(let j=1;j<=3;j++)b[j]*=30/duration;
   }
   plot('load','ارسال و ثبت','Traffic over time','1/s',['Due','Sent','Valid writes'],duration>0?bins:[],
   'هر نقطه نرخ یک بازه و زمان انتهای آن به ثانیه است. فقط نوبت‌های دارای ردیف شمرده می‌شوند. در حالت کم‌مصرف، موعد با سرعت تطبیقی تغییر می‌کند. ارسال شامل خواندن هم هست و ثبت با زمان دریافت تأیید شمارش می‌شود.','8',true);
   plot('slots','سرنوشت نوبت‌ها','Admission','slots',['Count'],[['Sent',sent.length],['Busy',busy],['Late',late],['Unused',Math.max(0,r.planned-rows.length)]],
   'ظرفیت پر و دیرکرد، هر دو پیش از ارسال رخ می‌دهند. بخش استفاده‌نشده از سقف می‌تواند ناشی از پایان زودتر آزمون همراه باشد. علت را در وضعیت اجرا بخوانید.','4');
   plot('result','نتیجهٔ درخواست‌ها','Outcomes after submission','requests',['Count'],[['Valid',valid.length],['Read OK',reads],['Invalid',invalid],['Unknown',unknown],['Other',sent.length-valid.length-reads-invalid-unknown]],
   'بی‌تأیید یعنی نتیجهٔ قطعی در این گزارش موجود نیست. برای تصمیم دربارهٔ ارسال دوباره، شناسهٔ تراکنش را بررسی کنید. Other شامل درخواست‌های در جریان یا فاقد نتیجهٔ شناخته‌شده است.','5');
   plot('wait','انتظار ظرفیت و تأخیر ثبت','Admission and commit latency','ms',['P50','P95','P99'],[
     ['Wait ('+wait.length+')',...quant(wait,'waitMs')],['Commit ('+lat.length+')',...quant(lat)]],
     'ردیف اول زمان انتظار ظرفیت بین ورود و ارسال برای درخواست‌های دارای waitMs است. ردیف دوم فاصلهٔ ارسال تا تأیید نوشتن معتبر است. این دو جمعیت متفاوت‌اند و صدک‌ها جمع‌پذیر نیستند.','4');
   const sorted=lat.map(x=>x.ms).sort((a,b)=>a-b);
   const cdf=[];
   sorted.forEach((v,i)=>{if(v!==sorted[i+1])cdf.push([v,100*(i+1)/sorted.length])});
   plot('cdf','توزیع تأخیر','Valid write latency (ms)','%',['ECDF'],cdf,
   'محور افقی تأخیر از ارسال تا تأیید به میلی‌ثانیه و محور عمودی درصد ثبت‌های معتبر با تأخیر کمتر یا مساوی آن است. انتظار پیش از ارسال جداست. با کمتر از ۱۰۰ نمونه، P99 به بیشینه نزدیک است.','8',true);
   function split(id,label,title,groups,test,ref,note){
     plot(id,label,title,'ms',['P50','P95','P99'],groups.map(([k,name])=>{
       const a=lat.filter(x=>test(x,k));return [name+' ('+a.length+')',...quant(a)]
     }),note+' عدد داخل پرانتز تعداد نوشتن‌های معتبر دارای زمان است. خط تیره یعنی داده نداریم.',ref);
   }
   split('device','گوشی و حسگر','Device latency',[[false,'Phone'],[true,'IoT']],(x,k)=>x.sensor===k,'7','تفاوت نوع قرارداد و ترکیب بار می‌تواند اختلاف تأخیر را توضیح دهد. این سنجه تأخیر رادیویی نیست.');
   split('handover','تغییر آنتن','Device flow latency',[[false,'Normal'],[true,'Handover']],(x,k)=>x.kind==='flow'&&x.handover===k,'3','فقط گام‌های مسیر دستگاه مقایسه شده‌اند. تغییر نزدیک‌ترین آنتن هندسی با تحویل واقعی در شبکهٔ رادیویی متفاوت است.');
   const orgs=Array.from({length:8},(_,i)=>[i+1,'Org '+(i+1)]);
   plot('org','توزیع بار سازمان‌ها','Submitting organization','requests',['Sent','Successful'],orgs.map(([k,label])=>{
     const a=sent.filter(x=>+x.org===k);return [label,a.length,a.filter(ok).length]
   }),'سازمان انتخاب‌شده برای ارسال بر اساس نزدیکی مکانی است. موفقیت شامل خواندن موفق و ثبت معتبر است. این نمودار سهم پردازش تأییدکنندگان را اندازه نمی‌گیرد.','2');
   const channels=[...new Set(targets.map(t=>t.split('/')[0]))].sort();
   plot('coverage','پوشش کانال‌ها','Target coverage','%',['Reached','Successful'],channels.map(k=>{
     const all=targets.filter(t=>t.startsWith(k+'/')),seen=new Set(sent.filter(x=>x.channel===k).map(key));
     return [k,ratio(all.filter(t=>seen.has(t)).length,all.length),ratio(all.filter(t=>hit.has(t)).length,all.length)]
   }),'مخرج هر ردیف تعداد جفت‌های کانال و قرارداد در فهرست کنونی همان کانال است. هر هدف با هر تعداد فراخوانی فقط یک بار شمرده می‌شود.','1');
   return {plots,metrics,covered,sent:sent.length,busy,late,valid:valid.length,reads,unknown,lat:lat.length};
 }
 
 const el=id=>document.getElementById('cs-'+id);
 const fmt=x=>finite(x)?String(+x.toFixed(3)):'—';
 const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const palette=['#244e83','#008178','#bf541c'];
 function graph(p,r){
   const w=820,h=p.lines?405:Math.max(270,150+p.data.length*48),x=p.lines?80:235,right=762,bottom=h-55;
   const high=(arr,min=1)=>arr.reduce((v,t)=>finite(t)?Math.max(v,t):v,min);
   const max=p.unit==='%'?100:high(p.data.flatMap(a=>a.slice(1)),0)||1;
   const t=(a,b,s,size=14,anchor='start',color='#233d54')=>'<text x="'+a+'" y="'+b+'" font-size="'+size+'" text-anchor="'+anchor+'" fill="'+color+'">'+esc(s)+'</text>';
   const line=(a,b,c,d)=>'<path d="M'+a+' '+b+'L'+c+' '+d+'" stroke="#dae5ed"/>';
   let s='<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+esc(p.title)+'" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'" font-family="Arial,sans-serif" direction="ltr"><rect width="100%" height="100%" fill="white"/>';
   s+=t(20,29,p.title+'  /  '+p.unit,20)+t(798,28,'C   ·   '+r.status+'   ·   '+r.config.tps+' target TPS',14,'end');
   p.names.forEach((v,i)=>{s+='<rect x="'+(22+175*i)+'" y="49" width="21" height="8" rx="3" fill="'+palette[i]+'"/>'+t(51+i*175,58,v)});
   if(!p.data.some(a=>a.slice(1).some(finite)))s+=t(410,160,'No eligible observations',18,'middle');
   else if(p.lines){
     const xmax=high(p.data.map(a=>a[0])),X=v=>x+(right-x)*v/xmax,Y=v=>bottom-(bottom-85)*v/max;
     for(let i=0;i<=5;i++)s+=line(x,Y(i*max/5),right,Y(i*max/5))+t(x-10,Y(i*max/5)+5,fmt(max*i/5),13,'end')+t(X(i*xmax/5),bottom+21,fmt(xmax*i/5),13,'middle');
     p.names.forEach((name,j)=>{
       let d=name==='ECDF'?'M'+x+' '+bottom:'';
       for(const a of p.data)d+=name==='ECDF'?'H'+X(a[0])+'V'+Y(a[1]):(d?'L':'M')+X(a[0])+' '+Y(a[j+1]);
       s+='<path d="'+d+'" stroke="'+palette[j]+'" stroke-width="2.8" fill="none" stroke-linejoin="round" stroke-dasharray="'+(['none','9 4','3 3'][j])+'"/>';
     });
     s+=t(795,h-10,p.names[0]==='ECDF'?'Latency (ms)':'Time (s)',12,'end');
   }else{
     for(let i=0;i<=4;i++){const pos=x+(right-x)*i/4;s+=line(pos,80,pos,bottom)+t(pos,bottom+23,fmt(max*i/4),13,'middle')}
     const step=(bottom-80)/p.data.length;
     p.data.forEach(([label,...vs],i)=>{
       const y=80+step*(i+.5);s+=t(x-12,y+5,label,14,'end');
       vs.forEach((v,j)=>{const a=y+(j-(vs.length-1)/2)*14,len=finite(v)?v/max*(right-x):0;
         s+='<rect x="'+x+'" y="'+(a-5)+'" width="'+len+'" height="10" rx="3" fill="'+palette[j]+'"/>'+t(x+len+4,a+4,finite(v)?Number(v.toFixed(1)):'—',12)});
     });
   }
   return s+t(20,h-10,r.id+'   /   '+r.created,12,'start','#506878')+'</svg>';
 }
 let run,summary,base,token=0;
 function save(name,content,type){
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download='C-'+run.id+'-'+name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
 }
 function csv(rows){
   return '\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');
 }
 function draw(){
   const p=summary.plots[el('pick').value];
   el('graph').innerHTML=graph(p,run);
   el('note').textContent=p.note;
   el('ref').href='papers.html#paper-'+p.ref;
   el('ref').textContent='مبنای مقایسه در مقالهٔ '+p.ref+' ←';
   el('svg').onclick=()=>save(el('pick').value+'.svg',graph(p,run),'image/svg+xml');
   el('csv').onclick=()=>save(el('pick').value+'.csv',csv([['id','status','plot','unit',p.lines?p.names[0]==='ECDF'?'latency_ms':'end_s':'group',...p.names],...p.data.map(row=>[run.id,run.status,el('pick').value,p.unit,...row])]),'text/csv');
 }
 function compare(){
   const changes=base?Array.from(new Set([...Object.keys(run.config),...Object.keys(base.r.config)])).filter(k=>JSON.stringify(run.config[k])!==JSON.stringify(base.r.config[k])):[];
   el('diff').textContent=base?'مبنا '+base.r.id+' · '+base.r.status+' · تفاوت تنظیمات فرم '+(changes.join('، ')||'مشاهده نشد')+' · آزمون همراه، وضعیت شبکه و نسخهٔ کد را جدا بررسی کنید. اختلاف دو اجرا دلیل برتری آماری نیست.':'برای مقایسه، یک اجرای دیگر از تاریخچه انتخاب کنید.';
   const rows=[['Metric','Unit','Selected','Reference','Delta']];
   const table=el('table');table.replaceChildren();
   const add=(a,tag)=>{const tr=document.createElement('tr');for(const v of a){const td=document.createElement(tag);td.textContent=v;tr.append(td)}table.append(tr)};
   add(rows[0],'th');
   summary.metrics.forEach(([name,unit,v],i)=>{
     const b=base?.s.metrics[i][2],d=finite(b)&&finite(v)?v-b:null;
     rows.push([name,unit,v,b,d]);add([name,unit,fmt(v),fmt(b),d==null?'—':+d.toFixed(3)],'td');
   });
   el('report').onclick=()=>save('metrics.csv',csv([['run_id','status','reference_id','reference_status',...rows[0]],...rows.slice(1).map(a=>[run.id,run.status,base?.r.id,base?.r.status,...a])]),'text/csv');
 }
 function show(r,catalog,call){
   if(typeof CFigures!=='undefined'){
     try{CFigures.show(r,catalog,call)}catch(e){console.error(e);document.getElementById('cf-panel').hidden=true}
     document.getElementById('cf-jump').hidden=document.getElementById('cf-panel').hidden;
   }
   const changed=run?.id!==r.id;
   run=r;el('panel').hidden=r.mode==='preview';
   if(r.mode==='preview'){token++;base=null;return}
   summary=compute(r,catalog.targets);
   if(changed||!el('pick').options.length){
     token++;base=null;
     el('pick').replaceChildren(...Object.entries(summary.plots).map(([k,p])=>new Option(p.label,k)));
     el('base').replaceChildren(new Option('بدون مبنا',''),...catalog.files.filter(f=>f.id!==r.id).map(f=>new Option(new Date(f.time).toLocaleString('fa-IR')+' · '+f.id.slice(0,8),f.id)));
   }
   el('base').onchange=async()=>{
     const seq=++token,id=el('base').value;base=null;compare();if(!id)return;
     el('diff').textContent='در حال دریافت مبنا…';
     try{
       const other=await call('/'+encodeURIComponent(id));
       if(seq!==token)return;
       if(other.mode==='preview'||other.id!==id)throw Error();
       base={r:other,s:compute(other,catalog.targets)};compare();
     }catch{if(seq===token)el('diff').textContent='مبنای واقعی در دسترس نیست. اجرای دیگری انتخاب کنید.'}
   };
   const s=summary;
   el('story').textContent='از سقف '+r.planned+' نوبت، '+s.sent+' درخواست ارسال شد. '+(s.busy+s.late)+' نوبت پیش از ارسال حذف شد. '+s.valid+' ثبت معتبر و '+s.reads+' خواندن موفق، '+s.covered+' هدف از '+catalog.targets.length+' هدف را پوشش دادند. '+s.unknown+' درخواست بی‌تأیید ماند.';
   el('badge').textContent=(r.status==='finished'?'پایان اجرا':'وضعیت '+r.status)+' · n = '+s.lat;
   el('badge').style.color=r.status==='finished'?'#86f4d9':'#ffd89e';
   el('pick').onchange=draw;draw();compare();
 }
 return {show,compute,graph};
})();
if(typeof module!=='undefined')module.exports=CStudy;

'use strict';
function exportCPlot(svg,name,note){
 const copy=svg.cloneNode(true),box=svg.viewBox.baseVal;
 copy.setAttribute('width',box.width);copy.setAttribute('height',box.height);
 const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:'image/svg+xml'}));
 const img=new Image(),fail=()=>{URL.revokeObjectURL(url);note.textContent='تبدیل تصویر ناموفق بود. از SVG استفاده کنید.'};
 img.onerror=fail;
 img.onload=()=>{
   URL.revokeObjectURL(url);
   const c=document.createElement('canvas');c.width=box.width*3;c.height=box.height*3;
   c.getContext('2d').drawImage(img,0,0,c.width,c.height);
   c.toBlob(blob=>{
     if(!blob)return fail();
     const a=document.createElement('a');a.download=name+'.png';a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
   });
 };
 img.src=url;
}
const CStudy=(()=>{
 const ok=x=>x.outcome==='valid'||x.outcome==='read_ok', finite=x=>Number.isFinite(x)&&x>=0;
 const ratio=(n,d)=>d>0?100*n/d:null;
 const reasons=[['radio','خارج از پوشش','Coverage'],['fabric','ارتباط با Fabric','Fabric transport'],['contract','قرارداد یا ورودی','Contract'],['unknown','نامشخص یا بی‌تأیید','Unclassified']];
 const streams=[['dynamic','ترافیک دستگاه‌ها'],['caliper','Caliper']];
 function breakdown(r){
   const table=el('breakdown');table.replaceChildren();
   el('causes').hidden=!r.causes;
   if(!r.causes)return;
   function line(values,tag){
     const tr=document.createElement('tr');
     for(const value of values){
       const cell=document.createElement(tag);cell.textContent=value;tr.append(cell);
     }
     table.append(tr);
   }
   line(['جریان','مبنای درصد','موفق',...reasons.map(x=>x[1])],'th');
   for(const [k,label] of streams){
     const a=r.causes[k];
     if(!a)continue;
     line([label,a.total,a.success,...reasons.map(([key])=>a.total?a[key]+' ('+ratio(a[key],a.total).toFixed(2)+'٪)':'—')],'td');
   }
   const a=r.causes.dynamic,b=r.causes.caliper;
   el('evidence').textContent='در انتظار پاسخ در ترافیک دستگاه‌ها '+a.pending+' · بازیابی موفق پس از رد رادیویی '+a.recovered+
     (b?' · ردیف‌های Caliper بدون شمارش معتبر '+b.missingRows:' · گزارش همراه Caliper در دسترس نیست.')+
     ' · پایان مهلت یا رد عمومی تأیید، به‌تنهایی نشانهٔ خرابی Fabric نیست.';
 }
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
     metric('sent_budget','%',ratio(sent.length,r.planned)),metric('busy','slots',busy),metric('late','slots',late),metric('unused','slots',Math.max(0,r.planned-rows.filter(x=>x.phase!=='retry').length)),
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
   const causeNote='ترتیب داده‌ها در خروجی، ترافیک دستگاه‌ها و ابزار Caliper است. پوشش رادیویی به رد قطعی ناشی از SINR محدود است. خطای ارتباط با Fabric به پیام صریح قطع ارتباط نیاز دارد. دادهٔ ناموجود خالی می‌ماند.';
   for(const [stream] of streams){
     const a=r.causes?.[stream];
     metrics.push(metric(stream+'_denominator','requests',a?.total??null));
     for(const [k] of reasons){
       metrics.push(metric(stream+'_'+k,'requests',a?.[k]??null),metric(stream+'_'+k+'_pct','%',a?ratio(a[k],a.total):null));
     }
   }
   for(const rate of [true,false]){
     plot(rate?'causeRate':'causeCount',rate?'نرخ عدم موفقیت به تفکیک علت':'تعداد درخواست‌های ناموفق به تفکیک علت',
       rate?'Unsuccessful requests by cause':'Unsuccessful request counts',rate?'%':'requests',['C','Caliper'],
       reasons.map(([k,,name])=>[name,...streams.map(([stream])=>{
         const a=r.causes?.[stream];return !a?.total?null:rate?ratio(a[k],a.total):a[k];
       })]),causeNote,'5');
   }
   const bins=Array.from({length:30},(_,i)=>[duration*(i+1)/30,0,0,0]);
   if(duration>0){
     for(const x of rows){
       for(const [j,t] of [r.arrivals?null:x.due,x.start,x.outcome==='valid'?x.end:null].entries())
         if(finite(t)&&t<=r.elapsed)bins[Math.min(29,Math.floor(t/r.elapsed*30))][j+1]++;
     }
     for(const t of r.arrivals||[])if(finite(t)&&t<=r.elapsed)bins[Math.min(29,Math.floor(t/r.elapsed*30))][1]++;
     for(const b of bins)for(let j=1;j<=3;j++)b[j]*=30/duration;
   }
   plot('load','ارسال و ثبت','Traffic over time','1/s',['Due','Sent','Valid writes'],duration>0?bins:[],
   'هر نقطه نرخ یک بازه و زمان انتهای آن به ثانیه است. برای صف، موعد نوبت‌های رسیده و در گزارش‌های فاقد فهرست ورود، موعد ردیف‌های ثبت‌شده شمرده می‌شود. ارسال شامل خواندن هم هست و ثبت با زمان دریافت تأیید شمارش می‌شود.','8',true);
   plot('slots','سرنوشت نوبت‌ها','Admission','slots',['Count'],[['Sent',sent.length],['Busy',busy],['Late',late],['Unused',Math.max(0,r.planned-rows.filter(x=>x.phase!=='retry').length)]],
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
   }),'هر درخواست بر اساس سازمان ثبت‌شده در گزارش گروه‌بندی شده است. موفقیت شامل خواندن موفق و ثبت معتبر است. این نمودار سهم پردازش تأییدکنندگان را اندازه نمی‌گیرد.','2');
   const channels=[...new Set(targets.map(t=>t.split('/')[0]))].sort();
   plot('coverage','پوشش کانال‌ها','Target coverage','%',['Reached','Successful'],channels.map(k=>{
     const all=targets.filter(t=>t.startsWith(k+'/')),seen=new Set(sent.filter(x=>x.channel===k).map(key));
     return [k,ratio(all.filter(t=>seen.has(t)).length,all.length),ratio(all.filter(t=>hit.has(t)).length,all.length)]
   }),'مخرج هر ردیف تعداد جفت‌های کانال و قرارداد در فهرست کنونی همان کانال است. هر هدف با هر تعداد فراخوانی فقط یک بار شمرده می‌شود.','1');
   const accessModel=typeof module!=='undefined'?require('./c-access'):CAccess;
   const access=accessModel.measure(r);
   const [phone,sensor]=access?.groups||[];
   plot('service','سرویس‌دهی گوشی و حسگر','Unique devices by stage','devices',['Phones','Sensors'],
     ['total','auth','served','bandwidth'].map((k,i)=>[['Configured','Authenticated','Served','Bandwidth'][i],phone?.[k]??null,sensor?.[k]??null]),
     'هر شناسه در هر ردیف یک بار شمرده می‌شود. برای گوشی، سرویس یعنی تخصیص معتبر و برای حسگر یعنی اتصال معتبر. تخصیص پهنای باند گام جداگانه‌ای است.','7');
   plot('routes','مسیر آخرین تخصیص گوشی','Last phone assignment','phones',['Unique phones'],
     ['Direct','Via sensor','Unclear route','No confirmed service'].map((k,i)=>[k,access?.routes[i]??null]),
     'هر گوشی با آخرین تخصیص معتبر خود در یک گروه قرار می‌گیرد. اگر حسگر فقط نامزد بوده باشد، مسیر حسگری محسوب نمی‌شود.','7');
   const links=valid.filter(x=>x.kind==='flow'&&!x.handover&&knownPhone(x)&&x.contract==='LocationBasedAssignment'&&x.channel==='datachannel');
   function knownPhone(x){return x.sensor===false&&x.relay?.policy==='bestSignal'&&x.attempts===1}
   const via=x=>x.relay.used===true&&x.relay.status==='valid';
   const dbGroups=[['Below -6',v=>v< -6],['-6 to <0',v=>v>=-6&&v<0],['0 to <10',v=>v>=0&&v<10],['10 and above',v=>v>=10]];
   plot('signal','انتخاب مسیر بر حسب کیفیت سیگنال','Direct SINR (dB) and route','assignments',['Direct','Via sensor'],
     dbGroups.map(([label,test])=>{
       const a=links.filter(x=>Number.isFinite(x.relay.directDb)&&test(x.relay.directDb));
       return [label,...[false,true].map(k=>a.length?a.filter(x=>via(x)===k).length:null)];
     }),'هر ردیف یک بازه از SINR بهترین آنتن مستقیم در مدل است. فقط تخصیص‌های معتبر گوشی با یک تلاش و سیاست بهترین سیگنال شمرده شده‌اند. یک گوشی ممکن است چند تخصیص داشته باشد.','7');
   const deals=rows.filter(x=>x.relay?.status==='valid');
   plot('savings','تراز انرژی همکاری حسگرها','Modeled relay energy','mJ',['Total'],
     [['Phone saved','savedMicroJ'],['Relay spent','sensorMicroJ'],['Net saved','netMicroJ']].map(([label,k])=>[label,
       deals.length&&deals.every(x=>finite(x.relay[k]))?deals.reduce((n,x)=>n+x.relay[k],0)/1000:null]),
     'صرفه‌جویی خالص برابر صرفه‌جویی گوشی منهای هزینهٔ حسگر در معاملات معتبر است. هر ردیف فقط با مقادیر کامل معاملات محاسبه می‌شود.','4');
   const parts=[sent.filter(x=>x.phase!=='phone_service'),sent.filter(x=>x.phase==='phone_service')];
   plot('extra','بار اصلی و تکمیلی گوشی‌ها','Main and supplemental traffic','requests',['Submitted','Valid writes','Read OK'],
     parts.map((a,i)=>[i?'Supplement':'Main',...([a.length,n(a,'valid'),n(a,'read_ok')].map(v=>r.phoneService?v:null))]),
     'بار اصلی همهٔ درخواست‌های دستگاه‌ها به‌جز مرحلهٔ تکمیلی است. هر گوشی ممکن است برای احراز هویت و تخصیص چند درخواست بفرستد. ستون‌ها تعداد گوشی نیستند.','8');
   const first=new Map(),known=new Set(access?.devices.filter(p=>p.type==='U').map(p=>'dc-'+r.id+'-'+p.id));
   for(const x of valid)if(known.has(x.device)&&x.kind==='flow'&&!x.handover&&x.channel==='datachannel'&&x.contract==='LocationBasedAssignment'&&finite(x.end)&&x.end<=r.elapsed)
     first.set(x.device,Math.min(x.end,first.get(x.device)??Infinity));
   const times=[...first.values()].sort((a,b)=>a-b);
   plot('served','پیشرفت سرویس‌دهی همهٔ گوشی‌ها','Phone service over time','phones',['Served','Remaining'],
     phone?.total&&times.length===phone.served&&duration>0?[0,...bins.map(b=>b[0])].map(t=>{
       const count=times.filter(ms=>ms<=t*1000+1e-6).length;return [t,count,phone.total-count];
     }):[],'در انتهای هر بازه، گوشی‌هایی که دست‌کم یک تخصیص معتبر داشته‌اند شمارش می‌شوند. صفر شدن خط سبزِ باقی‌مانده یعنی همه دست‌کم یک بار سرویس گرفته‌اند. این شاخص اتصال پیوسته را اثبات نمی‌کند.','7',true);
   const windowed=bins.map(()=>({writes:[],sent:[],air:[],cpu:[],mem:[],disk:[],swap:[]}));
   function index(t){return finite(t)&&duration>0&&t<=r.elapsed?windowed[Math.min(29,Math.floor(t/r.elapsed*30))]:null}
   for(const x of sent)index(x.start)?.sent.push(x);
   for(const x of valid)index(x.end)?.writes.push(x);
   for(const x of rows)index(x.airStart)?.air.push(x);
   for(const x of r.samples||[]){
     const b=index(x.ms);if(!b)continue;
     for(const [k,v] of [['cpu',x.hostBusyPct],['mem',x.availableMiB],['disk',x.freeDiskMiB],['swap',x.freeSwapMiB]])if(finite(v))b[k].push(v);
   }
   function trend(id,label,title,unit,names,fn,note,ref){
     plot(id,label,title,unit,names,duration>0?windowed.map((b,i)=>[bins[i][0],...fn(b)]):[],note+' هر نقطه مربوط به یک سی‌ام زمان اجراست. فاصلهٔ خالی یعنی نمونهٔ قابل محاسبه وجود ندارد.',ref,true);
   }
   trend('latency','روند تأخیر ثبت','Write latency over time','ms',['P50','P95','P99'],b=>quant(b.writes),'صدک ثبت‌های معتبر بر اساس زمان تأیید هر بازه محاسبه می‌شود.','8');
   const payload=a=>a.every(x=>finite(x.bytes))?a.reduce((s,x)=>s+x.bytes,0)*.008*30/duration:null;
   trend('payload','روند دادهٔ ارسالی و معتبر','Payload rate','kbit/s',['Submitted','Committed'],b=>[payload(b.sent),payload(b.writes)],'بایت آرگومان‌ها در زمان ارسال و تأیید شمرده می‌شود. سربار و حجم بلوک در محاسبه نیست.','8');
   trend('active','دستگاه‌های فعال در زمان','Active senders','devices',['Phones','Sensors'],b=>[false,true].map(s=>b.sent.every(x=>x.device&&typeof x.sensor==='boolean')?new Set(b.sent.filter(x=>x.sensor===s).map(x=>x.device)).size:null),'تعداد شناسه‌های متمایز ارسال‌کننده در هر بازه. تکرار ارسال یک دستگاه در همان بازه شمارش را زیاد نمی‌کند.','7');
   trend('air','انرژی مدل‌شدهٔ ارسال','Modeled uplink energy','mJ',['Uplink'],b=>[b.air.length&&b.air.every(x=>finite(x.txMilliJ))?b.air.reduce((s,x)=>s+x.txMilliJ,0):null],'مجموع انرژی مدل رادیویی برای ارسال‌هایی که در این بازه شروع شده‌اند. مصرف برق اندازه‌گیری‌شدهٔ سرور نیست.','4');
   trend('cpu','روند استفاده از پردازنده','Host CPU','%',['CPU busy'],b=>[b.cpu.length?b.cpu.reduce((a,v)=>a+v,0)/b.cpu.length:null],'میانگین نمونه‌های استفادهٔ پردازنده در کل سرور، شامل سرویس‌های دیگر.','4');
   trend('memory','حافظه و فضای آزاد','Minimum available capacity','MiB',['RAM','Swap','Disk'],b=>[b.mem,b.swap,b.disk].map(a=>a.length?Math.min(...a):null),'کمترین مقدار در دسترس هر منبع در بازه.','4');
   plot('block','بلوک‌های مشاهده‌شده در هر کانال','Blocks by channel','count',['Distinct blocks','Valid writes'],channels.map(c=>{
     const a=valid.filter(x=>x.channel===c);return [c,a.length&&a.every(x=>/^\d+$/.test(String(x.block)))?new Set(a.map(x=>String(x.block))).size:null,a.length];
   }),'در هر کانال، تعداد بلوک‌های متمایز حاوی ثبت معتبر دستگاه‌ها با تعداد ثبت‌ها مقایسه می‌شود. اگر شمارهٔ بلوک کامل نباشد، تعداد بلوک گزارش نمی‌شود.','1');
   metrics.push(metric('phones_served','phones',phone?.served??null),metric('phones_unserved','phones',phone?phone.total-phone.served:null),metric('via_sensor','phones',access?.routes[1]??null),metric('sensors_served','sensors',sensor?.served??null));
   return {plots,metrics,covered,sent:sent.length,busy,late,valid:valid.length,reads,unknown,lat:lat.length};
 }
 
 const el=id=>document.getElementById('cs-'+id);
 const fmt=x=>finite(x)?String(+x.toFixed(3)):'—';
 const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const palette=['#244e83','#008178','#bf541c'];
 function graph(p,r){
   const w=820,h=p.lines?405:Math.max(270,150+p.data.length*48),x=p.lines?80:235,right=740,bottom=h-55;
   const high=(arr,min=1)=>arr.reduce((v,t)=>finite(t)?Math.max(v,t):v,min);
   const discrete=['phones','devices','assignments','count','requests','slots'].includes(p.unit);
   let max=p.unit==='%'?100:high(p.data.flatMap(a=>a.slice(1)),0)||1;
   const ticks=discrete?Math.min(max,p.lines?5:4):p.lines?5:4;
   if(discrete)max=Math.ceil(max/ticks)*ticks;
   const t=(a,b,s,size=14,anchor='start',color='#233d54')=>'<text x="'+a+'" y="'+b+'" font-size="'+size+'" text-anchor="'+anchor+'" fill="'+color+'">'+esc(s)+'</text>';
   const line=(a,b,c,d)=>'<path d="M'+a+' '+b+'L'+c+' '+d+'" stroke="#dae5ed"/>';
   let s='<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+esc(p.title)+'" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'" font-family="Arial,sans-serif" direction="ltr"><rect width="100%" height="100%" fill="white"/>';
   s+=t(20,29,p.title+'  /  '+p.unit,20)+t(798,28,'C   ·   '+r.status+'   ·   '+r.config.tps+' target TPS',14,'end');
   p.names.forEach((v,i)=>{s+='<rect x="'+(22+175*i)+'" y="49" width="21" height="8" rx="3" fill="'+palette[i]+'"/>'+t(51+i*175,58,v)});
   if(!p.data.some(a=>a.slice(1).some(finite)))s+=t(410,160,'No eligible observations',18,'middle');
   else if(p.lines){
     const xmax=high(p.data.map(a=>a[0])),X=v=>x+(right-x)*v/xmax,Y=v=>bottom-(bottom-85)*v/max;
     for(let i=0;i<=ticks;i++)s+=line(x,Y(i*max/ticks),right,Y(i*max/ticks))+t(x-10,Y(i*max/ticks)+5,fmt(max*i/5),13,'end')+t(X(i*xmax/ticks),bottom+21,fmt(xmax*i/5),13,'middle');
     p.names.forEach((name,j)=>{
       let d=name==='ECDF'?'M'+x+' '+bottom:'';
       let gap=true;
       for(const a of p.data){
         const v=a[j+1];if(!finite(v)){gap=true;continue}
         const cx=X(a[0]),cy=Y(v);
         d+=name==='ECDF'?'H'+cx+'V'+cy:(gap?'M':'L')+cx+' '+cy;
         gap=false;
         if(name!=='ECDF')s+='<circle cx="'+cx+'" cy="'+cy+'" r="3" fill="'+palette[j]+'"><title>'+esc(name)+' · '+fmt(a[0])+' s · '+fmt(v)+'</title></circle>';
       }
       s+='<path d="'+d+'" stroke="'+palette[j]+'" stroke-width="2.8" fill="none" stroke-linejoin="round" stroke-dasharray="'+(['none','9 4','3 3'][j])+'"/>';
     });
     s+=t(795,h-10,p.names[0]==='ECDF'?'Latency (ms)':'Time (s)',12,'end');
   }else{
     for(let i=0;i<=ticks;i++){const pos=x+(right-x)*i/ticks;s+=line(pos,80,pos,bottom)+t(pos,bottom+23,fmt(max*i/ticks),13,'middle')}
     const step=(bottom-80)/p.data.length;
     p.data.forEach(([label,...vs],i)=>{
       const y=80+step*(i+.5);s+=t(x-12,y+5,label,14,'end');
       vs.forEach((v,j)=>{const a=y+(j-(vs.length-1)/2)*14,len=finite(v)?v/max*(right-x):0;
         s+='<rect x="'+x+'" y="'+(a-5)+'" width="'+len+'" height="10" rx="3" fill="'+palette[j]+'"/>'+t(x+len+4,a+4,finite(v)?fmt(v):'—',12)});
     });
   }
   return s+t(20,h-10,r.id+'   /   '+(r.created||''),12,'start','#506878')+'</svg>';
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
   const available=p.data.some(a=>a.slice(1).some(finite));
   el('note').textContent=(available?'':'برای این سنجه نمونهٔ معتبر وجود ندارد. ')+p.note;
   el('png').disabled=el('svg').disabled=el('csv').disabled=!available;
   el('png').onclick=()=>exportCPlot(el('graph').querySelector('svg'),'C-'+run.id+'-'+el('pick').value,el('note'));
   el('all').onclick=()=>{
     const data=[['run','status','plot','x_axis','x','series','unit','value']];
     for(const [id,g] of Object.entries(summary.plots))for(const [x,...vals] of g.data)
       vals.forEach((v,i)=>data.push([run.id,run.status,id,g.lines?id==='cdf'?'latency_ms':'end_s':'group',x,g.names[i],g.unit,v]));
     save('all-charts.csv',csv(data),'text/csv;charset=utf-8');
   };
   el('data').replaceChildren(...[[p.lines?p.names[0]==='ECDF'?'ms':'s':'Group',...p.names],...p.data].map((row,i)=>{
     const tr=document.createElement('tr');
     for(const v of row){const cell=document.createElement(i?'td':'th');cell.textContent=typeof v==='string'?v:fmt(v);tr.append(cell)}
     return tr;
   }));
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
     try{CFigures.show(r,catalog,call)}catch(e){console.error(e);document.getElementById('cf-body').hidden=true;document.getElementById('cf-state').textContent='گزارش مقایسه خوانده نشد. یک اجرای ذخیره‌شدهٔ دیگر انتخاب کنید.'}
     document.getElementById('cf-jump').hidden=document.getElementById('cf-panel').hidden;
   }
   const changed=run?.id!==r.id;
   run=r;el('panel').hidden=r.mode==='preview';
   if(r.mode==='preview'){token++;base=null;return}
   summary=compute(r,catalog.targets);breakdown(r);
   if(changed||!el('pick').options.length){
     token++;base=null;
     el('pick').replaceChildren(...Object.entries(summary.plots).map(([k,p])=>new Option(p.label,k)));
     el('base').replaceChildren(new Option('بدون مبنا',''),...catalog.files.filter(f=>f.id!==r.id).map(f=>new Option(new Date(f.time).toLocaleString('fa-IR')+' · '+f.id.slice(0,8),f.id)));
   }
   for(const opt of el('pick').options){
     const g=summary.plots[opt.value];
     opt.text=g.label+(g.data.some(row=>row.slice(1).some(finite))?'':' · بدون نمونه');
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

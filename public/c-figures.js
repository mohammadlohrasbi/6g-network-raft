'use strict';
const CFigures=(()=>{
const queueStats=typeof module!=='undefined'?require('./c-backlog'):backlog;
const axes={

 users:['تعداد کاربران (گوشی)','Configured phones',7],iot:['تعداد حسگرها','Configured IoT sensors',7],
 activeU:['گوشی فعال در بازه‌های ۱۰ ثانیه‌ای','Active phones / 10 s',7],activeI:['حسگر فعال در بازه‌های ۱۰ ثانیه‌ای','Active sensors / 10 s',7],
 mix:['سهم حسگرها با جمعیت ثابت','Sensor share (%)',7],tps:['بار هدف ترافیک دستگاه‌ها','Target rate (requests/s)',2],
 limit:['سقف درخواست باز','In-flight limit',8],speed:['سرعت گوشی','Phone speed (m/s)',3],
 device:['گوشی و حسگر در یک اجرا','Device class',7],org:['سازمان ارسال‌کننده','Submitting org',2],
 channel:['کانال','Channel',1],contract:['هدف در یک کانال','Contract',1],
 model:['مدل اتصال · پایه ۰، هوشمند ۱، انرژی ۲، سیگنال ۳','Access policy (0 base, 1 adaptive, 2 energy relay, 3 best signal)',7]};
const topics={

 service:['سرویس‌دهی دستگاه‌ها',[
 ['servedU','گوشی با تخصیص معتبر','Served phones','%',1],['servedI','حسگر با اتصال معتبر','Connected sensors','%',1],
 ['directU','سهم مستقیم از گوشی‌های سرویس‌گرفته','Direct share','%',1],['relayU','سهم واسط از گوشی‌های سرویس‌گرفته','Relay share','%',1],
 ['extraU','نوبت‌های تکمیلی گوشی‌ها','Supplemental slots','slots',1],['mainU','پوشش گوشی پیش از تکمیل','Main phase phone service','%',1]]],
 rate:['TPS و نرخ پاسخ',[
 ['valid','نرخ ثبت معتبر','Valid writes','TPS'],['send','نرخ واقعی ارسال','Submitted','req/s'],['read','نرخ پاسخ خواندن','Read responses','reads/s'],
 ['generated','نرخ تولید نوبت جمعیتی','Generated arrivals','slots/s',1],
 ['per','ثبت معتبر به ازای هر دستگاه تعریف‌شده','Per configured device','TPS/device',1]]],
 delay:['تأخیر و انتظار',[
 ['peakQueue','بیشینهٔ طول صف','Peak waiting queue','slots',1],
 ['mean','میانگین تأخیر ثبت','Mean write latency','ms'],['p50','میانهٔ ثبت','P50 write latency','ms'],['p95','صدک ۹۵ ثبت','P95 write latency','ms'],['p99','صدک ۹۹ ثبت','P99 write latency','ms'],
 ['read95','صدک ۹۵ خواندن موفق','P95 read latency','ms'],['wait95','صدک ۹۵ انتظار ظرفیت','P95 admission wait','ms'],['due95','صدک ۹۵ از موعد تا تأیید','P95 due to commit','ms']]],
 quality:['موفقیت و کیفیت خدمت',[['roams','تعداد رومینگ معتبر','Valid handovers','events'],['roam95','صدک ۹۵ ثبت رومینگ','Handover commit P95','ms'],
 ['success','موفقیت از ارسال‌ها','Success','%'],['timely','موفقیت در مهلت','On-time success','%'],['unknown','بی‌تأیید از ارسال‌ها','Unconfirmed','%'],['invalid','نامعتبر از ارسال‌ها','Invalid','%'],
 ['drop','حذف از نوبت‌های پردازش‌شده','Skipped slots','%',1],['coverage','پوشش موفق هدف‌ها','Target coverage','%',1],['flows','تکمیل مسیر دستگاه‌ها','Completed flows','%',1]]],
 data:['نرخ داده', [['offered','دادهٔ ارسالی','Offered payload','kbit/s'],['good','دادهٔ ثبت معتبر','Committed payload','kbit/s']]],
 block:['دفترکل و بلوک',[['blocks','بلوک‌های دارای ثبت معتبر دستگاه‌ها','Observed blocks','blocks'],['density','میانگین ثبت معتبر دستگاه‌ها در هر بلوک مشاهده‌شده','Valid writes per block','tx/block']]],
 resources:['منابع سرور',[['cpu','میانگین نمونه‌های پردازنده','Mean sampled host CPU','%',1],['ram','کمترین حافظهٔ در دسترس','Minimum available RAM','MiB',1],['swap','بیشینهٔ Swap مصرفی','Peak swap','MiB',1]]],
 energy:['انرژی تخمینی',[['uplink','انرژی ارسال دستگاه‌ها (مدل رادیویی)','Modeled uplink energy','mJ',1],['energy','انرژی با توان ثابت','Modeled energy','J',1],['cost','انرژی تخمینی به ازای هر ثبت','Modeled energy per write','J/write',1]]],
 relay:['همکاری حسگرها',[
 ['relayDeals','معاملات معتبر واسط','Valid relay deals','deals'],
 ['relaySuccess','معاملهٔ معتبر از جست‌وجوها','Relay deal yield','%'],
 ['relayPhone','صرفه‌جویی گوشی در معاملات','Phone savings','µJ'],
 ['relayCost','انرژی حسگرهای واسط','Relay energy','µJ'],
 ['relayNet','صرفه‌جویی خالص معاملات','Net energy saved','µJ'],
 ['relayPaid','پاداش واسط‌ها','Relay compensation','microtokens']]],
 link:['پوشش و بازیابی',[
 ['rejectRate','رد نهایی پوشش از ارسال‌ها','Coverage refusal','%'],['recoverRate','بازیابی از نوبت‌های ردشده','Recovered','%'],['recoverMs','میانگین زمان بازیابی','Recovery time','ms'],['bwSuccess','موفقیت تخصیص پهنای باند','Bandwidth success','%'],['roamSuccess','موفقیت رومینگ','Handover success','%'],['airCost','انرژی ارسال به ازای ثبت معتبر','Uplink per commit','mJ/write',1]]]};
const all=Object.values(topics).flatMap(v=>v[1]),finite=x=>Number.isFinite(x)&&x>=0;
const sum=a=>a.reduce((v,x)=>v+x,0),mean=a=>a.length?sum(a)/a.length:null;
const pct=(a,b)=>b?100*a/b:null;
const clean=(a,k)=>a.map(x=>x[k]).filter(finite).sort((x,y)=>x-y);
const q=(a,p=95)=>a[Math.ceil(a.length*p/100)-1]??null;
const ok=x=>x.outcome==='valid'||x.outcome==='read_ok';
function measure(r,targets){
 const rows=r.rows, sent=rows.filter(x=>finite(x.start)),writes=sent.filter(x=>x.outcome==='valid'),reads=sent.filter(x=>x.outcome==='read_ok');
 const sec=r.elapsed/1000, rate=n=>sec>0?n/sec:null;
 const bits=a=>a.length&&a.every(x=>finite(x.bytes))?rate(sum(a.map(x=>x.bytes))*8/1000):null;
 const lat=clean(writes,'ms'),success=sent.filter(ok),d=clean(success,'ms'),samples=r.samples||[];
 const hits=new Set(success.map(x=>x.channel+'/'+x.contract));
 const blocks=writes.length&&writes.every(x=>x.channel&&/^\d+$/.test(String(x.block)))?new Set(writes.map(x=>x.channel+'/'+x.block)).size:null;
 const devices=r.config.users+r.config.iot;
 const skipped=rows.filter(x=>['busy','late'].includes(x.outcome)).length;
 const due=writes.filter(x=>finite(x.end)&&finite(x.due)&&x.end>=x.due).map(x=>x.end-x.due).sort((a,b)=>a-b);
 const delay=clean(sent,'waitMs'),rlat=clean(reads,'ms');
 const roams=writes.filter(x=>x.handover===true);
 const queue=queueStats(r);
 const rejected=sent.filter(x=>x.rejectInfo),bw=sent.filter(x=>x.contract?.endsWith('Bandwidth')),handover=sent.filter(x=>x.handover);
 const trials=rows.filter(x=>x.relay),deals=trials.filter(x=>x.relay.status==='valid');
 const totalRelay=k=>deals.length&&deals.every(x=>finite(x.relay[k]))?sum(deals.map(x=>x.relay[k])):null;
 const access=r.config.population?(typeof module!=='undefined'?require('./c-access'):CAccess).measure(r):null;
 const [u,i]=access?.groups||[];
 const values={servedU:u?pct(u.served,u.total):null,servedI:i?pct(i.served,i.total):null,
 directU:u?pct(access.routes[0],u.served):null,relayU:u?pct(access.routes[1],u.served):null,
 extraU:r.phoneService?.extra??null,mainU:finite(r.phoneService?.mainServed)?pct(r.phoneService.mainServed,u?.total):null,
 relayDeals:r.config.population?.relay?deals.length:null,relaySuccess:pct(deals.length,trials.length),
 relayPhone:totalRelay('savedMicroJ'),relayCost:totalRelay('sensorMicroJ'),relayNet:totalRelay('netMicroJ'),relayPaid:totalRelay('paidMicro'),rejectRate:r.radioVersion?pct(sent.filter(x=>x.outcome==='radio_rejected').length,sent.length):null,
 recoverRate:pct(rejected.filter(ok).length,rejected.length),recoverMs:mean(clean(rejected,'recoveryMs')),
 bwSuccess:pct(bw.filter(ok).length,bw.length),roamSuccess:pct(handover.filter(ok).length,handover.length),
 airCost:r.config.population?.radio&&writes.length?sum(rows.filter(x=>finite(x.airStart)).map(x=>x.txMilliJ))/writes.length:null,
 peakQueue:queue?.peak??null,generated:queue?rate(queue.generated):null,roams:roams.length,roam95:q(clean(roams,'ms')),uplink:r.config.population?.radio&&rows.some(x=>finite(x.airStart))?sum(rows.filter(x=>finite(x.airStart)).map(x=>x.txMilliJ)):null,valid:rate(writes.length),send:rate(sent.length),read:rate(reads.length),per:devices?rate(writes.length/devices):null,
 mean:mean(lat),p50:q(lat,50),p95:q(lat),p99:q(lat,99),read95:q(rlat),wait95:q(delay),due95:q(due),
 success:pct(success.length,sent.length),unknown:pct(sent.filter(x=>x.outcome==='unconfirmed').length,sent.length),
 invalid:pct(sent.filter(x=>x.outcome==='invalid').length,sent.length),
 drop:pct(skipped,rows.filter(x=>x.phase!=='retry').length),coverage:pct(targets.filter(t=>hits.has(t)).length,targets.length),
 flows:pct(new Set(writes.filter(x=>x.kind==='flow'&&x.device&&x.step===4&&x.handover===false).map(x=>x.device)).size,devices),
 offered:bits(sent),good:bits(writes),blocks,density:blocks?writes.length/blocks:null,
 cpu:mean(clean(samples,'hostBusyPct')),ram:clean(samples,'availableMiB')[0]??null,
 swap:clean(samples.filter(x=>finite(x.swapMiB)&&finite(x.freeSwapMiB)).map(x=>({v:x.swapMiB-x.freeSwapMiB})),'v').at(-1)??null};
 return {values,d,sec,sent:sent.length,writes:writes.length,reads:reads.length,latencyN:lat.length,waitN:delay.length,readN:rlat.length,dueN:due.length};
}
function get(m,k,deadline,watts){
 if(k.startsWith('study:'))return studyValue(m.plots,k,deadline);
 if(k==='timely')return deadline>0&&m.d.length===m.reads+m.writes?pct(m.d.filter(v=>v<=deadline).length,m.sent):null;
 if(k==='energy'||k==='cost')return watts>0&&m.sec>0&&(k==='energy'||m.writes)?watts*m.sec/(k==='cost'?m.writes:1):null;
 return m.values[k]??null;
}
const stable=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);

// Keep the same observations as the single-run chart. Compare a cell, never
// pool requests across repeats or match elapsed seconds across unequal runs.
function nodePlots(r){
 const groups=Array.from({length:8},(_,i)=>['Peer '+(i+1),'peer0.org'+(i+1)+'.example.com'])
   .concat([1,2,3].map(i=>['Orderer '+i,'orderer'+(i===1?'':i)+'.example.com']));
 const snapshots=(r.samples||[]).map(s=>s.fabric);
 const plots={};
 function add(id,label,title,unit,names,data,note){
   plots[id]={label,title,unit,names,data,note,ref:2,lines:false};
 }
 const note='برای هر کانتینر Fabric و فرایندهای داخل آن. خط تیره یعنی نمونهٔ معتبر در دسترس نیست. گزارش قدیمی منابع گره را ندارد.';
 add('nodeCpu','پردازندهٔ گره‌ها','Container CPU','% core',['Time mean','Peak interval'],groups.map(([label,name])=>{
   let total=0,duration=0,peak=null;
   snapshots.forEach((s,i)=>{
     const ms=s?.time-snapshots[i-1]?.time,v=s?.nodes[name]?.cpu;
     if(ms>0&&finite(v)){total+=ms*v;duration+=ms;peak=Math.max(peak??0,v)}
   });
   return [label,duration?total/duration:null,peak];
 }),note+' صد درصد معادل یک هسته است. میانگین با طول بازه وزن‌دهی می‌شود.');
 add('nodeMem','حافظهٔ گره‌ها','Container memory','MiB',['Mean RAM','Peak RAM','Peak Swap'],groups.map(([label,name])=>{
   const samples=snapshots.map(s=>s?.nodes[name]).filter(Boolean),ram=clean(samples,'ram');
   return [label,mean(ram),ram.at(-1)??null,clean(samples,'swap').at(-1)??null];
 }),note+' حافظهٔ جاری گروه لینوکس شامل کش است. بیشینه فقط میان نمونه‌هاست.');
 const traffic=groups.slice(0,8).map(([label],i)=>{
   const sent=r.rows.filter(a=>+a.org===i+1&&finite(a.start)),valid=sent.filter(a=>a.outcome==='valid');
   const lat=clean(valid,'ms');
   const rate=n=>r.elapsed>0?n*1000/r.elapsed:null;
   return ['Org '+(i+1),[rate(sent.length),rate(valid.length),rate(sent.filter(a=>a.outcome==='read_ok').length)],
     [q(lat,50),q(lat),q(lat,99)],[pct(sent.filter(ok).length,sent.length),pct(sent.filter(a=>a.outcome==='unconfirmed').length,sent.length)]];
 });
 const info='بر اساس سازمان ارسال‌کنندهٔ درخواست دستگاه‌ها. این سنجه عملکرد مستقل همتا یا ترتیب‌دهنده را اندازه نمی‌گیرد.';
 for(const [i,id,label,title,unit,names] of [
   [1,'orgRate','نرخ هر سازمان','Org throughput','1/s',['Sent','Valid writes','Read OK']],
   [2,'orgDelay','تأخیر هر سازمان','Org write latency','ms',['P50','P95','P99']],
   [3,'orgQuality','کیفیت هر سازمان','Org outcomes','%',['Successful','Unknown']]])
   add(id,label,title,unit,names,traffic.map(a=>[a[0],...a[i]]),info);
 return plots;
}
function studyPlots(r,targets){
 if(r.mode!=='fabric'||!Array.isArray(r.rows))return {};
 const study=typeof module!=='undefined'?require('./c-study'):CStudy;
 return {...study.compute(r,targets).plots,...nodePlots(r)};
}
function cellKey(id,p,i){
 return p.lines?String(i+(id==='served'?0:1)):String(p.data[i][0]).replace(/ \(\d+\)$/,'');
}
function studyValue(plots,k,deadline){
 const [,id,col,key]=k.split(':');
 const p=plots?.[id];
 if(!p)return null;
 if(id==='cdf'){
   if(!finite(deadline)||deadline<=0||!p.data.length)return null;
   let v=0;
   for(const [ms,share] of p.data){if(ms>deadline)break;v=share}
   return v;
 }
 const row=p.data.find((_,i)=>cellKey(id,p,i)===key);
 return row?.[Number(col)+1]??null;
}
function describe(r,targets){
 const t=r.test;
 const test=t?Object.fromEntries('name type cycles scope channel contract conditions targets repeat txNumber reports_per_second record_bytes role count tps deadline_ms'.split(' ').map(k=>[k,t[k]])):null;
 return {id:r.id,status:r.status,mode:r.mode,config:r.config,created:r.created,test,site:r.sites,layout:r.layoutSeed,readVersion:r.readControl?.version||0,managed:!!r.generation?.managed,suite:!!r.suite,
 complete:r.status==='finished'&&(!t||t.status==='finished'&&(!t.expectedRows||(t.quality?.executed??t.completeRows)===t.expectedRows)),m:{...measure(r,targets),plots:studyPlots(r,targets)}};
}
const value=(c,x)=>x==='model'?(c.population?c.population.bestSignal?3:c.population.relay?2:Number(!!c.population.adaptive):null):x==='mix'?100*c.iot/(c.users+c.iot):c[x];
function signature(a,x){
 const config={...a.config};
 if(x==='tps'&&config.population){
   const {phone,sensor,...fixed}=config.population;
   config.population={...fixed,phoneToSensor:+(phone/sensor).toFixed(10)};
 }
 if(x==='model'&&config.population){config.population={...config.population};delete config.population.adaptive;delete config.population.relay;delete config.population.bestSignal;}
 // At fixed per-device rates a population sweep necessarily changes the sum.
 if(config.population&&['users','iot','mix'].includes(x))delete config.tps;
 if(x==='mix'){if(config.population)config.deviceRates=config.population;config.population=config.users+config.iot;delete config.users;delete config.iot}else delete config[x];
 return stable({config,test:a.test,site:a.site,layout:a.layout,readVersion:a.readVersion||0,managed:!!a.managed,suite:a.suite});
}
function aggregate(list,ref,x,k,deadline,watts,partial=false,full=false){
 const base=signature(ref,x),bins=new Map(),audit=[],seen=new Set();
 for(const a of list){
  if(seen.has(a.id))continue;seen.add(a.id);
  const n=value(a.config,x),[,plot,col]=k.split(':');
  const v=full?a.m.plots?.[plot]?.data.filter(row=>finite(row[+col+1])).length:get(a.m,k,deadline,watts);
  const reason=a.mode!=='fabric'||(!a.complete&&!(partial&&a.status==='partial'))||!(a.m.sec>0)||!a.m.sent?'incomplete':!finite(n)||signature(a,x)!==base?'different':(!finite(v)||full&&!v)?'missing':'included';
  audit.push({a,n,v,reason});
  if(reason!=='included')continue;
  if(!bins.has(n))bins.set(n,[]);
  bins.get(n).push(v);
 }
 const series=[...bins].sort(([a],[b])=>a-b).map(([n,vs])=>{
  const avg=mean(vs),sd=vs.length>1?Math.sqrt(sum(vs.map(v=>(v-avg)**2))/(vs.length-1)):null;
  return [n,avg,vs.length,sd,Math.min(...vs),Math.max(...vs)];
 });
 return {series,audit};
}
const fmt=n=>finite(n)?String(+n.toFixed(4)):'—';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const windowKeys=['valid','send','read','p50','p95','p99','mean','good','offered'];
function windows(r,x,k='valid'){
 const count=Math.floor(r.elapsed/10000);
 if(r.rows.some(a=>finite(a.start)&&(typeof a.sensor!=='boolean'||!a.device||(a.outcome==='valid'&&!finite(a.end)))))return [];
 if(!Number.isSafeInteger(count)||count<1||count>5000)return [];
 const bins=Array.from({length:count},(_,i)=>({i,actors:new Set(),writes:[],submitted:[],reads:0}));
 for(const a of r.rows){
  if(!finite(a.start))continue;
  const b=bins[Math.floor(a.start/10000)];
  if(b)b.submitted.push(a);
  if(b&&a.sensor===(x==='activeI')&&a.device)b.actors.add(a.device);
  const end=finite(a.end)&&a.end<=r.elapsed?bins[a.end===r.elapsed&&a.end===count*10000?count-1:Math.floor(a.end/10000)]:null;
  if(end&&a.outcome==='valid')end.writes.push(a);
  if(end&&a.outcome==='read_ok')end.reads++;
 }
 return bins.map(b=>{
   const lat=clean(b.writes,'ms'),bits=arr=>arr.every(a=>finite(a.bytes))?sum(arr.map(a=>a.bytes))*.0008:null;
   const v={valid:b.writes.length/10,send:b.submitted.length/10,read:b.reads/10,good:bits(b.writes),offered:bits(b.submitted),
     p50:q(lat,50),p95:q(lat),p99:q(lat,99),mean:mean(lat)};
   return [b.i*10,(b.i+1)*10,b.actors.size,v[k]??null];
 });
}
function graph(series,axis,metric,ref,caption,group){
 const h=group?Math.max(320,180+series.length*40):480,l=group?370:98,right=856,top=104,bottom=h-74;
 const text=(x,y,s,anchor='start',size=14,color='#234057')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" font-size="'+size+'" fill="'+color+'">'+esc(s)+'</text>';
 const line=(a,b,c,d,col='#dfe7ed',width=1)=>'<path d="M'+a+' '+b+'L'+c+' '+d+'" stroke="'+col+'" stroke-width="'+width+'"/>';
 let svg='<svg xmlns="http://www.w3.org/2000/svg" width="960" height="'+h+'" viewBox="0 0 960 '+h+'" role="img" aria-label="'+esc(metric[2]+' by '+axis[1])+'" direction="ltr" font-family="Arial,sans-serif"><rect width="100%" height="100%" fill="#fff"/>';
 svg+=text(25,35,metric[2]+' ('+metric[3]+')', 'start',Math.min(22,875/(metric[2].length+metric[3].length+3)))+text(935,33,axis[1],'end',17,'#007469')+text(25,64,caption)+text(25,h-12,'6G Cellular Lab   /   '+ref.id+'   /   '+ref.status,'start',12);
 const max=metric[3]==='%'?100:Math.max(0,...series.map(a=>a[5]).filter(finite))*1.08||1;
 if(group){
  const dy=(bottom-top)/series.length;
  series.forEach(([name,v],i)=>{
   const y=top+dy*(i+.5),w=finite(v)?v/max*(right-l):0;
   svg+=text(l-12,y+5,name,'end',13)+line(l,y,right,y,'#edf3f6',14)+line(l,y,l+w,y,'#087d77',14)+text(l+w+10,y+4,fmt(v));
  });
 }else if(series.length){
  const lo=series[0][0],hi=series.at(-1)[0],X=n=>hi===lo?(l+right)/2:l+(right-l)*(n-lo)/(hi-lo),Y=v=>bottom-(bottom-top)*v/max;
  for(let i=0;i<=5;i++){const v=max*i/5;svg+=line(l,Y(v),right,Y(v))+text(l-10,Y(v)+5,fmt(v),'end',13)}
  let last=-100;
  series.forEach(([n,v,count,sd,min,high],i)=>{
   const x=X(n),y=Y(v);
   if(i)svg+=line(X(series[i-1][0]),Y(series[i-1][1]),x,y,'#137976',2.5);
   if(count>1)svg+=line(x,Y(min),x,Y(high),'#b55c20',2)+line(x-5,Y(min),x+5,Y(min),'#b55c20',2)+line(x-5,Y(high),x+5,Y(high),'#b55c20',2);
   svg+='<circle cx="'+x+'" cy="'+y+'" r="5.5" fill="#006d68" stroke="white" stroke-width="1.5"><title>'+fmt(n)+' : '+fmt(v)+' | n='+count+'</title></circle>';
   if(x-last>=62&&(i===series.length-1||right-x>=62)){
    svg+=text(x,bottom+22,fmt(n),'middle')+text(x,Y(high)-12,'n='+count,'middle',12);last=x;
   }
  });
 }
 return svg+text((l+right)/2,h-34,axis[1],'middle',15)+'</svg>';
}
const $=id=>document.getElementById('cf-'+id);
const option=(id,entries)=>$(id).replaceChildren(...entries.map(([k,v])=>new Option(v,k)));
const isGroup=x=>['device','org','channel','contract'].includes(x);
const activeWindow=x=>x==='activeU'||x==='activeI';
// Keep each run independent. Use real seconds, omit gaps and draw the ECDF as steps.
function overlay(audit,id,col,p,axis,page){
 const curves=[];
 for(const item of audit){
   const {a,n}=item,plot=a.m.plots?.[id];
   if(item.reason!=='included')continue;
   const points=plot.data.map((row,i)=>[p.lines?row[0]:cellKey(id,plot,i),row[+col+1]]);
   curves.push({a,n,points});
 }
 curves.sort((a,b)=>a.n-b.n);
 const pages=Math.ceil(curves.length/6),index=Math.min(page,Math.max(0,pages-1));
 const visible=curves.slice(index*6,index*6+6);
 const header=['run_id','run_status',axis,id==='cdf'?'latency_ms':p.lines?'elapsed_s':'group',p.names[col]];
 const rows=visible.flatMap(({a,n,points})=>points.map(([x,y])=>[a.id,a.status,n,x,y]));
 const keys=[...new Set(rows.map(row=>row[3]))];
 const high=(i)=>rows.reduce((m,row)=>finite(row[i])?Math.max(m,row[i]):m,0)||1;
 const ymax=p.unit==='%'?100:high(4)*1.08,xmax=high(3);
 const width=1000,height=p.lines?560:Math.max(380,210+keys.length*52);
 const left=p.lines?96:233,right=956,top=154,bottom=height-62;
 const X=x=>left+x/xmax*(right-left),Y=y=>bottom-y/ymax*(bottom-top);
 const palette=['#076b77','#c45216','#4844aa','#16743a','#b92f67','#725129'];
 const label=(x,y,msg,anchor='start',size=14)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" text-anchor="'+anchor+'">'+esc(msg)+'</text>';
 let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="'+height+'" viewBox="0 0 1000 '+height+'" role="img" direction="ltr" font-family="Arial,sans-serif" fill="#163551"><rect width="100%" height="100%" fill="white"/>';
 svg+=label(26,33,p.title+' / '+p.names[col]+' ('+p.unit+')','start',21)+label(970,32,'C   /   '+axis+'   /   '+(index+1)+' of '+pages,'end');
 for(let i=0;i<=5;i++){
   const y=Y(ymax*i/5),x=left+(right-left)*i/5;
   svg+='<path stroke="#dae4ee" d="'+(p.lines?'M'+left+' '+y+'H'+right:'M'+x+' '+top+'V'+bottom)+'"/>';
   if(p.lines)svg+=label(left-12,y+5,fmt(ymax*i/5),'end');
   svg+=label(x,bottom+22,fmt((p.lines?xmax:ymax)*i/5),'middle');
 }
 svg+=label((left+right)/2,height-10,p.lines?id==='cdf'?'Write latency (ms)':'Elapsed time (s)':p.unit,'middle');
 if(!p.lines)keys.forEach((key,i)=>{svg+=label(left-12,top+30+i*52,key,'end')});
 visible.forEach(({a,n,points},j)=>{
   const color=palette[j],lx=25+j%3*323,ly=75+Math.floor(j/3)*34;
   svg+='<rect x="'+lx+'" y="'+(ly-11)+'" width="22" height="9" rx="3" fill="'+color+'"/>'+label(lx+30,ly,fmt(n)+'  /  '+a.id.slice(0,8)+'  ·  '+a.status);
   let d=id==='cdf'?'M'+left+' '+bottom:'',gap=true;
   for(const [key,v] of points){
     if(!finite(v)){gap=true;continue}
     if(!p.lines){
       const y=top+26+52*keys.indexOf(key)+(j-(visible.length-1)/2)*7;
       svg+='<rect x="'+left+'" y="'+(y-3)+'" height="6" width="'+(v/ymax*(right-left))+'" fill="'+color+'"/>';
       if(v===0)svg+='<circle cx="'+left+'" cy="'+y+'" r="2.5" fill="'+color+'"/>';
     }else{
       const x=X(key),y=Y(v);
       d+=id==='cdf'?'H'+x+'V'+y:(gap?'M':'L')+x+' '+y;
       if(id!=='cdf')svg+='<circle cx="'+x+'" cy="'+y+'" r="3" fill="'+color+'"/>';
       gap=false;
     }
   }
   if(d)svg+='<path d="'+d+'" stroke="'+color+'" fill="none" stroke-width="2.5" opacity=".86"/>';
 });
 return {svg:svg+'</svg>',rows,header,pages,index,count:curves.length};
}
// Shared preset. The existing server validates every point before submission.
function atlasPlan(){
 return {base:{users:5,iot:10,speed:15,seconds:200,limit:3,phoneRate:.2,sensorRate:.1},
   levels:{users:[5,10,20],iot:[10,20,30],mix:[3,6,10],speed:[0,15,30],limit:[1,3,6],tps:[1,2,4]}};
}
function inventory(list,ref,x,deadline,watts,partial){
 const base=signature(ref,x),seen=new Set(),eligible=[];
 for(const a of list){
   if(seen.has(a.id)||a.mode!=='fabric'||!(a.complete||partial&&a.status==='partial')||!a.m.sent||!(a.m.sec>0)||!finite(value(a.config,x))||signature(a,x)!==base)continue;
   seen.add(a.id);eligible.push(a);
 }
 const entries=[];
 function add(topic,col,label,check,hint){
   const levels=new Set();
   for(const a of eligible)if(check(a.m))levels.add(value(a.config,x));
   entries.push({topic,col,label,count:levels.size,hint});
 }
 for(const [topic,[name,items]] of Object.entries(topics))for(const [k,label] of items){
   const hint=['energy','cost'].includes(k)&&!(watts>0)?'توان فرضی را به وات وارد کنید':
     k==='timely'&&!(deadline>0)?'مهلت مثبت وارد کنید':
     k.startsWith('recover')?'رد و بازیابی ثبت‌شده لازم است':
     k.startsWith('roam')?'نمونهٔ رومینگ لازم است':
     topic==='relay'?'جست‌وجو یا معاملهٔ معتبر حسگر لازم است':'نمونهٔ معتبر کافی نیست';
   add(topic,k,name+' · '+label,m=>finite(get(m,k,deadline,watts)),hint);
 }
 for(const [id,p] of Object.entries(ref.m.plots)){
   p.names.forEach((name,i)=>add('study:'+id,String(i),p.label+' · '+name,
     m=>m.plots?.[id]?.data.some(row=>finite(row[i+1])),
     id.startsWith('node')?'نمونهٔ گره در اجرای جدید لازم است':'نمونهٔ معتبر کافی نیست'));
 }
 return entries;
}
let sourceRun=null,request=0,latest,sourceFiles;
function show(r,catalog,call){
 latest=r;
 const source=$('source');
 if(sourceFiles!==catalog.files||catalog.chartBatch){
   sourceFiles=catalog.files;
   source.replaceChildren(new Option('اجرای انتخابی',''),...sourceFiles.map(f=>new Option(new Date(f.time).toLocaleString('fa-IR')+' · '+f.id.slice(0,8),f.id)));
   sourceRun=null;request++;
 }
 source.onchange=async()=>{
   const id=source.value,token=++request;
   current=null;sourceRun=null;
   if(!id)return show(latest,catalog,call);
   $('body').hidden=$('mirror').hidden=true;
   $('state').textContent='در حال خواندن مبنای مقایسه…';
   try{
     const saved=await call('/'+encodeURIComponent(id));
     if(token!==request)return;
     if(saved.id!==id||!Array.isArray(saved.rows))throw Error();
     sourceRun=saved;show(latest,catalog,call);
   }catch{
     if(token!==request)return;
     current=sourceRun=null;source.value='';
     $('body').hidden=true;$('state').textContent='خواندن گزارش ناموفق بود. دوباره انتخاب کنید.';
   }
 };
 if(source.value&&!sourceRun){$('mirror').hidden=true;return;}
 if(sourceRun)r=sourceRun;
 const panel=$('panel');
 if(!panel)return;
 const batch=catalog?.chartBatch&&catalog.chartBatch.id===r.id?catalog.chartBatch:null;
 const blocked=(!batch&&r.series?.status==='running')||r.mode!=='fabric'||!['finished','partial','failed','stopped','interrupted'].includes(r.status);
 $('body').hidden=blocked;
 $('mirror').hidden=blocked||!!sourceRun;
 $('state').textContent=blocked?(r.mode!=='fabric'?'پیش‌نمایش فاقد اندازه‌گیری واقعی است. یک گزارش ذخیره‌شده انتخاب کنید.':'آزمایش هنوز پایان نیافته است. برای مقایسه بدون توقف آزمایش، یک گزارش ذخیره‌شده انتخاب کنید.'):'مبنای مقایسه · '+r.id.slice(0,8)+' · '+r.status;
 if(blocked){current=null;return}
 if(current?.id===r.id&&!batch&&!current.savedOnly)return;
 const selected=describe(r,catalog.targets);current=selected;
 selected.savedOnly=!!batch;
 let ref=selected;
 const series=batch?null:r.series;
 const preset=batch?.axes||series?.axes;
 const notice=batch?.notice||'';
 const ids=series?.stages.filter(t=>!series.matrix||t.name===r.test?.name).map(t=>t.id).filter(Boolean)||[];
 const pool=batch?[...batch.list]:[ref],queue=batch||series?[]:[...new Set(catalog.files.map(f=>f.id).filter(id=>id!==r.id))];
 let errors=0;
 const channels=[...new Set(catalog.targets.map(t=>t.split('/')[0]))].sort();
 option('channel',channels.map(x=>[x,x]));
 option('axis',Object.entries(axes).map(([k,a])=>[k,a[0]]));
 $('partial').checked=false;
 if(preset?.length)$('axis').value=preset[0];
 else if(!ref.complete)$('axis').value=r.elapsed>=10000?'activeU':'device';
 const plots=selected.m.plots;
 let page=0;
 $('full').checked=false;
 const details=Object.entries(plots).map(([id,p])=>['study:'+id,'اجرای انتخابی · '+p.label]);
 const labels={'Valid writes':'ثبت معتبر','Due':'موعد','Sent':'ارسال','Successful':'موفق','Submitted':'ارسال','Committed':'ثبت','Served':'سرویس‌گرفته','Remaining':'باقی‌مانده','Count':'تعداد','Read OK':'خواندن موفق','Phones':'گوشی','Sensors':'حسگر','Direct':'مستقیم','Via sensor':'از طریق حسگر','Reached':'فراخوانی','Distinct blocks':'بلوک متمایز','ECDF':'درصد ثبت تا مهلت','Busy':'ظرفیت پر','Late':'دیرکرد','Unused':'استفاده‌نشده','Valid':'معتبر','Invalid':'نامعتبر','Unknown':'بی‌تأیید','Other':'سایر','Wait':'انتظار','Commit':'ثبت','Phone':'گوشی','IoT':'حسگر','Normal':'عادی','Handover':'رومینگ','Main':'اصلی','Supplement':'تکمیلی','Configured':'تعریف‌شده','Authenticated':'احراز هویت','Bandwidth':'پهنای باند','No confirmed service':'بدون سرویس تأییدشده','Unclear route':'مسیر نامشخص','Phone saved':'صرفه‌جویی گوشی','Relay spent':'هزینهٔ حسگر','Net saved':'صرفه‌جویی خالص','Total':'مجموع','Unique phones':'گوشی یکتا','CPU busy':'مصرف پردازنده','Uplink':'ارسال بالارونده'};
 Object.assign(labels,{'Time mean':'میانگین وزنی زمان','Peak interval':'اوج بازه','Mean RAM':'میانگین حافظه','Peak RAM':'اوج حافظه','Peak Swap':'اوج Swap'});const fa=v=>Object.hasOwn(labels,v)?labels[v]:v;
 const chosen=()=>$('topic').value.split(':')[1];
 function changeAxis(){
  const x=$('axis').value,group=isGroup(x),last=$('topic').value;
  option('topic',Object.entries(topics).sort(([a],[b])=>Number(b==='rate')-Number(a==='rate')).filter(([,a])=>!activeWindow(x)||a[1].some(m=>windowKeys.includes(m[0]))).filter(([,a])=>a[1].some(m=>!group||!m[4])).map(([k,a])=>[k,a[0]]).concat(group||activeWindow(x)?[]:details));
  if([...$('topic').options].some(o=>o.value===last))$('topic').value=last;
  $('channel').parentElement.hidden=x!=='contract';$('policy').hidden=group||activeWindow(x);
  $('load').hidden=group||activeWindow(x)||!!preset;
  changeTopic();
 }
 function changeTopic(){
  page=0;const prev=$('metric').value;
  const id=chosen(),p=plots[id],last=$('slice').value;
  $('slice').parentElement.hidden=!p||id==='cdf';
  if(p){
    option('metric',p.names.map((name,i)=>[String(i),fa(name)+' ('+p.unit+')']));
    $('sliceLabel').textContent=p.lines?'بازه از کل زمان هر اجرا':'گروه مقایسه';
    const choices=p.lines?Array.from({length:30},(_,i)=>[String(i+1),'بازهٔ '+(i+1)+' از ۳۰ · تا '+fmt((i+1)*100/30)+'٪']):p.data.map((_,i)=>{const key=cellKey(id,p,i);return [key,fa(key)]});
    if(id==='served')choices.unshift(['0','شروع اجرا']);
    option('slice',choices);
    if(choices.some(([k])=>k===last))$('slice').value=last;
    else if(id==='served')$('slice').value='30';
  }else option('metric',topics[$('topic').value][1].filter(m=>activeWindow($('axis').value)?windowKeys.includes(m[0]):!isGroup($('axis').value)||!m[4]));
  if([...$('metric').options].some(o=>o.value===prev))$('metric').value=prev;
  draw();
 }
 function draw(){
  const x=$('axis').value,group=isGroup(x),axis=axes[x];
  const id=chosen(),p=plots[id],col=$('metric').value,part=id==='cdf'?'all':$('slice').value;
  const k=p?['study',id,col,part].join(':'):col;
  const full=!!p&&$('full').checked;
  $('full').parentElement.hidden=!p;
  $('slice').parentElement.hidden=!p||full||id==='cdf';
  $('pages').hidden=!full;
  const timed=k==='timely'||(!full&&id==='cdf');
  const scope=id==='cdf'?'':p?.lines?' · '+part+'/30':p?' · '+part:'';
  const metric=p?[k,p.label,p.title+' / '+p.names[col]+scope,p.unit]:all.find(m=>m[0]===k);
  const deadline=+$('deadline').value,watts=+$('watts').value,energy=['energy','cost'].includes(k);
  $('deadline').parentElement.hidden=!timed;$('watts').parentElement.hidden=!energy;
  const param=energy?' · '+fmt(watts)+' W (model)':timed?' · '+fmt(deadline)+' ms':'';
  const note=p?(id==='cdf'?'درصد نوشتن‌های معتبر زمان‌دار که تا مهلت انتخابی تأیید شدند.':p.lines?'هر اجرا به ۳۰ بازهٔ هم‌اندازه تقسیم شده است. بازهٔ ۱۵ تا نیمهٔ اجراست. زمان مطلق بین اجراها ممکن است فرق کند. '+(id==='served'?'تعداد تجمعی تا انتهای بازه.':'فقط مقدار همان بازه مقایسه می‌شود.'):'مقدار گروه انتخابی را در هر اجرا جداگانه محاسبه می‌کنیم.')+' '+p.note:k==='peakQueue'?'بیشترین تعداد نوبت‌های رسیده و منتظر پذیرش. جایگاه‌های در حال اجرا جدا هستند.':k==='generated'?'تعداد نوبت‌های رسیده تقسیم بر زمان واقعی مرحله با احتساب تخلیه.':k==='uplink'?'انرژی مدل‌شدهٔ ارسال آرگومان‌ها در پیوند بالارونده، بر حسب میلی‌ژول. تنها برای مدل جمعیتی با رادیوی روشن.':{
   service:'هر دستگاه فقط یک بار شمرده می‌شود. سهم مسیر بر اساس آخرین تخصیص معتبر هر گوشی است. اگر مسیر نامشخص باشد جمع سهم مستقیم و حسگری ممکن است کمتر از صد شود. نوبت‌های تکمیلی فقط در نسخه‌های دارای گزارش تکمیل گوشی ثبت می‌شوند.',
   relay:'مخرج موفقیت تعداد جست‌وجوهاست. انرژی و پاداش فقط برای معاملات معتبر با مقادیر ثبت‌شده محاسبه می‌شوند.',
   rate:'نرخ بر کل زمان واقعی دستگاه‌ها تا آخرین پاسخ محاسبه می‌شود. ثبت معتبر فقط نوشتن موفق است. ارسال شامل خواندن هم هست.',
   delay:'صدک با رتبهٔ رو به بالا برای هر اجرا محاسبه می‌شود. انتظار ظرفیت فقط از waitMs ثبت‌شده و تأخیر از موعد فقط از ردیف‌های معتبر دارای زمان‌بندی به دست می‌آید.',
   link:'رد نهایی از نوبت‌های ارسالی محاسبه می‌شود. بازیابی فقط برای نوبت‌هایی است که رد صریح داشته‌اند. زمان بازیابی از اولین رد تا ثبت معتبر است. انرژی مربوط به ارسال مدل‌شده است.',
   quality:'رومینگ فقط با ثبت معتبر شمارش می‌شود. صدک آن فاصلهٔ ارسال به Fabric تا تأیید است. موفقیت شامل خواندن موفق و ثبت معتبر است. مخرجِ در مهلت، همهٔ ارسال‌هاست. حذف بر نوبت‌های پردازش‌شده بدون تلاش تکمیلی تقسیم می‌شود. پوشش نسبت به فهرست فعلی و مسیر نسبت به کل دستگاه‌هاست.',
   data:'مجموع بایت آرگومان‌ها × ۸ تقسیم بر ۱۰۰۰ و زمان واقعی اجرا به ثانیه. حجم بلوک، پاسخ و سربار ارتباط در آن نیست.',
   block:'کلید بلوک ترکیب کانال و شمارهٔ بلوک است. فقط نوشتن معتبر دستگاه‌ها شمرده می‌شود. تراکنش‌های دیگر بلوک و ابزار همراه در این اعداد نیستند.',
   resources:'نمونه‌های کل سرور در طول اجرا، شامل سرویس‌های دیگر. میانگین CPU ساده است و نمونه‌های بدون مقدار کنار گذاشته می‌شوند.',
   energy:'توان ثابت فرضی میزبان × زمان واقعی دستگاه‌ها. برای هزینهٔ هر ثبت، حاصل بر تعداد نوشتن معتبر تقسیم می‌شود. این برآورد اندازه‌گیری انرژی دستگاه یا قرارداد نیست.'
  }[$('topic').value];
  let series,audit=[],caption,info,rows=[];
  const active=activeWindow(x);
  if(active){
   rows=windows(r,x,k);
   const groups=new Map();
   for(const [,,n,v] of rows){if(!finite(v))continue;if(!groups.has(n))groups.set(n,[]);groups.get(n).push(v)}
   series=[...groups].sort(([a],[b])=>a-b).map(([n,vs])=>[n,mean(vs),vs.length,null,Math.min(...vs),Math.max(...vs)]);
   caption='10 s windows   |   n = windows   |   mean and range   |   C stream';
   info=rows.length?'تعداد بازه‌های کامل '+rows.length+' · تعداد مقادیر متمایز '+series.length+' · تعداد دستگاه فعال بر اساس شناسهٔ یکتای فرستنده در هر بازه است. محور عمودی میانگین سنجهٔ انتخابی ترافیک دستگاه‌ها در بازه‌های هم‌تعداد است. خط عمودی دامنه و n تعداد بازه‌هاست.':'بازهٔ کامل ۱۰ ثانیه‌ای یا اطلاعات دستگاه و زمان کافی نیست.';
  }else if(group){
   const channel=$('channel').value;
   const names=x==='org'?Array.from({length:8},(_,i)=>'Org '+(i+1)):x==='device'?['Phone','IoT','Unknown']:x==='channel'?channels:catalog.targets.filter(t=>t.startsWith(channel+'/')).map(t=>t.split('/')[1]);
   const key=a=>x==='org'?'Org '+a.org:x==='device'?a.sensor===true?'IoT':a.sensor===false?'Phone':'Unknown':x==='channel'?a.channel:a.channel===channel?a.contract:null;
   series=names.map(name=>{
    const m=measure({...r,rows:r.rows.filter(a=>finite(a.start)&&key(a)===name)},catalog.targets);
    const v=m.sent?get(m,k,deadline,watts):null;
    rows.push([name,v,m.sent,m.writes,m.reads,m.latencyN,m.readN,m.waitN,m.dueN]);
    return [name,v,1,null,v,v];
   });
   caption='Selected run only  |  '+(x==='contract'?channel+'  |  ':'')+fmt(ref.m.sec)+' s'+param;
   info='فقط اجرای انتخابی · '+r.status+' · نرخ هر گروه سهم آن گروه در کل زمان اجراست. خط تیره یعنی دادهٔ کافی نداریم.';
  }else{
   ({series,audit}=aggregate(pool,ref,x,k,deadline,watts,$('partial').checked,full));
   const count=reason=>audit.filter(d=>d.reason===reason).length;
   const extra=audit.filter(d=>d.reason==='included'&&!d.a.complete).length;
   caption='Mean per level   |   whiskers: min to max   |   n = runs   |   '+count('included')+' runs ('+extra+' partial)'+param;
   info='سطوح '+series.length+' · پذیرفته '+count('included')+' · از این تعداد ناقص '+extra+' · ناتمام یا فاقد ارسال '+count('incomplete')+' · تنظیمات متفاوت '+count('different')+' · سنجهٔ ناموجود '+count('missing')+' · خطای دریافت '+errors+' · بررسی‌نشده '+queue.length;
   if(series.length<2)info+=' . برای رسم روند، حداقل دو مقدار متفاوت با سایر ورودی‌های یکسان لازم است. تاریخچه را بررسی کنید. برای همین اجرا، محور گوشی فعال یا حسگر فعال را انتخاب کنید.';
   rows=series;
  }
  if(energy&&!(watts>0))info='برای فعال شدن برآورد، توان فرضی مثبت را به وات وارد کنید.';
  if(timed&&!(deadline>0))info='مهلت مثبت بر حسب میلی‌ثانیه لازم است.';
  if(r.config.population&&['users','iot','mix'].includes(x))info+=' · نرخ هر دستگاه ثابت است و نرخ کل تابع جمعیت است.';
  if(preset&&!group&&!active)info=(notice||'فقط مراحل همین سری')+' · محورهای طرح '+preset.map(k=>axes[k][0]).join('، ')+' · '+info;
  const layers=full?overlay(audit,id,col,p,x,page):null;
  if(full){
    page=layers.index;
    $('back').disabled=!page;$('next').disabled=page+1>=layers.pages;
    $('number').textContent=layers.pages?'صفحهٔ '+(page+1)+' از '+layers.pages:'بدون نمونه';
    rows=layers.rows;
    info='تعداد اجراهای قابل رسم '+layers.count+' · بررسی‌نشده '+queue.length+' · خطای دریافت '+errors+' · حذف‌شده از مقایسه '+audit.filter(a=>a.reason!=='included').length+' · هر رنگ یک اجرا با مقدار محور مقایسه، شناسه و وضعیت آن است. جدول و تصویر مربوط به همین صفحه‌اند.';
  }
  $('info').textContent=info;
  $('note').textContent=full?(p.lines?id==='cdf'?'توزیع تجمعی هر اجرا برحسب میلی‌ثانیه.':'زمان واقعی از شروع هر اجرا به ثانیه. فاصلهٔ خالی یعنی داده نداریم.':'هر ردیف یک گروه است. نقطه نشان‌دهندهٔ صفر است. ')+' '+p.note:active?'بازهٔ ناقص آخر حذف می‌شود. تأخیر بر اساس ثبت‌های معتبر زمان‌دار هر بازه محاسبه می‌شود. میانگین صدک‌های بازه‌ها با صدک کل اجرا متفاوت است. زمان شروع، دستگاه فعال را تعیین می‌کند و زمان پاسخ، ثبت را. ممکن است ثبت مربوط به ارسال بازهٔ قبل باشد. این رابطهٔ مشاهده‌شده برای سنجش اثر علّی افزایش جمعیت کافی نیست.':note;
  const paper=p?p.ref:energy?4:axis[2];
  $('paper').href='papers.html#paper-'+paper;
  $('paper').textContent='ایدهٔ پژوهشی مقالهٔ '+paper+' ↗';
  const svg=full?layers.svg:graph(series,axis,metric,ref,caption,group);
  const has=full?!!layers.count:series.some(a=>finite(a[1]));
  $('plot').innerHTML=has?svg:'<p role="status">برای این ترکیب دادهٔ قابل رسم نداریم. '+(active?'بازه‌های کامل و زمان تأیید را بررسی کنید.':group?'گروه یا سنجهٔ دیگری انتخاب کنید.':'شرایط پذیرش اجرا و داده‌های سنجه را بررسی کنید.')+'</p>';
  const header=full?layers.header:active?['start_s','end_s',x,k==='valid'?'valid_tps':k]:group?['group',k,'sent','valid','read_ok','write_ms_n','read_ms_n','wait_n','due_n']:[x,'mean','n','sample_sd','min','max'];
  $('rows').innerHTML=[header,...rows].map((row,i)=>'<tr>'+row.map(v=>i?'<td>'+esc(typeof v==='string'?v:fmt(v))+'</td>':'<th>'+esc(v)+'</th>').join('')+'</tr>').join('');
  const metricId=full?'full:'+id+':'+p.names[col]:k;
  const file='C-'+r.id+'-'+x+'-'+(full?'page'+(page+1)+'-':'')+metricId.replace(/[^a-zA-Z0-9_.-]/g,'_')+(!full&&id==='cdf'?'-'+deadline+'ms':'');
  function exportFile(ext,body,mime){
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([body],{type:mime}));a.download=file+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  function csv(ext,h,data){
   const meta=['reference','status','axis','metric','unit','deadline_ms','model_watts','channel_scope'];
   const prefix=[group||active?r.id:ref.id,group||active?r.status:ref.status,x,metricId,metric[3],timed?deadline:null,energy?watts:null,x==='contract'?$('channel').value:null];
   exportFile(ext,'\uFEFF'+[[...meta,...h],...data.map(row=>[...prefix,...row])].map(row=>row.map(v=>'"'+String(v??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n'),'text/csv;charset=utf-8');
  }
  $('svg').disabled=$('png').disabled=$('csv').disabled=!has;
  $('svg').onclick=()=>exportFile('.svg',svg,'image/svg+xml');
  $('png').onclick=()=>{
    const img=new Image(),url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
    img.onload=()=>{URL.revokeObjectURL(url);const c=document.createElement('canvas');c.width=img.width*3;c.height=img.height*3;c.getContext('2d').drawImage(img,0,0,c.width,c.height);c.toBlob(b=>{if(b)exportFile('.png',b,'image/png')})};
    img.onerror=()=>{URL.revokeObjectURL(url);$('info').textContent='تبدیل تصویر ناموفق بود. خروجی SVG را دریافت کنید.'};img.src=url;
  };
  $('csv').onclick=()=>csv('.csv',header,rows);
  $('audit').hidden=group||active;
  $('audit').onclick=()=>csv('-runs.csv',['run_id','created','run_status','selection','x',full?'observations':'value','elapsed_s','sent','valid','read_ok','latency_n','read_n','wait_n','due_n','settings','paired_test','suite'],
   audit.map(({a,n,v,reason})=>[a.id,a.created,a.status,reason,n,v,a.m.sec,a.m.sent,a.m.writes,a.m.reads,a.m.latencyN,a.m.readN,a.m.waitN,a.m.dueN,stable(a.config),stable(a.test),a.suite]));
 }
 $('load').disabled=!queue.length;
 $('load').onclick=async()=>{
  $('load').disabled=true;
  for(let i=0;i<20&&queue.length&&current===selected;i++){
   const id=queue.shift();
   $('info').textContent='در حال بررسی تاریخچه · '+(i+1)+' از این دسته';
   try{
    const other=await call('/'+encodeURIComponent(id));
    if(other.id!==id||!Array.isArray(other.rows))throw Error();
    pool.push(describe(other,catalog.targets));
   }catch{errors++}
  }
  if(current!==selected)return;
  $('load').disabled=!queue.length;draw();
 };
 $('full').onchange=()=>{page=0;draw()};
 $('back').onclick=()=>{page=Math.max(0,page-1);draw()};
 $('next').onclick=()=>{page++;draw()};
 $('slice').onchange=draw;
 $('mirror').onclick=()=>focusPlot(document.getElementById('cs-pick').value);
 $('causes').onclick=()=>{
   if(r.status==='partial'&&!$('partial').checked){$('info').textContent='برای مقایسهٔ اجرای ناقص، گزینهٔ احتساب اجراهای ناقص را فعال کنید.';return}
   if(r.status!=='finished'&&r.status!=='partial'){
     $('info').textContent='اجرای متوقف‌شده وارد مقایسه نمی‌شود. برای مشاهدهٔ آمار همان اجرا از جدول تفکیک در نمودارهای اجرای انتخابی استفاده کنید.';
     return;
   }
   focusPlot('causeRate');
   if(!r.causes?.dynamic?.total&&r.causes?.caliper?.total){$('metric').value='1';draw()}
 };
 $('cpu').onclick=()=>focusPlot('nodeCpu');
 $('memory').onclick=()=>focusPlot('nodeMem');
 function focusPlot(id){
   if(!plots[id])return;
   if(isGroup($('axis').value)||activeWindow($('axis').value)){
     $('axis').value=preset?.[0]||'users';changeAxis();
   }
   $('full').checked=true;$('topic').value='study:'+id;changeTopic();
   panel.scrollIntoView({block:'start'});
 };
 $('axis').onchange=changeAxis;$('topic').onchange=changeTopic;
 $('partial').onchange=$('metric').onchange=$('channel').onchange=draw;
 const indexBox=$('inventory');
 document.getElementById('matrixSelector')?.remove?.();
 if(series?.matrix){
   const wrap=document.createElement('label');wrap.id='matrixSelector';
   wrap.textContent='نمودارهای این آزمون در وضعیت‌های مختلف';
   const picker=document.createElement('select');
   for(const key of new Set(series.stages.map(t=>t.name))){
     const subset=series.stages.filter(t=>t.name===key);
     const title=Array.from(document.getElementById('pairName').options).find(o=>o.value===key)?.textContent||key;
     const opt=new Option(title+' · '+subset.filter(t=>t.status==='finished').length+' از '+subset.length, key);
     opt.disabled=!subset.some(t=>t.id);picker.add(opt);
   }
   picker.value=r.test?.name;
   picker.onchange=()=>{
     const stage=series.stages.find(t=>t.name===picker.value&&t.id);
     if(stage)location.assign('?stage='+encodeURIComponent(stage.id)+'#cf-panel');
   };
   wrap.append(picker);$('indexPanel').before(wrap);
 }
 let loading=ids.length>1;
 function renderInventory(){
   if(!indexBox||!preset?.length){if(indexBox)indexBox.hidden=true;return}
   indexBox.hidden=false;
   if(loading){indexBox.textContent='در حال دریافت گزارش‌های سری…';return}
   const x=$('indexAxis').value||preset[0];
   const entries=inventory(pool,ref,x,+$('deadline').value,+$('watts').value,$('partial').checked);
   const ready=entries.filter(a=>a.count>=2).length;
   const labels=entries.map((a,i)=>'<button type="button" data-entry="'+i+'" class="'+(a.count>=2?'ok':'need')+'"><span>'+esc(a.label)+'</span><small>'+esc(a.count?a.count+' سطح'+(a.count===1?' · فقط یک سطح':''):a.hint)+'</small></button>');
   indexBox.innerHTML='<strong>'+(100*ready/entries.length).toFixed(1)+'٪ · '+ready+' از '+entries.length+' سنجه با دست‌کم دو سطح قابل مقایسه</strong><p>هر دکمه نمودار همان سنجه را باز می‌کند. تعداد سطح، تعداد مقادیر متفاوت دارای داده است. برای نمودارهای گروهی وجود دست‌کم یک مقدار در هر سطح کافی است. '+errors+' خطای دریافت.</p><div class="atlas-grid">'+labels.join('')+'</div>';
   indexBox.onclick=e=>{
     const btn=e.target.closest('button[data-entry]');if(!btn)return;
     const a=entries[+btn.dataset.entry];
     $('axis').value=x;changeAxis();
     $('topic').value=a.topic;$('full').checked=a.topic.startsWith('study:');changeTopic();
     $('metric').value=a.col;draw();
     $('axis').scrollIntoView({block:'center'});
   };
 }
 $('indexPanel').hidden=!preset?.length;
 if(preset?.length){
   option('indexAxis',preset.map(k=>[k,axes[k][0]]));
   $('indexAxis').onchange=renderInventory;
   renderInventory();
 }
 $('deadline').oninput=$('watts').oninput=$('partial').onchange=()=>{draw();renderInventory()};
 if(ids.length>1){
   (async()=>{
     for(const id of ids){
       if(id===r.id)continue;
       if(current!==selected)return;
       try{
         const other=await call('/'+encodeURIComponent(id));
         if(other.id!==id||other.series?.id!==series.id)throw Error();
         const item=describe(other,catalog.targets);pool.push(item);
         if(id===ids[0])ref=item;
       }catch{errors++}
     }
     if(current!==selected)return;
     if(ref.id!==ids[0]){ indexBox.textContent=$('info').textContent='گزارش پایه در دسترس نیست.';return }
     loading=false;renderInventory();
     $('ref').textContent='پایهٔ سری '+ref.id.slice(0,8)+' · '+ref.config.users+' گوشی · '+ref.config.iot+' حسگر · '+ref.config.tps+' درخواست در ثانیه · اجرای انتخابی '+r.id.slice(0,8);
     draw();
   })();
 }
 $('ref').textContent='مبنا '+r.id.slice(0,8)+' · '+r.config.users+' گوشی · '+r.config.iot+' حسگر · '+r.config.tps+' درخواست در ثانیه '+(r.config.population?'· بار جمعیتی · نرخ هر گوشی '+r.config.population.phone+' و حسگر '+r.config.population.sensor+' ':'')+'· بذر '+r.config.seed+' · '+(r.test?.name||'مستقل');
 changeAxis();
}
let current=null;
return {atlasPlan,inventory,nodePlots,overlay,cellKey,studyValue,stable,windows,show,measure,aggregate,describe,signature,graph,get,axes,topics};
})();
if(typeof module!=='undefined')module.exports=CFigures;

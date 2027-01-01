'use strict';
const $=id=>document.getElementById(id);
const api='/api/network-ops/dynamic-c';
const fields=[['users','تعداد گوشی',5,1,200],['iot','تعداد حسگر',10,1,200],['seconds','ثانیه در هر چرخه',100,10,600],['speed','سرعت (m/s)',15,0,60],['seed','بذر حرکت و بار',42,1,2147483647],['limit','سقف درخواست هم‌زمان',3,1,8]];
let catalog,run,active,timer,locked=false;
async function call(suffix='',body){
 const res=await fetch(api+suffix,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const data=await res.json().catch(()=>null);
 if(!res.ok||!data)throw Error(data?.error||'دسترسی یا وضعیت سرویس را بررسی کنید. HTTP '+res.status);
 return !suffix&&!body&&window.historyCatalog43?window.historyCatalog43(data):data;
}
function input(box,key,title,v,min,max){
 const el=document.createElement('label');el.textContent=title;
 const n=document.createElement('input');Object.assign(n,{type:'number',id:key,value:v,min,max,required:true,dir:'ltr'});
 el.append(n);$(box).append(el);
}
const fixedPopulation=Object.freeze({relay:true,bestSignal:true,distribute:true,adaptive:true,queue:true,radio:true});
function canResume(c){
 return Object.keys(fixedPopulation).every(k=>c?.population?.[k]===true)&&c.population.drain===true;
}
const seriesLabels={users:'تعداد گوشی',iot:'تعداد حسگر',mix:'تعداد حسگر با جمعیت ثابت',speed:'سرعت گوشی (m/s)',limit:'سقف هم‌زمانی',tps:'نرخ کل (TPS)'};
for(const [k,label] of Object.entries(seriesLabels)){
 const field=document.createElement('label'),input=document.createElement('input');
 field.textContent=label;input.id='levels-'+k;input.dir='ltr';input.type='text';
 input.placeholder=({users:'5, 10, 20',iot:'10, 20, 30',mix:'3, 6, 9',speed:'0, 15, 30',limit:'1, 3, 6',tps:'1, 2, 4'})[k];
 if(k==='users')input.value='5, 10, 20';
 field.append(input);$('levels').append(field);
}
$('phaseMain').onclick=()=>applyPreset(true,true,'main');
$('phaseRaft').onclick=()=>applyPreset(true,true,'raft');
$('matrixPlan').onclick=()=>applyPreset(true);
$('matrixFast').onclick=()=>{applyPreset(true,true)};
$('atlasPlan').onclick=()=>applyPreset(false);
function applyPreset(matrix,fast=false,phase='all'){
 if(active||locked||!catalog)return;
 const {base,levels}=CFigures.atlasPlan();
 for(const [k,v] of Object.entries(base))$(k).value=v;
 for(const [k,v] of Object.entries(levels))$('levels-'+k).value=v.join(', ');
 $('seriesOn').checked=true;$('seriesRepeat').value=1;$('seriesRest').value=15;
 $('allow').checked=$('faultCheck').checked=false;
 $('recordHeights').checked=true;
 if(matrix){
   $('pairName').value='suite';$('pairName').dispatchEvent(new Event('change',{bubbles:true}));
   $('suiteAll').click();
   if(phase!=='all')suiteUI.select(suiteUI.names().filter(n=>phase==='raft'?n==='raft':n!=='raft'));
   if(phase!=='all')$('popSeed').checked=true;
   if(fast)pairedUI.width(2);
 }else if($('pairName').value==='suite'){
   $('pairName').value='';$('pairName').dispatchEvent(new Event('change',{bubbles:true}));
 }
 budget();controls();
 $('note').textContent='طرح شش‌محوره آماده است. نوع آزمون همراه و برآورد را بررسی کنید. هنوز درخواستی ارسال نشده است.';
 if(matrix){
   $('note').textContent=phase==='main'?'فاز اصلی آماده شد. ۱۹۵ مرحله، بدون قطع گره. هنوز درخواستی ارسال نشده است.':
     phase==='raft'?'فقط ۱۳ مرحلهٔ Raft انتخاب شد. قطع موقت گره به تأیید جداگانه نیاز دارد.':'طرح جامع آماده شد. مراحل و قطع‌های موقت را پیش از شروع بررسی کنید.';
   $('pairPanel').scrollIntoView({block:'start'});
 }else $('seriesEstimate').scrollIntoView({block:'center'});
};
$("atlasWatts").oninput=()=>{const w=$("cf-watts");w.value=$("atlasWatts").value;w.oninput?.()};
function seriesSpec(){
 if(!$('seriesOn').checked)return;
 const levels={};
 for(const k of Object.keys(seriesLabels)){
   const raw=$('levels-'+k).value.trim();
   if(raw)levels[k]=raw.replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/٫/g,'.').split(/[,،]/).map(v=>v.trim()?Number(v):NaN);
 }
 return {levels,repeat:+$('seriesRepeat').value,rest:+$('seriesRest').value};
}
function seriesBudget(){
 const s=seriesSpec();
 $('seriesSettings').disabled=!s;$('seriesSettings').hidden=!s;
 $('start').textContent=s?'شروع کل سری روی Fabric':'شروع روی Fabric';
 $('preview').textContent=s?'پیش‌نمایش سری':'پیش‌نمایش';
 const multi=$('pairName').value==='suite';
 $('restBox').hidden=$('rest').disabled=!multi||!!s;
 $('seriesSaved').hidden=multi;
 $('matrixHint').textContent='';
 if(!s)return;
 const c=values(),points=[c];
 for(const [key,levels] of Object.entries(s.levels)){
   for(const n of levels){
     const base=key==='mix'?c.iot:key==='tps'?+(c.users*c.population.phone+c.iot*c.population.sensor).toFixed(3):c[key];
     if(n!==base)points.push({...c,...(key==='mix'?{iot:n,users:c.users+c.iot-n}:{[key]:n})});
   }
 }
 const n=points.length*s.repeat,slots=points.reduce((sum,v)=>sum+Math.round((v.tps??(v.users*c.population.phone+v.iot*c.population.sensor))*c.seconds),0)*s.repeat;
 if(multi){
   const names=c.test.names,total=n*names.length;
   $('seriesEstimate').textContent=$('matrixHint').textContent=!total?'آزمون انتخاب کنید.':n>30||total>208?'حداکثر ۳۰ وضعیت و ۲۰۸ مرحله مجاز است.':
     n+' وضعیت × '+names.length+' آزمون = '+total+' مرحله · '+(names.includes('raft')?n:0)+' قطع موقت · استراحت بین مراحل '+s.rest+' ثانیه · '+(c.test.width===2?'دو قرارداد هم‌زمان در آزمون‌های پژوهشی، به‌جز آزمون موازی · بار هم‌زمان بیشتر':'اجرای عادی');
   $('start').textContent='شروع طرح جامع روی Fabric';
   return;
 }
 $('seriesEstimate').textContent=
   points.length<2?'حداقل یک سطح متفاوت از پایه وارد کنید.':n>30?'بیش از ۳۰ اجرا؛ تعداد سطوح یا تکرارها را کم کنید.':
   points.length+' تنظیم × '+s.repeat+' تکرار = '+n+' اجرا · '+slots+' نوبت در '+(c.test?'نمونهٔ یک چرخه از هر اجرا؛ مدت واقعی تابع ابزار همراه است.':'برنامهٔ اصلی · '+(n*c.seconds+(n-1)*s.rest)+' ثانیه با استراحت و پیش از تخلیه و تکمیل گوشی‌ها');
}
function seriesReport(r){
 const report=r.series,box=$('seriesReport');box.hidden=!report;
 if(!report)return;
 const states={completed_errors:'پایان با خطا',incomplete:'ناتمام',planned:'برنامه',running:'در حال اجرا',stopped:'متوقف',failed:'خطا',partial:'ناقص',finished:'کامل',interrupted:'قطع سرویس'};
 const header=document.createElement('strong');
 const ended=t=>t.status==='finished'||t.endState==='completed_errors';
 header.textContent='گزارش مراحل · '+states[report.endState||report.status]+' · '+report.stages.filter(ended).length+' پایان‌یافته از '+report.stages.length+
   (report.restLeft?' · استراحت '+report.restLeft+' ثانیه':'')+(report.error?' · '+report.error:'')+(r.mode==='preview'?' · نقشه و نوبت‌های پیش‌نمایش مربوط به پایه‌اند.':'');
 const table=document.createElement('table');
 for(const cells of [['آزمون','محور','تکرار','گوشی','حسگر','سرعت','هم‌زمانی','TPS','نوبت چرخه','درخواست ابزار','وضعیت'],...report.stages.map(t=>[t.name||r.test?.name||'دستگاه‌ها',seriesLabels[t.axis]||'پایه',t.rep,t.users,t.iot,t.speed,t.limit,t.tps,t.slots,t.requests??'—',states[t.endState||t.status]])]){
   const tr=table.insertRow();for(const v of cells)tr.insertCell().textContent=v;
 }
 box.replaceChildren(header);
 if(report.matrix){
   const all=report.stages,left=all.filter(t=>!ended(t)),faults=left.filter(t=>t.name==='raft').length;
   const intro=document.createElement('div');
   intro.textContent='پیشرفت اجرا '+((1-left.length/all.length)*100).toFixed(1)+'٪ · '+all.reduce((n,t)=>n+(t.requests||0),0)+' درخواست پژوهشی، جدا از بار دستگاه‌ها و مطالعات شبکه · '+all.filter(t=>t.name==='raft').length+' قطع در طرح';
   intro.append(' · '+all.filter(t=>t.endState==='completed_errors').length+' پایان با خطا · '+all.filter(t=>t.endState==='incomplete').length+' ناتمام');
   const read=r.readControl;
   if(read)intro.append(' · سقف فعلی دستگاه‌ها '+read.current+' از '+read.limit+' · مهلت خواندن '+(read.deadlineMs/1000).toFixed(1)+' ثانیه · بازیابی '+read.recovered+' خواندن پس از تلاش مجدد');
   if(report.status==='running'){
     const e=report.eta,g=r.generation;
     if(e){
       const minutes=Math.ceil(e.seconds/60);
       intro.append(' · زمان تقریبی تا پایان این دور '+Math.floor(minutes/60)+' ساعت و '+minutes%60+' دقیقه بر اساس '+e.samples+' مرحله (برای '+e.fallback+' مرحله از میانگین کل استفاده شد)');
     }else intro.append(' · برآورد زمان پس از پایان مرحلهٔ اول');
     if(g?.managed)intro.append(' · صف '+g.waiting+' · تأخیر تولید '+Math.round(g.clockDelayMs/1000)+' ثانیه'+(g.drainBudgetMs?' · مهلت تخلیه '+Math.ceil(g.drainBudgetMs/60000)+' دقیقه':''));
   }
   box.append(intro);
   const progress=document.createElement('progress');progress.max=all.length;progress.value=all.length-left.length;progress.style.width='100%';box.append(progress);
   const extra=['executedRows','expectedRows','toolSuccess','toolRejected','toolPct','deviceSuccess','deviceTotal','devicePct'];
   const percent=v=>v==null?'—':v+'٪';
   for(const [i,t] of all.entries()){
     const cells=i===0?['اجرای ابزار','موفقیت ابزار','موفقیت دستگاه‌ها']:null;
     if(cells)for(const v of cells)table.rows[0].insertCell().textContent=v;
     const e=t.execution;
     for(const v of [e?.expectedRows?e.executedRows+'/'+e.expectedRows:'—',percent(e?.toolPct),percent(e?.devicePct)])table.rows[i+1].insertCell().textContent=v;
     if(e?.withRejections&&t.status==='finished')table.rows[i+1].cells[10].append(' با رد درخواست');
     if(e?.issues?.length)table.rows[i+1].cells[10].append(' · '+e.issues.map(x=>t.endState==='completed_errors'&&x==='نتیجهٔ نامشخص یا نوبت اجرا نشده'?'نتیجهٔ نامشخص':x).join('، '));
   }
   const head=table.createTHead();head.append(table.rows[0]);
   const csv=document.createElement('button');csv.type='button';csv.textContent='جدول مراحل CSV';
   csv.onclick=()=>{
     const keys='name axis rep users iot speed limit tps slots requests status endState id toolId toolStatus sent valid valid_tps kbps p95_ms successful durationMs clockDelayMs generatedTps peakWaiting drainBudgetMs unstarted minimum reductions retries recovered failures peakDeadlineMs'.split(' ').concat(extra);
     download('csv','\uFEFF'+[keys,...all.map(t=>keys.map(k=>t[k]??t.execution?.[k]??t.readControl?.[k]??''))].map(a=>a.join(',')).join('\r\n'),'text/csv');
   };
   box.append(csv);
   const label=k=>Array.from($('pairName').options).find(x=>x.value===k)?.textContent||k;
   if(report.status==='running'){
     const now=all[report.index];intro.append(' · مرحلهٔ '+(report.index+1)+' · '+label(now.name));
   }
   if(r.mode==='fabric'&&report.status!=='running'&&!active&&left.length){
     const retry=document.createElement('button');retry.type='button';retry.textContent='ادامهٔ '+left.length+' مرحلهٔ باقی‌مانده';
     retry.onclick=()=>action(async()=>{
       if(active||!confirm('مراحل پایان‌یافته، از جمله موارد دارای خطا، حفظ می‌شوند. '+left.length+' مرحله با ثبت ماندگار اجرا خواهد شد. '+left.filter(t=>t.id).length+' مرحلهٔ قبلی دوباره از ابتدا اجرا می‌شود و ممکن است اثر تکراری داشته باشد. گزارش‌ها و سلامت شبکه را بررسی کرده‌اید؟'))return;
       if(faults&&!confirm('سلامت گره‌ها بررسی شده و '+faults+' قطع واقعی و موقت Orderer را تأیید می‌کنید؟'))return;
       const preparePolicy=!report.plan?.seedPolicy&&left.some(t=>t.name==='load');
       if(preparePolicy&&!confirm('اجرای قبلی کلید UpdatePolicy نداشت. ثبت کلیدهای آزمایشی جداگانه پیش از اندازه‌گیری در مراحل باقی‌مانده را تأیید می‌کنید؟'))return;
       const result=await call('/resume-series',{preparePolicy,id:report.id,revision:report.revision,completed:all.length-left.length,reviewed:true,confirm:true,confirmFault:faults>0});
       active=result.id;await poll();
     });box.append(retry);
   }
   for(const [i,t] of all.entries()){
     const row=table.rows[i+1];row.cells[0].textContent=(i+1)+' · '+label(t.name);
     if(t.error)row.cells[10].append(' · '+t.error);
     if(t.id&&report.status!=='running'){
       const button=document.createElement('button');button.type='button';button.textContent='نتایج و نمودار';
       button.onclick=()=>action(async()=>{if(!active){show(await call('/'+t.id));location.hash='cf-panel'}});
       row.cells[10].append(button);
     }
   }
 }
 box.append(table);
 if(r.mode!=='preview'&&report.status!=='running'){
   const a=document.createElement('a');a.href='#cf-panel';a.textContent='مشاهدهٔ فهرست نمودارها و وضعیت داده‌ها ←';box.append(a);
 }
}
$('seriesSaved').onclick=()=>action(async()=>{
 if(active||!$('plan').reportValidity())return;
 const input=values(),preview=await call('/preview',input);
 if(!preview.configs)throw Error('پیش‌نمایش سری در دسترس نیست.');
 const files=(await call()).files, wanted=preview.configs.map(c=>CFigures.stable(c));
 const test=CFigures.stable(CFigures.describe(preview,catalog.targets).test);
 let base,errors=0;
 const matches=[];
 for(const [i,f] of files.entries()){
   $('seriesEstimate').textContent='بررسی گزارش '+(i+1)+' از '+files.length;
   try{
     const r=await call('/'+encodeURIComponent(f.id));
     if(r.mode!=='fabric'||r.status!=='finished'||r.suite||r.id!==f.id)continue;
     const index=wanted.indexOf(CFigures.stable(r.config));if(index<0)continue;
     const desc=CFigures.describe(r,catalog.targets);
     if(!desc.complete||!desc.m.sent||CFigures.stable(desc.test)!==test)continue;
     if(index===0&&!base)base=r;
     matches.push({index,desc,check:r.checkId});
   }catch{errors++}
 }
 const msg=errors?' · خطای دریافت '+errors:'';
 if(!base){$('seriesEstimate').textContent='اجرای کامل با تنظیمات پایه پیدا نشد. تنظیمات را بازبینی کنید یا سری تازه بسازید.'+msg;return}
 const counts=wanted.map(()=>0);
 const list=matches.filter(({index,desc,check})=>{
   if(check!==base.checkId||CFigures.stable(desc.site)!==CFigures.stable(base.sites)||desc.layout!==base.layoutSeed||counts[index]>=input.series.repeat)return false;
   counts[index]++;return true;
 }).map(x=>x.desc);
 $('seriesEstimate').textContent='گزارش‌های سازگار '+list.length+' از '+preview.series.stages.length+msg;
 catalog.chartBatch={id:base.id,list,axes:preview.series.axes,notice:$('seriesEstimate').textContent};
 try{show(base)}finally{delete catalog.chartBatch}
 location.hash='cf-panel';
});

function values(){
 const test=pairedUI.values();
 return {series:seriesSpec(),test,population:{...fixedPopulation,requirePhones:true,phone:+$('phoneRate').value,sensor:+$('sensorRate').value,drain:!!test,follow:!!test},
   policyMode:$('policyMode').value||'independent',recordHeights:$('recordHeights').checked,seedPolicy:$('popSeed').checked,rest:+$('rest').value,
   ...Object.fromEntries(fields.map(([k])=>[k,+$(k).value]))};
}
function controls(){
 $('phaseMain').disabled=$('phaseRaft').disabled=$('matrixFast').disabled=$('matrixPlan').disabled=$('atlasPlan').disabled=$('seriesSaved').disabled=!!active||locked||!catalog;
 $('start').disabled=!!active||locked||!$('allow').checked||!catalog;
 $('preview').disabled=!!active||locked||!catalog;
 $('resume').disabled=!!active||locked;
 $('history').disabled=!!active||locked;
 $('stop').disabled=!active||locked;
}
function budget(){
 seriesBudget();
 const {seconds,users,iot,test,population:pop}=values();
   const phones=users*pop.phone,sensors=iot*pop.sensor,total=phones+sensors;
   const slots=Math.round(total*seconds);
   $('popFormula').textContent=users+' گوشی × '+pop.phone+' + '+iot+' حسگر × '+pop.sensor+' = '+Number(total.toFixed(3))+' درخواست در ثانیه';
   const bad=[pop.phone,pop.sensor].some(v=>Math.abs(v*seconds-Math.round(v*seconds))>1e-7);
   const cycles=test?.cycles||1,period=cycles*seconds,stages=test?.names?.length??1;
   const cap=period+(!test||pop.drain?Math.min(11*period,3600):0);
   $('budget').textContent=bad?'مدت را طوری انتخاب کنید که هر دستگاه تعداد صحیح نوبت داشته باشد.':total>20.0000001||slots>3000?'سقف هر چرخه ۲۰ درخواست در ثانیه و ۳۰۰۰ نوبت است.':slots*cycles>12000?'بیش از ۱۲۰۰۰ نوبت در هر مرحله. تعداد چرخه‌ها را کاهش دهید.':
     test?'تولید تا پایان هر آزمون، سپس تخلیهٔ صف · نمونهٔ یک چرخه برای هر مرحله، در مجموع '+slots*stages+' نوبت · سقف ایمنی هر مرحله ۱۲٬۰۰۰ نوبت یا ۱۰ ساعت، هرکدام زودتر برسد.':slots*cycles*stages+' نوبت دستگاه‌ها'+(stages>1?' در '+stages+' مرحله':'')+' · مهلت صف هر مرحله '+cap+' ثانیه';
}
function p95(a){return a.length?a.map(x=>x.ms).sort((a,b)=>a-b)[Math.ceil(.95*a.length)-1]:null;}
const count=(a,status)=>a.filter(x=>x.outcome===status).length;
const num=n=>Number.isFinite(n)?+n.toFixed(2):'—';
function draw(){
 if(!run)return;
 const preview=run.mode==='preview',duration=preview?run.config.seconds:run.elapsed/1000;
 const key=$('metric').value,step=Math.max(1,Math.ceil(Math.max(run.config.seconds,duration)/40));
 const end=Math.max(1,Math.ceil(duration/step)),bins=Array.from({length:end},()=>[]);
 if(key==='queue'||key==='generated'){
   const q=backlog(run);
   if(q)for(const [ms,n] of key==='queue'?q.events:q.arrivals.map(ms=>[ms,1])){
     bins[Math.min(end-1,Math.floor(ms/1000/step))].push(n);
   }
 }else if(key==='planned'&&Array.isArray(run.arrivals)){
   for(const t of run.arrivals)if(Number.isFinite(t)&&t>=0&&t<=duration*1000)bins[Math.min(end-1,Math.floor(t/1000/step))].push(t);
 }else for(const r of run.rows){
   const time=key==='planned'?r.due:key==='sent'?r.start:r.outcome==='valid'?r.end:null;
   if(!Number.isFinite(time)||time<0||time>duration*1000+.001)continue;
   bins[Math.min(end-1,Math.floor(time/1000/step))].push(r);
 }
 const values=bins.map((a,i)=>{
   const t=Math.min(step,duration-i*step);
   if(t<=0||t<step&&['running','draining','preparing'].includes(run.status))return null;
   if(key==='queue'){
     const left=i*step*1000;
     if(left>(run.admissionEnd??run.elapsed))return null;
     const level=run.arrivals.filter(v=>v<=left).length-run.rows.filter(x=>(x.airStart??x.start)<=left).length;
     return Math.max(0,level,...a);
   }
   if(['p50','p95','p99'].includes(key)){
     const ms=a.map(x=>x.ms).filter(x=>Number.isFinite(x)&&x>=0).sort((a,b)=>a-b);
     return ms[Math.ceil(+key.slice(1)*ms.length/100)-1]??null;
   }
   if(key==='kbps'&&a.some(x=>!Number.isFinite(x.bytes)))return null;
   return (key==='kbps'?a.reduce((n,r)=>n+r.bytes*8/1000,0):a.length)/t;
 });
 const max=Math.max(1,...values.filter(Number.isFinite));
 let svg='<rect width="660" height="312" fill="white"/><g font-family="sans-serif" direction="ltr" font-size="13" fill="#183651">';
 svg+='<text x="59" y="23">'+(preview?'PREVIEW ONLY':'FABRIC')+'  /  '+key+'  /  '+(key==='queue'?'peak slots':key.startsWith('p')&&key!=='planned'?'ms':key==='kbps'?'kbit/s':'requests/s')+'  /  '+step+' s bins</text>';
 for(let i=0;i<=4;i++)svg+='<path stroke="#d4e2e8" d="M58 '+(260-54*i)+'h570"/><text text-anchor="end" x="52" y="'+(265-54*i)+'">'+num(max*i/4)+'</text>';
 const w=570/end;
 values.forEach((v,i)=>{
   if(v===null)svg+='<text x="'+(58+w*i+w*.41)+'" y="252" text-anchor="middle" fill="#647b8e">–</text>';
   if(v===0)svg+='<path stroke="#007669" stroke-width="2" d="M'+(58+w*i)+' 259h'+w*.82+'"><title>0</title></path>';
   if(v!=null)svg+='<rect x="'+(58+w*i)+'" y="'+(260-v/max*216)+'" width="'+w*.82+'" height="'+(v/max*216)+'" fill="'+(preview?'#af6821':'#007669')+'"><title>'+num(v)+'</title></rect>';
   if(i%Math.ceil(end/7)===0)svg+='<text x="'+(58+w*i)+'" y="282">'+i*step+'</text>';
 });
 $('chart').innerHTML=svg+'<text x="578" y="304">Time (s)</text></g>';
 const count=values.filter(Number.isFinite).length;
 $('trend-info').textContent=count?'بازه‌های دارای داده '+count+' از '+end+' · خط تیره یعنی نمونهٔ کافی نیست یا بازه هنوز کامل نشده است.':'هنوز نمونهٔ قابل رسم برای این سنجه نداریم.';
 for(const id of ['trend-svg','trend-png','trend-csv'])$(id).disabled=!count;
 $('trend-svg').onclick=()=>$('svg').click();
 $('trend-png').onclick=()=>exportCPlot($('chart'),'C-'+run.id+'-'+key,$('trend-info'));
 $('trend-csv').onclick=()=>download('csv',['run_id,mode,metric,start_s,end_s,value',...values.map((v,i)=>[run.id,run.mode,key,i*step,Math.min(duration,(i+1)*step),v].join(','))].join('\r\n'),'text/csv;charset=utf-8');
 drawAtlas(run);
}
function show(r){
 seriesReport(r);pairedUI.show(r);ecoReport(r);
 const preview=r.mode==='preview',a=r.rows,valid=a.filter(x=>x.outcome==='valid'),sent=a.filter(x=>x.start!=null);
 if(!run||run.id!==r.id){
   $('metric').replaceChildren();
   for(const [k,v] of Object.entries({planned:'نوبت‌های برنامه',sent:'ارسال واقعی',valid:'ثبت معتبر',p50:'تأخیر P50 نوشتن',p95:'تأخیر P95 نوشتن',p99:'تأخیر P99 نوشتن',kbps:'نرخ دادهٔ معتبر'})){
     if(!preview||k==='planned')$('metric').add(new Option(v,k));
   }
   if(!preview&&r.arrivals){
     $('metric').add(new Option('اوج طول صف در هر بازه','queue'));
     $('metric').add(new Option('نرخ تولید نوبت','generated'));
   }
   if(!preview)$('metric').value='valid';
 }
 run=r;
 const wait=backlog(r);
 $('queueLive').hidden=!wait;
 if(wait){
   const label=r.admissionEnd!=null?'باقی در پایان پذیرش':'منتظر';
   $('queueLine').textContent=[r.status==='running'&&r.phoneService?.state==='supplement'?'نوبت‌های تکمیلی گوشی‌ها':r.generation?(r.generation.state==='live'?'تولید تا پایان ابزار':r.status==='running'?'تخلیهٔ صف پس از ابزار':'تولید پایان یافت'):r.waitingForCompanion?'انتظار برای پایان ابزار':r.test?.status==='finished'&&r.status==='running'?'ادامهٔ ترافیک دستگاه‌ها پس از ابزار':'',
     label+' '+wait.waiting,'اوج '+wait.peak,'انتظار قدیمی‌ترین نوبت '+num(wait.oldest/1000)+' ثانیه',
     'تولید '+wait.generated,'ارسال '+sent.length,'ثبت معتبر '+valid.length].filter(Boolean).join(' · ');
 }
 deviceReport(r);
 CAccess.show(r);
 CEvents.show(r);
 if(typeof CStudy!=="undefined"){try{CStudy.show(r,catalog,call)}catch(error){$("cs-panel").hidden=true;console.error(error)}}
 const pace=r.pace,s=r.suite;
 $('ecoStatus').textContent=r.config.eco?['حالت کم‌مصرف',s?.restLeft?'استراحت '+s.restLeft+' ثانیه':pace?.factor===0?'مکث منابع':pace?.factor===2?'نرخ نصف شده':'',
 pace?'پوشش موفق '+pace.covered+'/90 · مکث‌ها '+pace.pauses+' · تلاش تکمیلی '+pace.retries:''].filter(Boolean).join(' · '):'';
 const redo=s?.plan?.config.population?s.stages.filter(t=>t.dynamicId&&t.stageStatus!=='finished'):[];
 $('redoBox').hidden=!redo.length||s.status==='running'||!!active;
 $('redoNote').textContent=redo.map(t=>t.name).join('، ')+' · هر مرحله از ابتدا با شناسهٔ تازه اجرا خواهد شد و ممکن است دوباره داده بنویسد. ابتدا رویدادهای قبلی را بررسی کنید. این دکمه فقط فرم را پر می‌کند.';
 $('ecoStatus').textContent=s?.restLeft?'استراحت بین مراحل · '+s.restLeft+' ثانیه':$('ecoStatus').textContent;
 const left=s?.plan?s.stages.filter(t=>!t.dynamicId):[];
 $('ecoResume').hidden=!left.length||!canResume(s?.plan?.config)||s.status==='running'||!!active;
 $('remaining').textContent=left.length+' مرحله باقی مانده · مراحل شروع‌شده دوباره اجرا نمی‌شوند. تنظیمات از گزارش بازیابی می‌شود.';
 $('state').textContent=({resting:'استراحت بین مراحل',preview:'فقط برنامهٔ فرضی · بدون اتصال به Fabric',preparing:'آماده‌سازی',running:'در حال اجرا',draining:'انتظار برای پاسخ‌ها',stopped:'متوقف',failed:'خطا',partial:'ناقص',finished:'پایان اجرا',interrupted:'قطع سرویس'})[r.status];
 if(r.endState==='completed_errors')$('state').textContent='پایان با خطا';
 if(r.endState==='incomplete')$('state').textContent='ناتمام';
 if(r.series?.restLeft)$('state').textContent='استراحت بین اجراها';
 if(r.status==='running'&&r.phoneService?.state==='supplement')$('state').textContent='تکمیل سرویس گوشی‌ها';
 if(r.execution?.withRejections&&r.status==='finished')$('state').textContent='اجرا کامل شد، برخی درخواست‌ها رد شدند';
 else if(r.completedWithRejections&&r.status==='finished')$('state').textContent='کامل با رد رادیویی';
 const box=$('orgSummary'),totals=r.test?.orgTotals;
 box.hidden=!r.config.population?.distribute;
 box.replaceChildren();
 if(!box.hidden){
   const title=document.createElement('strong');
   title.textContent=totals?'توزیع بار ابزار همراه · موج '+totals.waves:
     'تقسیم جمعیتی فقط هنگام اجرای Caliper یا Tape فعال است. پیش‌نمایش تراکنشی ارسال نمی‌کند.';
   box.append(title);
   if(totals){
     const table=document.createElement('table');
     const add=(arr)=>{const tr=table.insertRow();for(const val of arr)tr.insertCell().textContent=val;};
     add(['سازمان','دستگاه در موج اخیر','سهم تجمعی','تلاش Caliper','گزارش Tape']);
     totals.planned.forEach((n,i)=>add(['Org'+(i+1),totals.latest.counts[i],n,totals.caliperAttempts[i],totals.tapeReported[i]]));
     const note=document.createElement('small');
     note.textContent='دستگاه با مکان اولیهٔ تخمینی در موج اخیر '+totals.latest.estimated+' · ردیف فاقد گزارش کامل '+totals.missing+' · ستون‌های ابزار فقط ردیف‌های پردازش‌شده را نشان می‌دهند. تلاش معادل ثبت معتبر نیست.';
     box.append(table,note);
   }
 }
 $('meta').textContent=[r.config.population?.adaptive?(preview?'طرح هندسی اولیه · رتبه‌بندی فقط هنگام اجرا':r.config.population.bestSignal?'مدل ۳ · بهترین سیگنال':r.config.population.relay?'مدل ۳ · همکاری انرژی‌آگاه':'مدل هوشمند'):r.config.population?'مدل پایه':'',r.id,r.created,r.config.tps+' TPS',r.config.seconds+' s',r.error,r.saveError,r.reason].filter(Boolean).join(' · ');
 if($('cMeters')&&typeof scenarioProgress==='function'){
   const m=scenarioProgress(r,catalog.targets);
   $('cMeters').hidden=preview;
   const continuous=!!r.generation;
   $('goalTitle').textContent=continuous?'پیشرفت آزمون همراه':'پیشرفت اهداف آزمایش';
   $('budgetTitle').textContent=continuous?'تعیین تکلیف نوبت‌های دستگاه‌ها':'مصرف ظرفیت نوبت‌ها';
   $('liveHelp').hidden=!continuous;$('fixedHelp').hidden=continuous;
   const percent=v=>v==null?'—':new Intl.NumberFormat('fa-IR',{maximumFractionDigits:2}).format(v)+'٪';
   for(const [id,label,v] of [['goalProgress','goalPercent',m.goal],['progress','budgetPercent',m.capacity]]){
     if(v==null&&continuous&&r.status==='running')$(id).removeAttribute('value');
     else $(id).value=v??0;
     $(label).textContent=percent(v);
     $(id).setAttribute('aria-valuetext',percent(v));
   }
   $('goalNote').textContent=m.goalNote;
   $('budgetNote').textContent=m.capacityNote;
 }else $('progress').value=a.length*100/r.planned;
 const tiles=preview?{'نوبت برنامه':a.length,'جابه‌جایی فرضی':a.filter(x=>x.handover).length}:
 {'ارسال':sent.length,'ثبت معتبر':valid.length,'خواندن موفق':count(a,'read_ok'),'حذف نوبت':count(a,'busy')+count(a,'late'),'نامعتبر':count(a,'invalid'),'بی‌تأیید':count(a,'unconfirmed'),'ثبت در ثانیه':num(valid.length*1000/r.elapsed),'P95 ثبت (ms)':num(p95(valid)),'دادهٔ معتبر kb/s':num(valid.reduce((n,x)=>n+8*x.bytes,0)/r.elapsed)};
 if(!preview){
   tiles['ظرفیت پر']=count(a,'busy');
   if(r.config.population){
     tiles['ظرفیت پر']=a.filter(x=>x.diagnostic==='global_limit').length;
     tiles['دستگاه مشغول']=a.filter(x=>x.diagnostic==='device_pending').length;
     const rejects=a.filter(x=>x.rejectInfo);
     tiles['رد قطعی پوشش']=count(a,'radio_rejected');
     tiles['بازیابی موفق پس از رد']=rejects.filter(x=>x.outcome==='valid').length;
     if(r.config.population.adaptive){
       tiles['در انتظار رادیویی']=a.filter(x=>x.radioState==='waiting').length;
       tiles['استعلام هشت آنتن']=a.reduce((n,x)=>n+(x.radioChecks?.length||0),0);
       tiles['تلاش مجدد ارسال']=a.reduce((n,x)=>n+Math.max(0,(x.attempts||0)-1),0);
     }
     if(r.config.population.relay){
       const trials=a.filter(x=>x.relay),deals=trials.filter(x=>x.relay.status==='valid');
       tiles['جست‌وجوی واسط']=trials.length;
       tiles['معاملهٔ معتبر واسط']=deals.length;
       tiles['درخواست موفق با اولین ارسال از واسط']=deals.filter(x=>x.relay.used&&x.attempts===1&&x.outcome==='valid').length;
       tiles['بدون حسگر نزدیک']=trials.filter(x=>x.relay.status==='no_nearby').length;
       tiles['رد قرارداد واسطه']=trials.filter(x=>x.relay.status==='declined').length;
       tiles['خطای بررسی یا ثبت واسطه']=r.relayIssues??'—';
       for(const [key,label] of [['savedMicroJ','صرفه‌جویی گوشی (µJ)'],['sensorMicroJ','هزینهٔ انرژی واسط (µJ)'],['netMicroJ','صرفه‌جویی خالص مدل (µJ)'],['paidMicro','پاداش (ریزاعتبار)']])
         tiles[label]=deals.length&&deals.every(x=>Number.isFinite(x.relay[key]))?deals.reduce((n,x)=>n+x.relay[key],0):'—';
     }
     tiles['رومینگ معتبر']=valid.filter(x=>x.handover).length;
   }tiles['دیرکرد']=count(a,'late');
   tiles[r.generation?'تولیدشده در انتظار پذیرش':'باقی‌مانده از سقف']=Math.max(0,r.planned-a.length);
   if(wait)tiles['تولید در ثانیه']=num(wait.generated*1000/r.elapsed);
   if(r.config.population?.queue){
     const admitted=a.filter(x=>Number.isFinite(x.waitMs));
     tiles['P95 انتظار از موعد (ms)']=num(p95(admitted.map(x=>({ms:x.waitMs}))));
     tiles['P95 از موعد تا ثبت (ms)']=num(p95(valid.map(x=>({ms:x.end-x.due}))));
     tiles['ارسال واقعی در ثانیه']=num(sent.length*1000/r.elapsed);
   }
   if(r.config.waitForSlot){
     tiles['نوبت منتظر ظرفیت']=sent.filter(x=>x.waitMs>0).length;
     tiles['جمع انتظار (s)']=num(sent.reduce((v,x)=>v+(x.waitMs||0),0)/1000);
   }
   tiles['مسیر کامل']=new Set(valid.filter(x=>x.kind==='flow'&&x.step===4&&!x.handover).map(x=>x.device)).size+'/'+(r.config.users+r.config.iot);
   if(r.pairedPolicySetup)tiles['سیاست آزمون همراه']=(r.test?.policyMode==='independent'?'مستقل':'مشترک')+' · '+(r.pairedPolicySetups?.filter(x=>x.outcome==='valid').length??(r.pairedPolicySetup.outcome==='valid'?1:0))+' / '+(r.test?.policyKeyCount||1);
   if(r.policySetup)tiles['ثبت اولیهٔ سیاست']=r.policySetup.outcome;
   if(a.some(x=>x.diagnostic==='policy_missing'))tiles['سیاست یافت نشد']=a.filter(x=>x.diagnostic==='policy_missing').length;
   $('meta').textContent+=' · '+(r.config.population?(r.config.population.queue?'بار جمعیتی با صف':'بار جمعیتی با حذف'):r.config.eco?'کم‌مصرف':r.config.waitForSlot?'انتظار برای ظرفیت':'زمان‌بندی ثابت')+(r.config.finishFlows?' · اولویت مسیر':'');
 }
 const panel=$('stageSummary');
 panel.hidden=preview||!r.test||!r.config.finishFlows;
 if(!panel.hidden){
   const prep=r.preparation,goal=r.config.users+r.config.iot;
   const hit=new Set(a.filter(x=>['valid','read_ok'].includes(x.outcome)).map(x=>x.channel+'/'+x.contract)).size;
   const done=new Set(valid.filter(x=>x.kind==='flow'&&x.step===4&&!x.handover).map(x=>x.device)).size;
   const label=({planned:'در انتظار',not_started:'شروع نشد',running:'در حال اجرا',finished:'پایان اجرا',failed:'خطا',partial:'ناقص',cancelled:'لغو شد'})[r.test.status]||r.test.status;
   panel.textContent=['پوشش موفق '+hit+' از '+catalog.targets.length,'مسیر کامل '+done+' از '+goal,'ابزار همراه '+label,
     prep?.pairedStart!=null?'شروع ابزار در ثانیهٔ '+num(prep.pairedStart/1000):'',
     r.status==='partial'&&done<goal?'مسیر '+(goal-done)+' دستگاه کامل نشد.':'',
     !prep&&r.status==='partial'&&r.test.status==='finished'&&done<goal?'اجرای نسخهٔ قبلی با پایان ابزار خاتمه یافت.':'',
     r.reason].filter(Boolean).join(' · ');
 }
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
   if(preview?list.length:list.some(x=>x.start!=null))reached++;
   if(n+q)ok++;
   const tr=document.createElement('tr');
   for(const value of [id,preview?list.length:list.filter(x=>x.start!=null).length,...(preview?Array(5).fill('—'):[n,q,count(list,'invalid'),count(list,'unconfirmed'),num(p95(list.filter(x=>x.outcome==='valid')))])]){
     const td=document.createElement('td');td.textContent=value;tr.append(td);
   }
   frag.append(tr);
 }
 $('table').replaceChildren(frag);
 $('coverage').textContent=(preview?'برنامه‌ریزی شده ':'فراخوانی شده ')+reached+' از '+groups.size+(preview?'':' · حداقل یک موفقیت برای '+ok+' جفت کانال و قرارداد · هر جفت فقط یک‌بار شمرده می‌شود و تعداد دستگاه‌ها را نشان نمی‌دهد.');
 for(const id of ['csv','json','svg'])$(id).disabled=false;
 draw();
}
function deviceReport(r){
 const cfg=r.config,pop=cfg.population;
 $('popReport').hidden=!pop;
 if(!pop)return;
 const preview=r.mode==='preview';
 const header=['device','req_s','slots','sent','valid','pending_device','global_busy','late','invalid','unknown','valid_tps','p95_ms','handover_valid','last_site','x_m','y_m','rss_dBm','tx_mJ'];
 const titles=['دستگاه','نرخ هدف','نوبت مصرفی','ارسال','ثبت معتبر','دستگاه مشغول','ظرفیت پر','دیرکرد','نامعتبر','بی‌تأیید','TPS معتبر','P95 ثبت (ms)','رومینگ معتبر','آخرین آنتن نزدیک','X (m)','Y (m)','RSS (dBm)','ارسال (mJ)'];
 const groups=new Map();
 for(const row of r.rows){
   const label=row.device?.split('-').pop();
   if(!groups.has(label))groups.set(label,[]);
   groups.get(label).push(row);
 }
 const series=[];
 for(const [type,n,rate] of [['U',cfg.users,pop.phone],['S',cfg.iot,pop.sensor]]){
   for(let i=1;i<=n;i++){
     const key=type+i,a=groups.get(key)||[],valid=a.filter(x=>x.outcome==='valid'),last=a.filter(x=>x.nearest).at(-1);
     const values=[a.filter(x=>x.start!=null).length,valid.length,a.filter(x=>x.diagnostic==='device_pending').length,
       a.filter(x=>x.diagnostic==='global_limit').length,count(a,'late'),count(a,'invalid'),count(a,'unconfirmed'),
       r.elapsed>0?valid.length*1000/r.elapsed:null,p95(valid),valid.filter(x=>x.handover).length];
     series.push([key,rate,a.length,...(preview?values.map(()=>null):values),last?.nearest,last?.x,last?.y,last?.rssDbm,
       pop.radio&&!preview?a.reduce((z,x)=>z+(x.airStart!=null?x.txMilliJ:0),0):null]);
   }
 }
 const tr=(a,tag)=>{const line=document.createElement('tr');for(const v of a){const cell=document.createElement(tag);cell.textContent=typeof v==='number'?Number(v.toFixed(4)):v??'—';line.append(cell);}return line;};
 $('popHead').replaceChildren(tr(titles,'th'));
 $('popBody').replaceChildren(...series.map(a=>tr(a,'td')));
 $('popNote').textContent=(preview?'برنامهٔ فرضی با پاسخ فوری و موفق؛ هیچ ارسال واقعی انجام نشده است.':'نرخ ثبت هر دستگاه بر کل زمان واقعی ترافیک دستگاه‌ها محاسبه شده است. ')+
 ' U گوشی و S حسگر است. نرخ هر گوشی '+pop.phone+' و هر حسگر '+pop.sensor+' درخواست در ثانیه. '+(pop.radio?'توان دریافتی و انرژی تخمینی‌اند.':'مدل رادیویی خاموش است.');
 $('popCsv').onclick=()=>download('csv','\uFEFF'+[['run_id','mode','status',...header],...series.map(a=>[r.id,r.mode,r.status,...a])].map(a=>a.join(',')).join('\r\n'),'text/csv');
}
function download(ext,data,type){
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([data],{type}));
 link.download='C-'+run.mode+'-'+run.id+'-'+$('metric').value+'.'+ext;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}
$('metric').onchange=draw;
$('svg').onclick=()=>download('svg',new XMLSerializer().serializeToString($('chart')),'image/svg+xml');
$('json').onclick=()=>download('json',JSON.stringify(run,null,2),'application/json');
$('csv').onclick=()=>{
 const cols='id mode seq due phase segment kind group device sensor step previous handover x y nearest org channel contract fn op bytes start end ms outcome txid code block error waitMs lagMs diagnostic'.split(' ');
 if(run.config.population)cols.push('distanceM','rssDbm','airStart','airMs','txMilliJ','selected','attempts','radioWaitMs','recoveryMs','radioChecks','rejections');
 if(run.config.population?.relay)cols.push('directDb','routeDb','directOrg','relayStatus','relaySensor','relayTx','relayBlock','savedMicroJ','sensorMicroJ','netMicroJ','paidMicro','relayLog');
 const quote=v=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,"'$&").replace(/"/g,'""')+'"';
 download('csv','\uFEFF'+[cols.join(','),...run.rows.map(x=>({...x,directDb:x.relay?.directDb,routeDb:x.relay?.routeDb,directOrg:x.directOrg,relayStatus:x.relay?.status,relaySensor:x.relay?.sensor,relayTx:x.relay?.txid,relayBlock:x.relay?.block,savedMicroJ:x.relay?.savedMicroJ,sensorMicroJ:x.relay?.sensorMicroJ,netMicroJ:x.relay?.netMicroJ,paidMicro:x.relay?.paidMicro,relayLog:JSON.stringify(x.relay)})).map(x=>cols.map(k=>quote(k==='id'?run.id:k==='mode'?run.mode:Array.isArray(x[k])?JSON.stringify(x[k]):x[k])).join(','))].join('\r\n'),'text/csv');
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
   if(r.series?.status!=='running'&&r.suite?.status!=='running'&&!['preparing','running','draining','resting'].includes(r.status)){active=null;await catalogLoad();if(!active)show(r);}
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
function updateTest(){
 $('testDetails').hidden=!$('pairName').value;
 $('restBox').hidden=$('rest').disabled=$('pairName').value!=='suite';
 $('allow').checked=$('faultCheck').checked=false;
 budget();controls();
}

$('redo').onclick=()=>action(async()=>{
 if(active||!run.suite?.plan?.config.population)return;
 const s=run.suite,{config:c,spec,rest}=s.plan;
 const names=s.stages.filter(t=>t.dynamicId&&t.stageStatus!=='finished').map(t=>t.name);
 if(!names.length)return;
 $('seriesOn').checked=false; $('pairName').value='suite';$('pairName').dispatchEvent(new Event('change',{bubbles:true}));
 $('testDetails').open=true;
 for(const k of ['users','iot','speed','seconds','seed','limit'])$(k).value=c[k];
 $('phoneRate').value=c.population.phone;$('sensorRate').value=c.population.sensor;
 $('recordHeights').checked=!!c.recordHeights;
 $('rest').value=rest;$('popSeed').checked=!!c.seedPolicy;$('policyMode').value=c.policyMode||'shared';
 suiteUI.select(names);
 for(const [key,value] of Object.entries(spec)){
   const field=$('pair_'+key);
   if(field&&value!=null)field.value=Array.isArray(value)?value.join(','):value;
 }
 $('allow').checked=$('faultCheck').checked=false;budget();
 $('note').textContent='فرم مراحل ناقص با مدل جمعیتی و همکاری حسگرها آماده شد. پیش‌نمایش را بررسی کنید. تراکنشی ارسال نشد.';
 $('pairName').scrollIntoView({block:'center'});
});
$('resume').onclick=()=>action(async()=>{
 const s=run.suite,left=s.stages.filter(t=>!t.dynamicId);
 if(active||!canResume(s.plan?.config)||!left.length||!confirm('وضعیت تراکنش‌های قبلی و گره‌ها را بررسی کرده‌ام و ثبت ماندگار '+left.length+' مرحلهٔ باقی‌مانده با تنظیمات ذخیره‌شده را تأیید می‌کنم.'))return;
 const fault=left.some(t=>t.name==='raft');
 if(fault&&!confirm('قطع موقت واقعی یک Orderer در آزمون Raft را تأیید می‌کنم.'))return;
 const a=await call('/resume',{id:s.id,count:s.stages.length-left.length,reviewed:true,confirm:true,confirmFault:fault});
 active=a.id;await poll();
});
$('allow').onchange=controls;
$('plan').oninput=e=>{if(e.target!==$('allow'))$('allow').checked=false;if(!['allow','faultCheck'].includes(e.target.id))$('faultCheck').checked=false;budget();controls();};
$('plan').onsubmit=e=>{e.preventDefault();if(!active)action(async()=>show(await call('/preview',values())));};
$('start').onclick=()=>action(async()=>{
 if(!$('plan').reportValidity()||!$('allow').checked||active)return;
 if((values().test?.name==='raft'||values().test?.names?.includes('raft'))&&!$('faultCheck').checked)throw Error('قطع گره را جداگانه تأیید کنید.');
 const input=values();
 if(!input.eco&&!input.seedPolicy){
   if(!confirm('بدون آماده‌سازی، UpdatePolicy کلید معتبری ندارد. ثبت سیاست آزمایشی جداگانه پیش از سنجش برای هر اجرا و در صورت نیاز ابزار همراه را تأیید می‌کنید؟ برای بازگشت به طراحی، لغو را بزنید.'))return;
   input.seedPolicy=true;
 }
 if(input.policyMode==='independent'&&input.test&&(!input.test.names||input.test.names.some(n=>['load','payload','workers','parallel','tools'].includes(n)))&&
    !confirm('آماده‌سازی جداگانهٔ حداکثر '+(input.test.txNumber||10)+' سیاست برای هر مرحلهٔ نوشتن UpdatePolicy با Caliper، پیش از سنجش، روی دفترکل ثبت می‌شود. ادامه می‌دهید؟'))return;
 if(input.series){
   const plan=await call('/preview',input),n=plan.series.stages.length;
   const faults=plan.series.stages.filter(t=>t.name==='raft'||input.test?.name==='raft').length;
   const count=plan.series.stages.reduce((s,t)=>s+(t.requests||0),0);
   if(!confirm('اجرای تازه و ثبت ماندگار '+n+' مرحله با '+input.series.rest+' ثانیه استراحت بین اجراها'+(count?' و '+count+' درخواست ابزار':'')+(faults?' و '+faults+' بار قطع موقت یک Orderer':'')+' را تأیید می‌کنید؟'))return;
 }
 const r=await call('/start',{...input,confirm:true});active=r.id;$('faultCheck').checked=false;$('allow').checked=false;await poll();
});
$('stop').onclick=()=>action(async()=>{await call('/stop',{id:active});$('note').textContent='ارسال تازه متوقف می‌شود. منتظر پاسخ درخواست‌های جاری بمانید.';});
action(async()=>{
 await catalogLoad();pairedUI.init(catalog);
 $('pairName').addEventListener('change',updateTest);
 fields.forEach((row,i)=>input(i<3?'fields':'advancedC',...row));
 updateTest();
 if(active)await poll();
 else if(catalog.files.some(f=>f.id===new URLSearchParams(location.search).get('stage'))){
   $('history').value=new URLSearchParams(location.search).get('stage');show(await call('/'+$('history').value));
 }
 else if(catalog.last||catalog.files.length)show(await call('/'+(catalog.last||catalog.files[0].id)));
 else show(await call('/preview',values()));
});
function ecoReport(r){
 const s=r.suite;
 if(!s?.plan||r.config.population)return;
 const panel=$('pairResult'),tests=s.stages;
 const add=(p,tag,t)=>{const a=document.createElement(tag);a.textContent=t;p.append(a);return a;};
 const btn=(name,fn)=>{const b=add(panel,'button',name);b.type='button';b.onclick=fn;};
 const matrix=[['channel/contract',...tests.map(t=>t.name)]];
 for(const id of catalog.targets){
   matrix.push([id,...tests.map(t=>{
     const v=t.coverage?.matrix?.[id];
     return v?v[1]+'/'+v[0]+(v[2]?' ?'+v[2]:''):t.coverage?'0/0':'—';
   })]);
 }
 add(panel,'h3','پوشش خدمات و قراردادهای شبکه · ۹۰ جفت کانال و قرارداد');
 add(panel,'p','موفق / ارسال · علامت سؤال تعداد بی‌تأیید را نشان می‌دهد. خط تیره یعنی گزارش مرحله در دسترس نیست.');
 btn('CSV ماتریس',()=>download('csv','\uFEFF'+matrix.map(row=>row.join(',')).join('\r\n'),'text/csv'));
 btn('گزارش یکپارچهٔ JSON',()=>download('json',JSON.stringify(s,null,2),'application/json'));
 btn('چاپ گزارش / PDF',()=>window.print());
 const d=add(panel,'details','');add(d,'summary','نمایش پوشش به تفکیک کانال و قرارداد');
 const wrap=add(d,'div','');wrap.style.overflow='auto';wrap.dir='ltr';
 const table=add(wrap,'table','');table.className='matrix';
 matrix.forEach((a,i)=>{
   const tr=add(table,'tr','');
   a.forEach((v,j)=>{
     const cell=add(tr,i?'td':'th',v);
     if(i&&j&&v!=='—')cell.className=v.startsWith('0/')||v.includes('?')?'miss':'ok';
   });
 });
}

// BEGIN C ATLAS 1
function drawAtlas(snapshot){
 if(!drawAtlas.ui)drawAtlas.ui=mountAtlas();
 drawAtlas.ui(snapshot);
}

function mountAtlas(){
 const panel=$('map').closest('section'),pair=panel.parentElement;
 pair.classList.add('atlasStack');
 pair.prepend(panel);
 panel.id='atlas';
 const jump=document.createElement('a');
 jump.href='#atlas';jump.textContent='مشاهدهٔ نقشه ↓';
 $('preview').parentElement.append(jump);
 panel.innerHTML=`<style>
 .pair.atlasStack{display:flex;flex-direction:column;gap:0}.atlasStack #chart{max-width:900px;margin:auto}
 #atlas{--mint:#5de3ce;--ink:#0c1b30;background:#0b192c;color:#eef7ff;border:1px solid #264459;box-shadow:0 12px 34px #0b29411f;border-radius:22px;padding:clamp(12px,2vw,24px);isolation:isolate}
 #atlas *{box-sizing:border-box}#atlas h2,#atlas h3,#atlas p{margin:0}#atlas h2{font-size:1.48em;line-height:1.6}#atlas h3{font-size:1em}
 #atlas small,#atlas label,#atlas p{color:#bdd2e3;font-size:14px}
 #atlas button,#atlas select{border:1px solid #39516b;background:#162b43;color:#e7f4ff;font-size:14px;line-height:1.7;padding:7px 13px;border-radius:10px}
 #atlas button:hover,#atlas button[aria-pressed=true]{color:#8cf5e2;border-color:#3ea398;background:#123d45}
 #atlas :focus-visible{outline:3px solid #fbd486;outline-offset:2px}
 #atlas .atRow{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
 #atlas .atHead{justify-content:space-between;gap:14px;margin-bottom:18px}
 #atlas .atBadge{display:inline-block;padding:3px 10px;border-radius:8px;color:#ffe0a1;background:#483820;font-size:13px}
 #atlas .atTag{font:600 11px/1.5 monospace;color:var(--mint);letter-spacing:2px;display:block;text-align:right}
 #atlas .atGrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(265px,32%);gap:18px;direction:ltr}
 #atlas .atGrid>*{direction:rtl;min-width:0}#atlas .atRail{display:flex;flex-direction:column;gap:12px}
 #atlas .atBox{overflow-wrap:anywhere;background:#11243a;border:1px solid #263f58;border-radius:15px;padding:14px}
 #atlas .atKPIs{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;text-align:center}
 #atlas .atKPIs div{background:#142a41;padding:9px 0;border-radius:12px;font-size:14px}
 #atlas .atKPIs b{display:block;font:650 23px/1.4 system-ui;color:var(--mint)}
 #atlas .atKPIs div:nth-child(2) b{color:#9ecaff}#atlas .atKPIs div:last-child b{color:#ffc471}
 #atlas select{width:100%;margin:8px 0}#atlas dl{margin:0;font-size:14px}
 #atlas .atField{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:5px 0;border-bottom:1px solid #29445a}
 #atlas dt{color:#afc6da}#atlas dd{margin:0;overflow-wrap:anywhere;font-family:system-ui;font-size:13px}
 #atlas .atLayers label{display:flex;align-items:center;gap:6px;cursor:pointer}#atlas input{accent-color:#51ddca;margin:0}
 #atlas .atLayers input{width:16px;height:16px}#atlas .atLayers{display:flex;gap:7px 14px;flex-wrap:wrap;margin:8px 0}
 #atlas .atCanvas{background:#0a192b;border-radius:16px;border:1px solid #2a4a62;overflow:hidden;position:relative}
 #atlas #map{width:100%;height:auto;direction:ltr;touch-action:manipulation}
 #atlas #map [data-pick]{cursor:pointer}#atlas #map [data-pick]:hover .atOutline{stroke:white;stroke-width:3}
 #atlas .atTime{padding:12px 14px;background:#11243a}
 #atlas #atPlay{background:#62ead4;color:#072733;border:0;min-width:76px}#atlas #atTime{flex:1;width:60px;min-width:60px;padding:0}
 #atlas output{font:600 13px monospace;min-width:74px;color:#9fe9ee;text-align:center}
 #atlas .atLegend{display:flex;flex-wrap:wrap;gap:6px 15px;font-size:13px;color:#c8daea;margin-top:10px}
 #atlas .atLegend span{display:flex;align-items:center;gap:5px}#atlas .atLegend b{font:17px sans-serif}
 #atlas:fullscreen{overflow:auto;border-radius:0}#atlas:fullscreen .atGrid{max-width:1300px;margin:auto}
 @media(max-width:920px){#atlas .atGrid{grid-template-columns:1fr}#atlas .atRail{display:grid;grid-template-columns:1fr 1fr;align-items:start}#atlas .atKPIs{grid-column:1/-1}}
 @media(max-width:620px){#atlas .atRail{display:flex;align-items:stretch}#atlas .atTime{padding:9px}#atlas button{padding:6px 9px}#atlas .atGrid{gap:10px}#atlas .atHead{margin-bottom:10px}}
 @media print{#atlas{break-inside:avoid;print-color-adjust:exact}#atlas #map{display:block!important}#atlas .atTime,#atlas .atLayers{display:none}}
 </style>
 <div class="atRow atHead"><div><span class="atTag" dir="ltr">FABRIC 6G / MOBILITY</span><div class="atRow"><h2>نقشهٔ شبکهٔ پویا</h2><span id="atMode" class="atBadge"></span></div></div>
 <div class="atRow"><button type="button" id="atExport">دریافت نقشه SVG ↓</button><button type="button" id="atFull">⛶ تمام‌صفحه</button></div></div>
 <div class="atGrid"><div><div class="atCanvas">
 <svg id="map" role="img" aria-label="نقشهٔ موقعیت آنتن‌ها، گوشی‌ها و حسگرها" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 700"></svg>
 <div class="atTime atRow" dir="ltr"><button id="atPlay" type="button">▶ پخش</button><input type="range" id="atTime" step="1" min="0" max="1" value="1" aria-label="زمان مشاهده"><output id="atClock"></output><button type="button" id="atEnd" title="آخرین نمونه">آخرین</button></div></div>
 <div class="atLegend"><span><b style="color:#ff8ccc">━</b> معاملهٔ معتبر واسط</span><span><b style="color:#8abfff">◉</b> آنتن</span><span><b style="color:#65f4d2">●</b> گوشی</span><span><b style="color:#ffc471">◆</b> حسگر</span><span><b style="color:#e5f3ff">┄</b> نزدیک‌ترین آنتن</span><span><b style="color:#bb9bff">◇</b> درخواست جابه‌جایی</span></div></div>
 <div class="atRail"><div class="atKPIs"><div><b id="atU"></b>گوشی</div><div><b id="atA"></b>آنتن</div><div><b id="atI"></b>حسگر</div></div>
 <div class="atBox"><label for="atPick">انتخاب دستگاه یا آنتن</label><select id="atPick"></select><dl id="atInfo"></dl><p id="atHint"></p></div>
 <div class="atBox"><h3>لایه‌های نقشه</h3><div class="atLayers">
 <label><input type="checkbox" id="atZones" checked>مرز نزدیک‌ترین آنتن</label>
 <label><input type="checkbox" id="atLink" checked>خط تا نزدیک‌ترین آنتن</label>
 <label><input type="checkbox" id="atTrail" checked>رد حرکت</label>
 <label><input type="checkbox" id="atLabels" checked>شناسه‌ها</label>
 </div><p>برای دیدن جزئیات، یک نشانه را انتخاب کن. خط مسیر، نمونه‌های متوالی را به هم وصل می‌کند. مرزها بر اساس فاصله‌اند و قدرت سیگنال را نشان نمی‌دهند. در نمای کلی ۵۰ نمونهٔ آخر هر گوشی و با انتخاب آن تا ۴۰۰ نمونه نمایش داده می‌شود.</p></div>
 <p id="atSource"></p></div></div>`;
 const svg=$('map'),slider=$('atTime'),picker=$('atPick'),play=$('atPlay');
 let state,chosen='',timer=null,time=0,follow=true;
 const fa=n=>n.toLocaleString('fa-IR',{maximumFractionDigits:1});
 function halt(){clearInterval(timer);timer=null;play.textContent='▶ پخش'}
 function paint(){
   const view=atlasFrame(state,time,chosen,{zones:$('atZones').checked,labels:$('atLabels').checked,trail:$('atTrail').checked,link:$('atLink').checked});
   svg.innerHTML=view.svg;
   $('atClock').textContent=(time/1000).toFixed(1)+' s';
   slider.value=time;
   $('atU').textContent=fa(view.users);$('atA').textContent=fa(state.sites.length);$('atI').textContent=fa(view.sensors);
   $('atHint').textContent=view.hint;
   $('atInfo').replaceChildren();
   for(const [label,value] of view.info){
     const field=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
     field.className='atField';dt.textContent=label;dd.textContent=value;dd.dir='auto';field.append(dt,dd);$('atInfo').append(field);
   }
 }
 function seek(t){time=Math.max(0,Math.min(state.end,t));follow=time===state.end;paint()}
 slider.oninput=()=>{halt();seek(+slider.value)};
 $('atEnd').onclick=()=>{halt();seek(state.end)};
 play.onclick=()=>{
   if(timer){halt();return}
   if(time>=state.end)seek(0);
   const start=performance.now(),offset=time,scale=Math.max(1,state.end/30000);
   play.textContent='Ⅱ مکث';
   timer=setInterval(()=>{seek(Math.floor(offset+(performance.now()-start)*scale));if(follow)halt()},100);
 };
 for(const key of ['atZones','atLabels','atTrail','atLink'])$(key).onchange=paint;
 picker.onchange=()=>{chosen=picker.value;paint()};
 svg.onclick=e=>{const item=e.target.closest('[data-pick]');picked(item?item.dataset.pick:'')};
 function picked(id){chosen=id;picker.value=id;paint()}
 const full=$('atFull');
 full.hidden=!panel.requestFullscreen;
 full.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await panel.requestFullscreen()}catch{full.hidden=true}};
 document.addEventListener('fullscreenchange',()=>{full.textContent=document.fullscreenElement?'خروج از تمام‌صفحه':'⛶ تمام‌صفحه'});
 $('atExport').onclick=()=>{
   const copy=svg.cloneNode(true);copy.setAttribute('width',1400);copy.setAttribute('height',1560);copy.setAttribute('viewBox','0 0 700 780');
   const footer=document.createElementNS('http://www.w3.org/2000/svg','g');
   const legend=[['#92caff','A   Antenna'],['#60f5cb','U   Phone'],['#ffbf68','S   IoT sensor']];
   if($('atTrail').checked)legend.push(['#c5a5ff','◇   Handover request']);
   const note=[$('atZones').checked?'Distance cells':'',$('atLink').checked?'Dashed links: nearest antenna':'',$('atTrail').checked?'Tracks: sampled positions':''].filter(Boolean).join('   /   ');
   footer.innerHTML='<rect width="700" height="80" y="700" fill="#0a192b"/><g font-family="DejaVu Sans, sans-serif" font-size="14" direction="ltr">'+legend.map(([c,l],i)=>'<text fill="'+c+'" x="'+(48+i*140)+'" y="730">'+l+'</text>').join('')+'<text x="48" y="759" font-size="13" fill="#accadd">'+note+'</text></g>';
   copy.append(footer);
   const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:'image/svg+xml;charset=utf-8'}));
   const a=document.createElement('a');a.href=url;a.download='scenario-c-'+(state.preview?'preview':'fabric')+'-'+state.id+'-'+time+'ms.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 };
 return data=>{
   const changed=!state||state.id!==data.id||state.preview!==(data.mode==='preview');
   if(changed){halt();chosen='';follow=true}
   
   state=atlasData(data);
   $('atMode').textContent=state.preview?'پیش‌نمایش · آنتن‌های فرضی':'اجرای Fabric · نمونه‌های درخواست';
   $('atSource').textContent='محدودهٔ ۱۰ × ۱۰ کیلومتر · شمارنده‌ها تعداد موارد دیده‌شده تا زمان انتخابی را نشان می‌دهند. '+(state.preview?'زمان برنامه‌ریزی‌شده، بدون ارسال تراکنش.':'زمان شروع درخواست‌ها، مستقل از نتیجهٔ ثبت.')+' پخش فشرده تا ۳۰ ثانیه · شمارش از اولین نمونهٔ هر دستگاه.';
   const options=[['','نمای کلی'],...state.items.map(v=>[v.key,v.title])];
   if(changed||picker.dataset.list!==JSON.stringify(options)){
     picker.dataset.list=JSON.stringify(options);
     picker.replaceChildren(...options.map(([id,title])=>new Option(title,id)));
     if(!state.items.some(v=>v.key===chosen))chosen='';
     picker.value=chosen;
   }
   slider.max=state.end||1;slider.disabled=play.disabled=state.end===0;
   seek(follow?state.end:time);
 };
}

function atlasData(data){
 const preview=data.mode==='preview', valid=p=>p&&[p.x,p.y].every(n=>Number.isFinite(n)&&n>=0&&n<=10000);
 const pos=p=>({x:50+p.x*.06,y:50+p.y*.06});
 const sites=(data.sites||[]).filter(valid).map((p,i)=>({...p,...pos(p),key:'a'+i,title:'آنتن '+(i+1),label:'A'+(i+1)}));
 const tracks=new Map();
 let end=0;
 for(const row of data.rows||[]){
   const t=preview?row.due:row.start;
   if(!row.device||!valid(row)||!Number.isFinite(t)||t<0)continue;
   if(!tracks.has(row.device))tracks.set(row.device,[]);
   tracks.get(row.device).push({...pos(row),t,row});
   end=Math.max(end,t,...(row.rejections||[]).map(e=>e.at));
 }
 const devices=Array.from(tracks,([id,samples],i)=>{
   samples.sort((a,b)=>a.t-b.t);
   const sensor=!!samples[0].row.sensor;
   const match=/-d(\d+)$/.exec(id);
   const popId=/-[US](\d+)$/.exec(id);
   const n=popId?Number(popId[1]):match?Number(match[1])+1-(sensor?Number(data.config?.users||0):0):i+1;
   return {key:'d'+i,samples,sensor,title:(sensor?'حسگر ':'گوشی ')+n,label:(sensor?'S':'U')+n};
 });
 const cells=sites.map((p,i)=>{
   let poly=[[50,50],[650,50],[650,650],[50,650]];
   for(const q of sites){
     if(p===q)continue;
     const side=([x,y])=>(x-(p.x+q.x)/2)*(q.x-p.x)+(y-(p.y+q.y)/2)*(q.y-p.y);
     const next=[];
     poly.forEach((a,j)=>{
       const b=poly[(j+1)%poly.length],u=side(a),v=side(b);
       if(u<=0)next.push(a);
       if((u<=0)!==(v<=0))next.push(a.map((w,k)=>w+(b[k]-w)*u/(u-v)));
     });
     poly=next;
   }
   return poly.map(a=>a.map(v=>v.toFixed(2)).join(',')).join(' ');
 });
 return {preview,id:data.id,sites,devices,cells,end,items:[...sites,...devices]};
}

function atlasFrame(state,time,selected,opts){
 const {sites,devices,preview,cells}=state;
 const current=[];
 for(const device of devices){
   const a=device.samples;
   let lo=0,hi=a.length;
   while(lo<hi){const mid=(lo+hi)>>1;if(a[mid].t<=time)lo=mid+1;else hi=mid}
   if(!lo)continue;
   const point=a[lo-1],site=sites.find(s=>s.id===point.row.nearest);
   current.push({...device,...point,site,count:lo});
 }
 const focus=current.find(d=>d.key===selected),tower=sites.find(s=>s.key===selected);
 const hot=focus?.site||tower,active=d=>!selected||focus===d||tower&&tower===d.site;
 let svg=`<defs>
 <linearGradient id="atBase" x2="1" y2="1"><stop stop-color="#102d44"/><stop offset="1" stop-color="#09192e"/></linearGradient>
 <radialGradient id="atBeacon"><stop stop-color="#399dff" stop-opacity=".27"/><stop offset="1" stop-color="#3682ea" stop-opacity="0"/></radialGradient>
 <pattern id="atGrid" width="60" height="60" x="50" y="50" patternUnits="userSpaceOnUse"><path d="M60 0H0V60" fill="none" stroke="#6087a7" stroke-opacity=".28"/><circle cx="30" cy="30" r="1" fill="#7198ae" opacity=".38"/></pattern>
 <clipPath id="atCut"><rect x="50" y="50" width="600" height="600" rx="8"/></clipPath>
 </defs><rect width="700" height="700" fill="#0a192b"/>
 <g font-family="DejaVu Sans, sans-serif" direction="ltr" font-size="13" fill="#acccdf">
 <text x="50" y="28" font-weight="bold" letter-spacing="1.5" fill="#7ce5d6">${preview?'PREVIEW':'FABRIC'}  /  ${(time/1000).toFixed(1)} s</text>
 <text x="650" y="28" text-anchor="end" letter-spacing="1">10 × 10 km</text>
 <g clip-path="url(#atCut)"><rect x="50" y="50" width="600" height="600" fill="url(#atBase)"/>`;
 if(opts.zones)sites.forEach((s,i)=>{
  svg+=`<polygon points="${cells[i]}" fill="${['#3199b9','#437fdd','#3abfa9','#686dc7'][i%4]}" fill-opacity="${hot===s ? .34 : .09}" stroke="#8ebfde" stroke-opacity=".48" stroke-width="1.4" stroke-dasharray="6 6"/>`;
 });
 svg+='<rect x="50" y="50" width="600" height="600" fill="url(#atGrid)"/>';
 for(const s of sites)svg+=`<circle cx="${s.x}" cy="${s.y}" r="80" fill="url(#atBeacon)"/>`;
 for(const d of current){
  if(!active(d))continue;
  const col=d.sensor?'#ffbd67':'#53e6c2';
  if(opts.trail&&!d.sensor&&d.count>1){
    const points=d.samples.slice(Math.max(0,d.count-(focus?400:50)),d.count);
    svg+=`<polyline points="${points.map(p=>p.x.toFixed(1)+','+p.y.toFixed(1)).join(' ')}" fill="none" stroke="${col}" stroke-width="${focus?3:2}" stroke-linecap="round" stroke-linejoin="round" opacity=".78"/>`;
    for(const p of points.filter(p=>p.row.handover))svg+=`<path d="M${p.x} ${p.y-6}l6 6-6 6-6-6Z" stroke="#c5a5ff" stroke-width="2" fill="#222546"/>`;
  }
  if(opts.link&&d.site)svg+=`<line x1="${d.x}" y1="${d.y}" x2="${d.site.x}" y2="${d.site.y}" stroke="${selected?col:'#d8e5f5'}" stroke-width="1.6" stroke-dasharray="4 6" opacity="${selected ? .95 : current.length>20 ? .27 : .65}"/>`;
 }
 for(const d of devices)if(!selected||d.key===selected)for(const a of d.samples){
   const z=a.row.relay;
   if(z?.status==='valid'&&z.end<=time&&[z.x,z.y,z.sx,z.sy].every(Number.isFinite)){
     svg+='<line x1="'+(50+.06*z.x)+'" y1="'+(50+.06*z.y)+'" x2="'+(50+.06*z.sx)+'" y2="'+(50+.06*z.sy)+'" stroke="#ff8ccc" stroke-width="3" opacity=".8"/>';
   }
   for(const failure of a.row.rejections||[]){
     if(failure.at>time||![failure.x,failure.y].every(Number.isFinite))continue;
     svg+='<path transform="translate('+(50+.06*failure.x)+' '+(50+.06*failure.y)+')" stroke="#ff6675" stroke-width="3" d="M-6 -6L6 6M-6 6L6 -6"/>';
   }
 }
 svg+='</g><rect x="50" y="50" width="600" height="600" rx="8" stroke="#45748d" fill="none"/>';
 for(let i=0;i<=10;i+=2)svg+=`<text x="${50+i*60}" y="671" text-anchor="middle">${i}</text><text x="37" y="${55+i*60}" text-anchor="end">${i}</text>`;
 svg+='<text x="650" y="690" text-anchor="end">X / km</text><text x="10" y="30">Y</text><path d="M50 683v5h60v-5" stroke="#9cbfd6" fill="none" stroke-width="2"/><text x="120" y="691">1 km</text>';
 const markers=[...sites,...current].sort((a,b)=>Number(a.key===selected)-Number(b.key===selected));
 const occupied=markers.map(p=>[p.x-16,p.y-16,p.x+16,p.y+16]);
 for(const p of markers){
   const isSite=!p.row,featured=p.key===selected||p===hot;
   const color=isSite?'#92caff':p.sensor?'#ffbf68':'#60f5cb';
   const dim=selected&&!featured&&(isSite||!active(p));
   svg+=`<g transform="translate(${p.x} ${p.y})" data-pick="${p.key}" opacity="${dim ? .43 : 1}"><title>${p.label} · ${Math.round((p.x-50)/.06)}, ${Math.round((p.y-50)/.06)} m</title>
   <circle r="20" fill="transparent"/>`;
   if(featured)svg+=`<circle r="22" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="3 3"/>`;
   if(isSite)svg+=`<circle r="17" class="atOutline" stroke="${color}" stroke-width="1.6" fill="#143858"/>
   <path d="M-5 9L0 -4L5 9M-4 5H4M-6 -9Q-11 -5 -6 -1M6 -9Q11 -5 6 -1" stroke="${color}" fill="none" stroke-linecap="round" stroke-width="2"/><circle cy="-5" r="2.8" fill="#e5f6ff"/>`;
   else svg+=`<circle r="15" fill="${color}" opacity=".17"/>${p.sensor?'<path class="atOutline" d="M0 -10L10 0 0 10-10 0Z"':'<circle class="atOutline" r="8"'} fill="${color}" stroke="#082232" stroke-width="2"/><circle r="2.5" fill="#0d3340"/>`;
   if(opts.labels&&(isSite||current.length<=18||featured)){
     const spot=[[0,32],[0,-32],[40,0],[-40,0],[35,-24],[-35,-24]].find(([dx,dy])=>{
       const x=p.x+dx,y=p.y+dy;
       if(x<65||x>636||y<55||y>640||occupied.some(([a,b,c,d])=>x+19>a&&x-19<c&&y+11>b&&y-11<d))return false;
       occupied.push([x-19,y-11,x+19,y+11]);return true;
     });
     if(spot)svg+=`<g transform="translate(${spot.join(' ')})"><rect x="-18" y="-10" width="36" height="20" rx="6" fill="#08192c"/><text y="5" text-anchor="middle" font-size="14" font-weight="bold" fill="${color}">${p.label}</text></g>`;
   }
   svg+='</g>';
 }
 svg+='</g>';
 const users=current.filter(d=>!d.sensor).length,sensors=current.length-users;
 const pos=p=>Math.round((p.x-50)/.06)+' , '+Math.round((p.y-50)/.06)+' m';
 let info=[],hint='';
 if(focus){
  info=[['شناسه',focus.label],['موقعیت X , Y',pos(focus)],['نزدیک‌ترین آنتن',focus.site?.label||'—'],['فاصله',focus.site?Math.round(Math.hypot(focus.x-focus.site.x,focus.y-focus.site.y)/.06)+' m':'—'],['سازمان','Org '+focus.row.org],['آخرین نمونه',(focus.t/1000).toFixed(2)+' s'],['قرارداد',focus.row.contract]];
  hint=focus.row.handover?'درخواست جابه‌جایی در این نمونه':'';
 }else if(tower){
  const group=current.filter(d=>d.site===tower);
  info=[['شناسه',tower.label],['موقعیت X , Y',pos(tower)],['سازمان','Org '+tower.org],['دستگاه‌های نزدیک',group.length]];
  hint=group.map(d=>d.label).join(' · ');
 }else if(selected)hint='تا این زمان نمونه‌ای از دستگاه انتخابی وجود ندارد.';
 else{
  info=[['گسترهٔ زمانی',(state.end/1000).toFixed(1)+' s'],['دستگاه‌های مشاهده‌شده',current.length],['آنتن‌های نزدیک به دستگاه‌ها',new Set(current.map(d=>d.site).filter(Boolean)).size]];
  hint=current.length?'شناسۀ A برای آنتن، U برای گوشی و S برای حسگر است.':'در انتظار اولین نمونهٔ دارای مختصات';
 }
 return {svg,info,hint,users,sensors};
}
// END C ATLAS 1

'use strict';
const suiteUI=(()=>{
 const get=id=>document.getElementById(id);
 let choices=[],titles;
 const node=(parent,tag,text)=>{const x=document.createElement(tag);x.textContent=text;parent.append(x);return x;};
 function init(groups,labels){
   titles=labels;
   for(const [label,options] of groups){
     const group=node(get('suiteList'),'div','');
     node(group,'strong',label);
     for(const [name,title] of Object.entries(options)){
       const box=node(group,'label',''),input=node(box,'input','');
       input.type='checkbox';input.checked=name!=='raft';input.value=name;
       node(box,'span',title);
       input.onchange=update;choices.push(input);
     }
   }
   function update(){
     get('fault').hidden=!names().includes('raft');get('faultCheck').checked=false;
     get('allow').checked=false;get('start').disabled=true;
     get('suiteCount').textContent=names().length+' آزمون انتخاب شد';
   }
   get('suiteAll').onclick=()=>{for(const x of choices)x.checked=true;update();get('suiteList').dispatchEvent(new Event('input',{bubbles:true}));};
   get('suiteClear').onclick=()=>{for(const x of choices)x.checked=false;update();get('suiteList').dispatchEvent(new Event('input',{bubbles:true}));};
   update();
 }
 function select(names){
   for(const input of choices)input.checked=names.includes(input.value);
   choices[0].onchange();
 }
 function names(){return choices.filter(x=>x.checked).map(x=>x.value);}
 function settings(add){
   const width=add('width','هدف هم‌زمان',[['1','۱ · کم‌مصرف'],['2','۲ · موازی']]);
   width.value='1';
   add('repeat','تکرار هر شرط',1,1,10);
   add('txNumber','تراکنش هر اجرا',10,10,2000);
   add('rates','بار / خواندن / بلوک (TPS)','1,2');
   add('sizes','اندازه‌ها (بایت)','128,256');
   add('fixed_tps','نرخ آزمون اندازه',1,1,5000);
   add('tape_rate','نرخ Tape',1,1,100);
   add('bursts','جهش‌های Tape','1,2');
   add('connections','سطوح اتصال و کلاینت','1,2');
   add('count','نمونه در مطالعه',10,10,100);
   add('tps','نرخ مطالعه',1,1,20);
   add('deadline_ms','مهلت پاسخ (ms)',1000,1,60000);
   add('role','گره آزمون قطع',[['follower','پیرو'],['leader','رهبر']]);
 }
 const states={finished:'کامل',planned:'در برنامه',running:'در حال اجرا',stopped:'متوقف',failed:'خطا',cancelled:'لغو',partial:'ناقص',interrupted:'قطع سرویس'};
 function report(r,p){
   const s=r.suite,preview=r.mode==='preview';
   const pop=r.config.population;
   const total=s.stages.reduce((n,t)=>n+(t.requests||0),0);
   node(p,'h2','کل شبکهٔ پویا · '+s.stages.length+' آزمون');
   node(p,'p',[states[s.status],s.index!=null?'مرحلهٔ '+(s.index+1):'',total+' درخواست ابزارها، بدون شش مطالعه و ترافیک دستگاه‌ها',s.error].filter(Boolean).join(' · '));
   if(pop){
     const incomplete=s.stages.filter(t=>t.dynamicId&&t.stageStatus&&t.stageStatus!=='finished');
     const count=s.stages.filter(t=>t.stageStatus==='finished').length;
     node(p,'p','کامل '+count+' · نیازمند بررسی '+incomplete.length+' · شروع‌نشده '+s.stages.filter(t=>!t.dynamicId).length+' · تکمیل بر اساس پاسخ تمام نوبت‌های دستگاه‌ها و نتیجهٔ ابزار است. پوشش هر ۹۰ جفت کانال و قرارداد شرط نیست.');
     const first=s.stages[0];
     node(p,'p',first.follow?'هر مرحله تا پایان ابزار بار تولید می‌کند. سپس صف همان مرحله تخلیه می‌شود.':'هر مرحله '+first.maxSeconds+' ثانیه تولید · مهلت ارسال و ابزار '+first.timeLimit+' ثانیه · زمان پاسخ‌های باز، بازگردانی و استراحت جداست.');
     if(s.stages.some(t=>t.nominalSeconds>=(t.follow?t.maxSeconds:t.timeLimit)))node(p,'strong','زمان اسمی منحنی بار از مهلت مرحله بیشتر است. پیش از شروع نرخ دستگاه یا حجم آزمون را کاهش دهید.');
   }
   const wrap=node(p,'div','');wrap.style.overflow='auto';
   const table=node(wrap,'table',''),head=node(table,'tr','');
   for(const k of ['آزمون','هدف ابزار','درخواست ابزار','وضعیت مرحله','کانال موفق دستگاه‌ها','خدمات موفق دستگاه‌ها','خدمات فراخوانی‌شده حین آزمون',...(pop?['تولید / برنامه','ارسال حین ابزار','ارسال پس از ابزار','هم‌پوشانی (s)','اوج صف','انتظار P95 (ms)','تولید/s','ارسال/s']:[]),'TPS معتبر دستگاه‌ها','P95 (ms)','kb/s','گزارش'])node(head,'th',k);
   const fmt=x=>Number.isFinite(x)?+x.toFixed(2):'—';
   for(const t of s.stages){
     const tr=node(table,'tr',''),m=t.coverage||{};
     if(t===r.test||t.dynamicId===r.id)tr.style.background='#d5ede8';
     for(const val of [titles[t.name],t.targets??'تخصصی',t.requests??'—',t.radioRejected&&t.stageStatus==='finished'?'کامل با '+t.radioRejected+' رد پوشش':states[t.stageStatus||t.status]||t.status,
       m.channels==null?'—':m.channels+'/20',m.successful==null?'—':m.successful+(pop?'':'/90'),m.during??'—',
       ...(pop?[m.generated==null?'—':m.generated+'/'+m.planned,m.overlap_sent??'—',m.after_tool_sent??'—',m.overlap_ms==null?'—':fmt(m.overlap_ms/1000),m.peak_queue??'—',fmt(m.wait95_ms),fmt(m.generated_rps),fmt(m.sent_rps)]:[]),
       fmt(m.valid_tps),fmt(m.p95_ms),fmt(m.kbps)])node(tr,'td',String(val));
     const links=node(tr,'td','');
     if(t.id)node(links,'a','آزمون').href='research.html?paired='+encodeURIComponent(t.id)+(t.type==='research'?'#results':'#cellular');
     if(t.dynamicId&&s.status!=='running')node(links,'a','ترافیک دستگاه‌ها').href='dynamic-c.html?stage='+encodeURIComponent(t.dynamicId);
   }
   if(preview){node(p,'small','فقط برنامه است. پیش‌نمایش پایین صفحه یک چرخهٔ دستگاه‌ها را نشان می‌دهد.');return;}
   node(p,'p','سنجه‌های دستگاه‌ها کل مرحله را شامل می‌شوند. ستون حین آزمون فقط هدف‌هایی را می‌شمارد که در بازهٔ اجرای ابزار یا مطالعه ارسال شده‌اند.');
   const csv=node(p,'button','دریافت CSV مقایسهٔ مراحل');csv.type='button';
   csv.onclick=()=>{
     const keys=['sent','channels','attempted','successful','during','duringChannels','valid','elapsed_ms','valid_tps','p95_ms','kbps',...(pop?['planned','generated','peak_queue','waiting_at_close','unstarted','overlap_sent','after_tool_sent','overlap_ms','wait95_ms','generated_rps','sent_rps']:[])];
     const lines=[['suite_id','profile','dynamic_id','test_id','stage_status','test_status','planned_tool_requests','radio_rejected',...keys]];
     for(const t of s.stages)lines.push([s.id,t.name,t.dynamicId,t.id,t.stageStatus,t.status,t.requests,t.radioRejected,...keys.map(k=>t.coverage?.[k])]);
     const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([lines.map(line=>line.join(',')).join('\r\n')],{type:'text/csv'}));
     a.download='dynamic-suite-'+s.id+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
   };
 }
 return {init,settings,names,report,select};
})();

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
   get('suiteAll').onclick=()=>{for(const x of choices)x.checked=true;update();};
   get('suiteClear').onclick=()=>{for(const x of choices)x.checked=false;update();};
   update();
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
   const total=s.stages.reduce((n,t)=>n+(t.requests||0),0);
   node(p,'h2','کل شبکهٔ پویا · '+s.stages.length+' آزمون');
   node(p,'p',[states[s.status],s.index!=null?'مرحلهٔ '+(s.index+1):'',total+' درخواست ابزارها، بدون شش مطالعه و ترافیک C',s.error].filter(Boolean).join(' · '));
   const wrap=node(p,'div','');wrap.style.overflow='auto';
   const table=node(wrap,'table',''),head=node(table,'tr','');
   for(const k of ['آزمون','هدف ابزار','درخواست ابزار','وضعیت مرحله','کانال موفق C','هدف موفق C','هدف ارسالی حین آزمون','TPS معتبر C','P95 (ms)','kb/s','گزارش'])node(head,'th',k);
   const fmt=x=>Number.isFinite(x)?+x.toFixed(2):'—';
   for(const t of s.stages){
     const tr=node(table,'tr',''),m=t.coverage||{};
     if(t===r.test||t.dynamicId===r.id)tr.style.background='#d5ede8';
     for(const val of [titles[t.name],t.targets??'تخصصی',t.requests??'—',states[t.stageStatus||t.status]||t.status,
       m.channels==null?'—':m.channels+'/20',m.successful==null?'—':m.successful+'/90',m.during??'—',
       fmt(m.valid_tps),fmt(m.p95_ms),fmt(m.kbps)])node(tr,'td',String(val));
     const links=node(tr,'td','');
     if(t.id)node(links,'a','آزمون').href='research.html?paired='+encodeURIComponent(t.id)+(t.type==='research'?'#results':'#cellular');
     if(t.dynamicId&&s.status!=='running')node(links,'a','جریان C').href='dynamic-c.html?stage='+encodeURIComponent(t.dynamicId);
   }
   if(preview){node(p,'small','فقط برنامه است. پیش‌نمایش پایین صفحه یک چرخهٔ C را نشان می‌دهد.');return;}
   node(p,'p','سنجه‌های C کل مرحله را شامل می‌شوند. ستون حین آزمون فقط هدف‌هایی را می‌شمارد که در بازهٔ اجرای ابزار یا مطالعه ارسال شده‌اند.');
   const csv=node(p,'button','دریافت CSV مقایسهٔ مراحل');csv.type='button';
   csv.onclick=()=>{
     const keys=['sent','channels','attempted','successful','during','duringChannels','valid','elapsed_ms','valid_tps','p95_ms','kbps'];
     const lines=[['suite_id','profile','dynamic_id','test_id','stage_status','test_status','planned_tool_requests',...keys]];
     for(const t of s.stages)lines.push([s.id,t.name,t.dynamicId,t.id,t.stageStatus,t.status,t.requests,...keys.map(k=>t.coverage?.[k])]);
     const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([lines.map(line=>line.join(',')).join('\r\n')],{type:'text/csv'}));
     a.download='dynamic-suite-'+s.id+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
   };
 }
 return {init,settings,names,report};
})();

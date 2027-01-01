'use strict';
// Each required phase contributes one equal share. A failed slot still uses budget.
function scenarioProgress(r,targets){
  const rows=r.rows,limit=r.planned,preview=r.mode==='preview';
  const used=rows.filter(x=>x.phase!=='retry').length;
  const pct=(n,d)=>d>0?Math.min(100,n*100/d):null;
  const capacity=pct(used,limit);
  const extra=rows.length-used;
  const capacityNote=(preview?'برنامهٔ پیش‌نمایش، بدون ارسال':used+' از '+limit+' نوبت · '+Math.max(0,limit-used)+' نوبت استفاده‌نشده')+
    (extra?' · '+extra+' تلاش تکمیلی جدا از سقف':'');
  if(preview)return {goal:null,capacity:null,capacityNote,goalNote:'پیش‌نمایش، بدون نتیجهٔ واقعی'};
  const ok=rows.filter(x=>x.outcome==='valid'||x.outcome==='read_ok');
  if(r.generation&&r.test){
    const t=r.test;
    const closed=rows.filter(x=>x.outcome&&x.outcome!=='pending').length;
    const byRows=t.expectedRows>0;
    const tool=byRows?pct(t.quality?.executed??t.completeRows??0,t.expectedRows):t.status==='finished'?100:null;
    return {goal:tool,capacity:pct(closed,limit),
      goalNote:byRows?(t.quality?.executed??t.completeRows??0)+' از '+t.expectedRows+' ردیف اجراشده · '+(t.completeRows||0)+' ردیف با موفقیت کامل':
       t.status==='finished'?'مطالعه پایان یافت':'پیشرفت عددی برای این مطالعه گزارش نمی‌شود.',
      capacityNote:closed+' تعیین‌تکلیف از '+limit+' نوبت تولیدشده · '+ok.length+' موفق · '+
       (r.generation.state==='live'?'تولید ادامه دارد':'تولید بسته شد')};
  }
  const phases=[];
  const phase=(label,n,d)=>{if(d>0)phases.push([label+' '+n+' از '+d,Math.min(1,n/d)])};
  const t=r.test;
  if(r.config.finishFlows||r.config.eco||(r.suite&&!r.config.population)){
    const hits=new Set(ok.map(x=>x.channel+'/'+x.contract));
    phase('پوشش',targets.filter(k=>hits.has(k)).length,targets.length);
  }
  if(r.config.finishFlows){
    const done=new Set(ok.filter(x=>x.kind==='flow'&&x.step===4&&!x.handover&&x.outcome==='valid').map(x=>x.device));
    phase('مسیر',done.size,r.config.users+r.config.iot);
  }
  if((!t||r.config.population?.drain)&&!r.config.eco)phase('پاسخ موفق',ok.length,limit);
  if(t){
    if(t.expectedRows>0)phase('ردیف اجراشدهٔ ابزار',t.quality?.executed??t.completeRows??0,t.expectedRows);
    else phase('پایان موفق ابزار',Number(t.status==='finished'),1);
  }
  const score=phases.reduce((v,p)=>v+p[1],0);
  return {goal:pct(score,phases.length),capacity,capacityNote,goalNote:phases.map(p=>p[0]).join(' · ')};
}
if(typeof module!=='undefined')module.exports=scenarioProgress;

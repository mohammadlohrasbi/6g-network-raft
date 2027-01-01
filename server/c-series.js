'use strict';
const engine=require('./dynamic-c');
const tests=require('./dynamic-tests');
const {done}=require('./execution-quality');
const axes=['users','iot','mix','speed','limit','tps'];
function matrix(body,points,live,check,prior){
 const suite=require('./dynamic-suite'),spec=body.test;
 if(!Array.isArray(spec.names)||!spec.names.length||points.length*spec.names.length>208)
   throw Error('یک یا چند آزمون و حداکثر ۲۰۸ ترکیب انتخاب کنید.');
 // Validate every combination without creating live jobs or sampling checkout metadata.
 const groups=points.map(p=>suite.prepare(spec,p.config,false,check).stages);
 const stages=[];
 for(const [j,first] of groups[0].entries()){
   const name=first.info.name;
   for(const [i,p] of points.entries()){
     const pair=groups[i][j];
     const index=stages.length;
     const stage={...p,name,index,pair};
     stage.open=()=>suite.prepare({...spec,names:[name]},p.config,true,check).stages[0];
     stages.push(stage);
   }
 }
 const report={matrix:true,axes:Object.keys(body.series.levels),rest:body.series.rest,repeat:body.series.repeat,
   index:0,status:'planned',revision:0,stages:stages.map(({config:c,axis,rep,name,pair})=>({
     name,axis,rep,users:c.users,iot:c.iot,limit:c.limit,speed:c.speed,tps:c.tps,
     slots:Math.round(c.tps*c.seconds),requests:pair.info.requests,status:'planned'}))};
 if(!live)return {report,stages};
 const remaining=stages.filter(t=>!done(prior?.stages[t.index]));
 if(!remaining.length)throw Error('همهٔ مراحل کامل شده‌اند.');
 if(remaining.some(t=>t.name==='raft')&&spec.confirmFault!==true)
   throw Error('قطع موقت Orderer برای مراحل Raft به تأیید جداگانه نیاز دارد.');
 for(const {pair:{info}} of remaining)if(info.nominalSeconds>=info.maxSeconds)
   throw Error('زمان اسمی از سقف ایمنی بیشتر است. تعداد درخواست‌ها را کاهش دهید.');
 if(prior){
   if(prior.check!==check||prior.stages.length!==stages.length||report.stages.some((t,i)=>
      Object.keys(t).some(k=>k!=='status'&&t[k]!==prior.stages[i][k])))
     throw Error('شبکه یا طرح تغییر کرده است. سری تازه بسازید.');
   report.id=prior.id;report.revision=prior.revision+1;
   prior.stages.forEach((old,i)=>{
     if(done(old))report.stages[i]=old;
     else if(old.id||old.attempts)report.stages[i].attempts=[...(old.attempts||[]),...(old.id?[old.id]:[])];
   });
 }
 report.check=check;
 report.plan={...points[0].config,series:body.series,test:{...spec,confirmFault:false}};
 report.index=remaining[0].index;
 remaining[0].pair=remaining[0].open();
 return {report,stages:remaining};
}
function resume(prior,request,check){
 if(!prior?.matrix||prior.id!==request.id||request.reviewed!==true||request.revision!==prior.revision||
    request.completed!==prior.stages.filter(done).length)
   throw Error('گزارش را دوباره باز و مراحل باقی‌مانده را بررسی کنید.');
 const needsKey=prior.stages.some(t=>!done(t)&&t.name==='load');
 if(needsKey&&!prior.plan.seedPolicy&&request.preparePolicy!==true)throw Error('برای اجرای بار، آماده‌سازی UpdatePolicy را تأیید کنید.');
 return plan({...prior.plan,seedPolicy:prior.plan.seedPolicy===true||request.preparePolicy===true,test:{...prior.plan.test,confirmFault:request.confirmFault===true}},true,check,prior);
}
function plan(body,live=false,check,prior){
 const {series:s,test}=body;
 if(!s||!s.levels||!Number.isInteger(s.repeat)||s.repeat<1||s.repeat>5||!Number.isInteger(s.rest)||s.rest<10||s.rest>600)
   throw Error('تکرار ۱ تا ۵ و استراحت ۱۰ تا ۶۰۰ ثانیه باشد.');

 const base=engine.config(body),p=base.population;
 if(!p?.bestSignal||!p.requirePhones||!p.distribute||!!test!==!!p.follow)
   throw Error('مدل جمعیتی با بهترین سیگنال و تکمیل گوشی‌ها لازم است.');
 const keys=Object.keys(s.levels),points=[{config:base,axis:'base'}];
 if(s.pilot===true){
   if(keys.length||s.repeat!==1||test?.name!=='suite'||test.confirmFault!==false||
      JSON.stringify(test.names)!=='["load","reads","spread"]')throw Error('Invalid pilot');
 }else if(!keys.length||keys.some(k=>!axes.includes(k)))throw Error('محور سری را انتخاب کنید.');
 for(const axis of keys){
   const levels=s.levels[axis];
   if(!Array.isArray(levels)||!levels.length||levels.length>10||levels.some(n=>!Number.isFinite(n))||new Set(levels).size!==levels.length)
     throw Error('هر محور به ۱ تا ۱۰ مقدار عددی متمایز نیاز دارد.');
   const before=points.length;
   for(const n of levels){
     const opt={...body};
     if(axis==='mix'){
       // Enter sensor counts, plot the resulting percentage at a fixed total.
       opt.iot=n;opt.users=base.users+base.iot-n;
     }else if(axis==='tps'){
       const scale=v=>Math.round(v*n/base.tps*1000)/1000;
       opt.population={...p,phone:scale(p.phone),sensor:scale(p.sensor)};
       if(Math.abs(opt.population.phone*p.sensor-opt.population.sensor*p.phone)>1e-10)
         throw Error('نرخ کل باید نسبت نرخ گوشی به حسگر را حفظ کند.');
     }else opt[axis]=n;
     let config;
     try{config=engine.config(opt)}catch(e){throw Error(axis+' = '+n+' · '+e.message)}
     if(axis==='tps'&&Math.abs(config.tps-n)>1e-8)throw Error('نرخ کل با دقت سه رقم اعشار دستگاه‌ها قابل تولید نیست.');
     if(JSON.stringify(config)!==JSON.stringify(base))points.push({config,axis});
   }
   if(points.length===before)throw Error('برای '+axis+' یک مقدار متفاوت از پایه وارد کنید.');
 }
 if(points.length*s.repeat>30)throw Error('حداکثر ۳۰ اجرا در هر سری مجاز است.');
 const stages=[];
 for(let rep=1;rep<=s.repeat;rep++)for(const point of points){
   if(test?.name==='suite'){stages.push({...point,rep});continue}
   const c=point.config,pair=tests.prepare(test,c,live,check);
   stages.push({...point,rep,pair});
 }
 if(test?.name==='suite')return matrix(body,stages,live,check,prior);
 const report={axes:keys,rest:s.rest,repeat:s.repeat,status:'planned',index:0,
   stages:stages.map(({config:c,axis,rep,pair})=>({axis,rep,users:c.users,iot:c.iot,limit:c.limit,speed:c.speed,tps:c.tps,
     slots:Math.round(c.tps*c.seconds),requests:pair?.info.requests,status:'planned'}))};
 return {report,stages};
}
async function execute({report,stages},first,{save,run,activate,ready,health,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 let r=first;
 report.status='running';
 try{
   for(const [i,item] of stages.entries()){
     if(r.stop){report.status='stopped';break}
     let {config,pair}=item;
     if(i){
       for(let n=report.rest;n>0&&!r.stop;n--){report.restLeft=n;await wait(1000)}
       delete report.restLeft;
       if(r.stop){report.status='stopped';break}
       if(ready()!==first.checkId)throw Error('وضعیت شبکه تغییر کرده است.');
       if(report.matrix&&health)await health();
       if(r.stop){report.status='stopped';break}
       if(item.open)pair=item.open();
       r=engine.newRun(config,'fabric');r.series=report;r.checkId=first.checkId;
       if(pair)r.test=pair.info;
     }
     report.index=item.index??i;
     const stage=report.stages[report.index];stage.id=r.id;stage.status='running';
     if(report.matrix){
       stage.startedMs=Date.now();
       report.eta=require('./matrix-flow').eta(report);
     }
     activate(r,pair);save(r);
     await run(r,pair);
     if(report.matrix){
       if(r.test&&Array.isArray(r.rows)){
         const {sent,valid,valid_tps,kbps,p95_ms,successful}=require('./dynamic-suite').coverage(r);
         Object.assign(stage,{sent,valid,valid_tps,kbps,p95_ms,successful});
       }
       stage.durationMs=Math.max(1,Date.now()-stage.startedMs);
       stage.clockDelayMs=r.generation?.clockDelayMs;
       stage.generatedTps=r.generation?.generatedTps;
       stage.peakWaiting=r.generation?.peakWaiting;
       stage.drainBudgetMs=r.generation?.drainBudgetMs;
       stage.unstarted=r.unstarted;
       stage.execution=r.execution;stage.readControl=r.readControl;
       stage.toolId=pair.info.id;stage.toolStatus=pair.info.status;
       stage.error=r.error||pair.info.error||r.reason;
       if(r.status==='finished'&&pair.info.status!=='finished')r.status='partial';
     }
     stage.status=r.status;
     if(report.matrix)report.eta=require('./matrix-flow').eta(report);
     save(r);
     if(stage.name==='raft'&&r.status!=='finished'&&!r.stop){report.status='failed';report.error='سلامت Orderer را پیش از ادامه بررسی کنید.';break}
     if(r.stop||r.status==='stopped'){report.status='stopped';break}
     if(!['partial','finished'].includes(r.status)||pair&&!['partial','finished'].includes(pair.info.status)){
       report.status='failed';report.error=r.error||'مرحله کامل نشد.';break;
     }
   }
   if(report.status==='running')report.status=report.stages.every(t=>t.status==='finished')?'finished':'partial';
 }catch(e){
   report.status='failed';report.error=e.message;
   if(report.stages[report.index].status==='running'){report.stages[report.index].status=r.status='failed';r.error=e.message;}
 }finally{delete report.restLeft;delete report.eta;save(r)}
}
module.exports={plan,execute,resume};

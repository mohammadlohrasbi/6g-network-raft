'use strict';
const engine=require('./dynamic-c');
const tests=require('./dynamic-tests');
const axes=['users','iot','mix','speed','limit','tps'];
function plan(body,live=false,check){
 const {series:s,test}=body;
 if(!s||!s.levels||!Number.isInteger(s.repeat)||s.repeat<1||s.repeat>5||!Number.isInteger(s.rest)||s.rest<10||s.rest>600)
   throw Error('تکرار ۱ تا ۵ و استراحت ۱۰ تا ۶۰۰ ثانیه باشد.');
 if(test?.name==='suite')throw Error('برای سری نمودار، فقط C یا یک آزمون همراه را انتخاب کنید.');
 const base=engine.config(body),p=base.population;
 if(!p?.bestSignal||!p.requirePhones||!p.distribute||!!test!==!!p.follow)
   throw Error('مدل جمعیتی با بهترین سیگنال و تکمیل گوشی‌ها لازم است.');
 const keys=Object.keys(s.levels),points=[{config:base,axis:'base'}];
 if(!keys.length||keys.some(k=>!axes.includes(k)))throw Error('محور سری را انتخاب کنید.');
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
   const c=point.config,pair=tests.prepare(test,c,live,check);
   stages.push({...point,rep,pair});
 }
 const report={axes:keys,rest:s.rest,repeat:s.repeat,status:'planned',index:0,
   stages:stages.map(({config:c,axis,rep,pair})=>({axis,rep,users:c.users,iot:c.iot,limit:c.limit,speed:c.speed,tps:c.tps,
     slots:Math.round(c.tps*c.seconds),requests:pair?.info.requests,status:'planned'}))};
 return {report,stages};
}
async function execute({report,stages},first,{save,run,activate,ready,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 let r=first;
 report.status='running';
 try{
   for(const [i,{config,pair}] of stages.entries()){
     if(i){
       for(let n=report.rest;n>0&&!r.stop;n--){report.restLeft=n;await wait(1000)}
       delete report.restLeft;
       if(r.stop){report.status='stopped';break}
       if(ready()!==first.checkId)throw Error('وضعیت شبکه تغییر کرده است.');
       r=engine.newRun(config,'fabric');r.series=report;r.checkId=first.checkId;
       if(pair)r.test=pair.info;
     }
     report.index=i;
     const stage=report.stages[i];stage.id=r.id;stage.status='running';
     activate(r,pair);save(r);
     await run(r,pair);
     stage.status=r.status;save(r);
     if(r.stop||r.status==='stopped'){report.status='stopped';break}
     if(!['partial','finished'].includes(r.status)||pair&&!['partial','finished'].includes(pair.info.status)){
       report.status='failed';report.error=r.error||'مرحله کامل نشد.';break;
     }
   }
   if(report.status==='running')report.status=report.stages.every(t=>t.status==='finished')?'finished':'partial';
 }catch(e){
   report.status='failed';report.error=e.message;
   if(report.stages[report.index].status==='running'){report.stages[report.index].status=r.status='failed';r.error=e.message;}
 }finally{delete report.restLeft;save(r)}
}
module.exports={plan,execute};

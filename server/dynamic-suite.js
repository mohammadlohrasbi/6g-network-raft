'use strict';
const tests=require('./dynamic-tests');
const order=[...tests.research,...tests.studies.filter(x=>x!=='raft'),'raft'];
function prepare(spec,c,live,check){
 const names=spec.names;
 if(!Array.isArray(names)||!names.length||names.some(n=>!order.includes(n))||new Set(names).size!==names.length)
   throw Error('یک یا چند آزمون متمایز را انتخاب کنید.');
 // Reject the entire request before any native plan collects checkout metadata.
 if(live&&names.includes('raft')&&spec.confirmFault!==true)
   throw Error('قطع واقعی یک Orderer به تأیید جداگانه نیاز دارد.');
 if((!c.population&&c.tps*c.seconds*spec.cycles<(c.eco?90:268))||!Number.isInteger(spec.cycles))
   throw Error(c.eco?'برای هر مرحله دست‌کم ۹۰ نوبت C لازم است.':'برای هر مرحله دست‌کم ۲۶۸ نوبت C در نظر بگیرید.');
 if(![1,2].includes(spec.width))throw Error('عرض دسته باید ۱ یا ۲ باشد.');
 const stages=order.filter(name=>names.includes(name)).map(name=>{
   const settings={name,scope:'network',cycles:spec.cycles,repeat:spec.repeat,txNumber:spec.txNumber,
     rates:spec.rates,sizes:spec.sizes,fixed_tps:spec.fixed_tps,deadline_ms:spec.deadline_ms,
     tape_rate:spec.tape_rate,tape_levels:name==='tapeBurst'?spec.bursts:spec.connections,
     tps:spec.tps,count:spec.count,role:spec.role,confirmFault:spec.confirmFault};
   if(['load','blocks'].includes(name))Object.assign(settings,{rate_unit:spec.rate_unit,record_bytes:spec.record_bytes});
   const pair=tests.prepare(settings,c,live,check,null,spec.width);
   return pair;
 });
 return {stages,report:{width:spec.width,stages:stages.map(p=>p.info),status:'planned'}};
}
function coverage(r){
 const sent=r.rows.filter(x=>x.start!=null),ok=sent.filter(x=>['valid','read_ok'].includes(x.outcome));
 const targets=rows=>new Set(rows.map(x=>x.channel+'/'+x.contract)).size;
 const end=Date.parse(r.test.ended)-r.startEpoch;
 const begin=Math.max(0,(Date.parse(r.test.started)-r.startEpoch)||0);
 const overlap=sent.filter(x=>x.start>=begin&&x.start<end&&(!r.preparation||x.segment==='paired'));
 const valid=ok.filter(x=>x.outcome==='valid');
 const sorted=valid.map(x=>x.ms).sort((a,b)=>a-b);
 const matrix=Object.create(null);
 for(const x of sent){
   const key=x.channel+'/'+x.contract;
   const a=matrix[key]??=[0,0,0];
   a[0]++;if(['valid','read_ok'].includes(x.outcome))a[1]++;
   if(x.outcome==='unconfirmed')a[2]++;
 }
 const q=r.config?.population?require('../public/c-backlog')(r):null;
 const queue=q?{planned:r.planned,generated:q.generated,peak_queue:q.peak,waiting_at_close:q.waiting,
   unstarted:r.planned-r.rows.length,generated_rps:r.elapsed?q.generated*1000/r.elapsed:null,
   sent_rps:r.elapsed?sent.length*1000/r.elapsed:null,
   overlap_sent:overlap.length,after_tool_sent:Number.isFinite(end)?sent.filter(x=>x.start>=end).length:null,
   overlap_ms:Number.isFinite(end)?Math.max(0,Math.min(r.elapsed,end)-begin):null,
   wait95_ms:sent.map(x=>x.waitMs).sort((a,b)=>a-b)[Math.ceil(.95*sent.length)-1]??null}:{};
 return {...queue,matrix,sent:sent.length,channels:new Set(ok.map(x=>x.channel)).size,attempted:targets(sent),
   successful:targets(ok),during:targets(overlap),duringChannels:new Set(overlap.map(x=>x.channel)).size,
   valid:valid.length,elapsed_ms:r.elapsed,valid_tps:r.elapsed?valid.length*1000/r.elapsed:null,
   kbps:r.elapsed?valid.reduce((sum,x)=>sum+x.bytes*8,0)/r.elapsed:null,
   p95_ms:sorted[Math.ceil(.95*sorted.length)-1]??null};
}
// The dashboard holds its exclusive lock across all stages, including drain and recovery.
async function execute(bundle,first,{create,save,activate,run,ready}){
 const {report,stages}=bundle;
 report.id??=first.id;report.status='running';
 let r=first;
 try{
   for(const [index,pair] of stages.entries()){
     if(index){
       if(report.plan){
         const previous=r.status;
         r.status='resting';
         try{
           for(let n=report.plan.rest;n>0&&!r.stop;n--){
             report.restLeft=n;
             await new Promise(resolve=>setTimeout(resolve,1000));
           }
         }finally{r.status=previous;delete report.restLeft;}
       }
       if(r.stop){report.status='stopped';break;}
       if(ready()!==first.checkId)throw Error('وضعیت شبکه تغییر کرده است.');
       r=create();
     }
     report.index=report.stages.indexOf(pair.info);
     r.checkId=first.checkId;r.suite=report;r.test=pair.info;
     r.test.dynamicId=r.id;
     activate(r,pair);save(r);
     await run(r,pair);
     r.test.coverage=coverage(r);
     if(!r.execution&&r.config?.population&&r.status==='finished'&&(
       r.rows.length!==r.planned||r.rows.some(x=>!['valid','read_ok','radio_rejected'].includes(x.outcome))||
       r.test.status!=='finished'||r.test.expectedRows&&r.test.completeRows!==r.test.expectedRows))r.status='partial';
     r.test.stageStatus=r.status;
     r.test.radioRejected=r.rows.filter(x=>x.outcome==='radio_rejected').length;
     if(r.status==='failed'||r.stop||!['finished','partial'].includes(r.test.status)){
       report.status=r.status==='failed'?'failed':'stopped';break;
     }
     save(r);
   }
   if(report.status==='running')report.status=report.stages.every(t=>t.stageStatus==='finished'&&(first.config?.population||t.coverage?.successful===90))?'finished':'partial';
 }catch(e){
   report.status='failed';report.error=e.message;
   if(!r.ended){r.status='failed';r.error=e.message;}
 }finally{save(r);}
 return r;
}
function remaining(report,count,check){
 if(!report.plan||report.plan.check!==check||report.stages.filter(x=>x.dynamicId).length!==count)
   throw Error('وضعیت شبکه یا مراحل عوض شده است. تاریخچه را بررسی کنید.');
 const names=report.stages.filter(x=>!x.dynamicId).map(x=>x.name);
 if(!names.length)throw Error('مرحلهٔ شروع‌نشده وجود ندارد.');
 return names;
}
function resume(report,count,check,confirmFault){
 const names=remaining(report,count,check);
 const {config,spec}=report.plan;
 const bundle=prepare({...spec,names,confirmFault},config,true,check);
 for(const t of report.stages)if(t.dynamicId&&!t.stageStatus)t.stageStatus='interrupted';
 report.stages=report.stages.filter(t=>t.dynamicId).concat(bundle.report.stages);
 delete report.error;delete report.restLeft;
 return {stages:bundle.stages,report};
}
module.exports={prepare,execute,coverage,resume,remaining};

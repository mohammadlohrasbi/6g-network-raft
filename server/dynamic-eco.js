'use strict';
// Closed loop: pace admissions from the previous actual start, never catch up in bursts.
function pressure(s){
 if(!s)return 1;
 if(s.freeDiskMiB<1152||s.availableMiB<400||(s.swapMiB&&s.freeSwapMiB<192))return 0;
 if(s.hostBusyPct>=95||s.availableMiB<600||(s.swapMiB&&s.freeSwapMiB<320))return 2;
 return 1;
}
async function execute(r,client,sample,clock,sleep,pair,api){
 const c=r.config, pending=new Set(),success=new Set(),retry=[];
 const pace=r.pace={pauses:0,waitMs:0,factor:1,covered:0,retries:0};
 const base=c.tps*c.seconds;
 r.planned=base*(pair?.info.cycles||1);
 const maxMs=Math.min(12*3600000,Math.max(600000,r.planned*3000/c.tps));
 pace.maxMs=maxMs;
 let start,check=0,pausedAt=null,next=0,bad=0;
 function stop(reason){r.stop=true;r.reason=reason;}
 async function wait(ms){await sleep(Math.max(1,Math.min(ms,1000)));}
 try{
   sample(r);
   r.sites=await client.sites();
   if(c.recordHeights&&!r.stop)await require('./c-ledger').snapshot(r,'before');
   if(r.stop)return r;
   const plan=api.planner(c,r.sites,r.id);
   if(r.stop)return r;
   r.status='running';start=clock();r.startEpoch=Date.now();
   const elapsed=()=>Math.round(clock()-start);
   let seq=0,started=false;
   while(!r.stop){
     const now=r.elapsed=elapsed();
     if(now>=maxMs){stop('سقف زمانی حالت کم‌مصرف');break;}
     if(now>=check){
       sample(r);check=now+3000;
       pace.factor=pressure(r.samples.at(-1));
       if(!pace.factor&&pausedAt===null){pausedAt=now;pace.pauses++;}
       if(pace.factor&&pausedAt!==null){pace.waitMs+=now-pausedAt;pausedAt=null;}
     }
     if(r.stop)break;
     if(!pace.factor){
       if(now-pausedAt>=180000){stop('منابع پس از سه دقیقه بازیابی نشد');break;}
       await wait(1000);continue;
     }
     if(pair&&!started){pair.start(r);started=true;}
     if(pair?.done&&pair.info.status==='failed')break;
     if(pair?.done&&success.size===api.targets.length)break;
     // Finish the first pass before retrying definitively invalid proposals.
     if(seq>=api.targets.length&&success.size<api.targets.length&&pending.size){
       await wait(150);continue;
     }
     const again=seq>=api.targets.length&&retry.length>0;
     if(seq>=r.planned&&!again){
       if(pending.size){await wait(150);continue;}
       if(pair&&!pair.done)stop('سقف چرخه‌ها تمام شد');
       break;
     }
     if(pending.size>=c.limit||now<next){await wait(now<next?next-now:150);continue;}
     const target=again?retry.shift():null;
     if(again)pace.retries++;
     const task=plan(seq,now,target),row=task.row;
     const id=row.channel+'/'+row.contract;
     Object.assign(row,{phase:again?'retry':seq<api.targets.length?'coverage':'mixed',
       due:next,start:now,outcome:'pending',factor:pace.factor});
     r.rows.push(row);seq++;
     next=now+Math.ceil(1000*pace.factor/c.tps);
     const p=Promise.resolve().then(()=>client.send(row,task.args)).then(out=>{
       row.outcome=['valid','read_ok','invalid'].includes(out)?out:'unconfirmed';
     }).catch(e=>{row.outcome='unconfirmed';row.error=String(e.message||e).slice(0,240);})
       .finally(()=>{
         row.end=elapsed();row.ms=row.end-row.start;
         const ok=['valid','read_ok'].includes(row.outcome);
         task.finish(ok);pending.delete(p);
         if(ok){success.add(id);pace.covered=success.size;bad=0;}
         else if(row.outcome==='unconfirmed')stop('پاسخ نامشخص؛ شناسهٔ تراکنش را بررسی کنید');
         else{
           if(row.phase==='coverage')retry.push(id);
           if(++bad>=6)stop('شش پاسخ نامعتبر پیاپی');
         }
       });
     pending.add(p);
   }
 }catch(e){r.error=e.message;}
 finally{
   r.status='draining';
   if(pair&&!pair.done)pair.cancel();
   await Promise.allSettled(pending);
   if(start!==undefined)r.elapsed=Math.round(clock()-start);
   try{await client.close();}finally{await pair?.finish();}
   if(r.ledger&&start!==undefined&&!r.stop)await require('./c-ledger').snapshot(r,'after');
   if(pair?.info.status==='failed')r.error=pair.info.error||'آزمون همراه ناموفق بود';
   r.status=r.error?'failed':r.stop?'stopped':
     (success.size!==api.targets.length||pair&&pair.info.status!=='finished'||r.rows.some(x=>x.outcome==='invalid'))?'partial':'finished';
   r.ended=new Date().toISOString();
 }
 return r;
}
module.exports={execute,pressure};

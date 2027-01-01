'use strict';
// One controller per run. Only read-only Gateway evaluations are admitted here.
function controller(client,limit,sleep,now){
 const stats={version:1,limit,current:limit,minimum:limit,attempts:0,retries:0,recovered:0,failures:0,
   transient:0,reductions:0,deadlineMs:8000,peakDeadlineMs:8000};
 let avg=1000,stable=0,lastError=-Infinity,strikes=0,active=0;
 async function read(row,halt,fn,target,key){
   if(!['RankCells','EnergyOf','RelayOf'].includes(fn))throw Error('Unsupported read');
   for(let attempt=0;attempt<3;attempt++){
     if(attempt&&!halt())await sleep(attempt===1?250:750);
     while(active>=stats.current&&!halt())await sleep(50);
     if(halt())throw Error('Read cancelled by stop or time limit');
     const start=now(),ms=stats.deadlineMs;
     active++;stats.attempts++;
     if(attempt){
       stats.retries++;
       if(fn==='RankCells')row.rankRetries=(row.rankRetries||0)+1;
     }
     try{
       const value=fn==='RankCells'?await client.rank(target,ms):await client.lookup(target,fn,key,ms);
       avg=.8*avg+.2*Math.max(0,now()-start);
       if(attempt)stats.recovered++;
       if(++stable>=20&&now()-lastError>=15000){
         stats.current=Math.min(limit,stats.current+1);
         stats.deadlineMs=Math.min(20000,Math.max(8000,Math.ceil(4*avg),Math.floor(stats.deadlineMs*.8)));
         strikes=0;stable=0;
       }
       return value;
     }catch(e){
       const transient=[1,4,14].includes(e.code)||/\b(DEADLINE_EXCEEDED|UNAVAILABLE|CANCELLED)\b/.test(e.message);
       (row.readErrors??=[]).push({fn,attempt:attempt+1,code:e.code??null,ms,at:now(),transient});
       if(!transient||halt()){stable=0;stats.failures++;throw e}
       stats.transient++;stable=0;
       strikes=now()-lastError<=30000?strikes+1:1;lastError=now();
       if(strikes>=2){
         if(stats.current>1){stats.current--;stats.reductions++;stats.minimum=Math.min(stats.minimum,stats.current)}
         strikes=0;
       }
       stats.deadlineMs=Math.min(20000,Math.max(stats.deadlineMs,Math.ceil(ms*1.5)));
       stats.peakDeadlineMs=Math.max(stats.peakDeadlineMs,stats.deadlineMs);
       if(attempt===2){stats.failures++;throw e}
     }finally{active--}
   }
 }
 return {stats,read};
}
module.exports={controller};

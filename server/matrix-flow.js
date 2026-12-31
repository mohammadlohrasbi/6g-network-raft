'use strict';
const HOUR=3600000;
// Limit queued work to about two minutes at observed capacity. Keep the
// original device order, explicitly record any delay to the offered clock.
function controller(g,rate,dueAt){
 let last=0,previous=0,capacity=rate,offset=0;
 Object.assign(g,{managed:true,clockDelayMs:0,peakWaiting:0,targetTps:rate});
 function append(ms,arrivals,completed,admitted){
   if(ms-last>=15000){
     const observed=1000*Math.max(0,completed-previous)/(ms-last);
     capacity=.6*capacity+.4*observed;
     previous=completed;last=ms;
   }
   const max=Math.max(16,Math.min(600,Math.ceil(capacity*120)));
   const before=arrivals.length;
   while(arrivals.length<g.limit&&arrivals.length-admitted<max){
     const due=dueAt(arrivals.length)+offset;
     if(due>ms||due>=g.deadlineMs)break;
     arrivals.push(due);
   }
   if(arrivals.length<g.limit&&arrivals.length-admitted>=max){
     offset=Math.max(offset,ms-dueAt(arrivals.length));
   }
   if(arrivals.length===g.limit&&before<g.limit)g.limitAtMs=ms;
   Object.assign(g,{clockDelayMs:offset,capacityTps:capacity,queueLimit:max,
     waiting:arrivals.length-admitted,peakWaiting:Math.max(g.peakWaiting,arrivals.length-admitted),
     generatedTps:ms>0?arrivals.length*1000/ms:null});
 }
 function close(ms,remaining){
   const estimate=Math.ceil(remaining*1000/Math.max(.05,capacity));
   g.drainEstimateMs=estimate;
   g.drainBudgetMs=Math.min(4*HOUR,Math.max(600000,Math.ceil(estimate*2)+300000));
   g.drainDeadlineMs=ms+g.drainBudgetMs;
   return g.drainDeadlineMs;
 }
 return {append,close};
}
function eta(report,now=Date.now()){
 const samples=report.stages.filter(s=>s.durationMs>0&&['finished','partial'].includes(s.status));
 const left=report.stages.filter(s=>['planned','running','interrupted'].includes(s.status));
 if(!samples.length||!left.length)return null;
 const mean=a=>a.reduce((n,x)=>n+x.durationMs,0)/a.length;
 let fallback=0,ms=0;
 for(const s of left){
   const similar=samples.filter(x=>x.name===s.name);
   if(!similar.length)fallback++;
   const duration=mean(similar.length?similar:samples);
   const spent=s.status==='running'&&s.startedMs?Math.max(0,now-s.startedMs):0;
   ms+=Math.max(0,duration-spent);
 }
 return {seconds:Math.ceil(ms/1000)+(left.length-1)*report.rest+(report.restLeft||0),fallback,samples:samples.length};
}
module.exports={controller,eta};

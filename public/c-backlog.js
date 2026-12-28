'use strict';
// FIFO admission is ordered by due time. Same-millisecond admissions are
// counted before sampling the queue, so an immediate admission adds no wait.
function backlog(r) {
 if(!r.config.population?.queue||!Array.isArray(r.arrivals)||r.mode==='preview')return null;
 const due=r.arrivals, until=Math.min(r.elapsed,r.admissionEnd??r.elapsed);
 const times=r.rows.map(x=>x.airStart??x.start).filter(Number.isFinite);
 let i=0,j=0,peak=0;
 const events=[];
 while(i<due.length&&due[i]<=until){
   const at=due[i];
   while(i<due.length&&due[i]===at)i++;
   while(j<times.length&&times[j]<=at)j++;
   peak=Math.max(peak,i-j);
   events.push([at,i-j]);
 }
 const admitted=times.length;
 const waiting=Math.max(0,i-admitted);
 return {generated:i,admitted,waiting,peak,oldest:waiting?until-due[admitted]:0,
   arrivals:due.slice(0,i),events,until};
}
if(typeof module!=='undefined')module.exports=backlog;

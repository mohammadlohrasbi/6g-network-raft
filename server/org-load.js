'use strict';
// One vote per device. Keep a deterministic fallback until its first valid flow.
function tracker(parent){
 const {config:c,sites,id}=parent;
 const plan=require('./dynamic-c').planner(c,sites,id);
 const devices=new Map();
 for(let i=0;i<c.users+c.iot;i++){
   const {device,org}=plan(i,0,null,i).row;
   devices.set(device,org);
 }
 return ()=>{
   const observed=new Set();
   for(const r of parent.rows){
     if(r.kind!=='flow'||r.outcome!=='valid'||!devices.has(r.device))continue;
     devices.set(r.device,r.org);
     observed.add(r.device);
   }
   const counts=Array(8).fill(0);
   for(const org of devices.values()){
     if(!Number.isInteger(org)||org<1||org>8)throw Error('Invalid population gateway');
     counts[org-1]++;
   }
   return {counts,estimated:devices.size-observed.size};
 };
}
function allocate(counts,n,rotation=0){
 const total=counts.reduce((a,b)=>a+b,0);
 if(!Number.isInteger(n)||n<0||!total||counts.some(x=>!Number.isInteger(x)||x<0))throw Error('Invalid allocation');
 const shares=counts.map(x=>Math.floor(x*n/total));
 const rank=counts.map((x,i)=>({i,rest:x*n%total,tie:(i+counts.length-rotation%counts.length)%counts.length}))
   .sort((a,b)=>b.rest-a.rest||a.tie-b.tie);
 const left=n-shares.reduce((a,b)=>a+b,0);
 for(let i=0;i<left;i++)shares[rank[i].i]++;
 return shares;
}
// Smooth weighted round robin over the integer quotas.
function order(shares){
 const credit=shares.map(()=>0),total=shares.reduce((a,b)=>a+b,0);
 return Array.from({length:total},()=>{
   shares.forEach((v,i)=>credit[i]+=v);
   const i=credit.indexOf(Math.max(...credit));
   credit[i]-=total;
   return i+1;
 });
}
async function tape(target,opts,job,launch,parse){
 const shares=opts.routing.shares;
 const active=shares.filter(Boolean).length;
 const burst=allocate(shares,Math.max(0,(opts.burst||1000)-active));
 const start=Date.now();
 const parts=await Promise.all(shares.map(async(n,i)=>{
   if(!n||job.cancelled)return null;
   const org=i+1,rate=opts.rate*n/opts.txNumber;
   const result=await launch(target,{...opts,orgNums:[org],shard:org,rate,burst:burst[i]+1,
     txNumber:n,keyPrefix:opts.keyPrefix+'-o'+org},job);
   const m=result.metrics;
   // Block sizes also contain concurrent traffic. Only accept Tape's own summary.
   const reported=m?.summaryCount??null;
   return {org,rate,burst:burst[i]+1,planned:n,reported,ok:result.ok&&reported===n,
     error:result.error,blocks:m?.blockLines||'',output:result.output};
 }));
 const runs=parts.filter(Boolean);
 const seconds=(Date.now()-start)/1000;
 const known=runs.length===active&&runs.every(p=>p.reported!=null);
 const successCount=known?runs.reduce((a,p)=>a+p.reported,0):null;
 const ok=known&&runs.every(p=>p.ok);
 const blocks=parse(runs.map(p=>p.blocks).join('\n'));
 // Independent client clocks do not establish cross-client inter-block gaps.
 if(blocks.peerBlocks){blocks.peerBlocks.peer_gap_count=null;blocks.peerBlocks.peer_gap_mean_ms=null;}
 return {ok,error:ok?null:runs.find(p=>p.error)?.error||'Incomplete Tape organization summaries',
   parts:runs.map(({blocks,output,...rest})=>rest),
   output:runs.map(p=>'Org'+p.org+' '+(p.output||'')).join('\n'),
   metrics:{successCount,durationSec:seconds,tps:known&&seconds>0?successCount/seconds:null,
     blockCount:blocks.blockCount,avgBlockSize:blocks.avgBlockSize,peerBlocks:blocks.peerBlocks}};
}
module.exports={tracker,allocate,order,tape};

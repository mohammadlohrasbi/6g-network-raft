'use strict';
const fs=require('fs'), path=require('path');
function metrics(dir, workers, committed, rejected, deadline) {
  const samples=[];
  for(let i=0;i<workers;i++){
    const file=path.join(dir,'trace-'+i+'.json');
    if(!fs.existsSync(file))return {};
    samples.push(...JSON.parse(fs.readFileSync(file,'utf8')));
  }
  if(!samples.length)return {};
  const starts=samples.map(s=>s[0]), ends=samples.map(s=>s[1]).sort((a,b)=>a-b);
  const bytes=samples.reduce((n,s)=>n+s[2],0);
  const first=Math.min(...starts), lastSubmit=Math.max(...starts), last=ends[ends.length-1];
  const slotted=(last-first)/1000;
  const values={trace_send_tps:lastSubmit>first?(starts.length-1)*1000/(lastSubmit-first):null,last_submit_ms:lastSubmit,trace_count:samples.length, args_bytes:bytes, first_submit_ms:first,last_response_ms:last,
    offered_args_bps:slotted>0?bytes*8/slotted:null};
  if(samples.every(s=>Number.isInteger(s[4]))){
    values.orgAttempts=Array(8).fill(0);
    for(const s of samples)values.orgAttempts[s[4]-1]++;
  }
  // Mixed results cannot map individual byte counts or latencies to valid commits.
  if (!Number.isInteger(committed)||!Number.isInteger(rejected)||committed+rejected!==samples.length||slotted<=0)return values;
  values.client_valid_tps=committed/slotted;
  const valid=rejected===0?samples:samples.filter(s=>s[3]===true);
  if(valid.length!==committed||!valid.length)return values;
  const validBytes=valid.reduce((sum,s)=>sum+s[2],0);
  const times=valid.map(s=>s[1]-s[0]).sort((a,b)=>a-b);
  const quantile=q=>times[Math.ceil(q*times.length)-1];
  return {...values,committed_args_bps:validBytes*8/slotted,client_valid_tps:committed/slotted,
    p50_ms:quantile(.5),p95_ms:quantile(.95),p99_ms:quantile(.99),
    within_deadline:valid.filter(s=>s[1]-s[0]<=deadline).length,
    max_response_gap_ms:ends.length>1?Math.max(...ends.slice(1).map((x,i)=>x-ends[i])):null};
}
exports.metrics=metrics;

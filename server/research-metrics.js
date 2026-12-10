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
  const first=Math.min(...starts), last=ends[ends.length-1];
  const slotted=(last-first)/1000;
  const values={trace_count:samples.length, args_bytes:bytes, first_submit_ms:first,last_response_ms:last,
    offered_args_bps:slotted>0?bytes*8/slotted:null};
  // Mixed results cannot map individual byte counts or latencies to valid commits.
  if(rejected!==0 || committed!==samples.length || slotted<=0)return values;
  const times=samples.map(s=>s[1]-s[0]).sort((a,b)=>a-b);
  const quantile=q=>times[Math.ceil(q*times.length)-1];
  return {...values,committed_args_bps:values.offered_args_bps,client_valid_tps:committed/slotted,
    p50_ms:quantile(.5),p95_ms:quantile(.95),p99_ms:quantile(.99),
    within_deadline:samples.filter(s=>s[1]-s[0]<=deadline).length,
    max_response_gap_ms:ends.length>1?Math.max(...ends.slice(1).map((x,i)=>x-ends[i])):null};
}
exports.metrics=metrics;

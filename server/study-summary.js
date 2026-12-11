'use strict';
function quantile(values,q){
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
  return sorted.length?sorted[Math.ceil(q*sorted.length)-1]:null;
}
function summarize(run){
  const groups=new Map();
  for(const row of run.rows){
    const key=[row.phase,row.stream,row.stage,row.org].filter(v=>v!==undefined).join('/');
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);
  }
  const summary=[];
  for(const [group,rows] of groups){
    const add=(metric,value,unit)=>{if(Number.isFinite(value))summary.push({group,metric,value,unit});};
    const success=rows.filter(r=>['response','valid'].includes(r.outcome));
    add('observations',rows.length,'count');add('successful',success.length,'count');
    add('unconfirmed',rows.filter(r=>['unconfirmed','unobserved','read_error'].includes(r.outcome)).length,'count');
    add('client_busy',rows.filter(r=>r.outcome==='client_busy').length,'count');
    const validCodes=rows.filter(r=>Number.isInteger(r.code));
    if(validCodes.length)add('mvcc_conflict_pct',100*validCodes.filter(r=>r.code===11).length/validCodes.length,'%');
    const starts=rows.map(r=>r.start_ms).filter(Number.isFinite),ends=rows.map(r=>r.end_ms).filter(Number.isFinite);
    if(starts.length&&ends.length){
      const duration=Math.max(...ends)-Math.min(...starts);
      if(duration>0)add('successful_per_second',success.length*1000/duration,'1/s');
      const span=Math.max(...starts)-Math.min(...starts);
      if(span>0)add('observed_send_rate',(starts.length-1)*1000/span,'1/s');
    }
    for(const [key,unit] of [['latency_ms','ms'],['age_ms','ms'],['spread_ms','ms'],['response_bytes','B'],['records','count']]){
      const values=success.map(r=>r[key]);add(key+'_p50',quantile(values,.5),unit);add(key+'_p95',quantile(values,.95),unit);
    }
    if(run.kind==='spread'&&group.startsWith('peer/')){
      const times=success.map(row=>{
        const submit=run.rows.find(r=>r.phase==='submit'&&r.txid===row.txid);
        return submit?row.end_ms-submit.start_ms:null;
      });
      add('submit_to_observation_p95',quantile(times,.95),'ms');
    }
    if(run.kind==='freshness'){
      const commits=success.filter(r=>r.generated_ms!=null).map(r=>r.end_ms-r.generated_ms);
      add('generation_to_commit_p95',quantile(commits,.95),'ms');
      const reads=rows.filter(r=>typeof r.stale==='boolean');
      if(reads.length){
        add('stale_pct',100*reads.filter(r=>r.stale).length/reads.length,'%');
        add('age_within_deadline_pct',100*reads.filter(r=>r.age_ms<=run.deadline_ms).length/reads.length,'%');
      }
    }
  }
  if(run.kind==='raft'&&Number.isFinite(run.stop_observed_ms)){
    const at=run.stop_observed_ms,valid=run.rows.filter(r=>r.outcome==='valid').map(r=>r.end_ms).sort((a,b)=>a-b);
    const before=valid.filter(t=>t<=at).at(-1),after=valid.find(t=>t>at);
    if(before!=null&&after!=null)summary.push({group:'raft',metric:'commit_gap',value:after-before,unit:'ms'});
    const ref=run.rows.filter(r=>r.phase==='baseline').map(r=>r.start_ms).filter(Number.isFinite);
    if(ref.length&&run.running_observed_ms){
      // Non-overlapping 5 s completion windows. Compare to the last FULL baseline window before the stop.
      const start=Math.min(...ref),base=valid.filter(t=>t>=start+5000&&t<start+10000).length;
      const end=Date.parse(run.ended||new Date().toISOString());
      if(base>0)for(let t=run.running_observed_ms;t+5000<=end;t+=5000){
        if(valid.filter(v=>v>=t&&v<t+5000).length>=base){
          summary.push({group:'raft',metric:'return_to_baseline_window',value:t+5000-run.running_observed_ms,unit:'ms'});break;
        }
      }
    }
  }
  return summary;
}
module.exports=summarize;

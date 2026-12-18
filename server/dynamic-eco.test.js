'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const d=require('./dynamic-c'),suite=require('./dynamic-suite');
const opt={eco:true,tps:.5,seconds:600,limit:2};
test('fractional rates and unique coverage previews; standard mode stays strict',()=>{
 for(const tps of [.1,.25,.5,1]){
   const plan=d.preview(d.config({...opt,tps,seconds:1000}));
   assert.equal(plan.rows.length,1000*tps);
   assert.equal(new Set(plan.rows.slice(0,90).map(x=>x.channel+'/'+x.contract)).size,90);
   assert.equal(plan.rows[1].due,1000/tps);
 }
 for(const b of [{tps:.25},{...opt,tps:.3},{...opt,seconds:301},{...opt,tps:.1}])assert.throws(()=>d.config(b));
});
async function sim(response,resource,slow=0){
 const c=d.config(opt),r=d.newRun(c,'mock');let time=0,peak=0,n=0,closed=false;
 const pending=[];
 const client={sites:async()=>d.preview(c).sites,async send(x){
   n++;peak=Math.max(peak,n);
   if(slow)await new Promise(resolve=>pending.push({at:time+slow,resolve}));
   n--;return response?.(x)??(x.op==='read'?'read_ok':'valid');
 },async close(){closed=true;}};
 // Complete delayed sends at the next virtual clock tick, including drain.
 await d.execute(r,client,()=>r.samples.push(resource?.(time)||{}),()=>time,async ms=>{
   time+=ms;
   while(pending.length&&(pending[0].at<=time||r.rows.length===300))pending.shift().resolve();
   await new Promise(setImmediate);
 });
 assert.ok(closed&&peak<=2);return r;
}
test('closed loop waits at saturation and preserves the budget',async()=>{
 const r=await sim(null,null,5300);
 assert.equal(r.status,'finished');assert.equal(r.rows.length,300);
 assert.equal(r.pace.covered,90);assert.ok(r.elapsed>600000);
});
test('soft guard recovers, CPU pacing slows, sustained pressure stops',async()=>{
 const r=await sim(null,t=>t<10000?{availableMiB:350}:{hostBusyPct:99});
 assert.equal(r.pace.pauses,1);assert.ok(r.rows[0].start>=10000);assert.ok(r.rows[1].start-r.rows[0].start>=4000);
 const low=await sim(null,()=>({availableMiB:350}));assert.equal(low.status,'stopped');assert.equal(low.rows.length,0);
});
test('unknown result stops and is never replayed; invalid gets one fresh coverage attempt',async()=>{
 const r=await sim(()=>{throw Error('unknown');});assert.equal(r.status,'stopped');assert.equal(r.rows.length,1);
 const a=await sim(x=>x.seq===0?'invalid':null);
 assert.equal(a.pace.retries,1);assert.equal(a.rows[90].contract,a.rows[0].contract);assert.equal(a.pace.covered,90);
 assert.equal(a.status,'partial');
});
test('resume skips any started stage, rejects stale checkpoints and requires fresh Raft consent',()=>{
 const report={plan:{check:'ok',config:opt,spec:{cycles:2,width:1}},stages:[{name:'load',dynamicId:'id'},{name:'raft'}]};
 assert.deepEqual(suite.remaining(report,1,'ok'),['raft']);
 assert.throws(()=>suite.remaining(report,0,'ok'));assert.throws(()=>suite.remaining(report,1,'new'));
 assert.throws(()=>suite.resume(report,1,'ok',false),/Orderer/);
});
test('all sixteen stages finish with goals and matrix, using simulated clients',async()=>{
 const names=[...require('./dynamic-tests').research,...require('./dynamic-tests').studies];
 const stages=names.map(name=>({info:{name,cycles:2,status:'planned'},done:false,
   start(r){this.done=true;this.info.status='finished';this.info.ended=new Date(r.startEpoch+1500).toISOString();},
   async finish(){},cancel(){throw Error('unexpected cancel');}}));
 const config=d.config(opt),create=()=>d.newRun(config,'mock'),first=create();first.checkId='same';
 const report={plan:{rest:0},stages:stages.map(t=>t.info)};
 await suite.execute({report,stages},first,{create,save(){},activate(){},ready:()=>first.checkId,async run(r,pair){
   let time=0;
   await d.execute(r,{sites:async()=>d.preview(config).sites,send:async row=>row.op==='read'?'read_ok':'valid',close:async()=>{}},
      ()=>{},()=>time,async ms=>{time+=ms;await new Promise(setImmediate);},pair);
 }});
 assert.equal(report.status,'finished');assert.equal(report.stages.length,16);
 for(const x of report.stages){
   assert.equal(x.coverage.successful,90);assert.equal(x.coverage.during,1);
   assert.equal(Object.keys(x.coverage.matrix).length,90);
 }
});

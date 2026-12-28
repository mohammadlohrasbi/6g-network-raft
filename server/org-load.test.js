'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),os=require('os'),path=require('path');
const d=require('./dynamic-c'),o=require('./org-load');
const population={phone:.2,sensor:.1,distribute:true};
test('population quotas, empty cells, ties and small budgets',()=>{
 assert.deepEqual(o.allocate([10,6,4,0],100),[50,30,20,0]);
 assert.deepEqual(o.allocate([1,1],1,1),[0,1]);
 for(let n=1;n<150;n++){
   const q=o.allocate([1,4,2,8,2,0,1,3],n,n),seq=o.order(q);
   assert.equal(seq.length,n);
   q.forEach((x,i)=>assert.equal(seq.filter(v=>v===i+1).length,x));
 }
 assert.throws(()=>d.config({population:{...population,distribute:1}}));
});
test('one vote per device, first estimates, failed move ignored, next valid move replaces',()=>{
 const r=d.preview(d.config({population}));r.rows=[];
 const snap=o.tracker(r),a=snap();
 assert.equal(a.estimated,5);
 const row={device:'dc-'+r.id+'-U1',kind:'flow',org:1,outcome:'valid'};
 r.rows.push(row,row,{...row,org:2,outcome:'invalid'});
 const b=snap();assert.equal(b.estimated,4);
 r.rows.push({...row,org:2,handover:true});
 const c=snap();
 assert.equal(c.counts[0],b.counts[0]-1);assert.equal(c.counts[1],b.counts[1]+1);
 assert.equal(c.counts.reduce((a,b)=>a+b),5);
});
test('Caliper interleaved identities, two workers, trace and baseline',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'org-test-'));
 try{
   const shares=[0,3,7,0,0,0,0,0],ids=[];
   const routing={orgs:o.order(shares),msps:shares.map((_,i)=>'org'+(i+1)+'MSP')};
   for(let i=0;i<2;i++){
     const w=require('./research-workload').createWorkloadModule();
     await w.initializeWorkloadModule(i,2,0,{traceDirectory:dir,routing,queryOnly:true},{sendRequests:r=>{ids.push(r.invokerMspId);return {IsSuccessful:()=>true};}});
     for(let j=0;j<5;j++)await w.submitTransaction();
     await w.cleanupWorkloadModule();
   }
   assert.equal(ids.filter(v=>v==='org2MSP').length,3);
   assert.deepEqual(require('./research-metrics').metrics(dir,2,10,0,100).orgAttempts,shares);
   const w=require('./research-workload').createWorkloadModule();
   await w.initializeWorkloadModule(0,1,0,{traceDirectory:dir,mspId:'org1MSP',queryOnly:true},{sendRequests:r=>assert.equal(r.invokerMspId,'org1MSP')});
   await w.submitTransaction();await w.cleanupWorkloadModule();
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('Tape splits total count, fractional rate, burst and keys, no inferred confirmations',async()=>{
 const opts={routing:{shares:[5,3,2,0,0,0,0,0]},keyPrefix:'test',rate:2,txNumber:10,burst:8},calls=[];
 const a=await o.tape({},opts,{},async(t,x)=>{calls.push(x);return {ok:true,metrics:{summaryCount:x.txNumber}}},()=>({}));
 assert.equal(a.ok,true);assert.equal(calls.reduce((s,x)=>s+x.rate,0),2);
 assert.equal(calls.reduce((s,x)=>s+x.burst,0),8);
 assert.deepEqual(calls.map(x=>x.orgNums),[[1],[2],[3]]);
 assert.equal(new Set(calls.map(x=>x.keyPrefix)).size,3);
 const b=await o.tape({},opts,{},async()=>({ok:true,metrics:{successCount:99}}),()=>({}));
 assert.equal(b.ok,false);assert.equal(b.metrics.successCount,null);
});
test('paired C injects a live tracker for research only and records per-wave results',async()=>{
 const r=d.preview(d.config({population}));
 const tests=require('./dynamic-tests');
 let called=false;
 const pair=tests.prepare({name:'reads',scope:'network'},r.config,true,null,{
   prepare:()=>({id:'id',rows:[],conditions:[{queryOnly:true}],targets:[{}],repeat:1,txNumber:10}),
   async launch(child){
     const latest=child.distribution();
     child.orgTotals={latest};child.status='finished';called=true;
   }
 });
 pair.start(r);await pair.finish();
 assert.equal(called,true);assert.equal(pair.info.orgTotals.latest.estimated,5);
});

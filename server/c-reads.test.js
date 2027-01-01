'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {controller}=require('./c-reads'),q=require('./execution-quality');
const error=code=>Object.assign(Error('gateway'),{code});
const go=()=>false;
test('transient rank errors increase deadlines and reduce parallelism until sustained recovery',async()=>{
 let now=0;const ms=[],row={};
 const c=controller({rank:async(_,timeout)=>{ms.push(timeout);if(ms.length<3)throw error(ms.length===1?4:1);return 8}},3,async n=>{now+=n},()=>now);
 a.equal(await c.read(row,go,'RankCells',{}),8);
 a.deepEqual(ms,[8000,12000,18000]);a.equal(now,1000);a.equal(c.stats.recovered,1);
 a.equal(c.stats.current,2);a.equal(row.rankRetries,2);
 now+=15000;
 for(let i=0;i<19;i++)await c.read({},go,'RankCells',{});
 a.equal(c.stats.current,3);a.equal(c.stats.minimum,2);a.ok(c.stats.deadlineMs<18000);
});
test('relay reads retry at most twice, cap deadline and exclude writes',async()=>{
 const ms=[];
 const c=controller({lookup:async(t,f,k,m)=>{ms.push(m);throw error(14)}},1,async()=>{},()=>0);
 for(const f of ['RelayOf','EnergyOf'])await a.rejects(c.read({},go,f,{},'id'),/gateway/);
 await a.rejects(c.read({},go,'RelayFor',{}),/Unsupported/);
 a.deepEqual(ms,[8000,12000,18000,20000,20000,20000]);a.equal(c.stats.failures,2);a.equal(c.stats.current,1);
});
test('no replay after permanent failure or stop during backoff',async()=>{
 let n=0,stop=false;
 const c=controller({rank:async()=>{throw error(++n===1?7:4)}},2,async()=>{stop=true},()=>0);
 await a.rejects(c.read({},go,'RankCells',{}),/gateway/);
 await a.rejects(c.read({},()=>stop,'RankCells',{}),/cancelled/);
 a.equal(n,2);a.equal(c.stats.retries,0);
});
const stage={status:'partial',name:'reads',unstarted:0,toolStatus:'finished',execution:{expectedRows:180,executedRows:180,incomplete:false,issues:['rank']}};
test('completed pilot errors remain partial for analysis and are skipped on resume',()=>{
 const series={matrix:true,status:'partial',stages:[{...stage,name:'load'},stage,{status:'finished'}]};
 const view=q.present({...stage,series});
 a.equal(view.endState,'completed_errors');a.equal(view.series.endState,'completed_errors');
 a.equal(view.series.stages.filter(q.done).length,3);
 a.equal(view.series.stages[1].status,'partial');a.equal(stage.endState,undefined);
});
test('missing evidence, incomplete work and Raft checks stay open',()=>{
 for(const p of [{execution:null},{execution:{incomplete:false}},{execution:{...stage.execution,executedRows:179}},{execution:{...stage.execution,incomplete:true}},{unstarted:1},{name:'raft'},{toolStatus:'partial'},{error:'stop'}]){
   a.equal(q.endState({...stage,...p}),'incomplete');a.ok(!q.done({...stage,...p}));
 }
});
test('legacy pilot uses matched raw rows, preserves recorded scores and detects skipped work',()=>{
 const id='a'.repeat(36),toolId='b'.repeat(36);
 for(const outcome of ['unconfirmed','late']){
   const execution={expectedRows:180,executedRows:180,devicePct:99.5};
   const series={id,plan:{series:{pilot:true}},matrix:true,status:'partial',stages:[{...stage,id,toolId,execution},{status:'finished'},{status:'finished'}]};
   const r={id,series,execution,status:'partial',ended:'yes',unstarted:0,planned:1,rows:[{outcome}],test:{id:toolId,name:'reads',status:'finished'}};
   q.pilot(series,'.',r);
   const view=q.present(r);
   a.equal(view.series.endState,outcome==='late'?'incomplete':'completed_errors');
   a.equal(view.endState,view.series.endState);a.equal(view.execution.devicePct,99.5);
   a.equal(execution.incomplete,undefined);
 }
});

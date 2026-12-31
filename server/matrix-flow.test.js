'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const d=require('./dynamic-c'),tools=require('./dynamic-tests'),meters=require('../public/c-progress');
const sites=d.preview(d.config()).sites;
const cfg=(name='spread',rate=1)=>d.config({test:{name},users:1,iot:1,seconds:10,limit:1,
 population:{phone:rate,sensor:rate,queue:true,drain:true,follow:true}});
async function run(name,until,delay=0,status='finished',stop=Infinity,rate=1){
 const c=cfg(name,rate),r=d.newRun(c,'mock');
 r.series={matrix:true};let now=0,done=false,starts=0;
 const queue=[],sleep=n=>new Promise(wake=>queue.push({at:now+n,wake}));
 const adapter={prepare:()=>({id:'test',rows:[],targets:[{}],conditions:[{tps:1}],repeat:1,txNumber:1}),
   async launch(job){
     starts++;job.status='running';
     await sleep(until);
     job.rows.push({ok:true,committed:1});
     job.status=job.stop?'cancelled':status;
   }};
 const pair=tools.prepare({name,scope:'network',confirmFault:true},c,true,null,adapter);
 r.test=pair.info;
 const work=d.execute(r,{sites:async()=>sites,close:async()=>{},send:async()=>{if(delay)await sleep(delay);return 'valid'}},
   ()=>pair.sync(),()=>now,sleep,pair).finally(()=>done=true);
 while(!done){
   await new Promise(setImmediate);
   if(done)break;
   const ev=queue.sort((a,b)=>a.at-b.at).shift();
   a.ok(ev);now=ev.at;
   if(now>=stop)r.stop=true;
   ev.wake();
 }
 await work;a.equal(starts,1);return r;
}

const flow=require('./matrix-flow');
test('paced queue drains in order with a single companion launch',async()=>{
 const r=await run('spread',120000,1000,'finished',Infinity,3);
 a.equal(r.status,'finished');a.ok(r.generation.clockDelayMs>0);
 a.ok(r.generation.peakWaiting<=600);a.equal(r.rows.length,r.planned);
 a.deepEqual(r.rows.map(x=>x.due),r.arrivals);
});
test('adaptive drain bounds and observed time estimates',()=>{
 const g={},c=flow.controller(g,1,i=>i);
 a.equal(c.close(0,0),600000);a.ok(c.close(0,2000)>3600000);a.equal(c.close(0,100000),14400000);
 a.deepEqual(flow.eta({rest:10,stages:[{name:'a',status:'partial',durationMs:5000},{name:'a',status:'running',startedMs:1000},{name:'b',status:'planned'}]},3000),{seconds:18,fallback:1,samples:1});
});
test('matrix manual stop remains binding',async()=>{a.equal((await run('spread',30000,100,'finished',2000)).status,'stopped')});
test('health gate preserves the prior result and leaves the next stage pending',async()=>{
 const report={matrix:true,rest:0,stages:[{status:'planned'},{status:'planned'}]};
 const stages=report.stages.map(()=>({pair:{info:{status:'finished'}}}));
 await require('./c-series').execute({report,stages},{id:'1',checkId:'ok'},{
   save(){},activate(){},ready:()=>'ok',health(){throw Error('offline')},run:r=>{r.status='partial'}
 });
 a.equal(report.status,'failed');a.equal(report.error,'offline');
 a.deepEqual(report.stages.map(s=>s.status),['partial','planned']);
});
test('a partial Raft stage stops the series',async()=>{
 const report={matrix:true,rest:0,stages:[{name:'raft',status:'planned'}]};
 await require('./c-series').execute({report,stages:[{pair:{info:{status:'finished'}}}]},{id:'1'},{
   save(){},activate(){},run:r=>{r.status='partial'}
 });
 a.equal(report.status,'failed');a.match(report.error,/Orderer/);
});

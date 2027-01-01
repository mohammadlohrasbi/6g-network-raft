'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const d=require('./dynamic-c'),tools=require('./dynamic-tests'),meters=require('../public/c-progress');
const sites=d.preview(d.config()).sites;
const cfg=(name='spread',rate=1)=>d.config({test:{name},users:1,iot:1,seconds:10,limit:1,
 population:{phone:rate,sensor:rate,queue:true,drain:true,follow:true}});
async function run(name,until,delay=0,status='finished',stop=Infinity,rate=1){
 const c=cfg(name,rate),r=d.newRun(c,'mock');
 let now=0,done=false,starts=0;
 const queue=[],sleep=n=>new Promise(wake=>queue.push({at:now+n,wake}));
 const adapter={prepare:()=>({id:'test',rows:[],targets:[{}],conditions:[{tps:1}],repeat:1,txNumber:1}),
   async launch(job){
     starts++;job.status='running';
     await sleep(until);
     job.rows.push({tool:'caliper',ok:true,committed:1,rejected:0});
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
test('all 16 companions: uninterrupted clocks and one launch across cycles',async()=>{
 for(const name of [...tools.research,...tools.studies]){
   const r=await run(name,22345);
   a.equal(r.status,'finished',name);a.equal(r.planned,45);a.equal(r.rows.length,45);
   a.equal(r.generation.endMs,22345);a.equal(r.arrivals.at(-1),22250);
   a.equal(new Set(r.rows.map(x=>x.device)).size,2);
   a.deepEqual(r.rows.map(x=>x.due),r.arrivals);
   a.equal(meters(r,[]).goal,100);
 }
});
test('FIFO drains only arrivals due by termination even if all actors were blocked',async()=>{
 const r=await run('load',3530,1220);
 a.equal(r.planned,7);a.equal(r.rows.length,7);a.ok(r.rows.at(-1).start>3530);
 a.equal(r.status,'finished');a.equal(r.unstarted,0);
 a.equal((await run('load',50)).planned,0);
});
test('stop, failure and hard cap end generation without relaunch',async()=>{
 a.equal((await run('reads',8000,0,'finished',2000)).status,'stopped');
 a.equal((await run('reads',2000,0,'failed')).status,'failed');
 const r=await run('spread',610000,10000,'finished',Infinity,10);
 a.equal(r.status,'stopped');a.equal(r.planned,12000);a.match(r.reason,/ایمنی/);
});
test('independent meters distinguish terminal outcomes and pending rows',()=>{
 const r={config:{},generation:{state:'live'},planned:4,rows:[{outcome:'invalid'},{outcome:'valid'},{outcome:'pending'}],test:{expectedRows:10,completeRows:3}};
 a.equal(meters(r,[]).goal,30);a.equal(meters(r,[]).capacity,50);
 r.test={status:'running'};a.equal(meters(r,[]).goal,null);
});

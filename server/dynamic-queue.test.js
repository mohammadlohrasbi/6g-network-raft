'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const engine=require('./dynamic-c');
const sites=engine.preview(engine.config()).sites;
async function simulate(opts,delay=0,setup='valid',cancelAt=Infinity){
 let now=0,peak=0;
 const waiting=[],updates=[];
 const r=engine.newRun(engine.config(opts),'mock');
 const client={sites:async()=>sites,close:async()=>{},send(row,args){
   if(row.fn==='CreateBenchmarkPolicy')return setup;
   if(row.contract==='UpdatePolicy')updates.push(args[0]);
   return new Promise(resolve=>{
     waiting.push({at:now+delay,done:()=>resolve(row.op==='read'?'read_ok':'valid')});
     peak=Math.max(peak,waiting.length);
   });
 }};
 const sleep=async n=>{
   now+=n;
   if(now>=cancelAt)r.stop=true;
   while(waiting.length&&waiting[0].at<=now)waiting.shift().done();
   await new Promise(setImmediate);
 };
 const t=setInterval(()=>{if(r.status==='draining')while(waiting.length)waiting.shift().done();},2);
 try{await engine.execute(r,client,()=>{},()=>now,sleep);}
 finally{clearInterval(t);}
 return {r,peak,updates};
}
test('capacity wait preserves slots and pacing under temporary saturation',async()=>{
 const cfg={limit:3,tps:2,seconds:150};
 const fixed=await simulate(cfg,1800);
 assert.ok(fixed.r.rows.some(x=>x.outcome==='busy'));
 const {r,peak}=await simulate({...cfg,waitForSlot:true},1800);
 assert.equal(peak,3);assert.equal(r.status,'finished');assert.equal(r.rows.length,300);
 assert.ok(r.rows.some(x=>x.waitMs>0));
 assert.ok(r.rows.every((x,i)=>!i||x.lagMs>=r.rows[i-1].lagMs));
});
test('wait mode counts outstanding work at hard deadline and respects stop',async()=>{
 const cfg={limit:1,tps:2,seconds:10,waitForSlot:true};
 for(const end of [Infinity,1800]){
   const {r}=await simulate(cfg,3000,'valid',end);
   assert.equal(r.status,'stopped');assert.ok(r.unstarted>0);
   assert.equal(r.rows.length+r.unstarted,20);
   assert.ok(r.rows.every(x=>x.start<Math.min(end,20000)&&x.outcome==='valid'));
 }
});
test('70 devices complete five simulated steps, setup is separate from measured rows',async()=>{
 const {r,updates}=await simulate({users:40,iot:30,tps:1,seconds:600,limit:6,waitForSlot:true,finishFlows:true,seedPolicy:true},2057);
 assert.equal(new Set(r.rows.slice(0,90).map(x=>x.channel+'/'+x.contract)).size,90);
 assert.equal(r.completedDevices,70);assert.equal(r.rows.length,600);
 assert.ok(updates.length&&updates.every(x=>x==='dc-'+r.id));
 assert.equal(r.policySetup.outcome,'valid');
 const bad=await simulate({seedPolicy:true},0,'invalid');
 assert.equal(bad.r.rows.length,0);assert.equal(bad.r.status,'failed');
 assert.throws(()=>engine.config({eco:true,waitForSlot:true}));
});
test('short paired budget is flagged before writing in wait mode',()=>{
 const adapter={prepare:()=>({targets:Array(89),conditions:[{tps:1},{tps:2}],repeat:1,txNumber:10})};
 const plan=live=>require('./dynamic-tests').prepare({name:'load',scope:'network',cycles:3},engine.config({waitForSlot:true}),live,null,adapter);
 assert.equal(plan(false).info.nominalSeconds,1335);assert.throws(()=>plan(true),/1335/);
});

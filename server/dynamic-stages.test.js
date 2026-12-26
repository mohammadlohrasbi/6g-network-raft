'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const engine=require('./dynamic-c'),tests=require('./dynamic-tests');
const opts={users:40,iot:20,finishFlows:true,waitForSlot:true,tps:2,seconds:150,limit:3};
const config=engine.config(opts),sites=engine.preview(config).sites;
const spec={name:'load',scope:'contract',cycles:3};
async function simulate(failure,stopAt=Infinity){
 let now=0,launches=0,at;
 const r=engine.newRun(config,'mock');
 const child={id:'mock',targets:[{}],conditions:[{tps:1},{tps:2}],repeat:1,txNumber:10,rows:[]};
 let finish;
 const pair=tests.prepare(spec,config,true,null,{prepare:()=>child,launch:async j=>{
   launches++;at=now;
   assert.equal(r.preparation.covered,90);
   assert.equal(r.preparation.completed,60);
   j.status='running';await new Promise(resolve=>{finish=resolve});j.status='finished';
 }});
 r.test=pair.info;
 const client={sites:async()=>sites,close:async()=>{},send:async x=>x.seq===failure?'invalid':x.op==='read'?'read_ok':'valid'};
 // Simulate a short companion with a deterministic clock.
 await engine.execute(r,client,()=>{},()=>now,async ms=>{
   now+=ms;if(now>=stopAt)r.stop=true;
   if(now-at>=39000&&finish)finish()
   await new Promise(setImmediate);
 },pair);
 return {r,launches,at};
}
test('40 phones and 20 sensors finish before the short paired test starts once',async()=>{
 const {r,launches,at}=await simulate();
 assert.equal(launches,1);assert.equal(r.status,'finished');assert.equal(r.completedDevices,60);
 assert.equal(r.planned,900);assert.equal(r.rows.filter(x=>x.segment==='coverage').length,90);
 assert.ok(r.rows.some(x=>x.segment==='paired'&&x.start>=at));
 assert.ok(r.rows.filter(x=>x.segment==='flows').length>=300);
 assert.ok(r.rows.length<900);
});
test('failed coverage and operator stop do not start a child',async()=>{
 const failed=await simulate(10);assert.equal(failed.launches,0);assert.equal(failed.r.status,'partial');
 assert.equal(failed.r.test.status,'not_started');assert.equal(failed.r.preparation.covered,89);
 const stop=await simulate(null,120000);assert.equal(stop.launches,0);assert.equal(stop.r.status,'stopped');
});
test('reject insufficient cycles before invoking Fabric',()=>{
 assert.throws(()=>tests.prepare({...spec,cycles:1},config,true,null,{prepare:()=>({conditions:[{tps:1}],targets:[{}],repeat:1,txNumber:10})}),/390/);
});

'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const d=require('./dynamic-c'),tools=require('./dynamic-tests'),access=require('../public/c-access');
const sites=d.preview(d.config()).sites;
const cells=sites.map((s,i)=>({servingCell:s.id,sinrMilliDb:-3000,rssiMilliDbm:-80000,distanceM:100+i,freeHz:100,usedCapacity:0,maxCapacity:1}));
const cfg=(name,rate=.1)=>d.config({users:3,iot:1,seconds:10,limit:2,...(name?{test:{name}}:{}),
 population:{queue:true,radio:true,adaptive:true,relay:true,bestSignal:true,requirePhones:true,phone:rate,sensor:.1,follow:!!name,drain:!!name}});
async function run({name,rate,fail,stop}={}){
 let now=0,starts=0,finish,rank=0;
 const c=cfg(name,rate),r=d.newRun(c,'mock');
 const pair=name?tools.prepare({name,scope:'network',confirmFault:true},c,true,null,{
   prepare:()=>({id:'child',targets:[{}],repeat:1,conditions:[{tps:1}],txNumber:1,rows:[]}),
   launch:async j=>{starts++;j.status='running';await new Promise(resolve=>finish=resolve);j.status='finished';j.rows.push({ok:true,committed:1});}
 }):null;
 if(pair)r.test=pair.info;
 const client={sites:async()=>sites,close:async()=>{},
   rank:async()=>cells.map((x,i)=>({...x,sinrMilliDb:i===rank%8?0:-3000})).map((x,i)=>{if(i===7)rank++;return x}),
   send:async x=>{
     if(x.device?.endsWith('-U2')&&x.contract==='LocationBasedAssignment'&&fail){
       if(fail==='radio'){x.failureStage='endorsement';throw Object.assign(Error('radio'),{details:[{message:'out of coverage: SINR -6556 mdB on antenna-1 is below the -6000 mdB threshold'}]});}
       return fail;
     }
     return 'valid';
   }};
 await d.execute(r,client,()=>pair?.sync(),()=>now,async n=>{
   now+=n;
   if(now>=1300&&finish){finish();finish=null}
   if(stop&&now>=stop)r.stop=true;
   await new Promise(setImmediate);
 },pair);
 return {r,starts};
}
test('one clock tick per phone: add only assignment, no roaming before service',async()=>{
 const {r}=await run();
 a.equal(r.status,'finished');a.equal(r.phoneService.mainServed,0);
 a.equal(r.phoneService.served,3);a.equal(r.phoneService.extra,3);
 a.equal(access.measure(r).groups[0].served,3);
 a.ok(r.rows.slice(4).every(x=>x.phase==='phone_service'&&x.contract==='LocationBasedAssignment'));
 a.equal(r.arrivals.length,r.planned);a.equal(r.rows.length,r.planned);
});
test('no extra traffic after success in main schedule',async()=>{
 const {r}=await run({rate:.2});a.equal(r.phoneService.mainServed,3);a.equal(r.phoneService.extra,0);
});
test('all 16 short companions complete remaining devices without repeating tool',async()=>{
 for(const name of [...tools.research,...tools.studies]){
   const {r,starts}=await run({name});
   a.equal(starts,1);a.equal(r.status,'finished',name);a.equal(r.phoneService.served,3);
   a.equal(r.rows.filter(x=>x.phase==='population').length,1);
   a.equal(r.phoneService.extra,5);a.ok(r.rows.every((x,i)=>x.seq===i));
 }
});
test('persistent coverage failure stays partial; other phones are not replayed',async()=>{
 const {r}=await run({fail:'radio'});
 a.equal(r.status,'partial');a.equal(r.phoneService.served,2);a.ok(!r.completedWithRejections);
 a.equal(r.phoneService.missing[0].id,'U2');a.equal(r.rows.filter(x=>x.phase==='phone_service'&&x.device.endsWith('-U2')).length,6);
 a.equal(r.rows.filter(x=>x.device.endsWith('-U3')).length,2);
});
test('uncertain commit blocks automatic supplemental retries, operator stop wins',async()=>{
 const {r}=await run({rate:.2,fail:'unconfirmed'});
 a.equal(r.status,'partial');a.equal(r.phoneService.extra,0);
 a.equal(r.phoneService.missing[0].reason,'unconfirmed');
 const stopped=(await run({stop:2000})).r;
 a.equal(stopped.status,'stopped');a.equal(stopped.phoneService.extra,0);
});

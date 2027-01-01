'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const d=require('./dynamic-c'),{choose,reject}=require('./c-adaptive');
const pop={phone:1,sensor:1,radio:true,queue:true,adaptive:true};
const config=()=>d.config({users:1,iot:1,seconds:10,limit:1,population:pop});
const sites=d.preview(config()).sites;
const cells=sites.map((s,i)=>({servingCell:s.id,sinrMilliDb:i?-5800:-1000,rssiMilliDbm:-80000,distanceM:800,freeHz:100,usedCapacity:0,maxCapacity:1}));
const fault=()=>Object.assign(Error('endorsement failed'),{details:[{message:'chaincode response 500, out of coverage: SINR -6556 mdB on antenna-1 is below the -6000 mdB threshold'}]});
test('eight cell rank, capacity, hysteresis and config validation',()=>{
 a.equal(choose(cells,'antenna-2'),cells[0]);
 a.equal(choose(cells.map((x,i)=>i?x:{...x,freeHz:0})).servingCell,'antenna-2');
 a.equal(choose(cells.map(x=>({...x,sinrMilliDb:-2000})),'antenna-2').servingCell,'antenna-2');
 a.throws(()=>choose(cells.slice(1)));
 a.throws(()=>d.config({population:{...pop,queue:false}}));
 a.equal(reject({},fault()),null);
 a.equal(reject({failureStage:'endorsement'},{details:[...fault().details,{message:'timeout'}]}),null);
});
async function simulate(mode){
 const r=d.newRun(config(),'fabric');let now=0,n=0;
 await d.execute(r,{sites:async()=>sites,rank:async()=>cells,close:async()=>{},send:async(x,args)=>{
  a.equal(args[0],x.device);
  x.txid='tx'+(++n);
  if(x.contract==='LocationBasedBandwidth'&&(mode!=='once'||!x.rejectInfo)){
    if(mode!=='unknown')x.failureStage='endorsement';
    throw fault();
  }
  return 'valid';
 }},()=>{},()=>now,async ms=>{now+=ms;if(ms>900&&mode==='cancel'&&r.rows.some(x=>x.rejectInfo))r.stop=true;await new Promise(setImmediate)});
 return r;
}
test('confirmed retry is one slot with separate proposal identities',async()=>{
 const r=await simulate('once'),x=r.rows.find(x=>x.rejectInfo);
 a.equal(r.status,'finished');a.equal(x.attempts,2);a.notEqual(x.txid,x.rejections[0].txid);a.ok(x.recoveryMs>=1000);a.equal(x.outcome,'valid');
});
test('bounded refusal is complete but never valid',async()=>{
 const r=await simulate('persistent'),x=r.rows.find(x=>x.rejectInfo);
 a.equal(x.attempts,3);a.equal(x.outcome,'radio_rejected');a.ok(r.completedWithRejections);
});
test('uncertain commit never retries',async()=>{
 const r=await simulate('unknown');a.equal(r.status,'partial');a.equal(r.rows.find(x=>x.outcome==='unconfirmed').attempts,1);
});
test('stop during backoff does not issue a new request',async()=>{
 const r=await simulate('cancel');a.equal(r.status,'stopped');a.equal(r.rows.find(x=>x.rejectInfo).attempts,1);
});
test('one timeout in read-only ranking retries evaluation but sends the transaction only once',async()=>{
 let reads=0,writes=0;
 const result=await require('./c-adaptive').transmit({row:{contract:'LocationBasedAssignment'},task:{args:[],select(){}},smart:true,
  sleep:async()=>{},halt:()=>false,elapsed:()=>0,client:{rank:async()=>{if(++reads===1)throw Object.assign(Error('timeout'),{code:4});return cells},
  send:async()=>{writes++;return 'valid'}}});
 a.equal(result,'valid');a.equal(reads,2);a.equal(writes,1);
});

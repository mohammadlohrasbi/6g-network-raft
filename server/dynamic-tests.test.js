'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const d=require('./dynamic-c'),tests=require('./dynamic-tests');
const Module=require('module'),load=Module._load;
const endpoints={};
Module._load=function(name,...args){
 if(name==='express')return {Router:()=>({get(){},post(path,handler){endpoints[path]=handler;}})};
 if(name==='./bench-runner')return {TEST_TOOLS_DIR:'/unused',listJobs:()=>[]};
 if(name==='./connection')return {};
 return load.call(this,name,...args);
};
try{
 require('./research');require('./study-routes');require('./dynamic-routes').mount({get(){},post(k,h){endpoints[k]=h;}},()=>false);
}finally{Module._load=load;}
const c=d.config({tps:1,seconds:10});
const spec={scope:'network',repeat:1,txNumber:10,rates:[1,2],tape_levels:[1,2],tape_rate:1,role:'follower',cycles:6};
test('16 native plans through preview route, no child or ledger activity',()=>{
 const names=[...tests.research,...tests.studies];assert.equal(new Set(names).size,16);
 for(const name of names){
   let result;
   endpoints['/dynamic-c/:action']({params:{action:'preview'},body:{...c,test:{...spec,name}}},{json(x){result=x;},status(n){throw Error(name+n);}});
   assert.equal(result.test.name,name);assert.equal(result.test.id,undefined);
   if(tests.research.includes(name))assert.equal(result.test.targets,name==='reads'?90:89);
   assert.throws(()=>tests.prepare({...spec,name},c,false).start({}));
 }
});
test('validation, fault consent, cycle bound and native conversion',()=>{
 for(const options of [{name:'raft',confirm:true},{name:'load',cycles:61},{name:'unknown'},{name:'workers',repeat:0},{name:'tapeBurst',tape_rate:4},{name:'growth',count:1}])
   assert.throws(()=>tests.prepare({...spec,...options},c,true));
 assert.throws(()=>tests.prepare({...spec,name:'load',cycles:60},d.config(),true));
 assert.equal(tests.prepare({...spec,name:'raft',confirmFault:true},c,true).info.role,'follower');
 const p=tests.prepare({...spec,name:'load',scope:'contract',channel:'datachannel',contract:'LocationBasedAssignment',rates:[8],rate_unit:'kbps',record_bytes:100},c,false);
 assert.equal(p.info.requests,10);assert.equal(p.info.conditions[0].tps,10);
});
async function simulate(mode){
 let time=0,child,started=0;
 const pair=tests.prepare({...spec,name:'spread',cycles:2},c,true,null,{
   prepare:()=>({id:'child',rows:[],status:'running'}),
   async launch(run){
     child=run;started++;
     while(!run.stop&&(mode!=='finish'||time<12000))await new Promise(setImmediate);
     run.status=run.stop?'cancelled':'finished';
   }
 });
 const r=d.newRun(c,'mock');r.test=pair.info;
 await d.execute(r,{sites:async()=>d.preview(c).sites,send:async x=>x.op==='read'?'read_ok':'valid',close:async()=>{}},
   ()=>{if(time>=3000){if(mode==='guard')throw Error('low');if(mode==='stop')r.stop=true;}},
   ()=>time,async n=>{time+=Math.max(n,0);await new Promise(setImmediate);},pair);
 assert.equal(started,1);assert.equal(child.dynamicId,r.id);assert.ok(pair.done);return r;
}
test('a single child spans cycles and ends C early',async()=>{
 const r=await simulate('finish');assert.equal(r.status,'finished');assert.ok(r.rows.length>=10&&r.rows.length<20);
});
test('cycle cap, resource failure and stop drain the child',async()=>{
 for(const mode of ['cap','guard','stop']){
   const r=await simulate(mode);assert.equal(r.test.status,'cancelled');assert.equal(r.status,mode==='guard'?'failed':'stopped');
 }
});

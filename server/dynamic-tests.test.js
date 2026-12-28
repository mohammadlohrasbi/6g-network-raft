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
const suite=require('./dynamic-suite');
const all={...spec,name:'suite',names:[...tests.studies,...tests.research],width:2,cycles:3,connections:[1,2],bursts:[1,2]};
test('dynamic suite covers native network targets, preserves parallel contrast and schedules Raft last',()=>{
 let data;
 endpoints['/dynamic-c/:action']({params:{action:'preview'},body:{test:all}},{json(x){data=x;},status(n){throw Error(String(n));}});
 const stages=data.suite.stages;
 assert.equal(stages.length,16);
 assert.equal(stages.at(-1).name,'raft');
 for(const stage of stages.slice(0,10)){
   assert.equal(stage.scope,'network');
   assert.equal(stage.targets,stage.name==='reads'?90:89);
   assert.deepEqual(stage.conditions.map(x=>x.width),stage.name==='parallel'?[1,2]:stage.conditions.map(()=>2));
 }
 let calls=0;
 const original=tests.prepare;
 try{
   tests.prepare=(...args)=>{calls++;return original(...args);};
   assert.throws(()=>suite.prepare(all,d.config(),true),/Orderer/);
   assert.equal(calls,0,'reject missing fault consent before native preparation');
 }finally{tests.prepare=original;}
 for(const change of [{names:[]},{names:['load','load']},{names:['bogus']},{width:8},{cycles:61}]){
   assert.throws(()=>suite.prepare({...all,...change},d.config(),false));
 }
});
test('full suite keeps stages separate, drains in order and stops on resource or operator abort',async()=>{
 for(const stop of [false,true]){
   const bundle=suite.prepare(all,d.config(),false),create=()=>d.newRun(d.config(),'mock');
   const first=create();first.checkId='check';
   const ids=new Set();let active=false;
   await suite.execute(bundle,first,{create,ready:()=>first.checkId,activate(){assert.equal(active,false);active=true;},
     save(r){JSON.stringify(r);},async run(r,pair){
       assert.ok(!ids.has(r.id));ids.add(r.id);
       r.rows=d.targets.map((t,i)=>({...t,start:i,end:i+1,ms:1,bytes:10,outcome:t.writable?'valid':'read_ok'}));
       r.startEpoch=1000;r.elapsed=100;
       pair.info.ended=new Date(1020).toISOString();pair.info.status='finished';
       r.stop=stop;r.status=stop?'stopped':'finished';await new Promise(setImmediate);active=false;
     }});
   assert.equal(ids.size,stop?1:16);assert.equal(bundle.report.status,stop?'stopped':'finished');
   const m=bundle.report.stages[0].coverage;
   assert.equal(m.during,20);assert.equal(m.successful,90);assert.equal(m.channels,20);assert.equal(m.valid,89);
 }
});
test('short native study leaves C running for real target coverage without replaying child',async()=>{
 const cfg=d.config(),r=d.newRun(cfg,'mock');r.suite={};let time=0,launches=0;
 const p=tests.prepare({...spec,name:'spread'},cfg,true,null,{
   prepare:()=>({rows:[],id:'demo'}),async launch(child){launches++;child.status='finished';}
 });
 await d.execute(r,{sites:async()=>d.preview(cfg).sites,send:async x=>x.op==='read'?'read_ok':'valid',close:async()=>{}},
   ()=>{},()=>time,async n=>{time+=Math.max(n,0);await new Promise(setImmediate);},p);
 assert.equal(launches,1);assert.equal(new Set(r.rows.map(x=>x.channel+'/'+x.contract)).size,90);
});
test('population suite previews all 16 and completes with device routes, without 90-target gate',async()=>{
 const body={users:5,iot:10,seconds:10,limit:3,population:{phone:.2,sensor:.1,queue:true},test:{...all,cycles:6}};
 let result;
 endpoints['/dynamic-c/:action']({params:{action:'preview'},body},{json(x){result=x},status(n){throw Error(String(n))}});
 assert.equal(result.suite.stages.length,16);
 assert.equal(result.config.population.drain,true);
 assert.equal(result.suite.stages.at(-1).name,'raft');
 const cfg=result.config,create=()=>d.newRun(cfg,'mock');
 const bundle=suite.prepare(body.test,cfg,false),first=create();
 first.checkId='check';
 const ids=new Set();
 await suite.execute(bundle,first,{create,ready:()=>first.checkId,activate(){},save(){},async run(r,p){
   ids.add(r.id);let time=0,done=false;
   const controller={info:p.info,get done(){return done},start(){p.info.status='running'},finish(){},cancel(){throw Error('early cancel')}};
   await d.execute(r,{sites:async()=>result.sites,send:async()=> 'valid',close:async()=>{}},()=>{},()=>time,async n=>{
     time+=n;
     if(time>=12000&&!done){
       done=true;p.info.status='finished';p.info.completeRows=p.info.expectedRows;p.info.ended=new Date(r.startEpoch+12000).toISOString();
     }
     await new Promise(setImmediate);
   },controller);
 }});
 assert.equal(ids.size,16);assert.equal(bundle.report.status,'finished');
 for(const t of bundle.report.stages){
   const m=t.coverage;
   assert.equal(m.sent,120);assert.equal(m.generated,120);assert.equal(m.unstarted,0);
   assert.equal(m.overlap_sent+m.after_tool_sent,120);assert.ok(m.after_tool_sent>0);
   assert.ok(m.successful<90);
 }
});

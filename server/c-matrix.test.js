'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const s=require('./c-series'),d=require('./dynamic-c'),t=require('./dynamic-tests');
const {base:{phoneRate:phone,sensorRate:sensor,...base},levels}=require('../public/c-figures').atlasPlan();
const Module=require('module'),load=Module._load;
Module._load=function(name,...args){
 if(name==='express')return {Router:()=>({get(){},post(){}})};
 if(name==='./bench-runner')return {TEST_TOOLS_DIR:'/unused',listJobs:()=>[]};
 if(name==='./connection')return {};
 return load.call(this,name,...args);
};
try{require('./research');require('./study-routes')}finally{Module._load=load}
const input={...base,recordHeights:true,population:{phone,sensor,radio:true,queue:true,adaptive:true,distribute:true,bestSignal:true,relay:true,requirePhones:true,drain:true,follow:true},series:{levels,repeat:1,rest:15},
test:{name:'suite',width:1,names:[...t.studies,...t.research],cycles:1,repeat:1,txNumber:10,rates:[1,2],sizes:[128,256],fixed_tps:1,tape_rate:1,bursts:[1,2],connections:[1,2],count:10,tps:1,deadline_ms:1000,role:'follower'}};
test('13 x 16 preview, distinct combinations, Raft last, explicit confirmation',()=>{
 const {report,stages}=s.plan(input);
 a.equal(stages.length,208);
 a.equal(new Set(stages.map(x=>x.name+JSON.stringify(x.config))).size,208);
 a.ok(report.stages.slice(-13).every(x=>x.name==='raft'));
 a.throws(()=>s.plan(input,true,'ok'),/Orderer/);
 a.throws(()=>s.plan({...input,series:{...input.series,repeat:2}}),/۲۰۸/);
});
test('stop and restart retain successes, retry partial only after review, reject stale plans',async()=>{
 const request={...input,test:{...input.test,confirmFault:true,names:['spread','raft']}};
 const b=s.plan(request,true,'ok'),r=d.newRun(b.stages[0].config,'fabric');
 r.checkId='ok';r.series=b.report;r.series.id=r.id;
 let n=0;
 const deps={ready:()=>'ok',wait:async()=>{},save(){},activate(){},async run(row,pair){
   n++;row.status=pair.info.status=n===2?'partial':'finished';if(n===3)row.stop=true;
 }};
 await s.execute(b,r,deps);
 a.equal(b.report.status,'stopped');
 const id=r.id,opts={id,revision:0,completed:2,reviewed:true,confirmFault:true};
 const saved=JSON.parse(JSON.stringify(b.report));
 a.equal(saved.plan.test.confirmFault,false);
 a.throws(()=>s.resume(saved,{...opts,confirmFault:false},'ok'),/Orderer/);
 a.throws(()=>s.resume(saved,opts,'changed'));
 const next=s.resume(saved,opts,'ok');
 a.equal(next.stages.length,24);a.equal(next.stages[0].index,1);
 a.equal(next.report.stages[1].attempts[0],saved.stages[1].id);
 a.throws(()=>s.resume(next.report,opts,'ok'));
 await s.execute(next,{...d.newRun(next.stages[0].config,'fabric'),checkId:'ok',series:next.report},deps);
 a.equal(next.report.status,'finished');a.equal(n,27);
});
test('design preset sends actual suite fields and clears both consents',()=>{
 const fs=require('fs'),vm=require('vm'),controls={};
 class El{
   constructor(tag){this.type=tag==='select'?'select-one':'';this.value='';this.options=[]}
   add(x){this.append(x)}
   append(...xs){this.options.push(...xs);if(this.type==='select-one'&&!this.value)this.value=xs[0].value}
   replaceChildren(){this.options=[]}
   dispatchEvent(e){if(e.type==='change')this.onchange?.()}
   click(){this.onclick()}
   scrollIntoView(){}
 }
 const get=k=>controls[k]??=new El('input');
 const ctx=vm.createContext({document:{getElementById:get,createElement:k=>new El(k)},Option:class{constructor(t,v){this.value=v}},Event:class{constructor(type){this.type=type}},CFigures:require('../public/c-figures')});
 const read=file=>fs.readFileSync(__dirname+'/../public/'+file+'.js','utf8');
 const ui=read('dynamic-c');
 vm.runInContext(read('dynamic-suite')+'\n'+read('dynamic-tests')+'\n'+ui.slice(0,ui.indexOf('function p95'))+'\n'+ui.slice(ui.indexOf('function updateTest'),ui.indexOf('function updateTest')+ui.slice(ui.indexOf('function updateTest')).indexOf('\n}')+2),ctx);
 get('allow').checked=get('faultCheck').checked=true;
 const req=vm.runInContext("catalog={};pairedUI.init(catalog);$('seed').value=42;$('matrixPlan').click();values()",ctx);
 a.equal(s.plan(req).stages.length,208);a.equal(req.test.confirmFault,false);a.equal(get('allow').checked,false);
 a.match(get('matrixHint').textContent,/208/);
 const fast=vm.runInContext("$('matrixFast').click();values()",ctx);
 a.equal(fast.test.width,2);a.equal(fast.test.confirmFault,false);a.equal(get("allow").checked,false);
 const b=s.plan(fast);a.equal(b.stages.length,208);a.equal(b.stages[0].pair.info.conditions[0].width,2);
 a.deepEqual(b.report.stages.map(x=>x.requests),s.plan(req).report.stages.map(x=>x.requests));
 for(const [button,n] of [['phaseMain',195],['phaseRaft',13]]){
   const input=vm.runInContext("$('"+button+"').click();values()",ctx);
   const stages=s.plan(input).report.stages;
   a.equal(stages.length,n);a.ok(stages.every(t=>(t.name==='raft')===(n===13)));
   a.equal(input.policyMode,'independent');a.ok(!input.test.confirmFault);a.equal(get('faultCheck').checked,false);
   a.equal(get('allow').checked,false);
   if(n===13)a.throws(()=>s.plan(input,true,'ok'),/Orderer/);
 }
});
test('pilot runs only the three original base configurations under matrix pacing',()=>{
 const prior=s.plan(input).report;
 prior.plan=input;prior.status='stopped';
 const body=require('./pilot33').pilot(prior);
 const b=s.plan(body,true,'ok');
 a.equal(b.stages.length,3);a.equal(b.report.matrix,true);
 a.deepEqual(b.stages.map(x=>x.name),['load','reads','spread']);
 a.throws(()=>s.plan({...body,test:{...body.test,names:['raft']}}),/Invalid pilot/);
 a.throws(()=>s.plan({...body,series:{...body.series,levels}}),/Invalid pilot/);
});
test('resuming a load pilot without a policy requires consent and skips completed stages',()=>{
 const old=s.plan(input).report;old.plan=input;old.status='stopped';
 const req=require('./pilot33').pilot(old);
 const b=s.plan(req,true,'ok');
 const prior=b.report;prior.id='test';prior.stages[1].status='finished';
 const review={id:'test',revision:0,completed:1,reviewed:true};
 a.throws(()=>s.resume(prior,review,'ok'),/UpdatePolicy/);
 const next=s.resume(prior,{...review,preparePolicy:true},'ok');
 a.deepEqual(next.stages.map(x=>x.name),['load','spread']);
 a.ok(next.stages[0].pair.info.policyKey);
});
test('explicit fast pilot preserves measured workload, seeds policy and excludes faults',()=>{
 const prior=s.plan(input).report;prior.status='stopped';prior.plan=input;
 const {pilot}=require('./pilot33');
 const previous=s.plan(pilot(prior),true,'ok').report;previous.status='partial';
 const body=pilot(previous,'--fast-with-policy'),bundle=s.plan(body,true,'ok');
 a.equal(body.test.confirmFault,false);
 a.equal(bundle.stages.length,3);
 a.ok(bundle.stages[0].pair.info.policyKey);
 a.ok(bundle.stages.every(t=>t.config.seedPolicy));
 a.ok(bundle.stages.slice(0,2).every(t=>t.pair.info.conditions.every(c=>c.width===2)));
 a.equal(previous.plan.test.width,1);
 a.throws(()=>pilot(previous));
});
test('guarded main series keeps fast settings, splits off Raft and seeds separate Caliper keys',()=>{
 const {pilot}=require('./pilot33'),{mainPlan}=require('./phase38');
 const prior=s.plan(input).report;prior.status='stopped';prior.plan=input;
 const p=s.plan(pilot(prior),true,'ok').report;p.status='partial';
 const fast=s.plan(pilot(p,'--fast-with-policy'),true,'ok').report;
 fast.status='finished';for(const t of fast.stages)Object.assign(t,{status:'finished',unstarted:0});
 const main=mainPlan(fast);
 const b=s.plan(main,true,'ok');
 a.equal(b.stages.length,195);a.equal(b.stages[0].pair.info.policyKeyCount,10);
 a.equal(s.plan({...main,policyMode:'shared'}).stages[0].pair.info.policyKeyCount,1);
 a.equal(b.stages.find(t=>t.name==='blocks').pair.info.policyKeyCount,1);
 a.equal(b.stages.find(t=>t.name==='reads').pair.info.policyKeyCount,undefined);
 fast.stages[0].unstarted=1;a.throws(()=>mainPlan(fast));
});

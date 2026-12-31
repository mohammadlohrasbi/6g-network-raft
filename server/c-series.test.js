'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),d=require('./dynamic-c'),f=require('../public/c-figures'),s=require('./c-series');
const body={users:5,iot:10,seconds:100,population:{phone:.2,sensor:.1,radio:true,adaptive:true,relay:true,distribute:true,queue:true,bestSignal:true,requirePhones:true},
 series:{levels:{users:[5,10,20],iot:[10,20],mix:[3,6],limit:[2],speed:[0],tps:[1,4]},repeat:2,rest:10}};
test('shared baseline and six independent axes are compatible with chart grouping',()=>{
 const {stages,report}=s.plan(body);
 a.equal(stages.length,20);
 const list=stages.map(({config},i)=>f.describe({config,mode:'fabric',status:'finished',id:String(i),elapsed:1000,rows:[{start:0,outcome:'valid'}]},[]));
 for(const k of report.axes){
   const {series}=f.aggregate(list,list[0],k,'valid');
   a.equal(series.length,1+stages.filter(t=>t.axis===k&&t.rep===1).length,k);
   a.ok(series.every(row=>row[2]===2));
 }
});
test('invalid series cannot silently reduce to one run',()=>{
 for(const levels of [{},{model:[0]},{users:[5]},{users:[10,10]},{iot:[201]},{mix:[16]},{tps:[1.111]},{speed:[-1]},{users:[null]}])
   a.throws(()=>s.plan({...body,series:{...body.series,levels}}));
 a.throws(()=>s.plan({...body,series:{...body.series,repeat:4}}));
 a.throws(()=>s.plan({...body,test:{name:'suite'}}));
});
async function fake(mode){
 const b=s.plan({...body,series:{levels:{users:[10,15]},repeat:1,rest:10}});
 const r=d.newRun(b.stages[0].config,'mock');r.checkId='ok';r.series=b.report;
 let active,order=[],sleeps=0;
 await s.execute(b,r,{activate(x){active=x},save(){},ready:()=>mode==='drift'?'changed':'ok',
   wait:async()=>{sleeps++;if(mode==='stop')active.stop=true},
   run:async x=>{a.equal(active,x);order.push(x.config.users);x.status=mode||'finished';if(['stop','drift'].includes(mode))x.status='finished'}});
 return [b.report.status,order,sleeps];
}
test('exclusive sequential execution, partial, stop during rest, failure and readiness change',async()=>{
 a.deepEqual(await fake(),['finished',[5,10,15],20]);
 a.deepEqual(await fake('partial'),['partial',[5,10,15],20]);
 a.deepEqual(await fake('stop'),['stopped',[5],1]);
 a.deepEqual(await fake('failed'),['failed',[5],0]);
 a.deepEqual(await fake('drift'),['failed',[5],10]);
});
test('preview is read-only with a full plan and each of 16 individual companions',()=>{
 const Module=require('module'),load=Module._load,endpoints={};
 Module._load=function(name,...args){
   if(name==='express')return {Router:()=>({get(){},post(){}})};
   if(name==='./bench-runner')return {TEST_TOOLS_DIR:'/unused',listJobs:()=>[]};
   if(name==='./connection')return {};
   return load.call(this,name,...args);
 };
 try{
   require('./research');require('./study-routes');require('./dynamic-routes').mount({get(){},post(k,h){endpoints[k]=h;}},()=>false);
 }finally{Module._load=load}
 const t=require('./dynamic-tests');
 for(const name of [...t.research,...t.studies]){
   const spec={name,scope:'network',repeat:1,txNumber:10,rates:[1,2],tape_levels:[1,2],tape_rate:1,role:'follower',cycles:1};
   const input={...body,population:{...body.population,follow:true,drain:true},test:spec,series:{levels:{users:[10]},repeat:1,rest:10}};
   let result;
   endpoints['/dynamic-c/:action']({params:{action:'preview'},body:input},{json(x){result=x},status(n){throw Error(name+n)}});
   a.equal(result.series.stages.length,2);a.equal(result.test.name,name);a.equal(result.mode,'preview');
   if(name==='raft')a.throws(()=>s.plan(input,true,'ok'));
 }
});
test('automatic chart loading from a non-base stage uses the common reference for both axes',async()=>{
 const el={};global.Option=class{constructor(label,value){this.value=value}};
 global.document={getElementById:key=>el[key]??={parentElement:{},options:[],value:'',replaceChildren(...o){this.options=o;this.value=o[0].value}}};
 const e=k=>document.getElementById('cf-'+k);
 const {report,stages}=s.plan({...body,series:{levels:{users:[10],iot:[20]},repeat:1,rest:10}});
 report.id='x';report.status='finished';
 const runs=stages.map(({config},i)=>({config,series:report,mode:'fabric',status:'finished',id:report.stages[i].id=String(i),elapsed:1000,rows:[{start:0,outcome:'valid'}]}));
 const cat={targets:['a/x'],files:[{id:'unrelated'}]};
 const fetched=[];
 f.show(runs[2],cat,async id=>{fetched.push(id);return runs[+id.slice(1)]});
 await new Promise(setImmediate);
 a.deepEqual(fetched,['/0','/1']);
 a.equal(e('plot').innerHTML.match(/<circle /g).length,2);
 e('axis').value='iot';e('axis').onchange();a.equal(e('plot').innerHTML.match(/<circle /g).length,2);
 f.show(runs[0],{...cat,chartBatch:{id:'0',axes:['users'],list:runs.slice(0,2).map(r=>f.describe(r,[]))}},()=>a.fail());
 a.equal(e('plot').innerHTML.match(/<circle /g).length,2);
});

'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const Module=require('node:module'),load=Module._load;
let runner;
// No YAML, network, or Docker needed for parsing saved Caliper tables.
try{
 Module._load=function(name,...args){return name==='js-yaml'?{}:load.call(this,name,...args)};
 runner=require('./bench-runner');
}finally{Module._load=load}
const table=(ok,bad,type='write')=>'| '+type+'-contract | '+ok+' | '+bad+' | 1 | - | - | - | 1 |';
test('zero exit does not mask partial, rejected, missing or incomplete rounds',()=>{
 for(const [ok,bad] of [[0,10],[9,1],[9,0],[10,0]]){
   const m=runner.parseCaliper(table(ok,bad));
   assert.equal(runner.caliperError(m,{txNumber:10},0)===null,ok===10);
   if(!ok)assert.equal(m.tps,0);
 }
 const check=text=>runner.caliperError(runner.parseCaliper(text),{txNumber:10,readPhase:true},0);
 assert.ok(check('missing'));assert.ok(check(table(10,0)));
 assert.ok(check(table(10,0)+'\n'+table(8,2,'read')));
 assert.equal(check(table(10,0)+'\n'+table(10,0,'read')),null);
});
test('legacy Caliper assets get typed values and keep prepared policy key before padding',async()=>{
 const factory=require('./research-workload');
 for(const [contractName,params] of [['VerifyIdentity',['entityID','verified']],['LocationBasedAntennaConfig',['antennaID','config']],['UpdatePolicy',['policyID','policy']]]){
   const worker=factory.createWorkloadModule(),rows=[];
   const policyKey=contractName==='UpdatePolicy'?'dc-example':undefined;
   const old=Module._load;
   try{
     Module._load=function(name,...args){return name!=='mock-generic'?old.call(this,name,...args):{createWorkloadModule:()=>({
       initializeWorkloadModule(i,w,r,a,adapter){this.adapter=adapter},
       submitTransaction(){return this.adapter.sendRequests({contractArguments:['random','V-6']})},
       cleanupWorkloadModule(){}
     })}};
     await worker.initializeWorkloadModule(0,1,0,{contractName,params,policyKey,genericModule:'mock-generic',argBytes:48},
       {sendRequests:req=>rows.push(req.contractArguments)});
   }finally{Module._load=old}
   for(let i=0;i<10;i++)await worker.submitTransaction();
   await worker.cleanupWorkloadModule();
   rows.forEach(([key,val],i)=>{
     assert.equal(Buffer.byteLength(key+val),48);
     if(policyKey)assert.equal(key,policyKey);
     else if(params[0]==='antennaID')assert.equal(key,'antenna-'+(1+(i+1)%8));
     else assert.equal(val,(i+1)%5?'true':'false');
   });
 }
});
test('comparison stays reachable in preview and during a series, including both node shortcuts',async t=>{
 const html=fs.readFileSync(__dirname+'/../public/dynamic-c.html','utf8');
 const fields={};
 for(const [,id] of html.matchAll(/id="(cf-[^"]+)"/g))fields[id]={
   value:'',parentElement:{},scrollIntoView(){},
   replaceChildren(...options){this.options=options;this.value=options[0]?.value||''}
 };
 assert.match(html,/<section id="cf-panel">/);
 global.document={getElementById:id=>fields[id]};
 global.Option=class{constructor(text,value){this.text=text;this.value=String(value)}};
 t.after(()=>{delete global.document;delete global.Option});
 const d=require('./dynamic-c'),fig=require('../public/c-figures');
 const r=d.preview(d.config({users:5,iot:10,seconds:100,population:{phone:.2,sensor:.1,queue:true}}));
 const saved={...r,id:'saved-run',mode:'fabric',status:'finished',elapsed:100000,rows:r.rows.map((x,i)=>({...x,outcome:'valid',start:i*500,end:i*500+50,ms:50})),samples:[0,1000].map(time=>({time,fabric:{time,nodes:{'peer0.org1.example.com':{cpu:15,ram:41}}}}))};
 const catalog={targets:d.targets.map(t=>t.id),files:[{id:saved.id,time:1}]};
 const show=x=>fig.show(x,catalog,async()=>saved);
 show(r);assert.equal(fields['cf-body'].hidden,true);
 show({...saved,series:{status:'running'}});assert.equal(fields['cf-body'].hidden,true);
 fields['cf-source'].value=saved.id;await fields['cf-source'].onchange();
 assert.equal(fields['cf-body'].hidden,false);
 for(const key of ['cpu','memory']){
   fields['cf-'+key].onclick();
   assert.match(fields['cf-plot'].innerHTML,/<svg/);
   assert.match(fields['cf-rows'].innerHTML,/Peer 1/);
 }
 fields['cf-source'].value='';await fields['cf-source'].onchange();
 assert.equal(fields['cf-body'].hidden,true);
 show(saved);assert.equal(fields['cf-body'].hidden,false);
});
test('paired policy setup is isolated and query-only tests never request it',()=>{
 const tests=require('./dynamic-tests');
 const id='ef12d1d9-00f2-44ba-8c77-d3db9026aedd';
 const prepare=(queryOnly,seedPolicy)=>tests.prepare({name:'load',scope:'network'},
   {seconds:100,tps:1,seedPolicy},false,null,
   {prepare:()=>({id,conditions:[{queryOnly,tps:1}],txNumber:10,repeat:1,targets:[{channel:'policychannel',contract:'UpdatePolicy'}]})}).info;
 assert.equal(prepare(false,true).policyKey,'dc-'+id);
 assert.equal(prepare(true,true).policyKey,undefined);
 assert.equal(prepare(false,false).policyKey,undefined);
});
